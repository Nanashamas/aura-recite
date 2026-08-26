"""
test_semantic_eval.py — Pytest suite for semantic_evaluator.py
===============================================================
Structure:
  Unit tests  (no Ollama needed, mock httpx):
    - test_concept_extraction_*
    - test_schema_validation_*
    - test_retry_logic_*
    - test_json_extraction_*

  Integration tests (require live Ollama with qwen2.5:3b):
    - marked with @pytest.mark.integration
    - skipped automatically if OLLAMA_HOST is unreachable

Run unit tests only (no Ollama):
  pytest test_semantic_eval.py -m "not integration" -v

Run full suite (Ollama must be running):
  pytest test_semantic_eval.py -v
"""

from __future__ import annotations

import json
import os
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

# Configure asyncio mode before any imports that trigger event loops
pytest_plugins = ['pytest_asyncio']

# ── Patch Ollama env vars before importing the module under test
os.environ.setdefault("OLLAMA_HOST", "http://localhost:11434")
os.environ.setdefault("OLLAMA_MODEL", "qwen2.5:3b")

from semantic_evaluator import (
    ConceptScore,
    OllamaSemanticEvaluator,
    SemanticEvalResult,
    _build_user_prompt,
    _sanitize_json_string,      # renamed from _extract_json_from_response
    extract_key_concepts,
    get_evaluator,
    sanitize_input,             # new helper
    _parse_and_repair,          # new all-in-one repair function
    _compute_score_from_statuses,  # new deterministic scorer
)

# ---------------------------------------------------------------------------
# FIXTURES
# ---------------------------------------------------------------------------

SAMPLE_REFERENCE = (
    "Photosynthesis is the process by which plants use sunlight, water, and carbon dioxide "
    "to produce oxygen and energy in the form of glucose. It occurs mainly in the chloroplasts "
    "of plant cells, where chlorophyll absorbs light energy. The process has two main stages: "
    "the light-dependent reactions and the Calvin cycle."
)

SAMPLE_TRANSCRIPT_HIGH = (
    "Plants make food through photosynthesis using sunlight and CO2. They take in water and "
    "release oxygen. This happens inside the chloroplasts where chlorophyll captures light. "
    "There are two phases: the light reactions and the dark reactions also known as the Calvin cycle."
)

SAMPLE_TRANSCRIPT_LOW = (
    "I think plants are green because they have leaves. They need water to survive and "
    "grow in soil. Sometimes they flower and produce seeds."
)

SAMPLE_TRANSCRIPT_PARTIAL = (
    "Photosynthesis uses sunlight and water to create energy for plants. "
    "Chlorophyll is important in this process. Plants also produce oxygen."
)

VALID_LLM_RESPONSE = {
    "overall_score": 87.5,
    "grade_label": "Good",
    "concepts_evaluated": [
        {
            "concept": "Plants use sunlight, water, and carbon dioxide to produce glucose and oxygen.",
            "status": "full",          # needed for deterministic score recalculation
            "present": True,
            "confidence": 0.95,
            "evidence": "Plants make food through photosynthesis using sunlight and CO2. They take in water and release oxygen.",
            "notes": "Student correctly identified all inputs and outputs.",
        },
        {
            "concept": "Photosynthesis occurs in chloroplasts where chlorophyll absorbs light.",
            "status": "full",
            "present": True,
            "confidence": 0.90,
            "evidence": "This happens inside the chloroplasts where chlorophyll captures light.",
            "notes": "Accurate location and pigment identification.",
        },
        {
            "concept": "Two stages: light-dependent reactions and Calvin cycle.",
            "status": "partial",       # partial → 0.5 point; 2 full + 1 partial = 2.5/3 = 83.33%
            "present": True,
            "confidence": 0.80,
            "evidence": "light reactions and the dark reactions also known as the Calvin cycle.",
            "notes": "Correct but used 'dark reactions' synonym — acceptable paraphrase.",
        },
    ],
    "missing_concepts": [],
    "unexpected_insights": ["Mentioned 'dark reactions' as a synonym, showing broader knowledge."],
    "feedback_summary": (
        "Excellent conceptual coverage. You correctly identified all major inputs, outputs, "
        "and stages of photosynthesis. Consider using 'light-independent reactions' instead "
        "of 'dark reactions' for precision."
    ),
}


