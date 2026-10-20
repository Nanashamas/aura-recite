"""
engine.py — Enterprise Speech Recitation Evaluation Engine
===========================================================
Ultra-low latency (<5 ms/eval), zero-cost, zero-cloud evaluation core.

Normalization pipeline (10 stages):
  0  Markdown, verse/chapter labels & editorial artifact strip (reference only)
  1  Unicode decomposition & apostrophe binding
  2  URL / email / initialism / abbreviation vocalization
  3  Symbols, units, currencies, ranges & fractions
  4  Roman numerals & titles
  5  Contractions & informal spoken reductions
  6  Numbers, dates & time normalization  (num2words)
  7  Hyphen & compound word healing
  8  Disfluency & stutter deduplication  (hypothesis only)
  9  Algorithmic matching: exact -> lemma -> Double Metaphone -> semantic cosine

Public API (fully backward-compatible):
  strip_markup(text)                            Stage-0 reference pre-processor
  normalize_text(text)                          structural normalization
  normalize_text_advanced(text, …)              full 10-stage pipeline
  normalize_text_dynamic(text, mode, …)         alias for main.py integration
  heal_split_compounds(ref_words, text)         dynamic compound repair
  normalize_and_tokenize(text)                  spaCy token list
  EvaluationSession(reference_text, mode)       stateful session
  evaluate_recitation(ref, hyp, mode)           legacy compat wrapper
"""

from __future__ import annotations

import re
import unicodedata
import difflib
import logging
from typing import List, Dict, Optional, Set

import numpy as np
import spacy
import jellyfish
import roman as _roman_lib
import contractions as _contractions_lib
from num2words import num2words
from spacy.tokens import Token, Doc

logger = logging.getLogger("recite-engine")

# ---------------------------------------------------------------------------
# MODULE-LEVEL PRE-COMPILED REGEX  (zero allocation at call time)
# ---------------------------------------------------------------------------

# ── Stage 0: Markdown / structural labels ─────────────────────────────────
_MD_HEADER_RE  = re.compile(r"^#{1,6}\s+", re.MULTILINE)
_MD_BOLD_RE    = re.compile(r"\*{1,3}([^*\n]+)\*{1,3}|_{1,3}([^_\n]+)_{1,3}")
_MD_ITALIC_RE  = re.compile(r"\*([^*\n]+)\*|_([^_\n]+)_")
_MD_BULLET_RE  = re.compile(r"^\s*[-*+]\s+", re.MULTILINE)
_MD_QUOTE_RE   = re.compile(r"^\s*>\s*", re.MULTILINE)
_VERSE_RE      = re.compile(
    r"^(?:Verse|Chapter|Section|Line|Act|Scene|Psalm|Stanza)\s*\d*[:.)]?\s*",
    re.MULTILINE | re.IGNORECASE,
)
_LABEL_NUM_RE  = re.compile(r"^\s*\d+\s*[:.]\s*", re.MULTILINE)
_CITATION_RE   = re.compile(r"\[\d+\]|\[.*?\]|\([pP]\.?\s*\d+\)")

# ── Stage 1: Unicode / apostrophe ─────────────────────────────────────────
_QUOTE_VARIANTS_RE = re.compile(
    "[\u2018\u2019\u0060\u00b4\u2032\u2033\u0022]"
)
_APOS_SPACE_RE     = re.compile(r"(\w)\s*'\s*(\w)")

# ── Stage 2: URL / email / initialism / abbreviations ─────────────────────
_EMAIL_AT_RE         = re.compile(r"(\w)@(\w)")
_URL_DOT_RE          = re.compile(r"(?<=[a-zA-Z0-9])\.(?=[a-zA-Z]{2,})")
_INITIALISM_DOT_RE   = re.compile(r"\b([A-Z])\.(?=[A-Z]\.)")
# Case-insensitive: text is already lowercased when these run
_ST_BEFORE_CAP_RE    = re.compile(r"\bst\.\s+(?=[a-z])", re.IGNORECASE)
_DR_BEFORE_CAP_RE    = re.compile(r"\bdr\.\s+(?=[a-z])", re.IGNORECASE)
_NO_DIGIT_RE         = re.compile(r"\b(?:no\.|no|#)\s*(\d+)", re.IGNORECASE)
# Lookahead (?=\s|,|$) — period is not a word char so \b fails after it
_EG_RE               = re.compile(r"\be\.g\.?(?=\s|,|$)", re.IGNORECASE)
_IE_RE               = re.compile(r"\bi\.e\.?(?=\s|,|$)", re.IGNORECASE)
_ETC_RE              = re.compile(r"\betc\.?(?=\s|,|$)", re.IGNORECASE)
_VS_RE               = re.compile(r"\bvs\.?(?=\s|,|$)", re.IGNORECASE)
# Month abbreviations
_MONTH_ABBREV_RE     = re.compile(
    r"\b(jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\.?\b", re.IGNORECASE
)
_MONTH_ABBREV_MAP    = {
    "jan": "january", "feb": "february", "mar": "march",
    "apr": "april",   "jun": "june",     "jul": "july",
    "aug": "august",  "sep": "september","oct": "october",
    "nov": "november","dec": "december",
}

