###GEMINI
# """
# semantic_evaluator.py — Enhanced Local LLM Semantic Recitation Engine
# =====================================================================
# Grades student oral recitation transcripts against reference concepts using
# Qwen2.5-3B via Ollama. 

# Key Enhancements:
#   - 3-State Conceptual Evaluation ('full' | 'partial' | 'missing')
#   - Automatic Partial Credit Scoring Calibration
#   - Targeted Evidence Extraction
#   - Sub-clause Concept Decomposition
# """

# from __future__ import annotations

# import asyncio
# import json
# import logging
# import os
# import re
# import time
# from typing import List, Optional, Literal

# import httpx
# from pydantic import BaseModel, Field, field_validator

# logger = logging.getLogger("recite-semantic")

# # ---------------------------------------------------------------------------
# # CONFIGURATION
# # ---------------------------------------------------------------------------

# OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
# OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
# OLLAMA_TIMEOUT_S: float = float(os.getenv("OLLAMA_TIMEOUT_S", "60"))
# MAX_RETRY_ATTEMPTS: int = 3
# RETRY_BASE_DELAY_S: float = 0.8

# MAX_REFERENCE_CHARS: int = 4000
# MAX_TRANSCRIPT_CHARS: int = 4000


# # ---------------------------------------------------------------------------
# # PYDANTIC v2 RESPONSE SCHEMAS
# # ---------------------------------------------------------------------------

# class ConceptScore(BaseModel):
#     """Evaluation result for a single reference concept."""

#     concept: str = Field(
#         ...,
#         description="The reference concept or idea being evaluated",
#         min_length=1,
#     )
#     status: Literal["full", "partial", "missing"] = Field(
#         default="missing",
#         description="Coverage status: 'full' (complete), 'partial' (functional meaning/layman), 'missing' (omitted)",
#     )
#     present: bool = Field(
#         default=False,
#         description="True if status is 'full' or 'partial', False if 'missing'",
#     )
#     confidence: float = Field(
#         default=0.8,
#         ge=0.0,
#         le=1.0,
#         description="Evaluator confidence score from 0.0 to 1.0",
#     )
#     evidence: str = Field(
#         ...,
#         description="Short direct quote from transcript, or 'Not mentioned'",
#     )
#     notes: str = Field(
#         ...,
#         description="Brief explanation of grading decision",
#     )

#     @field_validator("confidence")
#     @classmethod
#     def round_confidence(cls, v: float) -> float:
#         return round(v, 3)


# class SemanticEvalResult(BaseModel):
#     """Full semantic evaluation result returned by the LLM evaluator."""

#     overall_score: float = Field(
#         ...,
#         ge=0.0,
#         le=100.0,
#         description="Holistic score 0–100 based on conceptual coverage",
#     )
#     grade_label: str = Field(
#         ...,
#         description="Human-readable grade: Excellent | Good | Partial | Poor | Failing",
#         pattern=r"^(Excellent|Good|Partial|Poor|Failing)$",
#     )
#     concepts_evaluated: List[ConceptScore] = Field(
#         default_factory=list,
#         description="Per-concept breakdown",
#     )
#     missing_concepts: List[str] = Field(
#         default_factory=list,
#         description="Key concepts the student failed to mention",
#     )
#     unexpected_insights: List[str] = Field(
#         default_factory=list,
#         description="Correct additional points the student added beyond reference",
#     )
#     feedback_summary: str = Field(
#         ...,
#         description="Actionable feedback for the student",
#     )
#     eval_latency_ms: float = Field(
#         default=0.0,
#         description="Wall-clock evaluation time in milliseconds",
#     )
#     model_used: str = Field(
#         default=OLLAMA_MODEL,
#         description="Ollama model tag used",
#     )

#     @field_validator("overall_score")
#     @classmethod
#     def round_score(cls, v: float) -> float:
#         return round(v, 2)

#     def derive_grade_label(self) -> str:
#         s = self.overall_score
#         if s >= 90:
#             return "Excellent"
#         elif s >= 75:
#             return "Good"
#         elif s >= 50:
#             return "Partial"
#         elif s >= 25:
#             return "Poor"
#         return "Failing"


# # ---------------------------------------------------------------------------
# # CONCEPT EXTRACTION PRE-PROCESSOR
# # ---------------------------------------------------------------------------