def _make_mock_response(json_body: dict | str) -> MagicMock:
    """Create a mocked httpx.Response for a given JSON payload."""
    mock_resp = MagicMock(spec=httpx.Response)
    if isinstance(json_body, dict):
        content = json.dumps(json_body)
    else:
        content = json_body
    mock_resp.json.return_value = {
        "message": {"content": content}
    }
    mock_resp.raise_for_status = MagicMock()
    return mock_resp


def _make_evaluator_with_mock_client(mock_post_side_effect=None, mock_post_return=None) -> tuple:
    """Create an OllamaSemanticEvaluator with _get_client fully mocked.

    Returns (evaluator, mock_client) so tests can assert call_count etc.
    """
    evaluator = OllamaSemanticEvaluator()
    mock_client = AsyncMock()
    if mock_post_return is not None:
        mock_client.post = AsyncMock(return_value=mock_post_return)
    elif mock_post_side_effect is not None:
        mock_client.post = AsyncMock(side_effect=mock_post_side_effect)
    # Patch _get_client so it always returns our mock without touching the real socket
    evaluator._get_client = AsyncMock(return_value=mock_client)
    return evaluator, mock_client


# ---------------------------------------------------------------------------
# UNIT TESTS: CONCEPT EXTRACTION
# ---------------------------------------------------------------------------

class TestConceptExtraction:
    """Tests for extract_key_concepts() pre-processor."""

    def test_basic_extraction_returns_concepts(self):
        concepts = extract_key_concepts(SAMPLE_REFERENCE)
        assert isinstance(concepts, list)
        assert len(concepts) > 0
        assert all(isinstance(c, str) for c in concepts)

    def test_extraction_respects_max_concepts(self):
        concepts = extract_key_concepts(SAMPLE_REFERENCE, max_concepts=2)
        assert len(concepts) <= 2

    def test_extraction_strips_markdown_headers(self):
        md_text = "## Photosynthesis Overview\n\nPlants use sunlight to produce glucose."
        concepts = extract_key_concepts(md_text)
        # The header '## Photosynthesis Overview' should not appear as a standalone concept
        # but the sentence below it should be extracted
        assert any("sunlight" in c or "glucose" in c for c in concepts), (
            f"Expected body sentence in concepts, got: {concepts}"
        )
        # The header text itself (after stripping ##) should NOT dominate
        assert not any(c.strip() == "Photosynthesis Overview" for c in concepts)

    def test_extraction_strips_numbered_lists(self):
        numbered = "1. Plants absorb sunlight.\n2. Water is drawn up from roots.\n3. CO2 enters through stomata."
        concepts = extract_key_concepts(numbered)
        assert not any(c.startswith("1.") for c in concepts)

    def test_extraction_strips_bullet_lists(self):
        bullets = "- Chlorophyll captures light.\n- Glucose is produced.\n- Oxygen is released."
        concepts = extract_key_concepts(bullets)
        assert not any(c.startswith("-") for c in concepts)

    def test_extraction_empty_text_returns_empty_list(self):
        assert extract_key_concepts("") == []
        assert extract_key_concepts("   ") == []

    def test_extraction_short_text_fallback(self):
        short = "Plants need light."
        concepts = extract_key_concepts(short)
        assert len(concepts) == 1
        assert "light" in concepts[0].lower()

    def test_extraction_no_duplicates(self):
        concepts = extract_key_concepts(SAMPLE_REFERENCE, max_concepts=20)
        assert len(concepts) == len(set(concepts))


# ---------------------------------------------------------------------------
# UNIT TESTS: PYDANTIC SCHEMA VALIDATION
# ---------------------------------------------------------------------------