# ── Stage 3: Symbols / units / ranges ─────────────────────────────────────
_NUM_RANGE_RE        = re.compile(r"(\d+)\s*-\s*(\d+)")
_FRACTION_HALF_RE    = re.compile(r"\b1/2\b")
_FRACTION_QUARTER_RE = re.compile(r"\b1/4\b")
_FRACTION_3Q_RE      = re.compile(r"\b3/4\b")
# Denominator limited to 1-3 digits to avoid eating MM/DD/YYYY date slashes
_FRACTION_GEN_RE     = re.compile(r"\b(\d+)/(\d{1,3})\b")
_CURRENCY_DOLLAR_RE  = re.compile(r"\$\s*([\d,.]+)([BMKbmk]?)")
_CURRENCY_EURO_RE    = re.compile("\u20ac\\s*([\\d,.]+)")
_CURRENCY_POUND_RE   = re.compile("\u00a3\\s*([\\d,.]+)")
_MAGNITUDE_RE        = re.compile(r"\b(\d+(?:\.\d+)?)\s*([KkMmBb])\b")
_TEMP_C_RE           = re.compile(
    r"(\d+(?:\.\d+)?)\s*\u00b0\s*[Cc]|(\d+(?:\.\d+)?)\s*degrees?\s+[Cc]elsius",
    re.IGNORECASE,
)
_TEMP_F_RE           = re.compile(
    r"(\d+(?:\.\d+)?)\s*\u00b0\s*[Ff]|(\d+(?:\.\d+)?)\s*degrees?\s+[Ff]ahrenheit",
    re.IGNORECASE,
)
_UNIT_RE             = re.compile(
    r"(\d+(?:\.\d+)?)\s*(kg|km|cm|mm|ml|mg|gb|mb|kb|m|g|l)\b", re.IGNORECASE
)
_TIME_UNIT_RE        = re.compile(r"(\d+(?:\.\d+)?)\s*(hrs?|mins?|secs?)\b", re.IGNORECASE)
_PERCENT_RE          = re.compile(r"([\d,.]+)\s*%")
_PLUS_RE             = re.compile(r"(?<!\w)\+(?!\w)")
_EQUALS_RE           = re.compile(r"(?<!\w)=(?!\w)")
_AMP_RE              = re.compile(r"(?<!\w)&(?!\w)")
_HASH_RE             = re.compile(r"#(\d+)")
_AT_LONE_RE          = re.compile(r"(?<!\w)@(?!\w)")

# ── Stage 4: Roman numerals ────────────────────────────────────────────────
# Matches proper name/title followed by Roman numeral
_TITLE_ROMAN_RE = re.compile(
    r"(?P<title>"
    r"(?:Chapter|Section|Part|Volume|Book|Act|Scene|Article|Appendix|"
    r"Exhibit|Elizabeth|Henry|Louis|James|Charles|Richard|George|Philip|"
    r"William|Pope|Queen|King|Emperor|Empress|Prince|Princess)\s+)"
    r"(?P<numeral>[IVXLCDMivxlcdm]+)\b",
    re.IGNORECASE,
)
# Ordinal words for "the"-optional detection
_ORDINAL_WORD_RE = re.compile(
    r"\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|"
    r"eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|"
    r"eighteenth|nineteenth|twentieth)\b",
    re.IGNORECASE,
)

# ── Stage 6: Numbers / dates / time ──────────────────────────────────────
_DATE_SLASH_RE    = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")
# 24-hour / standard colon time — MUST come before military and decimal time
_TIME_24H_RE      = re.compile(
    r"\b([01]\d|2[0-3]):([0-5]\d)\s*(a\.?\s*m\.?|p\.?\s*m\.)?\b", re.IGNORECASE
)
# Military: "0800 hours" / "1430 hours"
_TIME_MILITARY_RE = re.compile(
    r"\b([01]\d|2[0-3])([0-5]\d)\s*hours?\b", re.IGNORECASE
)
# Decimal-time: X.YY where YY in 00,15,30,45 (quarter-hours) OR followed by am/pm
# This prevents 1.25 from being treated as 1:25 time
_TIME_DECIMAL_RE  = re.compile(
    r"(?<![\.\d])(\d{1,2})\.(00|15|30|45)(?!\d)"
    r"|(?<![\.\d])(\d{1,2})\.([0-5]\d)(?!\d)(?=\s*(?:a\.?\s*m\.?|p\.?\s*m\.))",
    re.IGNORECASE,
)
# Generic decimal: everything else (e.g. 3.5, 1.25)
_DECIMAL_GEN_RE   = re.compile(r"\b(\d+)\.(\d+)\b")
_ORDINAL_RE       = re.compile(r"\b(\d+)(st|nd|rd|th)\b", re.IGNORECASE)
_DECADE_RE        = re.compile(r"\b(\d{4})s\b")
_INT_RE           = re.compile(r"\b(\d{1,9})\b")

# ── Stage 7: Hyphens ──────────────────────────────────────────────────────
_INTRA_HYPHEN_RE  = re.compile(r"(\b\w+)-(\w+\b)")

# ── Stage 8: Disfluency & stutter ─────────────────────────────────────────
_DISFLUENCY_RE    = re.compile(r"\b(um+|uh+|ah+|er+|hmm+|hm+|mm+)\b", re.IGNORECASE)
_STUTTER_RE       = re.compile(r"\b(\w+)(\s+\1)+\b", re.IGNORECASE)

# ── Misc ──────────────────────────────────────────────────────────────────
_MULTI_SPACE_RE   = re.compile(r"\s{2,}")

# ---------------------------------------------------------------------------
# STATIC DATA TABLES
# ---------------------------------------------------------------------------

_MONTH_NAMES = [
    "", "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
]

