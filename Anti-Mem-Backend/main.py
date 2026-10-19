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
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "base.en")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
MAX_AUDIO_BYTES_PER_CHUNK = 5 * 1024 * 1024  # 5MB Payload Limit
MAX_CONCURRENT_INFERENCES = int(os.getenv("MAX_CONCURRENT_INFERENCES", "4"))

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
        compression_ratio_threshold=2.4,  # Filters out hallucination loops
        no_speech_threshold=0.6,           # Drops segments where speech confidence is low
        beam_size=1,
        best_of=1,
        language=language,
        vad_filter=True,
        vad_parameters=dict(min_silence_duration_ms=1000, speech_pad_ms=100),
        condition_on_previous_text=False
    )
    return " ".join([segment.text for segment in segments])

logger = logging.getLogger(__name__)

# Initialize client (uses GEMINI_API_KEY environment variable)
genai_client = genai.Client()
async def transcribe_audio_with_gemini(
    audio_bytes: bytes, 
    mime_type: str = "audio/wav", 
    reference_hint: str = ""
) -> str:
    """
    Production-grade audio transcription using the Gemini 3.5 family.
    Includes automated retries with exponential backoff on 503 demand spikes,
    disables thinking overhead for pure verbatim transcription, and pools 3.5 models.
    """
    prompt = (
        "Transcribe the following audio recording verbatim. "
        "Do NOT autocorrect, smooth out stutters, or fill in missing words from context. "
        "Output ONLY the exact spoken words without notes or intros."
    )
    
    if contains_arabic(reference_hint):
        prompt += (
            " The speech is in Arabic. Write the transcript in Arabic script only "
            "(no transliteration, no translation)."
        )

    if not mime_type or mime_type == "application/octet-stream":
        mime_type = "audio/wav"

    # Gemini 3.5 models pool
    candidate_models = ["gemini-3.5-flash", "gemini-3.5-flash-lite"]
    last_error = None

    for model in candidate_models:
        # Retry up to 3 times per model on transient 503 spikes
        for attempt in range(1, 4):
            try:
                def _call_api():
                    return genai_client.models.generate_content(
                        model=model,
                        contents=[
                            prompt,
                            types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                        ],
                        config=types.GenerateContentConfig(
                            temperature=0.0,
                            # Disable thinking/reasoning to maximize transcription speed and minimize server compute load
                            thinking_config=types.ThinkingConfig(thinking_budget=0)
                        )
                    )

                response = await asyncio.wait_for(
                    asyncio.to_thread(_call_api),
                    timeout=12.0  # Allow enough time for audio transfer + inference
                )

                if response and response.text:
                    logger.info(f"Successfully transcribed audio using '{model}' on attempt {attempt}")
                    return response.text.strip()

            except asyncio.TimeoutError:
                last_error = f"Model '{model}' timed out after 12s on attempt {attempt}"
                logger.warning(last_error)
                if attempt < 3:
                    await asyncio.sleep(1.0 * attempt)
                    continue
                break

            except APIError as e:
                last_error = f"API Error on '{model}': {e.code} - {e.message}"
                # If Google returns 503 (high demand) or 429, back off and retry before failing over
                if e.code in [503, 429]:
                    logger.warning(f"Model '{model}' hit temporary load (code {e.code}) on attempt {attempt}. Retrying in {1.5 * attempt}s...")
                    if attempt < 3:
                        await asyncio.sleep(1.5 * attempt)
                        continue
                # If another API error occurs, exit retry loop and test next candidate model
                logger.warning(f"Model '{model}' failed permanently with code {e.code}: {e.message}")
                break

            except Exception as e:
                last_error = f"Unexpected error on '{model}': {str(e)}"
                logger.error(last_error)
                break

    # ── Emergency Fallback: Local Whisper Model (if running) ───────────────────
    if globals().get('whisper_model'):
        logger.warning("Gemini 3.5 endpoints temporarily busy. Failing over to local Whisper...")
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as temp_file:
                temp_file.write(audio_bytes)
                temp_path = temp_file.name

            try:
                def _run_whisper():
                    segments, _ = whisper_model.transcribe(
                        temp_path,
                        beam_size=1,
                        language="ar" if contains_arabic(reference_hint) else "en",
                        vad_filter=True,
                        initial_prompt=f"Reference keywords: {reference_hint[:200]}" if reference_hint else None
                    )
                    return " ".join([segment.text for segment in segments])

                local_transcript = await asyncio.to_thread(_run_whisper)
                logger.info("Local Whisper failover transcription succeeded.")
                return local_transcript.strip()
            finally:
                if os.path.exists(temp_path):
                    os.remove(temp_path)
        except Exception as whisper_err:
            logger.error(f"Local Whisper failover failed: {whisper_err}")

    raise HTTPException(
        status_code=503,
        detail=f"Transcription pipeline unavailable: {last_error}"
    )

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

        # ── Step 1: Transcribe audio via Gemini (~1.0s - 1.5s) ──────────────
        async with inference_semaphore:
            raw_transcription = await transcribe_audio_with_gemini(
                audio_bytes=audio_bytes,
                mime_type=mime_type,
                reference_hint=reference_text
            )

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
        except ValueError as exc:
            logger.error("Configuration error in semantic evaluator: %s", exc)
            raise HTTPException(status_code=500, detail=str(exc))
        except RuntimeError as exc:
            detail = str(exc)
            logger.error("Smart mode evaluation failed: %s", detail)
            if "Cannot connect" in detail:
                raise HTTPException(
                    status_code=503,
                    detail=(
                        f"Evaluator provider '{evaluator.provider_name}' is unreachable. "
                        "Please verify your API key or local service."
                    ),
                )
            raise HTTPException(status_code=500, detail=detail)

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
    if not raw_text or not SPEECH_ALIASES:
        return raw_text or ""

    normalized = f" {raw_text.lower()} "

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
# HTTP BATCH VERIFICATION ENDPOINT
# -------------------------------------------------------------------------
@app.post(
    "/verify-recitation/",
    summary="Batch Recitation Verification",
    description=(
        "Transcribes an uploaded audio file via Gemini 3.6 Flash and evaluates it against the reference text. "
        "Supports three evaluation modes: 'strict' (verbatim), 'semantic' (embedding cosine), "
        "and 'smart' (deep conceptual LLM evaluation via Qwen2.5-3B / Ollama)."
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
        # Read audio payload directly into memory (No temp file needed)
        audio_bytes = await file.read()
        mime_type = file.content_type or "audio/wav"

        # ── Step 1: Transcribe audio via Gemini 2.5 Flash ────────────────────
        async with inference_semaphore:
            raw_transcription = await transcribe_audio_with_gemini(
                audio_bytes=audio_bytes,
                mime_type=mime_type,
                reference_hint=reference_text,  # Primes model on technical vocabulary
            )

        # ── Step 1.5: Apply Learned User Corrections & Speech Aliases ──────
        cleaned_transcription = normalize_transcript_with_aliases(raw_transcription)

        # ── Step 2: Compute token-level diff ────────────────────────────────
        normalized_reference = reference_text if contains_arabic(reference_text) else normalize_text_advanced(reference_text, is_reference=True)
        eval_mode = mode if mode != "smart" else "semantic"  # fallback engine for smart mode diff
        session = EvaluationSession(normalized_reference, mode=eval_mode)
        
        healed_transcription = heal_split_compounds(session.ref_words, cleaned_transcription)
        evaluation_results = session.evaluate_full_transport(healed_transcription)

        # ── Step 3a: strict / semantic → return token diff ──────────────────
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
        except ValueError as exc:
            logger.error("Configuration error in semantic evaluator: %s", exc)
            raise HTTPException(status_code=500, detail=str(exc))
        except RuntimeError as exc:
            detail = str(exc)
            logger.error("Smart mode evaluation failed: %s", detail)
            if "Cannot connect" in detail:
                raise HTTPException(
                    status_code=503,
                    detail=(
                        f"Evaluator provider '{evaluator.provider_name}' is unreachable. "
                        "Please verify your API key or local service."
                    ),
                )
            raise HTTPException(status_code=500, detail=detail)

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

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Verification pipeline failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal Pipeline Error: {str(e)}")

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