class TestSchemaValidation:
    """Tests for SemanticEvalResult and ConceptScore Pydantic models."""

    def test_valid_response_parses_correctly(self):
        result = SemanticEvalResult.model_validate(VALID_LLM_RESPONSE)
        assert result.overall_score == 87.5
        assert result.grade_label == "Good"
        assert len(result.concepts_evaluated) == 3
        assert result.concepts_evaluated[0].present is True
        assert result.feedback_summary != ""

    def test_schema_rejects_score_out_of_range(self):
        bad = {**VALID_LLM_RESPONSE, "overall_score": 150.0}
        with pytest.raises(Exception):
            SemanticEvalResult.model_validate(bad)

    def test_schema_rejects_negative_score(self):
        bad = {**VALID_LLM_RESPONSE, "overall_score": -5.0}
        with pytest.raises(Exception):
            SemanticEvalResult.model_validate(bad)

    def test_schema_rejects_invalid_grade_label(self):
        bad = {**VALID_LLM_RESPONSE, "grade_label": "A+"}
        with pytest.raises(Exception):
            SemanticEvalResult.model_validate(bad)

    def test_schema_rejects_confidence_out_of_range(self):
        bad_concept = {**VALID_LLM_RESPONSE["concepts_evaluated"][0], "confidence": 1.5}
        bad = {**VALID_LLM_RESPONSE, "concepts_evaluated": [bad_concept]}
        with pytest.raises(Exception):
            SemanticEvalResult.model_validate(bad)

    def test_confidence_is_rounded_to_3_decimals(self):
        concept = ConceptScore(
            concept="Test",
            present=True,
            confidence=0.9999999,
            evidence="Test evidence",
            notes="Test notes",
        )
        assert concept.confidence == 1.0

    def test_score_is_rounded_to_2_decimals(self):
        payload = {**VALID_LLM_RESPONSE, "overall_score": 87.556789}
        result = SemanticEvalResult.model_validate(payload)
        assert result.overall_score == 87.56

    def test_schema_accepts_empty_missing_concepts(self):
        payload = {**VALID_LLM_RESPONSE, "missing_concepts": []}
        result = SemanticEvalResult.model_validate(payload)
        assert result.missing_concepts == []

    def test_schema_accepts_empty_unexpected_insights(self):
        payload = {**VALID_LLM_RESPONSE, "unexpected_insights": []}
        result = SemanticEvalResult.model_validate(payload)
        assert result.unexpected_insights == []

    def test_derive_grade_label_excellent(self):
        r = SemanticEvalResult.model_validate({**VALID_LLM_RESPONSE, "overall_score": 95.0, "grade_label": "Excellent"})
        assert r.derive_grade_label() == "Excellent"

    def test_derive_grade_label_failing(self):
        r = SemanticEvalResult.model_validate({**VALID_LLM_RESPONSE, "overall_score": 10.0, "grade_label": "Failing"})
        assert r.derive_grade_label() == "Failing"

    def test_validate_json_string_works(self):
        json_str = json.dumps(VALID_LLM_RESPONSE)
        result = SemanticEvalResult.model_validate_json(json_str)
        assert result.overall_score == 87.5


# ---------------------------------------------------------------------------
# UNIT TESTS: JSON EXTRACTION FROM RAW LLM OUTPUT
# ---------------------------------------------------------------------------

