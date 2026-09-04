// Dynamic User Text Parsing & Sentence Splitting Engine for Recitation Practice
// All practice questions, word chips, and blank slots are generated strictly from the user's inputted text.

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
  return (w || "")
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "")
    .replace(/[^a-z0-9']/g, "");
}

/**
 * Tokenize a sentence into words with attached static punctuation.
 * Standalone punctuation marks are never treated as separate words or blank slots.
 */
export function parseSentenceTokens(sentenceText) {
  if (!sentenceText || !sentenceText.trim()) return [];

  const rawChunks = sentenceText.trim().split(/\s+/).filter(Boolean);
  const tokens = [];

  for (let i = 0; i < rawChunks.length; i++) {
    const chunk = rawChunks[i];

    // Find the first and last alphanumeric character index in chunk
    const firstAlphaIdx = chunk.search(/[a-zA-Z0-9]/);
    if (firstAlphaIdx === -1) {
      // Standalone punctuation chunk (e.g. "—", "...")
      if (tokens.length > 0) {
        tokens[tokens.length - 1].trailingPunct += " " + chunk;
      }
      continue;
    }

    let lastAlphaIdx = chunk.length - 1;
    while (lastAlphaIdx >= 0 && !/[a-zA-Z0-9]/.test(chunk[lastAlphaIdx])) {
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
      letterCount: word.replace(/[^a-zA-Z0-9]/g, "").length || word.length,
    });
  }

  return tokens;
}

/**
 * Split any user text into clean sequential sentences
 */
export function splitIntoSentences(text) {
  if (!text || !text.trim()) return [];

  // Match sentences ending in punctuation (. ! ? ; \n)
  const rawSegments = text
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.?!;])\s+|\n+/)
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
    const wordCount = buffer.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 3 || /[.?!]$/.test(buffer)) {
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
  const targetTokens = new Set(
    (targetText.toLowerCase().match(/\b[a-z']+\b/g) || [])
  );

  // Pick candidates from other sentences in the user's text (plausible context words)
  const contextCandidates = allTextWords.filter(
    (w) => w.length > 3 && !targetTokens.has(w.toLowerCase())
  );

  // Combine with general vocabulary pool
  const pool = Array.from(new Set([...contextCandidates, ...COMMON_DISTRACTOR_POOL]))
    .filter((w) => !targetTokens.has(w.toLowerCase()));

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
  const allWords = Array.from(new Set(rawText.toLowerCase().match(/\b[a-z']+\b/g) || []));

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
