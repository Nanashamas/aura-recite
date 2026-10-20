// Dynamic User Text Parsing & Sentence Splitting Engine for Recitation Practice
// All practice questions, word chips, and blank slots are generated strictly from the user's inputted text.
import { containsArabic, normalizeWordForMatch } from "@/lib/arabicText";

// Unicode-aware "is part of a word" test (letters, digits, combining marks such as Arabic harakat)
const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;

const ARABIC_DISTRACTOR_POOL = [
  "\u0627\u0644\u062D\u0642", "\u0627\u0644\u0635\u0628\u0631", "\u0627\u0644\u0646\u0648\u0631", "\u0627\u0644\u0639\u0644\u0645", "\u0627\u0644\u062D\u0643\u0645\u0629", "\u0627\u0644\u062E\u064A\u0631",
  "\u0627\u0644\u0623\u0645\u0644", "\u0627\u0644\u062D\u064A\u0627\u0629", "\u0627\u0644\u0642\u0644\u0628", "\u0627\u0644\u0633\u0644\u0627\u0645", "\u0627\u0644\u0625\u064A\u0645\u0627\u0646", "\u0627\u0644\u0637\u0631\u064A\u0642",
  "\u0627\u0644\u0639\u062F\u0644", "\u0627\u0644\u0631\u062D\u0645\u0629", "\u0627\u0644\u0634\u0643\u0631", "\u0627\u0644\u0646\u0627\u0633", "\u0627\u0644\u062F\u0646\u064A\u0627", "\u0627\u0644\u0642\u0648\u0629",
];

const COMMON_DISTRACTOR_POOL = [
  "forever", "indeed", "together", "always", "steadfast", "courage", "wisdom", 
  "silence", "destiny", "beyond", "journey", "within", "noble", "clarity", 
  "eternal", "purpose", "grace", "resolve", "radiance", "boundless", "virtue",
  "honor", "patience", "strength", "harmony", "vision", "faith", "beacon",
  "legacy", "valiant", "infinite", "triumph", "essence", "wonder", "abide"
];

/**
 * Clean word comparison helper
 * Strips surrounding punctuation, quotes, and normalizes
 */
export function cleanWord(w) {
  // Language-aware: Arabic strips harakat/tatweel/hamza variants; Latin keeps apostrophes.
  return normalizeWordForMatch(w);
}

/**
 * Tokenize a sentence into words with attached static punctuation.
 * Standalone punctuation marks are never treated as separate words or blank slots.
 */
export function parseSentenceTokens(sentenceText) {
  if (!sentenceText || !sentenceText.trim()) return [];

  const rawChunks = sentenceText
    .replace(/[\u2014\u2013\-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const tokens = [];

  for (let i = 0; i < rawChunks.length; i++) {
    const chunk = rawChunks[i];

    // Find the first and last alphanumeric character index in chunk
    const firstAlphaIdx = chunk.search(WORD_CHAR_RE);
    if (firstAlphaIdx === -1) {
      // Standalone punctuation chunk (e.g. "—", "...")
      if (tokens.length > 0) {
        tokens[tokens.length - 1].trailingPunct += " " + chunk;
      }
      continue;
    }

    let lastAlphaIdx = chunk.length - 1;
    while (lastAlphaIdx >= 0 && !WORD_CHAR_RE.test(chunk[lastAlphaIdx])) {
      lastAlphaIdx--;
    }

    let leading = chunk.substring(0, firstAlphaIdx);
    if (leading.endsWith("'") && firstAlphaIdx > 0) {
      // Handle contractions like 'tis or 'cause
      leading = leading.slice(0, -1);
    }

    const trailing = chunk.substring(lastAlphaIdx + 1);
    const word = chunk.substring(leading.length, chunk.length - trailing.length);

    tokens.push({
      id: `token-${tokens.length}-${word}`,
      index: tokens.length,
      word: word,
      leadingPunct: leading,
      trailingPunct: trailing,
      cleanWord: cleanWord(word),
      letterCount: word.replace(/[^\p{L}\p{N}]/gu, "").length || word.length,
    });
  }

  return tokens;
}

/**
 * Split any user text into clean sequential sentences
 */
export function splitIntoSentences(text) {
  if (!text || !text.trim()) return [];

  // Match sentences ending in punctuation (. ! ? ; \n) incl. Arabic question mark / semicolon (؟ ؛)
  const rawSegments = text
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.?!;\u061F\u061B\u06D4])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const sentences = [];
  let buffer = "";

  for (const seg of rawSegments) {
    if (buffer) {
      buffer += " " + seg;
    } else {
      buffer = seg;
    }

    // Ensure a sentence has at least 3 words or ends with clear punctuation before making it a standalone unit
    const wordCount = buffer.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean).length;
    if (wordCount >= 3 || /[.?!\u061F\u06D4]$/.test(buffer)) {
      sentences.push(buffer);
      buffer = "";
    }
  }

  if (buffer.trim()) {
    if (sentences.length > 0) {
      sentences[sentences.length - 1] += " " + buffer;
    } else {
      sentences.push(buffer);
    }
  }

  return sentences.filter((s) => s.trim().length > 0);
}

