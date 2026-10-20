import io
import os
import re
import json
import base64
import logging
import tempfile
import asyncio
import time
import tempfile
from contextlib import asynccontextmanager
from typing import Optional, Set, List, Dict, Any, Tuple, Literal
from dotenv import load_dotenv
from fastapi import (
    FastAPI, 
    Request,
    UploadFile, 
    File, 
    Form, 
    HTTPException, 
    WebSocket, 
    WebSocketDisconnect, 
    status,
    Query
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError
from faster_whisper import WhisperModel
from gtts import gTTS
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.concurrency import run_in_threadpool

import asyncio
import logging
from fastapi import HTTPException
from google import genai
from google.genai import types
from google.genai.errors import APIError

# Engine imports
from engine import (
    EvaluationSession,
    heal_split_compounds,
    normalize_and_tokenize,
    normalize_text_advanced,
    contains_arabic,
)
from extractor import (
    extract_document_reference_text,
    extract_multi_image_reference_text,
    MAX_PDF_BYTES,
    MAX_DOC_BYTES,
    MAX_IMAGE_BYTES,
    MAX_COMBINED_IMAGES_BYTES,
)
load_dotenv()
from semantic_evaluator import (
    SemanticEvalResult,
    get_evaluator,
    close_evaluator,
)

# -------------------------------------------------------------------------
# CONFIGURATION & LOGGING SETUP
# -------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("recite-backend")
limiter = Limiter(key_func=get_remote_address)


# ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if origin.strip()
]
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "base")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
MAX_AUDIO_BYTES_PER_CHUNK = 5 * 1024 * 1024  # 5MB Payload Limit
MAX_CONCURRENT_INFERENCES = int(os.getenv("MAX_CONCURRENT_INFERENCES", "4"))

# Calibrated Voice Activity Detection parameters:
# Balanced to filter ambient room noise and background chatter without dropping soft recitations or brief pauses
RECITATION_VAD_PARAMETERS = dict(
    threshold=0.35,              # Well-balanced voice activity threshold: captures soft/moderate speech, filters ambient hum
    min_speech_duration_ms=100,  # Retains short recitation words and brief phrases
    min_silence_duration_ms=1500,# Allows natural 1.5s thinking pauses during recitation without cutting off
    speech_pad_ms=350,           # Generous 350ms padding preserves word boundaries and Arabic consonants
)

# Global AI Model Holder & Concurrency Semaphore
whisper_model: Optional[WhisperModel] = None
inference_semaphore = asyncio.Semaphore(MAX_CONCURRENT_INFERENCES)


# هيكل التخزين: { "ip_address": {"count": 3, "reset_time": timestamp} }
BETA_USAGE_TRACKER = {}
DAILY_LIMIT =  7     # الحد الأقصى للمحاولات لكل مستخدم يومياً
WINDOW_SECONDS = 86400   # 24 ساعة