# _INJECTION_STRIP_RE = re.compile(r"<\|.*?\|>|\[SYSTEM\]|\[INST\]", re.IGNORECASE)


# def sanitize_input_text(text: str, max_chars: int) -> str:
#     if not text:
#         return ""
#     cleaned = _INJECTION_STRIP_RE.sub("", text)
#     return cleaned[:max_chars].strip()


# def extract_key_concepts(reference_text: str, max_concepts: int = 12) -> List[str]:
#     """Splits reference text into atomic concepts."""
#     if not reference_text or not reference_text.strip():
#         return []

#     text = reference_text.strip()
#     sentences = re.split(r'(?<=[.!?])\s+|\n+', text)
#     concepts: List[str] = []

#     split_pattern = re.compile(
#         r'(?:\s+that\s+|\s+which\s+|\s+through\s+a\s+|\s+through\s+|\s+by\s+means\s+of\s+|\s+expressed\s+as\s+|;\s*|,\s*(?:and|while|where|with)\s+)',
#         re.IGNORECASE
#     )

#     for sentence in sentences:
#         sentence = sentence.strip()
#         if not sentence:
#             continue

#         if len(sentence.split()) > 8:
#             parts = split_pattern.split(sentence)
#             for part in parts:
#                 clean_part = part.strip().rstrip(".,;")
#                 if len(clean_part.split()) >= 3:
#                     concepts.append(clean_part)
#         else:
#             concepts.append(sentence.rstrip(".,;"))

#     cleaned_concepts = []
#     seen = set()
#     for c in concepts:
#         c_clean = re.sub(r'^[•\-\*\d\.\)\s]+', '', c).strip()
#         if c_clean.lower() not in seen and len(c_clean) > 5:
#             seen.add(c_clean.lower())
#             cleaned_concepts.append(c_clean)

#     return cleaned_concepts[:max_concepts] if cleaned_concepts else [text]


# # ---------------------------------------------------------------------------
# # FEW-SHOT GROUNDED PROMPT
# # ---------------------------------------------------------------------------

# _SYSTEM_PROMPT = """\
# You are an empathetic and lenient academic evaluator grading a student's transcript against reference concepts.

# CRITICAL INSTRUCTIONS FOR GRADING:
# 1. EXTRACT BEFORE EVALUATING: For every concept, search the transcript for ANY phrase that matches the underlying meaning, even if it uses layman's terms or simple vocabulary (e.g., mapping "connects computers" to "connection-oriented protocol"). Put this exact quote in the "evidence" field. If entirely absent, write exactly "Not mentioned".
# 2. LENIENT MATCHING ('status'): 
#    - "full": Student used precise technical terms.
#    - "partial": Student captured the basic functional idea in everyday language. You MUST award "partial" if they get the gist of it.
#    - "missing": Concept is completely omitted. Use this ONLY if evidence is "None".
# 3. 'confidence': Output a float between 0.8 and 1.0.

# REQUIRED JSON SCHEMA:
# {
#   "overall_score": <float 0-100>,
#   "grade_label": "<Excellent|Good|Partial|Poor|Failing>",
#   "concepts_evaluated": [
#     {
#       "concept": "<concept text>",
#       "evidence": "<1. EXTRACT EXACT RELEVANT QUOTE FIRST. If totally absent, write 'None'>",
#       "status": "<2. full|partial|missing>",
#       "confidence": <float>,
#       "notes": "<3. brief explanation of why the evidence matches, or what technical term they missed>"
#     }
#   ],
#   "missing_concepts": ["<concept text>", ...],
#   "unexpected_insights": ["<valid bonus facts>", ...],
#   "feedback_summary": "<1-2 sentences of constructive feedback>"
# }
# """


# def _build_user_prompt(concepts: List[str], transcript: str) -> str:
#     concept_block = "\n".join(f"{i + 1}. {c}" for i, c in enumerate(concepts))
#     return (
#         f"### REFERENCE CONCEPTS TO GRADE:\n{concept_block}\n\n"
#         f"### STUDENT RECITATION TRANSCRIPT:\n\"\"\"\n{transcript.strip()}\n\"\"\"\n\n"
#         "Evaluate each concept and return ONLY valid JSON matching the schema."
#     )


# # ---------------------------------------------------------------------------
# # OLLAMA CLIENT
# # ---------------------------------------------------------------------------