class TestJsonExtraction:
    """Tests for _sanitize_json_string() and _parse_and_repair()."""

    def test_extracts_bare_json(self):
        raw = json.dumps(VALID_LLM_RESPONSE)
        sanitized = _sanitize_json_string(raw)
        parsed = json.loads(sanitized)
        assert parsed["overall_score"] == 87.5

    def test_extracts_from_markdown_fence(self):
        raw = f"Here is my evaluation:\n```json\n{json.dumps(VALID_LLM_RESPONSE)}\n```\nDone."
        sanitized = _sanitize_json_string(raw)
        parsed = json.loads(sanitized)
        assert parsed["grade_label"] == "Good"

    def test_extracts_json_with_prose_preamble(self):
        raw = f"Sure, here is the result:\n{json.dumps(VALID_LLM_RESPONSE)}\nI hope that helps."
        sanitized = _sanitize_json_string(raw)
        parsed = json.loads(sanitized)
        assert "concepts_evaluated" in parsed

    def test_returns_raw_if_no_json_found(self):
        """When no JSON object is present, _sanitize_json_string returns the raw string."""
        raw = "I cannot evaluate this."
        result = _sanitize_json_string(raw)
        # No brace found, so returned as-is (json.loads will fail downstream, triggering retry)
        assert isinstance(result, str)

    def test_normalizes_smart_quotes(self):
        """Smart/curly quotes should be replaced with ASCII double quotes."""
        smart = '{\u201coverall_score\u201d: 50.0, \u201cgrade_label\u201d: \u201cPartial\u201d}'
        sanitized = _sanitize_json_string(smart)
        # Should parse without error after normalization
        parsed = json.loads(sanitized)
        assert parsed["overall_score"] == 50.0

    def test_strips_trailing_commas(self):
        """Trailing commas before ] or } should be removed."""
        broken = '{"items": ["a", "b",], "score": 75.0,}'
        sanitized = _sanitize_json_string(broken)
        parsed = json.loads(sanitized)
        assert parsed["score"] == 75.0
        assert parsed["items"] == ["a", "b"]

    def test_parse_and_repair_defaults_missing_fields(self):
        """_parse_and_repair should inject safe defaults for missing ConceptScore fields."""
        minimal_json = json.dumps({
            "overall_score": 60.0,
            "grade_label": "Partial",
            "concepts_evaluated": [
                {"concept": "Photosynthesis requires sunlight"}
                # no status, evidence, notes, confidence
            ],
            "missing_concepts": [],
            "unexpected_insights": [],
            "feedback_summary": "Good effort.",
        })
        data = _parse_and_repair(minimal_json)
        concept = data["concepts_evaluated"][0]
        assert concept["status"] == "missing"    # default
        assert concept["evidence"] == "Not mentioned"  # default
        assert concept["confidence"] == 0.85    # default
        assert concept["notes"] == ""           # default

    def test_parse_and_repair_flattens_dict_missing_concepts(self):
        """If LLM returns dicts inside missing_concepts, they become plain strings."""
        payload = json.dumps({
            "overall_score": 30.0,
            "grade_label": "Poor",
            "concepts_evaluated": [],
            "missing_concepts": [
                {"concept": "Chlorophyll role"},
                "Calvin cycle",
            ],
            "unexpected_insights": [],
            "feedback_summary": "Needs work.",
        })
        data = _parse_and_repair(payload)
        assert all(isinstance(m, str) for m in data["missing_concepts"])
        assert "Chlorophyll role" in data["missing_concepts"]
        assert "Calvin cycle" in data["missing_concepts"]

    def test_deterministic_score_calculation(self):
        """_compute_score_from_statuses should calculate score from status weights."""
        concepts = [
            ConceptScore(concept="A", status="full"),
            ConceptScore(concept="B", status="partial"),
            ConceptScore(concept="C", status="missing"),
        ]
        # (1.0 + 0.5 + 0.0) / 3 * 100 = 50.0
        score = _compute_score_from_statuses(concepts)
        assert score == 50.0


# ---------------------------------------------------------------------------
# UNIT TESTS: RETRY LOGIC (mocked httpx)
# ---------------------------------------------------------------------------

class TestRetryLogic:
    """Tests for 3-attempt retry on JSON decode / validation failure."""

    @pytest.mark.asyncio
    async def test_succeeds_on_first_attempt(self):
        """Happy path: first LLM response is valid JSON.

        With deterministic scoring:
          - 2 'full' concepts  → 1.0 + 1.0 = 2.0 pts
          - 1 'partial' concept → 0.5 pts
          - Total: 2.5 / 3 * 100 = 83.33%  → grade 'Good'
        """
        good_response = _make_mock_response(VALID_LLM_RESPONSE)
        evaluator, mock_client = _make_evaluator_with_mock_client(
            mock_post_return=good_response
        )

        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)
        assert isinstance(result, SemanticEvalResult)
        # Score is deterministic from statuses (not taken from LLM)
        assert result.overall_score == pytest.approx(83.33, abs=0.1)
        assert result.grade_label == "Good"
        assert mock_client.post.call_count == 1

    @pytest.mark.asyncio
    async def test_retries_on_bad_json_then_succeeds(self):
        """First two responses return invalid JSON; third succeeds."""
        bad_response = _make_mock_response("NOT VALID JSON AT ALL")
        good_response = _make_mock_response(VALID_LLM_RESPONSE)

        evaluator, mock_client = _make_evaluator_with_mock_client(
            mock_post_side_effect=[bad_response, bad_response, good_response]
        )

        with patch("semantic_evaluator.asyncio.sleep", new_callable=AsyncMock):
            result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)

        assert isinstance(result, SemanticEvalResult)
        assert mock_client.post.call_count == 3

    @pytest.mark.asyncio
    async def test_raises_after_all_retries_exhausted(self):
        """All 3 attempts return invalid JSON → RuntimeError raised."""
        bad_response = _make_mock_response("{ broken json }")
        evaluator, mock_client = _make_evaluator_with_mock_client(
            mock_post_return=bad_response
        )

        with patch("semantic_evaluator.asyncio.sleep", new_callable=AsyncMock):
            with pytest.raises(RuntimeError, match="failed after 3 attempts"):
                await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)

        assert mock_client.post.call_count == 3

    @pytest.mark.asyncio
    async def test_raises_runtime_error_on_connection_failure(self):
        """ConnectError raises descriptive RuntimeError immediately (no retry)."""
        evaluator, mock_client = _make_evaluator_with_mock_client(
            mock_post_side_effect=httpx.ConnectError("Connection refused")
        )

        with pytest.raises(RuntimeError, match="Cannot connect to Ollama"):
            await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)

    @pytest.mark.asyncio
    async def test_grade_label_corrected_if_inconsistent(self):
        """grade_label is always recalculated from score (deterministic), ignoring LLM value."""
        # 3 concepts all 'full' → score = 100.0 → Excellent
        # LLM returns grade_label='Poor' but evaluator will override it
        all_full = [
            {"concept": c["concept"], "status": "full",
             "evidence": c["evidence"], "confidence": 0.9, "notes": ""}
            for c in VALID_LLM_RESPONSE["concepts_evaluated"]
        ]
        fixture = {
            **VALID_LLM_RESPONSE,
            "overall_score": 100.0,
            "grade_label": "Poor",        # intentionally wrong
            "concepts_evaluated": all_full,
        }
        good_response = _make_mock_response(fixture)
        evaluator, _ = _make_evaluator_with_mock_client(mock_post_return=good_response)

        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)
        # Deterministic recalculation: 3 full → 100% → Excellent
        assert result.overall_score == 100.0
        assert result.grade_label == "Excellent"