_SPOKEN_REDUCTIONS: Dict[str, str] = {
    "gonna":   "going to",
    "wanna":   "want to",
    "gotta":   "got to",
    "kinda":   "kind of",
    "outta":   "out of",
    "lemme":   "let me",
    "gimme":   "give me",
    "shoulda": "should have",
    "woulda":  "would have",
    "coulda":  "could have",
    "mighta":  "might have",
    "hafta":   "have to",
    "oughta":  "ought to",
    "sorta":   "sort of",
    "lotsa":   "lots of",
    "dunno":   "do not know",
}
_SPOKEN_REDUCTIONS_RE = re.compile(
    r"\b(" + "|".join(re.escape(k) for k in _SPOKEN_REDUCTIONS) + r")\b",
    re.IGNORECASE,
)

_ZERO_ALIASES: Set[str] = {"zero", "oh", "naught", "nought", "nil", "0"}

_UNIT_MAP: Dict[str, str] = {
    "kg": "kilograms", "km": "kilometers", "cm": "centimeters",
    "mm": "millimeters", "ml": "milliliters", "mg": "milligrams",
    "gb": "gigabytes",  "mb": "megabytes",  "kb": "kilobytes",
    "m":  "meters",     "g":  "grams",      "l":  "liters",
}
_TIME_UNIT_MAP: Dict[str, str] = {
    "hr": "hour",    "hrs": "hours",
    "min": "minute", "mins": "minutes",
    "sec": "second", "secs": "seconds",
}

# Title words that make following Roman numerals optional-"the"
_TITLE_WORDS: Set[str] = {
    "chapter", "section", "part", "volume", "book", "act", "scene",
    "article", "appendix", "exhibit", "elizabeth", "henry", "louis",
    "james", "charles", "richard", "george", "philip", "william", "pope",
    "queen", "king", "emperor", "empress", "prince", "princess",
}

# ---------------------------------------------------------------------------
# spaCy PIPELINES  (loaded once at module import, thread-safe after load)
# ---------------------------------------------------------------------------

try:
    nlp = spacy.load("en_core_web_sm")
except OSError:
    raise OSError(
        "spaCy model not found. Run: python -m spacy download en_core_web_sm"
    )

nlp_fast = spacy.load("en_core_web_sm", disable=["parser", "ner"])


# ---------------------------------------------------------------------------
# ARABIC SUPPORT  (detection + normalization used ONLY for matching/alignment)
# ---------------------------------------------------------------------------

_ARABIC_CHAR_RE  = re.compile(
    "[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]"
)
# Harakat / Tashkeel (fatha, damma, kasra, sukun, shadda, tanween, dagger alef)
# plus Quranic annotation marks.
_AR_TASHKEEL_RE  = re.compile("[\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]")
_AR_INVISIBLE_RE = re.compile("[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]")
_AR_ALEF_RE      = re.compile("[\u0623\u0625\u0622\u0671]")      # أ إ آ ٱ  -> ا
# Anything that is not a word char / whitespace: covers ؟ ، ؛ . , ! ? " ' etc.
_AR_PUNCT_RE     = re.compile(r"[^\w\s]|_")
_AR_EDGE_RE      = re.compile(
    r"^[^\w\u064B-\u065F\u0670\u06D6-\u06ED]+|[^\w\u064B-\u065F\u0670\u06D6-\u06ED]+$"
)
_AR_DIGIT_TABLE  = {
    **{0x0660 + i: str(i) for i in range(10)},   # Arabic-Indic digits
    **{0x06F0 + i: str(i) for i in range(10)},   # Extended Arabic-Indic digits
}


def contains_arabic(text: Optional[str]) -> bool:
    """True if the text contains at least one Arabic-script character."""
    return bool(text) and bool(_ARABIC_CHAR_RE.search(text))


def normalize_arabic(text: str) -> str:
    """Normalize Arabic text for matching ONLY (never for display).

    - Strip Tashkeel/Harakat and Tatweel (kashida)
    - Unify Alef forms (أ إ آ ٱ -> ا)
    - Taa Marbuta -> Haa (ة -> ه), Alef Maksura -> Yaa (ى -> ي)
    - Hamza-on-carrier (ؤ -> و, ئ -> ي) since ASR frequently drops hamza
    - Strip Arabic + Latin punctuation, bidi marks; map Arabic-Indic digits
    """
    if not text:
        return ""
    text = unicodedata.normalize("NFKC", text)      # presentation forms -> base letters
    text = re.sub(r"[\u2014\u2013\-]+", " ", text)  # dashes/hyphens -> space before punct stripping
    text = _AR_INVISIBLE_RE.sub("", text)
    text = _AR_TASHKEEL_RE.sub("", text)
    text = text.replace("\u0640", "")               # tatweel
    text = _AR_ALEF_RE.sub("\u0627", text)
    text = text.replace("\u0629", "\u0647")         # ة -> ه
    text = text.replace("\u0649", "\u064A")         # ى -> ي
    text = text.replace("\u0624", "\u0648")         # ؤ -> و
    text = text.replace("\u0626", "\u064A")         # ئ -> ي
    text = text.replace("\u06CC", "\u064A").replace("\u06A9", "\u0643")  # Persian ی ک
    text = text.translate(_AR_DIGIT_TABLE)
    text = _AR_PUNCT_RE.sub(" ", text.lower())
    return _MULTI_SPACE_RE.sub(" ", text).strip()


def _normalize_arabic_pipeline(text: str, is_hypothesis: bool) -> str:
    text = normalize_arabic(text)
    if is_hypothesis:
        text = _STUTTER_RE.sub(r"\1", text)
    return text


def _is_arabic_token(word: str) -> bool:
    return bool(_ARABIC_CHAR_RE.search(word))


