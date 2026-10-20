// Shared Arabic / RTL helpers for the whole recitation workflow
// (UI direction, speech recognition language, TTS language, text normalization).
//
// NOTE: `normalizeArabic` is meant for MATCHING / ALIGNMENT only — never for display,
// so diacritics on the reference text are preserved on screen.

/** Any Arabic-script character (Arabic, Supplement, Extended-A, Presentation Forms). */
export const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsArabic(text) {
  return !!text && ARABIC_CHAR_REGEX.test(text);
}

/** "rtl" when the text contains Arabic, otherwise "ltr". */
export function getTextDir(text) {
  return containsArabic(text) ? "rtl" : "ltr";
}

/** BCP-47 language tag for Web Speech (recognition + synthesis). */
export function getSpeechLang(text) {
  return containsArabic(text) ? "ar-SA" : "en-US";
}

/** Props to spread on any text container so Arabic flows right-to-left. */
export function getDirProps(text) {
  return containsArabic(text)
    ? { dir: "rtl", style: { direction: "rtl", textAlign: "right" } }
    : { dir: "ltr" };
}

/**
 * Arabic normalization for matching:
 *  - strip Tashkeel/Harakat (fatha, damma, kasra, sukun, shadda, tanween) and Quranic marks
 *  - strip Tatweel (kashida)
 *  - أ إ آ ٱ -> ا
 *  - ة -> ه        (consistent on both sides of the comparison)
 *  - ى -> ي
 *  - ؤ -> و, ئ -> ي (ASR frequently drops hamza)
 *  - strip Arabic (؟ ، ؛) and Latin (? , . ! " ') punctuation + bidi control marks
 *  - map Arabic-Indic digits to ASCII digits
 */
export function normalizeArabic(text) {
  if (!text) return "";
  return String(text)
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0624/g, "\u0648")
    .replace(/\u0626/g, "\u064A")
    .replace(/\u06CC/g, "\u064A")
    .replace(/\u06A9/g, "\u0643")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Language-aware single-word normalization used for word-level comparison.
 * Arabic -> normalizeArabic; everything else -> lowercase, punctuation stripped (apostrophes kept).
 */
export function normalizeWordForMatch(word) {
  const w = word || "";
  if (containsArabic(w)) {
    return normalizeArabic(w).replace(/\s+/g, "");
  }
  return w
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "")
    .replace(/[^\p{L}\p{N}']/gu, "");
}

/**
 * Normalize a whole text for matching (Arabic-aware), returning an array of tokens.
 */
export function tokenizeForMatch(text) {
  if (!text) return [];
  if (containsArabic(text)) {
    return normalizeArabic(text).split(" ").filter(Boolean);
  }
  return text
    .split(/\s+/)
    .map(normalizeWordForMatch)
    .filter(Boolean);
}

/**
 * Computes real-time word alignment for Live Recitation mode.
 * Matches spoken tokens sequentially against display reference words,
 * applying Arabic normalization (harakat removal, hamza normalization,
 * definite article al- equivalence), with safe exception handling.
 */
export function computeLiveWordStatus(rawRefWords = [], spokenText = "", existingStatuses = []) {
  try {
    if (!rawRefWords || rawRefWords.length === 0) return [];
    const spokenTokens = tokenizeForMatch(spokenText);
    let spokenIdx = 0;

    return rawRefWords.map((displayWord, refIdx) => {
      // Preserve words that were revealed or hinted via assistant buttons or overridden by user
      const prevItem = existingStatuses && existingStatuses[refIdx];
      if (prevItem?.status === "revealed" || prevItem?.status === "hinted" || prevItem?.overridden) {
        return prevItem;
      }

      const normRef = normalizeWordForMatch(displayWord);

      // If there are spoken tokens available to match against
      if (spokenIdx < spokenTokens.length) {
        const normSpoken = spokenTokens[spokenIdx];

        // Match check: exact normalized match or Arabic definite article (ال) tolerance
        const isDirectMatch =
          normRef === normSpoken ||
          (normRef.startsWith("ال") && normRef.slice(2) === normSpoken) ||
          (normSpoken.startsWith("ال") && normSpoken.slice(2) === normRef);

        if (isDirectMatch) {
          spokenIdx++;
          return {
            word: displayWord,
            status: "correct",
            spoken: normSpoken,
          };
        }

        // Lookahead 1 spoken token to tolerate brief filler sounds or stutter
        const nextSpoken = spokenTokens[spokenIdx + 1];
        const isNextMatch =
          nextSpoken &&
          (normRef === nextSpoken ||
            (normRef.startsWith("ال") && normRef.slice(2) === nextSpoken) ||
            (nextSpoken.startsWith("ال") && nextSpoken.slice(2) === normRef));

        if (isNextMatch) {
          spokenIdx += 2;
          return {
            word: displayWord,
            status: "correct",
            spoken: nextSpoken,
          };
        }

        // Word pronounced differently (substituted)
        spokenIdx++;
        return {
          word: displayWord,
          status: "substituted",
          spoken: normSpoken,
        };
      }

      // Remaining words awaiting recitation
      return {
        word: displayWord,
        status: "pending",
      };
    });
  } catch (err) {
    console.error("[ArabicText] Error in computeLiveWordStatus:", err);
    // Safe fallback to prevent breaking the render loop
    return (rawRefWords || []).map((w, idx) => existingStatuses?.[idx] || { word: w, status: "pending" });
  }
}