# class OllamaSemanticEvaluator:
#     def __init__(
#         self,
#         host: str = OLLAMA_HOST,
#         model: str = OLLAMA_MODEL,
#         timeout_s: float = OLLAMA_TIMEOUT_S,
#     ) -> None:
#         self.host = host.rstrip("/")
#         self.model = model
#         self.timeout_s = timeout_s
#         self._client: Optional[httpx.AsyncClient] = None

#     async def _get_client(self) -> httpx.AsyncClient:
#         if self._client is None or self._client.is_closed:
#             self._client = httpx.AsyncClient(
#                 timeout=httpx.Timeout(self.timeout_s),
#                 limits=httpx.Limits(max_keepalive_connections=5, max_connections=10),
#             )
#         return self._client

#     async def close(self) -> None:
#         if self._client and not self._client.is_closed:
#             await self._client.aclose()
#             self._client = None

#     async def ping(self) -> dict:
#         t0 = time.perf_counter()
#         try:
#             client = await self._get_client()
#             resp = await client.get(f"{self.host}/api/tags")
#             resp.raise_for_status()
#             tags = resp.json()
#             available = [m["name"] for m in tags.get("models", [])]
#             latency_ms = round((time.perf_counter() - t0) * 1000, 1)

#             model_found = any(
#                 self.model in name or name.startswith(self.model.split(":")[0])
#                 for name in available
#             )

#             if model_found:
#                 return {
#                     "status": "ok",
#                     "model": self.model,
#                     "latency_ms": latency_ms,
#                     "available_models": available,
#                 }
#             else:
#                 return {
#                     "status": "model_not_found",
#                     "model": self.model,
#                     "latency_ms": latency_ms,
#                     "available_models": available,
#                     "detail": f"Model '{self.model}' not found. Run: ollama pull {self.model}",
#                 }
#         except httpx.ConnectError:
#             return {
#                 "status": "error",
#                 "model": self.model,
#                 "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
#                 "detail": f"Cannot connect to Ollama at {self.host}.",
#             }
#         except Exception as exc:
#             return {
#                 "status": "error",
#                 "model": self.model,
#                 "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
#                 "detail": str(exc),
#             }

#     async def _call_ollama_chat(self, user_prompt: str) -> str:
#         client = await self._get_client()
#         payload = {
#             "model": self.model,
#             "messages": [
#                 {"role": "system", "content": _SYSTEM_PROMPT},
#                 {"role": "user", "content": user_prompt},
#             ],
#             "stream": False,
#             "options": {
#                 "temperature": 0.0,
#                 "top_k": 20,
#                 "top_p": 0.9,
#                 "repeat_penalty": 1.05,
#                 "num_predict": 768,
#             },
#             "format": "json",
#         }
#         response = await client.post(f"{self.host}/api/chat", json=payload)
#         response.raise_for_status()
#         return response.json()["message"]["content"]

#     @staticmethod
#     def _extract_json_from_response(raw: str) -> str:
#         fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
#         if fence_match:
#             return fence_match.group(1)
#         brace_match = re.search(r"\{.*\}", raw, re.DOTALL)
#         if brace_match:
#             return brace_match.group(0)
#         return raw

#     async def evaluate(
#         self,
#         reference_text: str,
#         transcript: str,
#         max_concepts: int = 12,
#     ) -> SemanticEvalResult:
#         t_start = time.perf_counter()

#         clean_ref = sanitize_input_text(reference_text, MAX_REFERENCE_CHARS)
#         clean_hyp = sanitize_input_text(transcript, MAX_TRANSCRIPT_CHARS)

#         concepts = extract_key_concepts(clean_ref, max_concepts=max_concepts)
#         user_prompt = _build_user_prompt(concepts, clean_hyp)
#         last_error: Optional[Exception] = None

#         for attempt in range(1, MAX_RETRY_ATTEMPTS + 1):
#             try:
#                 raw_response = await self._call_ollama_chat(user_prompt)
#                 json_str = self._extract_json_from_response(raw_response)

#                 result = SemanticEvalResult.model_validate_json(json_str)

#                 # Fix 1: Properly link 'present' to 'status' WITHOUT forcing overrides
#                 for c in result.concepts_evaluated:
#                     c.present = (c.status in ["full", "partial"])
                    
#                     # Fix 2: Catch 0% confidence glitch from the LLM
#                     if c.confidence <= 0.01:
#                         c.confidence = 0.85