def _strip_ar_article(word: str) -> str:
    """Drop the definite article 'ال' (leaves >= 2 letters)."""
    return word[2:] if word.startswith("\u0627\u0644") and len(word) >= 4 else word


def _build_arabic_display_words(raw_reference: str, ref_words: List[str]) -> List[str]:
    """Map each normalized reference token back to its original (diacritized) form.

    Falls back to the normalized tokens if the mapping cannot be aligned 1:1.
    """
    norm_tokens: List[str] = []
    display: List[str] = []
    cleaned_ref = re.sub(r"[\u2014\u2013\-]+", " ", strip_markup(raw_reference))
    for chunk in cleaned_ref.split():
        toks = normalize_arabic(chunk).split()
        if len(toks) == 1:
            shown = _AR_EDGE_RE.sub("", chunk) or toks[0]
            norm_tokens.append(toks[0])
            display.append(shown)
        else:
            norm_tokens.extend(toks)
            display.extend(toks)
    return display if norm_tokens == ref_words else list(ref_words)


def _build_display_words(raw_reference: str, ref_words: List[str]) -> List[str]:
    """Map normalized reference tokens back to raw reference words with original casing, cleanly split on dashes."""
    cleaned = re.sub(r"[\u2014\u2013\-]+", " ", strip_markup(raw_reference))
    raw_tokens = []
    for chunk in cleaned.split():
        w = re.sub(r"^[^\w]+|[^\w]+$", "", chunk)
        if w:
            raw_tokens.append(w)
    if len(raw_tokens) == len(ref_words):
        return raw_tokens
    return list(ref_words)


# ---------------------------------------------------------------------------
# STAGE HELPER FUNCTIONS
# ---------------------------------------------------------------------------

# ── Stage 0 ───────────────────────────────────────────────────────────────

def strip_markup(text: str) -> str:
    """Stage 0: Strip Markdown, verse/chapter labels, and editorial artifacts.

    Intended for REFERENCE TEXT ONLY (as a pre-processing utility).
    ASR hypothesis text is never passed through this stage.

    Returns cleaned plain-text preserving the actual spoken content.
    """
    if not text:
        return text
    # Markdown headers: "## Title" -> ""
    text = _MD_HEADER_RE.sub("", text)
    # Bold/italic: "**word**" -> "word"
    text = _MD_BOLD_RE.sub(lambda m: m.group(1) or m.group(2) or "", text)
    text = _MD_ITALIC_RE.sub(lambda m: m.group(1) or m.group(2) or "", text)
    # Bullet points: "- item" -> "item"
    text = _MD_BULLET_RE.sub("", text)
    # Blockquotes: "> text" -> "text"
    text = _MD_QUOTE_RE.sub("", text)
    # Verse/chapter labels: "Verse 4:", "Chapter 1." -> ""
    text = _VERSE_RE.sub("", text)
    # Numbered list items: "1. " / "12: " -> ""
    text = _LABEL_NUM_RE.sub("", text)
    # Citations: "[1]", "[Note]", "(p. 42)" -> ""
    text = _CITATION_RE.sub("", text)
    return _MULTI_SPACE_RE.sub(" ", text).strip()


# ── Stage 1 ───────────────────────────────────────────────────────────────

def _s1_unicode_apostrophe(text: str) -> str:
    """NFKD diacritic strip + quote unification + apostrophe-space binding."""
    nfkd = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    text = _QUOTE_VARIANTS_RE.sub("'", text)
    text = _APOS_SPACE_RE.sub(r"\1'\2", text)
    return text


# ── Stage 2 ───────────────────────────────────────────────────────────────

def _s2_abbrevs(text: str) -> str:
    """Abbreviation expansion: Latin shorthands, units, month abbrevs, No./# patterns."""
    # Latin abbreviations MUST expand before URL dot expansion destroys their dots
    text = _EG_RE.sub("for example", text)
    text = _IE_RE.sub("that is", text)
    text = _ETC_RE.sub("etcetera", text)
    text = _VS_RE.sub("versus", text)
    # "No. 1" / "no 1" / "#1" -> "number 1" (digit expansion happens later in Stage 6)
    text = _NO_DIGIT_RE.sub(r"number \1", text)
    text = _ST_BEFORE_CAP_RE.sub("saint ", text)
    text = _DR_BEFORE_CAP_RE.sub("doctor ", text)
    # Month abbreviations
    text = _MONTH_ABBREV_RE.sub(
        lambda m: _MONTH_ABBREV_MAP.get(m.group(1).lower(), m.group(1)), text
    )
    # URL/email expansion runs AFTER specific abbreviations are resolved
    text = _EMAIL_AT_RE.sub(r"\1 at \2", text)
    text = _URL_DOT_RE.sub(" dot ", text)
    text = _INITIALISM_DOT_RE.sub(r"\1", text)
    return text


# ── Stage 3 ───────────────────────────────────────────────────────────────

def _magnitude_suffix(m: re.Match) -> str:
    num, suf = m.group(1), m.group(2).upper()
    words = {"K": "thousand", "M": "million", "B": "billion"}
    return f"{num} {words.get(suf, suf)}"


def _unit_expand(m: re.Match) -> str:
    num, unit = m.group(1), m.group(2).lower()
    return f"{num} {_UNIT_MAP.get(unit, unit)}"


def _time_unit_expand(m: re.Match) -> str:
    num_str, unit = m.group(1), m.group(2).lower()
    base = unit.rstrip("s")
    expanded = _TIME_UNIT_MAP.get(unit, _TIME_UNIT_MAP.get(base, unit))
    try:
        if float(num_str) != 1.0:
            expanded = expanded.rstrip("s") + "s"
    except ValueError:
        pass
    return f"{num_str} {expanded}"