/**
 * Generate 2-3 smart distractor words for a target sentence
 */
export function getDistractorsForTarget(targetText, allTextWords = [], count = 3) {
  const arabic = containsArabic(targetText);
  const targetTokens = new Set(
    (targetText.match(/[\p{L}\p{M}']+/gu) || []).map((w) => cleanWord(w))
  );

  // Pick candidates from other sentences in the user's text (plausible context words)
  const contextCandidates = allTextWords.filter(
    (w) => w.length > 3 && !targetTokens.has(cleanWord(w))
  );

  // Combine with a general vocabulary pool in the SAME language as the target
  const basePool = arabic ? ARABIC_DISTRACTOR_POOL : COMMON_DISTRACTOR_POOL;
  const pool = Array.from(new Set([...contextCandidates, ...basePool]))
    .filter((w) => !targetTokens.has(cleanWord(w)));

  // Shuffle and pick
  return pool.sort(() => 0.5 - Math.random()).slice(0, count);
}

/**
 * Dynamically parse user reference text into sequential practice units
 * Generates units strictly from the user's input.
 */
export function parseCustomTextToPracticeUnits(text, title = "My Reference Material") {
  if (!text || !text.trim()) return null;

  const rawText = text.trim();
  const sentences = splitIntoSentences(rawText);

  if (sentences.length === 0) return null;

  // Extract all pure words from the user's text for intelligent distractor generation
  const allWords = Array.from(new Set(rawText.toLowerCase().match(/[\p{L}\p{M}']+/gu) || []));

  const units = [];

  if (sentences.length === 1) {
    const rawTokens = parseSentenceTokens(sentences[0]);
    if (rawTokens.length >= 7) {
      const mid = Math.floor(rawTokens.length / 2);
      const anchorTokens = rawTokens.slice(0, mid);
      const targetTokens = rawTokens.slice(mid);
      
      const anchor = anchorTokens.map(t => `${t.leadingPunct}${t.word}${t.trailingPunct}`).join(" ") + "...";
      const target = targetTokens.map(t => `${t.leadingPunct}${t.word}${t.trailingPunct}`).join(" ");
      
      units.push({
        id: "unit-1",
        anchor,
        target,
        distractors: getDistractorsForTarget(target, allWords),
      });
    } else {
      units.push({
        id: "unit-1",
        anchor: "Opening Recitation Line:",
        target: sentences[0],
        distractors: getDistractorsForTarget(sentences[0], allWords),
      });
    }
  } else {
    // Multi-sentence: progress sequentially through every sentence provided by the user
    for (let i = 0; i < sentences.length; i++) {
      const anchor = i === 0 ? "Opening of Passage:" : sentences[i - 1];
      const target = sentences[i];
      units.push({
        id: `unit-${i + 1}`,
        anchor,
        target,
        distractors: getDistractorsForTarget(target, allWords),
      });
    }
  }

  return {
    id: "user-passage-" + Date.now(),
    title: title || "My Reference Material",
    author: "User Provided Text",
    description: `${units.length} sequential sentence${units.length > 1 ? "s" : ""} generated from your reference text.`,
    units,
  };
}