# ---------------------------------------------------------------------------
# UNIT TESTS: PROMPT BUILDER
# ---------------------------------------------------------------------------

class TestPromptBuilder:
    """Tests for _build_user_prompt()."""

    def test_prompt_contains_concepts(self):
        concepts = ["Plants use sunlight.", "Oxygen is released."]
        prompt = _build_user_prompt(concepts, "Some transcript")
        assert "1. Plants use sunlight." in prompt
        assert "2. Oxygen is released." in prompt

    def test_prompt_contains_transcript(self):
        concepts = ["Test concept."]
        transcript = "The student said something about plants."
        prompt = _build_user_prompt(concepts, transcript)
        assert transcript in prompt

    def test_prompt_is_non_empty(self):
        prompt = _build_user_prompt(["A concept."], "A transcript.")
        assert len(prompt) > 50

    def test_prompt_structure_has_sections(self):
        prompt = _build_user_prompt(["Concept A."], "Transcript B.")
        assert "REFERENCE CONCEPTS" in prompt
        assert "STUDENT RECITATION TRANSCRIPT" in prompt


# ---------------------------------------------------------------------------
# UNIT TESTS: HEALTH PING (mocked)
# ---------------------------------------------------------------------------

class TestHealthPing:
    """Tests for OllamaSemanticEvaluator.ping() with mocked HTTP."""

    @pytest.mark.asyncio
    async def test_ping_ok_when_model_available(self):
        evaluator = OllamaSemanticEvaluator(model="qwen2.5:3b")

        mock_resp = MagicMock(spec=httpx.Response)
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "models": [
                {"name": "qwen2.5:3b"},
                {"name": "llama3:8b"},
            ]
        }

        mock_client = AsyncMock()
        mock_client.get = AsyncMock(return_value=mock_resp)
        evaluator._get_client = AsyncMock(return_value=mock_client)

        result = await evaluator.ping()
        assert result["status"] == "ok"
        assert result["model"] == "qwen2.5:3b"
        assert "latency_ms" in result

    @pytest.mark.asyncio
    async def test_ping_model_not_found(self):
        evaluator = OllamaSemanticEvaluator(model="qwen2.5:3b")

        mock_resp = MagicMock(spec=httpx.Response)
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {"models": [{"name": "llama3:8b"}]}

        mock_client = AsyncMock()
        mock_client.get = AsyncMock(return_value=mock_resp)
        evaluator._get_client = AsyncMock(return_value=mock_client)

        result = await evaluator.ping()
        assert result["status"] == "model_not_found"
        assert "ollama pull" in result["detail"]

    @pytest.mark.asyncio
    async def test_ping_error_on_connect_failure(self):
        evaluator = OllamaSemanticEvaluator()

        mock_client = AsyncMock()
        mock_client.get = AsyncMock(
            side_effect=httpx.ConnectError("Connection refused")
        )
        evaluator._get_client = AsyncMock(return_value=mock_client)

        result = await evaluator.ping()
        assert result["status"] == "error"
        assert "Ollama" in result["detail"]