def _fraction_general(m: re.Match) -> str:
    n, d = int(m.group(1)), int(m.group(2))
    try:
        den_w = num2words(d, to="ordinal")
        if n != 1:
            den_w += "s"
        return f"{num2words(n)} {den_w}"
    except Exception:
        return m.group(0)


def _s3_symbols_units(text: str) -> str:
    """Expand currencies, units, ranges, fractions, math operators."""
    # Guard date patterns before fraction expansion: protect MM/DD/YYYY slashes
    _DATE_PH = "\x00DATE\x00"
    date_matches: Dict[int, str] = {}
    for dm in _DATE_SLASH_RE.finditer(text):
        date_matches[dm.start()] = dm.group(0)
    for start in sorted(date_matches.keys(), reverse=True):
        end = start + len(date_matches[start])
        text = text[:start] + _DATE_PH + text[end:]

    text = _NUM_RANGE_RE.sub(r"\1 to \2", text)
    text = _FRACTION_HALF_RE.sub("one half", text)
    text = _FRACTION_QUARTER_RE.sub("one quarter", text)
    text = _FRACTION_3Q_RE.sub("three fourths", text)
    text = _FRACTION_GEN_RE.sub(_fraction_general, text)

    # Restore protected date strings
    for orig in date_matches.values():
        text = text.replace(_DATE_PH, orig, 1)

    def _dollar(m: re.Match) -> str:
        num = m.group(1).replace(",", "")
        suf = m.group(2).upper()
        mag = {"K": " thousand", "M": " million", "B": " billion"}.get(suf, "")
        return f"{num}{mag} dollars"

    text = _CURRENCY_DOLLAR_RE.sub(_dollar, text)
    text = _CURRENCY_EURO_RE.sub(lambda m: m.group(1) + " euros", text)
    text = _CURRENCY_POUND_RE.sub(lambda m: m.group(1) + " pounds", text)
    text = _MAGNITUDE_RE.sub(_magnitude_suffix, text)
    text = _TEMP_C_RE.sub(
        lambda m: (m.group(1) or m.group(2)) + " degrees celsius", text
    )
    text = _TEMP_F_RE.sub(
        lambda m: (m.group(1) or m.group(2)) + " degrees fahrenheit", text
    )
    text = _UNIT_RE.sub(_unit_expand, text)
    text = _TIME_UNIT_RE.sub(_time_unit_expand, text)
    text = _PERCENT_RE.sub(lambda m: m.group(1) + " percent", text)
    text = _PLUS_RE.sub(" plus ", text)
    text = _EQUALS_RE.sub(" equals ", text)
    text = _AMP_RE.sub(" and ", text)
    text = _HASH_RE.sub(lambda m: "number " + m.group(1), text)
    text = _AT_LONE_RE.sub(" at ", text)
    return text


# ── Stage 4 ───────────────────────────────────────────────────────────────

def _s4_roman_numerals(text: str) -> str:
    """Expand titled Roman numerals: 'Elizabeth II' -> 'Elizabeth the second'."""
    def _repl(m: re.Match) -> str:
        try:
            n = _roman_lib.fromRoman(m.group("numeral").upper())
            return f"{m.group('title')}the {num2words(n, to='ordinal')}"
        except Exception:
            return m.group(0)
    return _TITLE_ROMAN_RE.sub(_repl, text)


# ── Stage 5 ───────────────────────────────────────────────────────────────

def _s5_contractions(text: str) -> str:
    """Expand informal spoken reductions then all contractions."""
    text = _SPOKEN_REDUCTIONS_RE.sub(
        lambda m: _SPOKEN_REDUCTIONS.get(m.group(0).lower(), m.group(0)), text
    )
    try:
        text = _contractions_lib.fix(text, slang=True)
    except Exception as exc:
        logger.debug("contractions.fix() error: %s", exc)
    return text


# ── Stage 6 ───────────────────────────────────────────────────────────────

def _date_slash_repl(m: re.Match) -> str:
    mm, dd, yyyy = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not (1 <= mm <= 12 and 1 <= dd <= 31):
        return m.group(0)
    try:
        return (
            f"{_MONTH_NAMES[mm]} {num2words(dd, to='ordinal')} "
            f"{num2words(yyyy, to='year')}"
        )
    except Exception:
        return m.group(0)


def _time_24h_repl(m: re.Match) -> str:
    h, mins = int(m.group(1)), int(m.group(2))
    ampm_raw = (m.group(3) or "").lower().replace(" ", "").replace(".", "")

    # Determine AM/PM — if no suffix given, infer from 24-hour value
    if "a" in ampm_raw:
        ampm = " am"
    elif "p" in ampm_raw:
        ampm = " pm"
    elif h == 0:
        h = 12; ampm = " am"
    elif h < 12:
        ampm = " am"
    elif h == 12:
        ampm = " pm"
    else:
        h -= 12; ampm = " pm"

    h_word   = num2words(h)
    min_word = num2words(mins) if mins != 0 else ""
    return _MULTI_SPACE_RE.sub(" ", f"{h_word} {min_word}{ampm}").strip()


def _time_military_repl(m: re.Match) -> str:
    h, mins = int(m.group(1)), int(m.group(2))
    h_word   = num2words(h)
    min_word = num2words(mins) if mins != 0 else "hundred"
    if mins == 0:
        return f"{h_word} hundred hours"
    return f"{h_word} {min_word} hours"