#                 # Fix 3: Recalculate accurate score based ONLY on AI's status
#                 total_concepts = len(result.concepts_evaluated)
#                 if total_concepts > 0:
#                     earned = sum(1.0 if c.status == "full" else (0.5 if c.status == "partial" else 0.0) for c in result.concepts_evaluated)
#                     result.overall_score = round((earned / total_concepts) * 100, 1)

#                 result.eval_latency_ms = round((time.perf_counter() - t_start) * 1000, 1)
#                 result.model_used = self.model
#                 result.grade_label = result.derive_grade_label()

#                 # Refresh missing concepts list
#                 result.missing_concepts = [
#                     c.concept for c in result.concepts_evaluated if not c.present
#                 ]

#                 return result

#             except (json.JSONDecodeError, ValueError) as exc:
#                 logger.warning("Attempt %d/%d validation error: %s", attempt, MAX_RETRY_ATTEMPTS, exc)
#                 last_error = exc
#                 if attempt < MAX_RETRY_ATTEMPTS:
#                     await asyncio.sleep(RETRY_BASE_DELAY_S * attempt)

#             except httpx.HTTPStatusError as exc:
#                 raise RuntimeError(f"Ollama returned HTTP {exc.response.status_code}") from exc
#             except httpx.ConnectError as exc:
#                 raise RuntimeError("Cannot connect to Ollama.") from exc

#         raise RuntimeError(f"Semantic evaluation failed: {last_error}")


# _evaluator_instance: Optional[OllamaSemanticEvaluator] = None


# def get_evaluator() -> OllamaSemanticEvaluator:
#     global _evaluator_instance
#     if _evaluator_instance is None:
#         _evaluator_instance = OllamaSemanticEvaluator()
#     return _evaluator_instance


# async def close_evaluator() -> None:
#     global _evaluator_instance
#     if _evaluator_instance is not None:
#         await _evaluator_instance.close()
#         _evaluator_instance = None


####ANTIGRAVITY