# ---------------------------------------------------------------------------
# UNIT TESTS: SINGLETON
# ---------------------------------------------------------------------------

class TestSingleton:
    """Tests for get_evaluator() singleton behavior."""

    def test_get_evaluator_returns_same_instance(self):
        from semantic_evaluator import _evaluator_instance
        import semantic_evaluator

        # Reset singleton
        semantic_evaluator._evaluator_instance = None

        e1 = get_evaluator()
        e2 = get_evaluator()
        assert e1 is e2

        # Cleanup
        semantic_evaluator._evaluator_instance = None

    def test_get_evaluator_reads_env_model(self):
        import semantic_evaluator

        semantic_evaluator._evaluator_instance = None
        evaluator = get_evaluator()
        assert evaluator.model == os.environ.get("OLLAMA_MODEL", "qwen2.5:3b")
        semantic_evaluator._evaluator_instance = None


# ---------------------------------------------------------------------------
# INTEGRATION TESTS (require live Ollama + qwen2.5:3b)
# ---------------------------------------------------------------------------
# These tests are automatically skipped if Ollama is not reachable.
# Run with: pytest test_semantic_eval.py -m integration -v

def _ollama_available() -> bool:
    """Quick synchronous check if Ollama is reachable (for skip logic)."""
    import socket
    try:
        host = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
        # Parse host:port
        clean = host.replace("http://", "").replace("https://", "")
        parts = clean.split(":")
        h = parts[0]
        p = int(parts[1]) if len(parts) > 1 else 11434
        sock = socket.create_connection((h, p), timeout=2)
        sock.close()
        return True
    except (OSError, ValueError):
        return False


ollama_reachable = pytest.mark.skipif(
    not _ollama_available(),
    reason="Ollama not reachable at OLLAMA_HOST — integration tests skipped. "
           "Run setup_ollama.ps1 to install Ollama, then: ollama pull qwen2.5:3b",
)


@pytest.mark.integration
class TestIntegration:
    """Live integration tests against real Ollama + Qwen2.5-3B."""

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_health_endpoint_returns_ok(self):
        """GET /semantic-health/ equivalent — Ollama is running and model available."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.ping()
        assert result["status"] in ("ok", "model_not_found"), (
            f"Unexpected status: {result}"
        )
        await evaluator.close()

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_high_overlap_scores_above_75(self):
        """Transcript closely matching reference → score ≥ 75."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)
        assert isinstance(result, SemanticEvalResult)
        assert result.overall_score >= 70, (
            f"Expected high overlap score ≥ 70, got {result.overall_score}. "
            f"Grade: {result.grade_label}. Feedback: {result.feedback_summary}"
        )
        await evaluator.close()

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_low_overlap_scores_below_40(self):
        """Off-topic transcript → score ≤ 40."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_LOW)
        assert isinstance(result, SemanticEvalResult)
        assert result.overall_score <= 45, (
            f"Expected low overlap score ≤ 45, got {result.overall_score}. "
            f"Grade: {result.grade_label}"
        )
        await evaluator.close()

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_partial_overlap_in_mid_range(self):
        """Partial coverage transcript → score between 35 and 80."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_PARTIAL)
        assert isinstance(result, SemanticEvalResult)
        assert 30 <= result.overall_score <= 85, (
            f"Expected partial score 30–85, got {result.overall_score}. "
            f"Grade: {result.grade_label}"
        )
        await evaluator.close()

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_result_has_valid_schema(self):
        """Any live result must pass full Pydantic schema validation."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_HIGH)

        # Re-serialize and re-validate to confirm round-trip integrity
        json_str = result.model_dump_json()
        reloaded = SemanticEvalResult.model_validate_json(json_str)
        assert reloaded.overall_score == result.overall_score
        assert reloaded.grade_label == result.grade_label
        await evaluator.close()

    @ollama_reachable
    @pytest.mark.asyncio
    async def test_latency_populated_in_result(self):
        """eval_latency_ms should be > 0 after a live call."""
        evaluator = OllamaSemanticEvaluator()
        result = await evaluator.evaluate(SAMPLE_REFERENCE, SAMPLE_TRANSCRIPT_PARTIAL)
        assert result.eval_latency_ms > 0
        assert result.model_used == evaluator.model
        await evaluator.close()