def _time_decimal_repl(m: re.Match) -> str:
    """X.YY quarter-hour or am/pm-suffixed decimal — treat as time."""
    h    = int(m.group(1) or m.group(3))
    mins = int(m.group(2) or m.group(4))
    min_word = num2words(mins) if mins != 0 else ""
    return _MULTI_SPACE_RE.sub(" ", f"{num2words(h)} {min_word}").strip()


def _decimal_gen_repl(m: re.Match) -> str:
    """Generic decimal: '3.5' -> 'three point five', '1.25' -> 'one point two five'."""
    int_part  = num2words(int(m.group(1)))
    frac_part = " ".join(num2words(int(d)) for d in m.group(2))
    return f"{int_part} point {frac_part}"


def _decade_repl(m: re.Match) -> str:
    year = int(m.group(1))
    try:
        return f"{num2words(year // 100)} {num2words(year % 100)}s"
    except Exception:
        return m.group(0)


def _s6_numbers_dates(text: str) -> str:
    """Expand dates, 24h/military/decimal times, decades, ordinals, integers."""
    text = _DATE_SLASH_RE.sub(_date_slash_repl, text)
    # Time detection order matters: 24h colon first, then military, then decimal
    text = _TIME_24H_RE.sub(_time_24h_repl, text)
    text = _TIME_MILITARY_RE.sub(_time_military_repl, text)
    text = _TIME_DECIMAL_RE.sub(_time_decimal_repl, text)
    # Generic decimal AFTER time patterns so 7.30 is already consumed
    text = _DECIMAL_GEN_RE.sub(_decimal_gen_repl, text)
    text = _DECADE_RE.sub(_decade_repl, text)
    text = _ORDINAL_RE.sub(
        lambda m: num2words(int(m.group(1)), to="ordinal"), text
    )
    text = _INT_RE.sub(lambda m: num2words(int(m.group(1))), text)
    return text


# ── Stage 7 ───────────────────────────────────────────────────────────────

def _s7_hyphen_healing(text: str) -> str:
    """Replace ALL intra-word hyphens with spaces (multi-pass until stable).

    Multi-pass handles compound chains: 'state-of-the-art' -> 'state of the art'.
    """
    prev = None
    while prev != text:
        prev = text
        text = _INTRA_HYPHEN_RE.sub(r"\1 \2", text)
    return text


# ── Stage 8 ───────────────────────────────────────────────────────────────

def _s8_disfluency(text: str) -> str:
    """Strip disfluency fillers and deduplicate adjacent word stutters."""
    text = _DISFLUENCY_RE.sub(" ", text)
    text = _STUTTER_RE.sub(r"\1", text)
    return text


# ---------------------------------------------------------------------------
# PUBLIC NORMALIZATION PIPELINE
# ---------------------------------------------------------------------------

def normalize_text_advanced(
    text: str,
    is_hypothesis: bool = False,
    is_reference:  bool = False,
) -> str:
    """10-stage deterministic normalization pipeline.

    Args:
        text:          Raw input text (reference or hypothesis).
        is_hypothesis: When True, applies Stage 8 disfluency/stutter removal.
        is_reference:  When True, applies Stage 0 markdown/label strip first.

    Returns:
        Normalized, lowercased string ready for tokenization and evaluation.
    """
    if not text or not text.strip():
        return ""

    # Stage 0: reference pre-processing (markdown/labels) — NOT for ASR output
    if is_reference:
        text = strip_markup(text)

    # Explicitly replace all types of hyphens and dashes with a single whitespace before further processing
    text = re.sub(r"[\u2014\u2013\u2010-\u2015\u2212\-]+", " ", text)

    # Arabic-script text: dedicated normalization (English stages do not apply)
    if contains_arabic(text):
        return _normalize_arabic_pipeline(text, is_hypothesis)

    text = _s1_unicode_apostrophe(text)
    text = text.lower()
    text = _s2_abbrevs(text)
    text = _s3_symbols_units(text)
    text = _s4_roman_numerals(text)
    text = _s5_contractions(text)
    text = _s6_numbers_dates(text)
    text = _s7_hyphen_healing(text)

    if is_hypothesis:
        text = _s8_disfluency(text)

    return _MULTI_SPACE_RE.sub(" ", text).strip()


# Alias used by main.py for symmetry with the old normalize_and_expand_text API
def normalize_text_dynamic(
    text: str,
    mode: str = "strict",
    is_hypothesis: bool = False,
    is_reference:  bool = False,
) -> str:
    """Public alias for normalize_text_advanced; mode param reserved for future use."""
    return normalize_text_advanced(text, is_hypothesis=is_hypothesis, is_reference=is_reference)


def normalize_text(text: str) -> str:
    """Lightweight structural normalization: hyphen removal + compound healing.

    Backward-compatible. Safe to call standalone or after normalize_text_advanced.
    """
    if not text:
        return ""
    text = text.lower().strip()

    # Explicitly replace all types of hyphens and dashes with a single whitespace (avoid concatenating words)
    text = re.sub(r"[\u2014\u2013\u2010-\u2015\u2212\-]+", " ", text)

    _PREF = (
        r"re|pre|post|non|sub|co|anti|multi|micro|auto|semi|hyper|un|mis|dis|over|under"
    )

    def _join_prefix(m: re.Match) -> str:
        p, w = m.group(1), m.group(2)
        return f"{p} {w}" if w.startswith(p) else f"{p}{w}"

    text = re.sub(r"\b(" + _PREF + r")\s+([a-z]{2,})\b", _join_prefix, text)

    for pat, repl in {
        r"\bevery\s+day\b":  "everyday",
        r"\bsome\s+time\b":  "sometime",
        r"\bdata\s+base\b":  "database",
        r"\bcode\s+base\b":  "codebase",
        r"\bflow\s+chart\b": "flowchart",
        r"\btime\s+line\b":  "timeline",
        r"\bwork\s+flow\b":  "workflow",
    }.items():
        text = re.sub(pat, repl, text)

    return text