def check_and_update_rate_limit(client_ip: str):

    if client_ip in ["127.0.0.1", "localhost", "::1"]:
        return
    
    current_time = time.time()
    
    if client_ip not in BETA_USAGE_TRACKER:
        BETA_USAGE_TRACKER[client_ip] = {"count": 1, "reset_time": current_time + WINDOW_SECONDS}
        return
        
    user_data = BETA_USAGE_TRACKER[client_ip]
    
    # إعادة التعيين عند انتهاء فترة الـ 24 ساعة
    if current_time > user_data["reset_time"]:
        BETA_USAGE_TRACKER[client_ip] = {"count": 1, "reset_time": current_time + WINDOW_SECONDS}
        return

    # فحص تجاوز الحد المسموح
    if user_data["count"] >= DAILY_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Beta limit reached ({DAILY_LIMIT} evaluations/day). Please reach out to extend your beta access."
        )

    user_data["count"] += 1


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle manager for startup initialization and shutdown resource cleanup."""
    global whisper_model
    logger.info(f"Loading Faster-Whisper Model ('{WHISPER_MODEL_SIZE}') on device '{WHISPER_DEVICE}'...")
    whisper_model = WhisperModel(
        WHISPER_MODEL_SIZE,
        device=WHISPER_DEVICE,
        compute_type=WHISPER_COMPUTE_TYPE,
        cpu_threads=4,
    )
    logger.info("Faster-Whisper Model successfully loaded into memory.")
    yield
    logger.info("Shutting down application and releasing resources.")
    await close_evaluator()
    whisper_model = None



app = FastAPI(title="Recite Real-Time AI API", lifespan=lifespan)


app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# 1. Read origins from the environment, falling back to localhost for dev
raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")

# 2. Split comma-separated values and strip whitespace/trailing slashes
origins = [origin.strip().rstrip("/") for origin in raw_origins.split(",") if origin.strip()]

# CORS Policy Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"https://.*\.vercel\.app",  # Permits all your Vercel preview builds
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# -------------------------------------------------------------------------
# PYDANTIC SCHEMAS FOR STRICT WEBSOCKET MESSAGE VALIDATION
# -------------------------------------------------------------------------
class InitSessionPayload(BaseModel):
    reference_text: str = Field(..., min_length=1, description="Reference text to recite")
    mode: Literal["strict", "semantic", "smart"] = "strict"


class WSActionPayload(BaseModel):
    action: Optional[Literal["stream_audio", "stream_text", "request_hint", "request_reveal", "terminate_session"]] = "stream_text"
    text: Optional[str] = None
    audio: Optional[str] = None  # Base64 string


# -------------------------------------------------------------------------
# TEXT & AUDIO PROCESSING UTILITIES
# -------------------------------------------------------------------------


def _render_tts_sync(text: str) -> str:
    """Synchronous internal worker function for TTS synthesis."""
    try:
        tts = gTTS(text=text, lang='ar' if contains_arabic(text) else 'en')
        fp = io.BytesIO()
        tts.write_to_fp(fp)
        fp.seek(0)
        return base64.b64encode(fp.read()).decode('utf-8')
    except Exception as e:
        logger.error(f"TTS sync rendering error: {e}")
        return ""


async def generate_tts_base64_async(text: str) -> str:
    """Non-blocking async wrapper that offloads TTS generation to a thread pool."""
    if not text.strip():
        return ""
    return await asyncio.to_thread(_render_tts_sync, text)


def transcribe_audio_buffer_sync(audio_bytes: bytes, language: str = "en") -> str:
    """Synchronous Whisper transcription executed in worker thread bounded by semaphore."""
    if not whisper_model:
        raise RuntimeError("Whisper model is not initialized.")
    
    audio_buffer = io.BytesIO(audio_bytes)
    segments, _ = whisper_model.transcribe(
        audio_buffer,
        compression_ratio_threshold=2.4,   # Filters out hallucination loops
        no_speech_threshold=0.75,          # Balanced speech threshold: prevents dropping soft or paused voice
        beam_size=1,
        best_of=1,
        language=language,
        vad_filter=True,                   # Retains active voice filter against ambient room noise
        vad_parameters=RECITATION_VAD_PARAMETERS,
        condition_on_previous_text=False
    )
    return " ".join([segment.text for segment in segments]).strip()

logger = logging.getLogger(__name__)

# Initialize client (uses GEMINI_API_KEY environment variable)
genai_client = genai.Client()

try:
    import av
except ImportError:
    av = None


def convert_audio_to_wav(audio_bytes: bytes) -> Optional[bytes]:
    """Converts arbitrary audio bytes (WebM, Opus, MP3, etc.) to 16kHz mono WAV using PyAV."""
    if not av:
        return None
    try:
        inp = io.BytesIO(audio_bytes)
        out = io.BytesIO()
        with av.open(inp) as in_c:
            if not in_c.streams.audio:
                return None
            in_s = in_c.streams.audio[0]
            with av.open(out, "w", format="wav") as out_c:
                out_s = out_c.add_stream("pcm_s16le", rate=16000, layout="mono")
                for frame in in_c.decode(in_s):
                    for packet in out_s.encode(frame):
                        out_c.mux(packet)
                for packet in out_s.encode():
                    out_c.mux(packet)
        val = out.getvalue()
        return val if len(val) > 44 else None
    except Exception as e:
        logger.debug(f"PyAV audio conversion note: {e}")
        return None


def format_audio_mime_type(audio_bytes: bytes, raw_mime: Optional[str] = None) -> Tuple[bytes, str]:
    """
    Ensures the audio MIME type is explicitly and cleanly formatted for Google GenAI / Gemini.
    Detects container signatures from header magic bytes or formats as 'audio/webm;codecs=opus',
    'audio/wav', or 'audio/mp3'.
    """
    cleaned_mime = (raw_mime or "").strip().lower()

    # 1. Magic bytes header inspection
    if audio_bytes.startswith(b"\x1a\x45\xdf\xa3"):
        # EBML / WebM (typical browser MediaRecorder output)
        if "codecs" in cleaned_mime:
            return audio_bytes, "audio/webm;codecs=opus"
        return audio_bytes, "audio/webm"
    elif audio_bytes.startswith(b"RIFF") and len(audio_bytes) > 12 and audio_bytes[8:12] == b"WAVE":
        return audio_bytes, "audio/wav"
    elif audio_bytes.startswith(b"ID3") or (len(audio_bytes) > 2 and audio_bytes[0:2] in [b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"]):
        return audio_bytes, "audio/mp3"
    elif audio_bytes.startswith(b"OggS"):
        return audio_bytes, "audio/ogg"
    elif audio_bytes.startswith(b"fLaC"):
        return audio_bytes, "audio/flac"

    # 2. Inspect raw mime string
    if "webm" in cleaned_mime:
        if "codecs" in cleaned_mime:
            return audio_bytes, "audio/webm;codecs=opus"
        return audio_bytes, "audio/webm"
    elif "wav" in cleaned_mime or "wave" in cleaned_mime:
        return audio_bytes, "audio/wav"
    elif "mp3" in cleaned_mime or "mpeg" in cleaned_mime:
        return audio_bytes, "audio/mp3"
    elif "ogg" in cleaned_mime:
        return audio_bytes, "audio/ogg"
    elif "m4a" in cleaned_mime or "mp4" in cleaned_mime or "aac" in cleaned_mime:
        return audio_bytes, "audio/mp4"

    # Fallback to WAV format
    return audio_bytes, "audio/wav"


def get_or_init_whisper() -> WhisperModel:
    """Lazily initializes the local Faster-Whisper model on-demand if not already loaded."""
    global whisper_model
    if whisper_model is None:
        logger.info(f"Loading local Faster-Whisper Model ('{WHISPER_MODEL_SIZE}') on device '{WHISPER_DEVICE}'...")
        whisper_model = WhisperModel(
            WHISPER_MODEL_SIZE,
            device=WHISPER_DEVICE,
            compute_type=WHISPER_COMPUTE_TYPE,
        )
    return whisper_model


async def fallback_transcribe_with_whisper(audio_bytes: bytes, reference_hint: str = "") -> str:
    """
    Robust local Faster-Whisper failover.
    Executes in a separate thread so evaluation pipeline never halts or crashes when cloud APIs fail.
    """
    logger.warning("Routing audio directly to local Faster-Whisper fallback engine...")
    model = get_or_init_whisper()
    lang = "ar" if contains_arabic(reference_hint) else "en"

    def _run_whisper() -> str:
        # First attempt: transcribe directly from memory buffer with calibrated VAD
        try:
            buf = io.BytesIO(audio_bytes)
            segments, _ = model.transcribe(
                buf,
                beam_size=1,
                language=lang,
                no_speech_threshold=0.75,
                compression_ratio_threshold=2.4,
                vad_filter=True,
                vad_parameters=RECITATION_VAD_PARAMETERS,
                initial_prompt=f"Reference keywords: {reference_hint[:200]}" if reference_hint else None
            )
            text = " ".join([seg.text for seg in segments]).strip()
            if text:
                return text
        except Exception as buf_err:
            logger.debug(f"Direct buffer Whisper transcribe note: {buf_err}")

        # Second attempt: convert or write to temporary WAV file
        temp_path = None
        try:
            wav_bytes = convert_audio_to_wav(audio_bytes) or audio_bytes
            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as temp_file:
                temp_file.write(wav_bytes)
                temp_path = temp_file.name

            with open(temp_path, "rb") as audio_file:
                segments, _ = model.transcribe(
                    audio_file,
                    beam_size=1,
                    language=lang,
                    no_speech_threshold=0.75,
                    compression_ratio_threshold=2.4,
                    vad_filter=True,
                    vad_parameters=RECITATION_VAD_PARAMETERS,
                    initial_prompt=f"Reference keywords: {reference_hint[:200]}" if reference_hint else None
                )
                text = " ".join([seg.text for seg in segments]).strip()
                if text:
                    return text

            # Safety fallback: if VAD was overly aggressive on very soft voice, run relaxed sensitivity pass
            logger.info("VAD returned empty transcript for recitation audio. Running relaxed sensitivity pass...")
            with open(temp_path, "rb") as audio_file:
                segments_relaxed, _ = model.transcribe(
                    audio_file,
                    beam_size=1,
                    language=lang,
                    no_speech_threshold=0.85,
                    compression_ratio_threshold=2.4,
                    vad_filter=False,
                    initial_prompt=f"Reference keywords: {reference_hint[:200]}" if reference_hint else None
                )
                return " ".join([seg.text for seg in segments_relaxed]).strip()
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception:
                    pass

    return await asyncio.to_thread(_run_whisper)


async def transcribe_audio_with_gemini(
    audio_bytes: bytes, 
    mime_type: str = "audio/wav", 
    reference_hint: str = ""
) -> str:
    """
    Production-grade audio transcription using Google GenAI / Gemini with automated
    instant fallback to local Faster-Whisper on any 400 or 429 error.
    """
    # 1. Format the audio MIME type explicitly
    final_audio_bytes, formatted_mime_type = format_audio_mime_type(audio_bytes, mime_type)

    prompt = (
        "Transcribe the primary speaker's recitation verbatim. "
        "Focus on the main foreground speaker reciting the passage, "
        "and filter out ambient room noise, air conditioning hum, distant background chatter, or secondary voices. "
        "Reliably capture the user's voice even if spoken at a soft or moderate volume, "
        "if they pause briefly between words to recall text, or if they speak short phrases. "
        "Do NOT autocorrect, smooth out stutters, or fill in missing words from context. "
        "Output ONLY the exact spoken words of the primary speaker without any intros, notes, or explanations."
    )
    
    if contains_arabic(reference_hint):
        prompt += (
            " The recitation is in Arabic. Write the transcript in Arabic script only "
            "(no transliteration, no translation). Accurately transcribe soft Arabic recitation and short verses "
            "without dropping words as silence."
        )

    # Official Gemini candidate models pool (fastest & high-capacity)
    candidate_models = ["gemini-2.0-flash", "gemini-1.5-flash"]
    last_error = None

    for model in candidate_models:
        try:
            def _call_api():
                # Omit thinking_config to avoid 400 INVALID_ARGUMENT on flash models
                return genai_client.models.generate_content(
                    model=model,
                    contents=[
                        prompt,
                        types.Part.from_bytes(data=final_audio_bytes, mime_type=formatted_mime_type),
                    ],
                    config=types.GenerateContentConfig(
                        temperature=0.0
                    )
                )

            # 15s timeout allows proper audio upload and inference on mobile cellular connections
            response = await asyncio.wait_for(
                asyncio.to_thread(_call_api),
                timeout=15.0
            )

            if response and response.text:
                logger.info(f"Successfully transcribed audio using '{model}'")
                return response.text.strip()

        except asyncio.TimeoutError:
            last_error = f"Model '{model}' timed out after 15s"
            logger.warning(f"{last_error}. Trying next candidate model or fallback...")
            continue

        except APIError as e:
            last_error = f"API Error on '{model}': {e.code} - {e.message}"
            logger.warning(
                f"Gemini API returned code {e.code} on '{model}' ({e.message}). "
                "Immediately catching and routing directly to local Faster-Whisper fallback."
            )
            try:
                return await fallback_transcribe_with_whisper(audio_bytes, reference_hint)
            except Exception as whisper_err:
                logger.error(f"Local Whisper fallback failed after APIError: {whisper_err}")
                continue

        except Exception as e:
            err_str = str(e)
            last_error = f"Unexpected error on '{model}': {err_str}"
            logger.warning(
                f"Gemini transcription error on '{model}': {err_str}. "
                "Immediately routing to local Faster-Whisper fallback."
            )
            try:
                return await fallback_transcribe_with_whisper(audio_bytes, reference_hint)
            except Exception as whisper_err:
                logger.error(f"Local Whisper fallback failed after Exception: {whisper_err}")
                continue

    # ── Emergency Fallback: If all Gemini candidate calls fail, route directly to local Whisper ────
    logger.warning(f"All Gemini candidate models failed or timed out ({last_error}). Seamlessly falling back to local Whisper...")
    try:
        return await fallback_transcribe_with_whisper(audio_bytes, reference_hint)
    except Exception as whisper_err:
        logger.error(f"Local Whisper fallback failed: {whisper_err}")
        return ""

@app.post(
    "/verify-recitation/",
    summary="Batch Recitation Verification",
    description=(
        "Transcribes an uploaded audio file via Gemini Flash and evaluates it locally against the reference text. "
        "Supports 'strict', 'semantic', and 'smart' evaluation modes."
    ),
)
@limiter.limit("10/minute")
async def verify_recitation_endpoint(
    request: Request,
    reference_text: str = Form(...),
    mode: Literal["strict", "semantic", "smart"] = Form("strict"),
    file: UploadFile = File(...)
):
    client_ip = request.client.host
    check_and_update_rate_limit(client_ip)


    if not file.filename:
        raise HTTPException(status_code=400, detail="Invalid audio upload file.")

    try:
        audio_bytes = await file.read()
        mime_type = file.content_type or "audio/wav"

        # ── Step 1: Transcribe audio via Gemini (~1.0s - 1.5s) with seamless Whisper fallback ──────────────
        async with inference_semaphore:
            try:
                raw_transcription = await transcribe_audio_with_gemini(
                    audio_bytes=audio_bytes,
                    mime_type=mime_type,
                    reference_hint=reference_text
                )
            except Exception as e:
                logger.warning(f"Audio transcription call raised unhandled exception ({e}). Failing over to Whisper...")
                try:
                    raw_transcription = await fallback_transcribe_with_whisper(audio_bytes, reference_text)
                except Exception as w_err:
                    logger.error(f"Local Whisper failover failed: {w_err}")
                    raw_transcription = ""

        # ── Step 1.5: Apply Learned User Corrections & Speech Aliases ──────
        cleaned_transcription = normalize_transcript_with_aliases(raw_transcription)

        # ── Step 2: Compute local token-level diff (< 0.005s CPU) ────────────
        # Arabic keeps raw text so display words retain their diacritics (the engine normalizes internally)
        normalized_reference = reference_text if contains_arabic(reference_text) else normalize_text_advanced(reference_text, is_reference=True)
        eval_mode = mode if mode != "smart" else "semantic"
        session = EvaluationSession(normalized_reference, mode=eval_mode)
        
        healed_transcription = heal_split_compounds(session.ref_words, cleaned_transcription)
        evaluation_results = session.evaluate_full_transport(healed_transcription)

        # ── Step 3a: strict / semantic → return local token diff instantly ────
        if mode in ("strict", "semantic"):
            return {
                "mode_used": mode,
                "transcribed_text": cleaned_transcription,
                "analysis": evaluation_results,
                "is_smart": False,
            }

        # ── Step 3b: smart → LLM conceptual evaluation ──────────────────────
        evaluator = get_evaluator()
        try:
            smart_result = await evaluator.evaluate(
                reference_text=reference_text,
                transcript=cleaned_transcription,
                max_concepts=12,
            )
            return {
                "mode_used": "smart",
                "transcribed_text": cleaned_transcription,
                "analysis": evaluation_results,
                "is_smart": True,
                "overall_score": smart_result.overall_score,
                "grade_label": smart_result.grade_label,
                "feedback_summary": smart_result.feedback_summary,
                "concepts_evaluated": [
                    c.model_dump() for c in smart_result.concepts_evaluated
                ],
                "missing_concepts": smart_result.missing_concepts,
                "unexpected_insights": smart_result.unexpected_insights,
                "eval_latency_ms": smart_result.eval_latency_ms,
                "model_used": smart_result.model_used,
                "provider_used": smart_result.provider_used,
            }
        except Exception as exc:
            logger.warning(
                "Smart mode evaluator failed or unreachable (%s). Gracefully falling back to token diff evaluation.",
                exc,
            )
            return {
                "mode_used": "semantic",
                "transcribed_text": cleaned_transcription,
                "analysis": evaluation_results,
                "is_smart": False,
                "fallback_notice": f"Smart conceptual evaluator currently unreachable ({exc}). Showing token diff analysis.",
            }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Verification pipeline failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal Pipeline Error: {str(e)}")
    
# -------------------------------------------------------------------------
# STATEFUL SESSION CONTROLLER
# -------------------------------------------------------------------------
class RecitationSessionHandler:
    def __init__(self, reference_text: str, mode: str = "strict"):
        self.mode = mode
        self.language = "ar" if contains_arabic(reference_text) else "en"
        self.accumulated_live_text = ""
        self.hinted_indices: Set[int] = set()
        self.revealed_indices: Set[int] = set()
        
        normalized_ref = reference_text if contains_arabic(reference_text) else normalize_text_advanced(reference_text, is_reference=True)
        self.eval_session = EvaluationSession(normalized_ref, mode=self.mode)
        self.ref_tokens = self.eval_session.ref_tokens

    def get_initial_words_status(self) -> List[Dict[str, str]]:
        return [{"word": w, "status": "pending"} for w in self.eval_session.ref_display_words]

    def _calculate_evaluation_state(self, current_eval: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int, int]:
        # 1. Apply hinted/revealed overrides on reference positions
        for i, item in enumerate(current_eval):
            if item.get("status") == "inserted":
                continue
            if i in self.revealed_indices:
                item["status"] = "revealed"
            elif i in self.hinted_indices:
                item["status"] = "hinted"

        # 2. Convert trailing "omitted" items to "pending" for live streaming
        last_active_ref_idx = -1
        for idx, item in enumerate(current_eval):
            if item.get("status") == "inserted":
                continue
            if item.get("status") not in ["omitted", "pending"]:
                last_active_ref_idx = idx

        for idx in range(last_active_ref_idx + 1, len(current_eval)):
            if current_eval[idx].get("status") == "omitted":
                current_eval[idx]["status"] = "pending"

        # Pad remaining ref tokens if difflib returned fewer items
        ref_items_count = len([item for item in current_eval if item.get("status") != "inserted"])
        for idx in range(ref_items_count, len(self.ref_tokens)):
            current_eval.append({"word": self.ref_tokens[idx].text, "status": "pending"})

        # 3. Calculate score and mistake count
        mistakes_count = 0
        for item in current_eval:
            if item.get("status") in ["substituted", "omitted", "inserted"]:
                mistakes_count += 1

        deduction_from_mistakes = mistakes_count * 2
        deduction_from_hints = len(self.hinted_indices) * 1
        deduction_from_reveals = len(self.revealed_indices) * 3

        total_deduction = deduction_from_mistakes + deduction_from_hints + deduction_from_reveals
        session_score = max(0, 100 - total_deduction)

        return current_eval, session_score, (last_active_ref_idx + 1)

    async def handle_hint(self) -> Dict[str, Any]:
        current_normalized = normalize_text_advanced(self.accumulated_live_text)
        accumulated_tokens = normalize_and_tokenize(current_normalized)
        target_idx = len(accumulated_tokens)
        
        if target_idx < len(self.ref_tokens):
            self.hinted_indices.add(target_idx)
            target_token = self.ref_tokens[target_idx]
            next_word = self.eval_session.ref_display_words[target_idx]
            first_letter = next_word[0] if len(next_word) > 0 else ""
            
            temp_eval = self.eval_session.evaluate_full_transport(current_normalized)
            updated_status, session_score, _ = self._calculate_evaluation_state(temp_eval)
            audio_payload = await generate_tts_base64_async(
                f"\u062a\u0628\u062f\u0623 \u0628\u062d\u0631\u0641 {first_letter}" if self.language == "ar" else f"Starts with {first_letter}"
            )
            
            return {
                "status": "hint_provided",
                "message": (
                    f"\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629 \u062a\u0628\u062f\u0623 \u0628\u062d\u0631\u0641: {first_letter}"
                    if self.language == "ar"
                    else f"The next word starts with the letter: {first_letter.upper()}"
                ),
                "letter": first_letter,
                "audio": audio_payload,
                "words_status": updated_status,
                "session_score": session_score
            }
        else:
            return {
                "status": "hint_provided",
                "message": "End of reference text reached. No further hints available."
            }

    async def handle_reveal(self) -> Dict[str, Any]:
        current_normalized = normalize_text_advanced(self.accumulated_live_text)
        accumulated_tokens = normalize_and_tokenize(current_normalized)
        target_idx = len(accumulated_tokens)
        
        if target_idx < len(self.ref_tokens):
            self.revealed_indices.add(target_idx)
            target_token = self.ref_tokens[target_idx]
            next_word = self.eval_session.ref_display_words[target_idx]
            
            self.accumulated_live_text = f"{self.accumulated_live_text} {next_word}".strip()
            
            new_normalized = normalize_text_advanced(self.accumulated_live_text)
            temp_eval = self.eval_session.evaluate_full_transport(new_normalized)
            updated_status, session_score, _ = self._calculate_evaluation_state(temp_eval)
            audio_payload = await generate_tts_base64_async(next_word)
            
            return {
                "status": "reveal_provided",
                "message": f"\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629: {next_word}" if self.language == "ar" else f"The next word is: {next_word}",
                "word": next_word,
                "audio": audio_payload,
                "words_status": updated_status,
                "current_word_idx": target_idx + 1,
                "session_score": session_score
            }
        else:
            return {
                "status": "reveal_provided",
                "message": "End of reference text reached. No further words to reveal."
            }

    async def process_spoken_chunk(self, spoken_chunk: str) -> Optional[Dict[str, Any]]:
        clean_chunk = spoken_chunk.strip()
        if not clean_chunk:
            return None

        self.accumulated_live_text = f"{self.accumulated_live_text} {clean_chunk}".strip()
        normalized_stream = normalize_text_advanced(self.accumulated_live_text)
        
        current_evaluation = self.eval_session.evaluate_full_transport(normalized_stream)
        mapped_evaluation, session_score, current_word_idx = self._calculate_evaluation_state(current_evaluation)
        
        flag_alarm = any(item["status"] in ["substituted", "inserted", "omitted"] for item in mapped_evaluation)

        return {
            "status": "update",
            "live_text": self.accumulated_live_text,
            "words_status": mapped_evaluation,
            "current_word_idx": current_word_idx,
            "flag_alarm": flag_alarm,
            "cause": "Discrepancy detected" if flag_alarm else None,
            "session_score": session_score
        }


# -------------------------------------------------------------------------
# SECURITY & AUTH HOOKS
# -------------------------------------------------------------------------
async def verify_websocket_origin_and_auth(websocket: WebSocket, token: Optional[str] = None) -> bool:
    origin = websocket.headers.get("origin")
    
    # Check origin against allowed origins
    if origin:
        is_allowed = any(allowed in origin for allowed in ALLOWED_ORIGINS) or "*" in ALLOWED_ORIGINS
        if not is_allowed:
            logger.warning(f"WebSocket rejected: origin '{origin}' not in ALLOWED_ORIGINS")
            return False
            
    # For local live testing, allow None token
    return True




# ---------------------
# override:consider it correct
# -----------------------

ALIAS_FILE = "speech_aliases.json"
SPEECH_ALIASES: Dict[str, List[str]] = {}

def load_aliases():
    global SPEECH_ALIASES
    if os.path.exists(ALIAS_FILE):
        try:
            with open(ALIAS_FILE, "r", encoding="utf-8") as f:
                SPEECH_ALIASES = json.load(f)
        except Exception as e:
            logger.warning(f"Could not load alias file: {e}")

def save_aliases():
    try:
        with open(ALIAS_FILE, "w", encoding="utf-8") as f:
            json.dump(SPEECH_ALIASES, f, indent=2)
    except Exception as e:
        logger.error(f"Could not save speech aliases: {e}")

# Load existing overrides into memory on startup
load_aliases()

def normalize_transcript_with_aliases(raw_text: str) -> str:
    """Replaces known acoustic mishearings with their target representation."""
    if not raw_text:
        return ""
    # Explicitly replace all types of hyphens and dashes with a single whitespace
    cleaned = re.sub(r"[\u2014\u2013\-]+", " ", raw_text)
    if not SPEECH_ALIASES:
        return cleaned.strip()

    normalized = f" {cleaned.lower()} "

    for target, variations in SPEECH_ALIASES.items():
        for variant in variations:
            if not variant.strip():
                continue
            # Word-boundary replacement prevents partial word damage
            pattern = rf"(?<=\s){re.escape(variant.strip())}(?=\s)"
            normalized = re.sub(pattern, f" {target.strip()} ", normalized)

    return " ".join(normalized.split())

class OverrideRequest(BaseModel):
    target_word: str
    misheard_as: str
    context: str = ""

@app.post("/api/recitation/override")
async def register_word_override(payload: OverrideRequest):
    target = payload.target_word.strip().lower()
    spoken = payload.misheard_as.strip().lower()

    if target and spoken and target != spoken:
        if target not in SPEECH_ALIASES:
            SPEECH_ALIASES[target] = []
        if spoken not in SPEECH_ALIASES[target]:
            SPEECH_ALIASES[target].append(spoken)
            save_aliases()

    return {"status": "success", "learned": {target: SPEECH_ALIASES.get(target, [])}}


# -------------------------------------------------------------------------
# LIVE INTERACTIVE WEBSOCKET ROUTE
# -------------------------------------------------------------------------
@app.websocket("/live-recitation")
async def live_recitation_websocket(websocket: WebSocket, token: Optional[str] = Query(None)):
    client_ip = websocket.client.host
    print(f"\n[WS Incoming] Origin: {websocket.headers.get('origin')} | Token: {token}")

    # 1. التحقق من الأصل والمصادقة
    is_valid = await verify_websocket_origin_and_auth(websocket, token)
    print(f"[WS DEBUG] verify_websocket_origin_and_auth returned: {is_valid}")

    if not is_valid:
        print("[WS DEBUG] Handshake REJECTED by verify_websocket_origin_and_auth")
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # 2. فحص استهلاك الـ IP اليومي (Rate Limit) قبل قبول الاتصال
    try:
        check_and_update_rate_limit(client_ip)
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Daily beta limit reached")
        return

    # 3. قبول الاتصال لمرة واحدة فقط
    await websocket.accept()
    print("[WS DEBUG] Handshake ACCEPTED successfully\n")

    session_handler: Optional[RecitationSessionHandler] = None

    try:
        # ---------------------------------------------------------------------
        # الخطوة 1: استقبال رسالة التهيئة لمرة واحدة فقط (بدون Loop)
        # ---------------------------------------------------------------------
        init_message = await websocket.receive()
        raw_json = {}

        if "text" in init_message and init_message["text"]:
            raw_json = json.loads(init_message["text"])
        elif "bytes" in init_message and init_message["bytes"]:
            raw_json = json.loads(init_message["bytes"].decode("utf-8"))

        try:
            init_payload = InitSessionPayload.model_validate(raw_json)
        except ValidationError as ve:
            await websocket.send_json({
                "status": "error",
                "type": "validation_error",
                "detail": ve.errors()
            })
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        session_handler = RecitationSessionHandler(init_payload.reference_text, init_payload.mode)

        await websocket.send_json({
            "status": "welcome",
            "message": "Real-time context synchronization complete.",
            "words_status": session_handler.get_initial_words_status(),
            "session_score": 100
        })

        # ---------------------------------------------------------------------
        # الخطوة 2: حلقة البث المباشر المستمرة (مع فحص سقف الـ 90 ثانية)
        # ---------------------------------------------------------------------
        MAX_LIVE_SESSION_SECONDS = 90
        session_start_time = time.time()

        while True:
            # فحص انتهاء مدة الجلسة الحالية
            if time.time() - session_start_time > MAX_LIVE_SESSION_SECONDS:
                await websocket.send_json({
                    "status": "limit_reached",
                    "message": "Live session limit reached (90s). Save your attempt."
                })
                await websocket.close(code=status.WS_1000_NORMAL_CLOSURE)
                break

            message = await websocket.receive()

            # Case A: Binary Audio Frame
            if "bytes" in message and message["bytes"]:
                audio_bytes = message["bytes"]
                if len(audio_bytes) > MAX_AUDIO_BYTES_PER_CHUNK:
                    logger.warning("Rejected oversized audio binary chunk.")
                    await websocket.send_json({"status": "error", "message": "Audio chunk size exceeds server limit."})
                    continue

                try:
                    async with inference_semaphore:
                        spoken_chunk = await asyncio.to_thread(transcribe_audio_buffer_sync, audio_bytes, session_handler.language)
                    if spoken_chunk:
                        response = await session_handler.process_spoken_chunk(spoken_chunk)
                        if response:
                            await websocket.send_json(response)
                except Exception as e:
                    logger.error(f"Binary chunk transcription error: {e}")
                continue

            # Case B: Text / JSON Frame (Actions: Hint, Reveal, Terminate, Audio/Text Stream)
            if "text" in message and message["text"]:
                try:
                    raw_data = json.loads(message["text"])
                    action_payload = WSActionPayload.model_validate(raw_data)
                except (json.JSONDecodeError, ValidationError) as err:
                    logger.warning(f"Invalid WebSocket message payload: {err}")
                    await websocket.send_json({
                        "status": "validation_error",
                        "message": "Invalid JSON or schema validation failure."
                    })
                    continue

                action = action_payload.action

                if action == "request_hint":
                    res = await session_handler.handle_hint()
                    await websocket.send_json(res)
                    continue

                elif action == "request_reveal":
                    res = await session_handler.handle_reveal()
                    await websocket.send_json(res)
                    continue

                elif action == "terminate_session":
                    await websocket.send_json({"status": "terminated", "message": "Session closed safely."})
                    break

                spoken_chunk = ""
                if action == "stream_audio" and action_payload.audio:
                    try:
                        audio_bytes = base64.b64decode(action_payload.audio)
                        async with inference_semaphore:
                            spoken_chunk = await asyncio.to_thread(transcribe_audio_buffer_sync, audio_bytes, session_handler.language)
                    except Exception as e:
                        logger.error(f"Base64 transcription error: {e}")
                        continue
                elif action == "stream_text" or action_payload.text:
                    spoken_chunk = action_payload.text or ""

                if spoken_chunk:
                    response = await session_handler.process_spoken_chunk(spoken_chunk)
                    if response:
                        await websocket.send_json(response)

    except WebSocketDisconnect:
        logger.info("Real-time WS recitation session disconnected by client.")
    except Exception as e:
        logger.error(f"WebSocket runtime exception: {e}", exc_info=True)
        try:
            await websocket.send_json({"status": "error", "detail": str(e)})
        except Exception:
            pass


# -------------------------------------------------------------------------
# HTTP DOCUMENT REFERENCE TEXT EXTRACTION ENDPOINT ($0 LOCAL OCR / PDF / DOCX / TXT / MD)
# -------------------------------------------------------------------------
@app.post("/extract-reference-text/")
@limiter.limit("5/minute")
async def extract_reference_text_endpoint(
    request: Request,
    file: UploadFile = File(...)
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file uploaded.")

    fn_lower = file.filename.lower()
    content = await file.read()

    # Enforce file-type specific limits
    if fn_lower.endswith((".docx", ".txt", ".md")):
        if len(content) > MAX_DOC_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"Word/Text document exceeds the {MAX_DOC_BYTES // (1024 * 1024)}MB size limit."
            )
    else:
        if len(content) > MAX_PDF_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"File exceeds maximum size limit of {MAX_PDF_BYTES // (1024 * 1024)}MB."
            )

    try:
        extracted_text, pages_count = await asyncio.to_thread(
            extract_document_reference_text,
            content,
            file.filename,
            file.content_type
        )
        word_count = len(extracted_text.split())
        return {
            "status": "success",
            "filename": file.filename,
            "pages_processed": pages_count,
            "extracted_text": extracted_text,
            "word_count": word_count
        }
    except ValueError as ve:
        logger.warning(f"Validation error extracting text from {file.filename}: {ve}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Document text extraction failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="An error occurred while processing the document. Please try again.")


@app.post("/extract-multi-images/")
@limiter.limit("5/minute")
async def extract_multi_images_endpoint(
    request: Request,
    files: List[UploadFile] = File(...)
):
    """
    Extracts and merges text from up to 2 ordered images (e.g. Page 1, Page 2).
    Applies the unified 1,500-word soft cap and combined 20MB limit.
    """
    if not files:
        raise HTTPException(status_code=400, detail="No image files provided.")

    if len(files) > 2:
        raise HTTPException(status_code=400, detail="A maximum of 2 images can be uploaded simultaneously.")

    image_items = []
    total_size = 0

    for idx, f in enumerate(files):
        if not f.filename:
            continue
        content = await f.read()
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"Image #{idx + 1} ({f.filename}) exceeds the {MAX_IMAGE_BYTES // (1024 * 1024)}MB limit."
            )
        total_size += len(content)
        image_items.append((content, f.filename))

    if not image_items:
        raise HTTPException(status_code=400, detail="No valid images were received.")

    if total_size > MAX_COMBINED_IMAGES_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Combined image size ({total_size / (1024 * 1024):.1f}MB) exceeds {MAX_COMBINED_IMAGES_BYTES // (1024 * 1024)}MB limit."
        )

    try:
        extracted_text, pages_processed, word_count = await asyncio.to_thread(
            extract_multi_image_reference_text,
            image_items
        )
        filenames = [f.filename for f in files]
        return {
            "status": "success",
            "filenames": filenames,
            "filename": " + ".join(filenames),
            "pages_processed": pages_processed,
            "extracted_text": extracted_text,
            "word_count": word_count
        }
    except ValueError as ve:
        logger.warning(f"Validation error extracting multi-images: {ve}")
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Multi-image text extraction failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to extract text from images: {str(e)}")


# -------------------------------------------------------------------------
# SEMANTIC EVALUATION ENDPOINTS (Multi-Provider Cloud/Local Architecture)
# -------------------------------------------------------------------------

class SemanticEvalRequest(BaseModel):
    """Request body for the semantic recitation evaluation endpoint."""
    reference_text: str = Field(
        ...,
        min_length=10,
        description="The original reference passage the student should recite",
    )
    transcript: str = Field(
        ...,
        min_length=1,
        description="The student's oral recitation transcript (raw or normalized)",
    )
    max_concepts: int = Field(
        default=12,
        ge=1,
        le=20,
        description="Maximum number of concepts to extract from the reference text",
    )
    provider: Optional[str] = Field(
        default=None,
        description="Optional provider override ('gemini', 'ollama', 'mock')",
    )


@app.post(
    "/evaluate-semantic/",
    response_model=SemanticEvalResult,
    summary="Semantic Recitation Evaluation (Production-Grade Multi-Provider)",
    description=(
        "Grades a student's oral recitation transcript against reference concepts "
        "using a cloud LLM (Google Gemini 3.6 Flash by default) with local Ollama fallback support. "
        "Evaluates conceptual understanding, not verbatim matching. "
        "See GET /semantic-health/ for provider status."
    ),
    tags=["Semantic Evaluation"],
)
async def evaluate_semantic_endpoint(payload: SemanticEvalRequest):
    """
    POST /evaluate-semantic/

    Evaluates the student's recitation transcript against the reference text
    using Google Gemini 3.6 Flash (or configured provider).

    Returns a structured SemanticEvalResult with per-concept breakdown,
    calibrated overall score (0–100), grade label, and actionable feedback.
    """
    evaluator = get_evaluator(payload.provider)
    try:
        result = await evaluator.evaluate(
            reference_text=payload.reference_text,
            transcript=payload.transcript,
            max_concepts=payload.max_concepts,
        )
        return result
    except ValueError as exc:
        logger.error("Semantic evaluation configuration error: %s", exc)
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        logger.error("Semantic evaluation runtime error: %s", exc)
        detail = str(exc)
        if "Cannot connect" in detail or "not reachable" in detail.lower():
            raise HTTPException(
                status_code=503,
                detail=f"Evaluator provider '{evaluator.provider_name}' is unreachable: {detail}",
            )
        raise HTTPException(status_code=500, detail=detail)
    except Exception as exc:
        logger.error("Unexpected semantic evaluation error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Unexpected error during semantic evaluation: {str(exc)}",
        )


@app.get(
    "/semantic-health/",
    summary="Semantic Evaluator Health Check",
    description="Verifies the active evaluation provider (Google Gemini or Ollama) status and connectivity.",
    tags=["Semantic Evaluation"],
)
async def semantic_health_endpoint(provider: Optional[str] = Query(None)):
    """
    GET /semantic-health/

    Probes the active evaluator provider (or specified query parameter).
    Returns status 'ok' or 'error' with latency and model metadata.
    """
    evaluator = get_evaluator(provider)
    result = await evaluator.ping()
    status_code = 200 if result.get("status") == "ok" else 503
    from fastapi.responses import JSONResponse
    return JSONResponse(content=result, status_code=status_code)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app", 
        host=os.getenv("HOST", "127.0.0.1"), 
        port=int(os.getenv("PORT", 8000)), 
        reload=True,
        ws="wsproto"
    )