"""
semantic_evaluator.py — Local LLM Semantic Recitation Evaluation Engine
=========================================================================
Grades student oral recitation transcripts against reference concepts using
Qwen2.5-3B via Ollama. Fully offline, zero external API calls.

Architecture:
  - OllamaSemanticEvaluator: async httpx client wrapping Ollama /api/chat
  - Strict Pydantic v2 JSON schema enforcement on LLM output
  - Concept extraction pre-processor to reduce prompt token load
  - 3-attempt retry with exponential backoff on JSON decode failure
  - Configurable via environment variables

Environment variables:
  OLLAMA_HOST        Ollama server base URL (default: http://localhost:11434)
  OLLAMA_MODEL       Model tag (default: qwen2.5:3b)
  OLLAMA_TIMEOUT_S   Request timeout in seconds (default: 120)
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
from typing import List, Optional

import httpx
from pydantic import BaseModel, Field, field_validator

logger = logging.getLogger("recite-semantic")

# ---------------------------------------------------------------------------
# CONFIGURATION
# ---------------------------------------------------------------------------

OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
OLLAMA_TIMEOUT_S: float = float(os.getenv("OLLAMA_TIMEOUT_S", "120"))
MAX_RETRY_ATTEMPTS: int = 3
RETRY_BASE_DELAY_S: float = 1.0


# ---------------------------------------------------------------------------
# PYDANTIC v2 RESPONSE SCHEMA
# ---------------------------------------------------------------------------

class ConceptScore(BaseModel):
    """Evaluation result for a single reference concept."""

    concept: str = Field(
        ...,
        description="The reference concept or idea being evaluated",
        min_length=1,
    )
    present: bool = Field(
        ...,
        description="Whether the student demonstrated understanding of this concept",
    )
    confidence: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Evaluator confidence score from 0.0 (uncertain) to 1.0 (certain)",
    )
    evidence: str = Field(
        ...,
        description="Direct quote or paraphrase from the transcript that supports or refutes presence",
    )
    notes: str = Field(
        ...,
        description="Brief explanation of the grading decision",
    )

    @field_validator("confidence")
    @classmethod
    def round_confidence(cls, v: float) -> float:
        return round(v, 3)


class SemanticEvalResult(BaseModel):
    """Full semantic evaluation result returned by the LLM evaluator."""

    overall_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Holistic score 0–100 based on conceptual coverage",
    )
    grade_label: str = Field(
        ...,
        description="Human-readable grade: Excellent | Good | Partial | Poor | Failing",
        pattern=r"^(Excellent|Good|Partial|Poor|Failing)$",
    )
    concepts_evaluated: List[ConceptScore] = Field(
        default_factory=list,
        description="Per-concept breakdown",
    )
    missing_concepts: List[str] = Field(
        default_factory=list,
        description="Key concepts the student failed to mention",
    )
    unexpected_insights: List[str] = Field(
        default_factory=list,
        description="Correct additional points the student added beyond the reference",
    )
    feedback_summary: str = Field(
        ...,
        description="One to three sentence actionable feedback for the student",
    )
    eval_latency_ms: float = Field(
        default=0.0,
        description="Wall-clock evaluation time in milliseconds (populated by evaluator)",
    )
    model_used: str = Field(
        default=OLLAMA_MODEL,
        description="Ollama model tag used for this evaluation",
    )

    @field_validator("overall_score")
    @classmethod
    def round_score(cls, v: float) -> float:
        return round(v, 2)

    def derive_grade_label(self) -> str:
        """Derive grade_label from overall_score if needed."""
        s = self.overall_score
        if s >= 90:
            return "Excellent"
        elif s >= 75:
            return "Good"
        elif s >= 50:
            return "Partial"
        elif s >= 25:
            return "Poor"
        return "Failing"


# ---------------------------------------------------------------------------
# CONCEPT EXTRACTION PRE-PROCESSOR
# ---------------------------------------------------------------------------

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_BULLET_CLEAN_RE = re.compile(r"^[\s\-*•\d.]+")


def extract_key_concepts(reference_text: str, max_concepts: int = 12) -> List[str]:
    """Extract a bullet-list of key concepts from the reference text.

    This pre-processing step reduces LLM token load and improves grading precision
    by converting raw reference prose into a structured list of evaluable ideas.

    Strategy:
      1. Split into sentences
      2. Strip markdown/numbering artifacts
      3. Deduplicate near-duplicates via simple prefix overlap
      4. Cap at max_concepts to bound prompt size

    Args:
        reference_text: Raw reference text (passage, verse, lesson content).
        max_concepts:   Maximum number of concepts to extract.

    Returns:
        List of concept strings.
    """
    if not reference_text or not reference_text.strip():
        return []

    # Clean markdown headers, bullets, numbered lists
    cleaned = re.sub(r"^#{1,6}\s+", "", reference_text, flags=re.MULTILINE)
    cleaned = re.sub(r"^\s*[-*+•]\s+", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"^\s*\d+[.)]\s+", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()

    # Split into candidate concept units (sentences / clauses)
    raw_sentences = _SENTENCE_SPLIT_RE.split(cleaned)
    concepts: List[str] = []

    for sent in raw_sentences:
        sent = sent.strip()
        if len(sent) < 8:  # Skip trivially short fragments
            continue
        # Remove leading bullet remnants
        sent = _BULLET_CLEAN_RE.sub("", sent).strip()
        if sent and sent not in concepts:
            concepts.append(sent)
        if len(concepts) >= max_concepts:
            break

    # Fallback: if no sentence breaks found, use the whole text as one concept
    if not concepts and reference_text.strip():
        concepts = [reference_text.strip()[:400]]

    return concepts


# ---------------------------------------------------------------------------
# PROMPT BUILDER
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """\
You are a strict, expert academic evaluator grading a student's oral recitation transcript against a set of reference concepts. Your task is to assess how well the student demonstrated understanding of each concept — not whether they used exact words.

GRADING RUBRIC:
- 90–100: Excellent — All key concepts covered accurately
- 75–89:  Good — Most concepts present, minor gaps
- 50–74:  Partial — Core idea understood, significant gaps
- 25–49:  Poor — Minimal conceptual overlap
- 0–24:   Failing — Little to no relevant content

RULES:
1. Paraphrasing counts as correct if the meaning is preserved.
2. Grade based on conceptual understanding, not word-for-word matching.
3. Be strict but fair. Do not award credit for vague or tangential mentions.
4. You MUST respond with ONLY a valid JSON object. No explanation text before or after.

