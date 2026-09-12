import io
import os
import re
import json
import base64
import logging
import tempfile
import asyncio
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


# Engine imports
from engine import (
    EvaluationSession,
    heal_split_compounds,
    normalize_and_tokenize,
    normalize_text_advanced,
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
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "base.en")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
MAX_AUDIO_BYTES_PER_CHUNK = 5 * 1024 * 1024  # 5MB Payload Limit
MAX_CONCURRENT_INFERENCES = int(os.getenv("MAX_CONCURRENT_INFERENCES", "4"))

# Global AI Model Holder & Concurrency Semaphore
whisper_model: Optional[WhisperModel] = None
inference_semaphore = asyncio.Semaphore(MAX_CONCURRENT_INFERENCES)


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
        tts = gTTS(text=text, lang='en')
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


def transcribe_audio_buffer_sync(audio_bytes: bytes) -> str:
    """Synchronous Whisper transcription executed in worker thread bounded by semaphore."""
    if not whisper_model:
        raise RuntimeError("Whisper model is not initialized.")
    
    audio_buffer = io.BytesIO(audio_bytes)
    segments, _ = whisper_model.transcribe(
        audio_buffer,
        beam_size=1,
        best_of=1,
        language="en",
        vad_filter=True,
        vad_parameters=dict(min_silence_duration_ms=300, speech_pad_ms=100),
        condition_on_previous_text=False
    )
    return " ".join([segment.text for segment in segments])


# -------------------------------------------------------------------------
# STATEFUL SESSION CONTROLLER
# -------------------------------------------------------------------------
class RecitationSessionHandler:
    def __init__(self, reference_text: str, mode: str = "strict"):
        self.mode = mode
        self.accumulated_live_text = ""
        self.hinted_indices: Set[int] = set()
        self.revealed_indices: Set[int] = set()
        
        normalized_ref = normalize_text_advanced(reference_text, is_reference=True)
        self.eval_session = EvaluationSession(normalized_ref, mode=self.mode)
        self.ref_tokens = self.eval_session.ref_tokens

    def get_initial_words_status(self) -> List[Dict[str, str]]:
        return [{"word": tok.text, "status": "pending"} for tok in self.ref_tokens]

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
            next_word = target_token.text
            first_letter = next_word[0] if len(next_word) > 0 else ""
            
            temp_eval = self.eval_session.evaluate_full_transport(current_normalized)
            updated_status, session_score, _ = self._calculate_evaluation_state(temp_eval)
            audio_payload = await generate_tts_base64_async(f"Starts with {first_letter}")
            
            return {
                "status": "hint_provided",
                "message": f"The next word starts with the letter: {first_letter.upper()}",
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
            next_word = target_token.text
            
            self.accumulated_live_text = f"{self.accumulated_live_text} {next_word}".strip()
            
            new_normalized = normalize_text_advanced(self.accumulated_live_text)
            temp_eval = self.eval_session.evaluate_full_transport(new_normalized)
            updated_status, session_score, _ = self._calculate_evaluation_state(temp_eval)
            audio_payload = await generate_tts_base64_async(next_word)
            
            return {
                "status": "reveal_provided",
                "message": f"The next word is: {next_word}",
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
async def verify_websocket_origin_and_auth(websocket: WebSocket, token: Optional[str] = Query(None)):
    """Verifies WS origin and optional authorization tokens."""
    origin = websocket.headers.get("origin", "")
    if origin and not any(allowed in origin for allowed in ALLOWED_ORIGINS):
        logger.warning(f"Unauthorized WebSocket origin rejection: {origin}")
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return False
    return True


# -------------------------------------------------------------------------
# LIVE INTERACTIVE WEBSOCKET ROUTE
# -------------------------------------------------------------------------
@app.websocket("/live-recitation")
async def live_recitation_websocket(websocket: WebSocket, token: Optional[str] = Query(None)):
    is_valid = await verify_websocket_origin_and_auth(websocket, token)
    if not is_valid:
        return

    await websocket.accept()
    session_handler: Optional[RecitationSessionHandler] = None

    try:
        # Step 1: Handshake & Initialization Frame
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

        # Step 2: Streaming Event Loop
        while True:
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
                        spoken_chunk = await asyncio.to_thread(transcribe_audio_buffer_sync, audio_bytes)
                    if spoken_chunk:
                        response = await session_handler.process_spoken_chunk(spoken_chunk)
                        if response:
                            await websocket.send_json(response)
                except Exception as e:
                    logger.error(f"Binary chunk transcription error: {e}")
                continue

            # Case B: Text / JSON Frame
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
                            spoken_chunk = await asyncio.to_thread(transcribe_audio_buffer_sync, audio_bytes)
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
        "Transcribes an uploaded audio file via Whisper and evaluates it against the reference text. "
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
    if not file.filename:
        raise HTTPException(status_code=400, detail="Invalid audio upload file.")

    suffix = os.path.splitext(file.filename)[1] or ".tmp"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
        temp_file_path = temp_file.name
        content = await file.read()
        temp_file.write(content)

    try:
        # ── Step 1: Transcribe audio via Whisper (all modes) ────────────────
        def _transcribe_file():
            if not whisper_model:
                raise RuntimeError("Whisper model uninitialized.")
            segments, _ = whisper_model.transcribe(
                temp_file_path,
                beam_size=2,
                language="en",
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=800, speech_pad_ms=300),
                no_repeat_ngram_size=2
            )
            return " ".join([segment.text for segment in segments])

        async with inference_semaphore:
            raw_transcription = await asyncio.to_thread(_transcribe_file)

        # ── Step 2: Always compute token-level diff (used by strict/semantic
        #            directly, and as a fallback diff for smart mode) ─────────
        normalized_reference = normalize_text_advanced(reference_text, is_reference=True)
        eval_mode = mode if mode != "smart" else "semantic"  # use semantic engine as diff baseline
        session = EvaluationSession(normalized_reference, mode=eval_mode)
        healed_transcription = heal_split_compounds(session.ref_words, raw_transcription)
        evaluation_results = session.evaluate_full_transport(healed_transcription)

        # ── Step 3a: strict / semantic → return classic token diff ──────────
        if mode in ("strict", "semantic"):
            return {
                "mode_used": mode,
                "transcribed_text": raw_transcription,
                "analysis": evaluation_results,
                "is_smart": False,
            }

        # ── Step 3b: smart → LLM conceptual evaluation ──────────────────────
        evaluator = get_evaluator()
        try:
            smart_result = await evaluator.evaluate(
                reference_text=reference_text,
                transcript=raw_transcription,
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
            "transcribed_text": raw_transcription,
            # Fallback token diff for optional diff rendering in the UI
            "analysis": evaluation_results,
            "is_smart": True,
            # LLM evaluation fields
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
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)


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
        "using a cloud LLM (Google Gemini 2.5 Flash by default) with local Ollama fallback support. "
        "Evaluates conceptual understanding, not verbatim matching. "
        "See GET /semantic-health/ for provider status."
    ),
    tags=["Semantic Evaluation"],
)
async def evaluate_semantic_endpoint(payload: SemanticEvalRequest):
    """
    POST /evaluate-semantic/

    Evaluates the student's recitation transcript against the reference text
    using Google Gemini 2.5 Flash (or configured provider).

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