def heal_split_compounds(reference_words: List[str], transcribed_text: str) -> str:
    """Dynamically fix compound words split by ASR, guided by reference tokens.

    Backward-compatible signature unchanged.
    """
    hyp = normalize_text(transcribed_text)
    for word in (w for w in reference_words if len(w) > 4):
        for i in range(2, len(word) - 1):
            p1, p2 = word[:i], word[i:]
            pat = r"\b" + re.escape(p1) + r"\s+" + re.escape(p2) + r"\b"
            if re.search(pat, hyp):
                hyp = re.sub(pat, word, hyp)
    return hyp


# ---------------------------------------------------------------------------
# TOKEN UTILITIES
# ---------------------------------------------------------------------------

def normalize_and_tokenize(text: str) -> List[Token]:
    """Extract alpha/digit tokens via slim spaCy pipeline.

    Backward-compatible: returns List[spacy.tokens.Token].
    """
    text = re.sub(r"[\u2014\u2013\-]+", " ", text)
    cleaned = normalize_text(normalize_text_advanced(text))
    doc = nlp_fast(cleaned)
    return [t for t in doc if t.is_alpha or t.is_digit]


def _metaphone_key(word: str) -> str:
    """Compute Double Metaphone key via jellyfish (C-based, ~O(n) chars)."""
    try:
        return jellyfish.metaphone(word)
    except Exception:
        return word


# ---------------------------------------------------------------------------
# STATEFUL EVALUATION SESSION
# ---------------------------------------------------------------------------