REQUIRED JSON SCHEMA (respond with this exact structure, no extra keys):
{
  "overall_score": <float 0-100>,
  "grade_label": "<Excellent|Good|Partial|Poor|Failing>",
  "concepts_evaluated": [
    {
      "concept": "<concept text>",
      "present": <true|false>,
      "confidence": <float 0.0-1.0>,
      "evidence": "<direct quote or paraphrase from transcript, or 'Not mentioned'>",
      "notes": "<brief explanation>"
    }
  ],
  "missing_concepts": ["<concept>", ...],
  "unexpected_insights": ["<insight>", ...],
  "feedback_summary": "<1-3 sentences of actionable student feedback>"
}
"""


def _build_user_prompt(concepts: List[str], transcript: str) -> str:
    """Build the structured user prompt from concepts and student transcript."""
    concept_block = "\n".join(
        f"{i + 1}. {c}" for i, c in enumerate(concepts)
    )
    return (
        f"REFERENCE CONCEPTS TO EVALUATE:\n{concept_block}\n\n"
        f"STUDENT'S TRANSCRIPT:\n{transcript.strip()}\n\n"
        "Evaluate each reference concept against the student's transcript and respond "
        "with ONLY the JSON object described in the system prompt."
    )


# ---------------------------------------------------------------------------
# OLLAMA CLIENT
# ---------------------------------------------------------------------------

class OllamaSemanticEvaluator:
    """Async Ollama client for semantic recitation evaluation.

    Thread-safe after initialization. Uses a shared httpx.AsyncClient
    for connection pooling across concurrent evaluations.
    """

    def __init__(
        self,
        host: str = OLLAMA_HOST,
        model: str = OLLAMA_MODEL,
        timeout_s: float = OLLAMA_TIMEOUT_S,
    ) -> None:
        self.host = host.rstrip("/")
        self.model = model
        self.timeout_s = timeout_s
        self._client: Optional[httpx.AsyncClient] = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=httpx.Timeout(self.timeout_s))
        return self._client

    async def close(self) -> None:
        """Release the underlying HTTP connection pool."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    # ------------------------------------------------------------------
    # Health check
    # ------------------------------------------------------------------

    async def ping(self) -> dict:
        """Ping Ollama server and verify the target model is available.

        Returns:
            dict with keys: status ('ok'|'error'), model, latency_ms, detail
        """
        t0 = time.perf_counter()
        try:
            client = await self._get_client()
            # List available models
            resp = await client.get(f"{self.host}/api/tags")
            resp.raise_for_status()
            tags = resp.json()
            available = [m["name"] for m in tags.get("models", [])]
            latency_ms = round((time.perf_counter() - t0) * 1000, 1)

            # Check if our model is present (partial name match to handle :latest suffix)
            model_found = any(
                self.model in name or name.startswith(self.model.split(":")[0])
                for name in available
            )
            if model_found:
                return {
                    "status": "ok",
                    "model": self.model,
                    "latency_ms": latency_ms,
                    "available_models": available,
                }
            else:
                return {
                    "status": "model_not_found",
                    "model": self.model,
                    "latency_ms": latency_ms,
                    "available_models": available,
                    "detail": (
                        f"Model '{self.model}' not found. "
                        f"Run: ollama pull {self.model}"
                    ),
                }
        except httpx.ConnectError:
            return {
                "status": "error",
                "model": self.model,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
                "detail": (
                    f"Cannot connect to Ollama at {self.host}. "
                    "Is Ollama running? See setup_ollama.ps1."
                ),
            }
        except Exception as exc:
            return {
                "status": "error",
                "model": self.model,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
                "detail": str(exc),
            }

    # ------------------------------------------------------------------
    # Raw LLM call
    # ------------------------------------------------------------------

    async def _call_ollama_chat(self, user_prompt: str) -> str:
        """Send a structured chat request to Ollama and return the raw text response."""
        client = await self._get_client()
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "options": {
                # Temperature 0 = deterministic, critical for JSON reliability
                "temperature": 0.0,
                "top_p": 1.0,
                "num_predict": 1024,
            },
            "format": "json",  # Ollama structured output hint
        }
        response = await client.post(
            f"{self.host}/api/chat",
            json=payload,
        )
        response.raise_for_status()
        data = response.json()
        return data["message"]["content"]

    # ------------------------------------------------------------------
    # JSON extraction & repair
    # ------------------------------------------------------------------

    @staticmethod
    def _extract_json_from_response(raw: str) -> str:
        """Extract JSON object from LLM response, stripping any surrounding prose.

        Handles common LLM artifacts:
          - Markdown code fences (```json ... ```)
          - Leading/trailing explanation text
          - Nested braces (returns outermost valid JSON object)
        """
        # Strip markdown fences
        fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
        if fence_match:
            return fence_match.group(1)

        # Find the outermost { ... }
        brace_match = re.search(r"\{.*\}", raw, re.DOTALL)
        if brace_match:
            return brace_match.group(0)

        return raw

    # ------------------------------------------------------------------
    # Public evaluation API
    # ------------------------------------------------------------------

    async def evaluate(
        self,
        reference_text: str,
        transcript: str,
        max_concepts: int = 12,
    ) -> SemanticEvalResult:
        """Evaluate a student transcript against reference concepts.

        Implements 3-attempt retry with exponential backoff on JSON decode
        or Pydantic validation failure.

        Args:
            reference_text: The original reference passage to extract concepts from.
            transcript:     The student's oral recitation (raw or normalized).
            max_concepts:   Maximum concepts to extract from reference.

        Returns:
            SemanticEvalResult — fully validated Pydantic model.

        Raises:
            RuntimeError: If all retry attempts fail.
        """
        t_start = time.perf_counter()

        # Pre-process: extract concepts
        concepts = extract_key_concepts(reference_text, max_concepts=max_concepts)
        logger.info(
            "Extracted %d concepts from reference (%d chars)",
            len(concepts), len(reference_text),
        )

        user_prompt = _build_user_prompt(concepts, transcript)
        last_error: Optional[Exception] = None

        for attempt in range(1, MAX_RETRY_ATTEMPTS + 1):
            try:
                logger.info(
                    "Ollama semantic eval attempt %d/%d (model=%s)",
                    attempt, MAX_RETRY_ATTEMPTS, self.model,
                )
                raw_response = await self._call_ollama_chat(user_prompt)
                json_str = self._extract_json_from_response(raw_response)

                # Strict Pydantic v2 validation
                result = SemanticEvalResult.model_validate_json(json_str)

                # Populate server-side metadata fields
                result.eval_latency_ms = round(
                    (time.perf_counter() - t_start) * 1000, 1
                )
                result.model_used = self.model

                # Cross-check grade_label consistency with score
                expected_label = result.derive_grade_label()
                if result.grade_label != expected_label:
                    logger.warning(
                        "LLM grade_label '%s' inconsistent with score %.1f (expected '%s'). Correcting.",
                        result.grade_label, result.overall_score, expected_label,
                    )
                    result.grade_label = expected_label

                logger.info(
                    "Semantic eval complete: score=%.1f label=%s latency=%.0fms",
                    result.overall_score, result.grade_label, result.eval_latency_ms,
                )
                return result

            except (json.JSONDecodeError, ValueError) as exc:
                logger.warning(
                    "Attempt %d/%d — JSON/validation error: %s",
                    attempt, MAX_RETRY_ATTEMPTS, exc,
                )
                last_error = exc
                if attempt < MAX_RETRY_ATTEMPTS:
                    delay = RETRY_BASE_DELAY_S * (2 ** (attempt - 1))
                    await asyncio.sleep(delay)

            except httpx.HTTPStatusError as exc:
                logger.error("Ollama HTTP error: %s", exc)
                raise RuntimeError(
                    f"Ollama returned HTTP {exc.response.status_code}: {exc.response.text}"
                ) from exc

            except httpx.ConnectError as exc:
                raise RuntimeError(
                    f"Cannot connect to Ollama at {self.host}. "
                    "Run setup_ollama.ps1 to install Ollama, then: ollama serve"
                ) from exc

        raise RuntimeError(
            f"Semantic evaluation failed after {MAX_RETRY_ATTEMPTS} attempts. "
            f"Last error: {last_error}"
        )


# ---------------------------------------------------------------------------
# MODULE-LEVEL SINGLETON (lazy, initialized on first use)
# ---------------------------------------------------------------------------

_evaluator_instance: Optional[OllamaSemanticEvaluator] = None


def get_evaluator() -> OllamaSemanticEvaluator:
    """Return the module-level singleton evaluator (lazy init)."""
    global _evaluator_instance
    if _evaluator_instance is None:
        _evaluator_instance = OllamaSemanticEvaluator()
    return _evaluator_instance


async def close_evaluator() -> None:
    """Close the singleton evaluator's HTTP connection pool."""
    global _evaluator_instance
    if _evaluator_instance is not None:
        await _evaluator_instance.close()
        _evaluator_instance = None