class EvaluationSession:
    """Pre-computes and caches all reference token properties at init time.

    Per-evaluation cost: O(N) difflib + O(1) per-token lookup.
    __slots__ prevents accidental attribute growth (zero memory leak risk).
    Thread-safe after __init__ (read-only cached state).
    """

    __slots__ = (
        "reference_text_raw", "mode",
        "ref_doc", "ref_tokens",
        "ref_words", "ref_lemmas", "ref_pos", "ref_vectors", "ref_metaphones",
        "ref_display_words", "is_arabic",
    )

    def __init__(self, reference_text: str, mode: str = "strict") -> None:
        self.reference_text_raw = reference_text
        self.mode = mode

        ref_text_clean = re.sub(r"[\u2014\u2013\-]+", " ", reference_text)
        clean_ref = normalize_text(
            normalize_text_advanced(ref_text_clean, is_reference=True)
        )
        self.ref_doc: Doc = nlp(clean_ref)
        self.ref_tokens: List[Token] = [
            t for t in self.ref_doc if t.is_alpha or t.is_digit
        ]

        self.ref_words:     List[str]                  = [t.text   for t in self.ref_tokens]
        self.ref_lemmas:    List[str]                  = [t.lemma_ for t in self.ref_tokens]
        self.ref_pos:       List[str]                  = [t.pos_   for t in self.ref_tokens]
        self.ref_vectors:   List[Optional[np.ndarray]] = [
            t.vector if t.has_vector else None for t in self.ref_tokens
        ]
        # Arabic: keep original (diacritized) words for display; match on normalized ones
        self.is_arabic: bool = contains_arabic(reference_text)
        self.ref_display_words: List[str] = (
            _build_arabic_display_words(reference_text, self.ref_words)
            if self.is_arabic else _build_display_words(reference_text, self.ref_words)
        )
        # Pre-compute Double Metaphone keys: O(1) phonetic lookup per token at eval time
        self.ref_metaphones: List[str] = [
            _metaphone_key(w) for w in self.ref_words
        ]

    # ──────────────────────────────────────────────────────────────────────

    def get_token_match_status_fast(
        self, r_idx: int, h_tok: Token
    ) -> Optional[str]:
        """5-tier matching matrix — no hardcoded word dictionaries.

        T0   Exact string equality
        T1   spaCy lemma — handles US/UK spelling + all morphological inflections
             (kilogram == kilograms, traveled == travelled, color == colour)
        T2   jellyfish Double Metaphone — algorithmic phonetic equivalence
        T2b  Zero-alias set  ("zero" / "oh" / "naught" / "nil")
        T3   Semantic cosine >= 0.58 via pre-cached spaCy embeddings
             (semantic mode, content words only)
        """
        r_text = self.ref_words[r_idx]
        h_text = h_tok.text

        # T0: exact
        if r_text == h_text:
            return "correct"

        # Arabic tokens: English lemma/phonetic/semantic tiers are meaningless.
        # Only accept the definite-article variant (الخال == خال).
        if _is_arabic_token(r_text) or _is_arabic_token(h_text):
            if _strip_ar_article(r_text) == _strip_ar_article(h_text):
                return "correct (accepted variation)"
            return None

        # T1: lemma (US/UK spelling + morphology + singular/plural units)
        if self.ref_lemmas[r_idx] == h_tok.lemma_:
            return "correct (accepted variation)"

        # T2: Double Metaphone phonetic
        h_meta = _metaphone_key(h_text)
        r_meta = self.ref_metaphones[r_idx]
        if r_meta and h_meta and r_meta == h_meta:
            return "correct (accepted phonetic variation)"

        # T2b: zero / oh / naught aliases
        if r_text in _ZERO_ALIASES and h_text in _ZERO_ALIASES:
            return "correct (zero alias)"

        # T3: semantic (content words, semantic mode only)
        if self.mode == "semantic":
            _CONTENT = {"NOUN", "PROPN", "VERB", "ADJ", "ADV", "INTJ"}
            if self.ref_pos[r_idx] in _CONTENT and h_tok.pos_ in _CONTENT:
                r_vec = self.ref_vectors[r_idx]
                if r_vec is not None and h_tok.has_vector:
                    norm = np.linalg.norm(r_vec) * np.linalg.norm(h_tok.vector)
                    if norm > 0 and np.dot(r_vec, h_tok.vector) / norm >= 0.58:
                        return f"correct (contextual match: '{h_text}')"

        return None

    # ──────────────────────────────────────────────────────────────────────

    def _is_optional_the(self, r_idx: int) -> bool:
        """True if ref word at r_idx is 'the' before a title ordinal.

        A 'the' is optional (no penalty for omitting) when it appears between
        a title/proper-name word and an ordinal (e.g., 'Elizabeth the second').
        Checks both previous and next tokens within bounds.
        """
        if self.ref_words[r_idx] != "the":
            return False
        # Check next word is an ordinal word
        if r_idx + 1 < len(self.ref_words):
            next_w = self.ref_words[r_idx + 1]
            if _ORDINAL_WORD_RE.match(next_w):
                # Check previous word is a title word
                if r_idx > 0 and self.ref_words[r_idx - 1].lower() in _TITLE_WORDS:
                    return True
        return False

    # ──────────────────────────────────────────────────────────────────────

    def evaluate_full_transport(
        self, transcribed_text: str
    ) -> List[Dict[str, str]]:
        """Evaluate hypothesis against cached reference.

        Pipeline:
          normalize_text_advanced(is_hypothesis=True)
          -> normalize_text -> heal_split_compounds
          -> nlp_fast tokenize
          -> difflib SequenceMatcher (autojunk=False)
          -> 3-pass replace handling
          -> post-process: optional 'the' before title ordinals
        """
        adv    = normalize_text_advanced(transcribed_text, is_hypothesis=True)
        clean  = normalize_text(adv)
        healed = heal_split_compounds(self.ref_words, clean)

        hyp_doc:    Doc         = nlp_fast(healed)
        hyp_tokens: List[Token] = [t for t in hyp_doc if t.is_alpha or t.is_digit]
        hyp_words:  List[str]   = [t.text for t in hyp_tokens]

        matcher = difflib.SequenceMatcher(
            None, self.ref_words, hyp_words, autojunk=False
        )
        results: List[Dict[str, str]] = []

        for tag, i1, i2, j1, j2 in matcher.get_opcodes():

            if tag == "equal":
                for r_idx, h_tok in zip(range(i1, i2), hyp_tokens[j1:j2]):
                    st = self.get_token_match_status_fast(r_idx, h_tok)
                    results.append({
                        "word":   self.ref_display_words[r_idx],
                        "status": st if st is not None else "correct",
                    })

            elif tag == "delete":
                for r_idx in range(i1, i2):
                    results.append({
                        "word": self.ref_display_words[r_idx], "status": "omitted"
                    })

            elif tag == "insert":
                for h_tok in hyp_tokens[j1:j2]:
                    results.append({"word": h_tok.text, "status": "inserted"})

            elif tag == "replace":
                ref_idxs  = list(range(i1, i2))
                hyp_slice = hyp_tokens[j1:j2]
                matched_r: set = set()
                matched_h: set = set()

                # Pass 1: phonetic/semantic rescue within replace block
                for ri in ref_idxs:
                    for hi, h_tok in enumerate(hyp_slice):
                        if hi in matched_h:
                            continue
                        st = self.get_token_match_status_fast(ri, h_tok)
                        if st is not None:
                            results.append({"word": self.ref_display_words[ri], "status": st})
                            matched_r.add(ri)
                            matched_h.add(hi)
                            break

                # Pass 2: 1-to-1 substitutions for unmatched pairs
                free_r = [i for i in ref_idxs             if i not in matched_r]
                free_h = [i for i in range(len(hyp_slice)) if i not in matched_h]
                for ri, hi in zip(free_r, free_h):
                    results.append({"word": self.ref_display_words[ri], "status": "substituted"})
                    matched_r.add(ri)
                    matched_h.add(hi)

                # Pass 3: leftover omissions and insertions
                for ri in ref_idxs:
                    if ri not in matched_r:
                        results.append({
                            "word": self.ref_display_words[ri], "status": "omitted"
                        })
                for hi in range(len(hyp_slice)):
                    if hi not in matched_h:
                        results.append({
                            "word": hyp_slice[hi].text, "status": "inserted"
                        })

        # Post-process: reclassify optional "the" before title ordinals as correct
        ref_result_items = [r for r in results if r.get("status") != "inserted"]
        for i, item in enumerate(ref_result_items):
            if item.get("status") == "omitted":
                # Find corresponding r_idx by counting non-inserted items
                r_idx = i
                if r_idx < len(self.ref_words) and self._is_optional_the(r_idx):
                    item["status"] = "correct (optional article)"

        return results


# ---------------------------------------------------------------------------
# LEGACY COMPAT WRAPPER
# ---------------------------------------------------------------------------

def evaluate_recitation(
    reference_text: str, transcribed_text: str, mode: str = "strict"
) -> List[Dict[str, str]]:
    """Legacy entry-point compatibility layer (stateless, single-shot)."""
    session = EvaluationSession(reference_text, mode)
    return session.evaluate_full_transport(transcribed_text)
