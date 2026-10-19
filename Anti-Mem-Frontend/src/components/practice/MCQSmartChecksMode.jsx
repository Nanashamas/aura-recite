"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  CircleCheck,
  CircleX,
  AlertTriangle,
  AudioLines,
  VolumeX,
  ArrowRight,
  Zap,
  BrainCog,
  TriangleAlert,
  BadgeCheck,
  ChevronsRight,
  Link2,
  PenLine,
  FlipHorizontal2,
  ScanSearch,
  CheckCircle2,
} from "lucide-react";
import {
  splitIntoSentences,
  parseSentenceTokens,
  getDistractorsForTarget,
  cleanWord,
} from "@/lib/samplePassages";
import {
  playSuccessChime,
  playErrorBuzz,
  playTapSound,
  speakAnchorText,
  stopSpeaking,
} from "@/lib/soundFx";

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────
const MICRO_ENCOURAGEMENTS = [
  "Spot on! 🎯",
  "Super sharp! ✨",
  "Keep it going! 🔥",
  "Brilliant recall! 💡",
  "Flawless! ⭐",
  "Nailed it! 🏆",
  "Outstanding! 🌟",
  "Perfect pick! 💎",
];

const QUESTION_TYPES = ["nextLine", "missingWord", "trueFalse", "spotAuthentic"];
const TOTAL_QUESTIONS = 10; // Questions per session

// ─────────────────────────────────────────────
// Question Generators
// ─────────────────────────────────────────────

/**
 * Inject a subtle error into a sentence by swapping one content word with a distractor.
 */
function injectError(sentence, allWords) {
  const tokens = parseSentenceTokens(sentence);
  const contentTokens = tokens.filter(
    (t) => t.word.length > 3 && !/^(the|and|for|that|this|with|from|they|their|have|been|will|would|could|should)$/i.test(t.word)
  );
  if (contentTokens.length === 0) return { errorSentence: sentence, correctWord: null, errorWord: null, tokenIndex: -1 };

  const target = contentTokens[Math.floor(Math.random() * contentTokens.length)];
  const distractors = getDistractorsForTarget(sentence, allWords, 1);
  const errorWord = distractors[0] || "nothing";

  const rebuilt = tokens
    .map((t) => `${t.leadingPunct}${t.id === target.id ? errorWord : t.word}${t.trailingPunct}`)
    .join(" ");

  return {
    errorSentence: rebuilt,
    correctWord: target.word,
    errorWord,
    tokenIndex: target.index,
  };
}

/**
 * Create a subtly mutated variant of a sentence for "Spot Authentic" question.
 */
function mutateSentence(sentence, allWords) {
  const tokens = parseSentenceTokens(sentence);
  if (tokens.length < 3) return sentence + " [altered]";

  const strategy = Math.floor(Math.random() * 3);

  if (strategy === 0) {
    // Swap two adjacent content words
    const indices = tokens
      .map((t, i) => (t.word.length > 2 ? i : -1))
      .filter((i) => i >= 0 && i < tokens.length - 1);
    if (indices.length > 0) {
      const i = indices[Math.floor(Math.random() * indices.length)];
      const copy = [...tokens];
      [copy[i], copy[i + 1]] = [copy[i + 1], copy[i]];
      return copy.map((t) => `${t.leadingPunct}${t.word}${t.trailingPunct}`).join(" ");
    }
  }

  if (strategy === 1) {
    // Replace one word with a distractor
    const contentIdxs = tokens
      .map((t, i) => (t.word.length > 3 ? i : -1))
      .filter((i) => i >= 0);
    if (contentIdxs.length > 0) {
      const i = contentIdxs[Math.floor(Math.random() * contentIdxs.length)];
      const repl = getDistractorsForTarget(sentence, allWords, 1)[0] || "indeed";
      return tokens
        .map((t, idx) => `${t.leadingPunct}${idx === i ? repl : t.word}${t.trailingPunct}`)
        .join(" ");
    }
  }

  // strategy 2: omit a preposition / short function word
  const funcIdx = tokens.findIndex((t) =>
    /^(in|on|at|of|to|for|by|as|an|a)$/i.test(t.word)
  );
  if (funcIdx >= 0) {
    return tokens
      .filter((_, i) => i !== funcIdx)
      .map((t) => `${t.leadingPunct}${t.word}${t.trailingPunct}`)
      .join(" ");
  }

  // fallback: append a word
  return sentence + " always";
}

/**
 * Build the full question bank from the user's sentences.
 * Returns an array of question objects (up to TOTAL_QUESTIONS, cycling if needed).
 */
function buildQuestions(sentences, allWords) {
  if (!sentences || sentences.length < 2) return [];

  const questions = [];

  // Generate candidates for each type
  const shuffle = (arr) => [...arr].sort(() => 0.5 - Math.random());
  const shuffledSentences = shuffle([...sentences]);

  for (let i = 0; i < shuffledSentences.length; i++) {
    const sentence = shuffledSentences[i];
    const otherSentences = sentences.filter((s) => s !== sentence);
    if (otherSentences.length < 1) continue;

    const type = QUESTION_TYPES[i % QUESTION_TYPES.length];

    if (type === "nextLine") {
      const idx = sentences.indexOf(sentence);
      const nextSentence = sentences[idx + 1];
      if (!nextSentence) continue;

      // 3 distractor sentences from the pool
      const distractorSentences = shuffle(otherSentences.filter((s) => s !== nextSentence)).slice(0, 3);
      if (distractorSentences.length < 3) continue;

      const options = shuffle([nextSentence, ...distractorSentences]);

      questions.push({
        id: `q-nextLine-${i}`,
        type: "nextLine",
        anchor: sentence,
        question: "What line comes next?",
        options,
        correct: nextSentence,
      });
    } else if (type === "missingWord") {
      const tokens = parseSentenceTokens(sentence);
      const contentTokens = tokens.filter((t) => t.word.length > 3);
      if (contentTokens.length === 0) continue;

      const blankToken = contentTokens[Math.floor(Math.random() * contentTokens.length)];
      const displaySentence = tokens
        .map((t) =>
          t.id === blankToken.id
            ? `${t.leadingPunct}____${t.trailingPunct}`
            : `${t.leadingPunct}${t.word}${t.trailingPunct}`
        )
        .join(" ");

      const distractors = getDistractorsForTarget(sentence, allWords, 3);
      const options = shuffle([blankToken.word, ...distractors.slice(0, 3)]);

      questions.push({
        id: `q-missingWord-${i}`,
        type: "missingWord",
        displaySentence,
        question: "Select the missing word to complete the sentence:",
        options,
        correct: blankToken.word,
        correctClean: blankToken.cleanWord,
      });
    } else if (type === "trueFalse") {
      const injectError_ = Math.random() > 0.4; // 60% chance sentence has an error

      if (injectError_) {
        const { errorSentence, correctWord, errorWord } = injectError(sentence, allWords);
        if (!correctWord) {
          // Couldn't inject — use as true sentence
          questions.push({
            id: `q-trueFalse-${i}`,
            type: "trueFalse",
            displaySentence: sentence,
            question: "Is this sentence recited correctly?",
            isCorrect: true,
            correctWord: null,
            errorWord: null,
            correctionOptions: [],
          });
        } else {
          // Build correction options
          const correctionDistractors = getDistractorsForTarget(sentence, allWords, 3);
          const correctionOptions = shuffle([correctWord, ...correctionDistractors.slice(0, 3)]);
          questions.push({
            id: `q-trueFalse-${i}`,
            type: "trueFalse",
            displaySentence: errorSentence,
            question: "Is this sentence recited correctly?",
            isCorrect: false,
            correctWord,
            errorWord,
            correctionOptions,
          });
        }
      } else {
        questions.push({
          id: `q-trueFalse-${i}`,
          type: "trueFalse",
          displaySentence: sentence,
          question: "Is this sentence recited correctly?",
          isCorrect: true,
          correctWord: null,
          errorWord: null,
          correctionOptions: [],
        });
      }
    } else if (type === "spotAuthentic") {
      // Generate 3 mutated variants
      const mutants = [];
      const usedMutations = new Set([sentence]);
      for (let m = 0; m < 3; m++) {
        let attempt = mutateSentence(sentence, allWords);
        let tries = 0;
        while (usedMutations.has(attempt) && tries < 5) {
          attempt = mutateSentence(sentence, allWords);
          tries++;
        }
        usedMutations.add(attempt);
        mutants.push(attempt);
      }

      const options = shuffle([sentence, ...mutants]);

      questions.push({
        id: `q-spotAuthentic-${i}`,
        type: "spotAuthentic",
        question: "Which version is 100% authentic?",
        options,
        correct: sentence,
      });
    }
  }

  // Trim / pad to TOTAL_QUESTIONS
  const result = shuffle(questions).slice(0, TOTAL_QUESTIONS);
  return result;
}

// ─────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────

function QuestionHeader({ type }) {
  const labels = {
    nextLine:      { Icon: Link2,          label: "Next Line",          color: "text-fuchsia-400",   bg: "bg-fuchsia-500/15 border-fuchsia-500/40" },
    missingWord:   { Icon: PenLine,        label: "Missing Word",       color: "text-pink-400",      bg: "bg-pink-500/15 border-pink-500/40" },
    trueFalse:     { Icon: FlipHorizontal2,label: "True / False",        color: "text-[#E04D75]",   bg: "bg-[#E04D75]/15 border-[#E04D75]/40" },
    spotAuthentic: { Icon: ScanSearch,     label: "Spot the Authentic", color: "text-pink-400", bg: "bg-pink-500/15 border-pink-500/40" },
  };
  const { Icon, label, color, bg } = labels[type] || {};
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest border ${bg} ${color}`}>
      <Icon className="w-2.5 h-2.5" />
      {label}
    </span>
  );
}

function AudioPlayButton({ text, isDarkMode }) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speed, setSpeed] = useState(1);

  const handlePlay = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    speakAnchorText(
      text,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false)
    );
  };

  const handleSpeedToggle = (e) => {
    e.stopPropagation();
    setSpeed((prev) => (prev === 1 ? 0.75 : 1));
  };

  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={handlePlay}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
          isSpeaking
            ? "bg-[#E04D75] text-white border-[#E04D75] shadow-[0_0_15px_rgba(224,77,117,0.4)]"
            : "bg-[#E04D75]/10 text-[#E04D75] border-[#E04D75]/30 hover:bg-[#C83B61]/20"
        }`}
      >
        {isSpeaking ? (
          <VolumeX className="w-3.5 h-3.5" />
        ) : (
          <AudioLines className="w-3.5 h-3.5" />
        )}
        <span>{isSpeaking ? "Stop" : "Play Audio"}</span>
      </button>
      <button
        onClick={handleSpeedToggle}
        className="px-2 py-1 rounded-lg text-[10px] font-bold text-[#7A526A] border border-[#F3BDCB] hover:border-[#E04D75]/40 hover:text-[#E04D75] transition-all cursor-pointer"
      >
        {speed}x
      </button>
    </div>
  );
}

function OptionCard({ text, state, onClick, disabled, showIndex }) {
  // state: "idle" | "correct" | "wrong" | "reveal"
  const baseClasses =
    "w-full text-left py-2 px-3 sm:px-3.5 rounded-xl border text-xs sm:text-sm leading-snug font-medium transition-all duration-200 relative overflow-hidden";

  const stateClasses = {
    idle: `cursor-pointer bg-white border-[#F3BDCB] text-[#2C1A2E] hover:bg-[#C83B61]/8 hover:border-[#E04D75]/40 hover:text-[#2C1A2E] active:scale-[0.98]`,
    correct: `cursor-default bg-pink-500/15 border-pink-500/70 text-pink-200 shadow-[0_0_15px_rgba(236,72,153,0.15)]`,
    wrong: `shake cursor-default bg-rose-500/15 border-rose-500/60 text-rose-300`,
    reveal: `cursor-default bg-pink-500/10 border-pink-500/50 text-pink-300`,
    disabled: `cursor-default bg-white/[0.02] border-[#F3B2C0]/5 text-[#7A526A] opacity-60`,
  };

  const finalState = disabled && state === "idle" ? "disabled" : state;

  return (
    <button
      onClick={!disabled || state === "idle" ? onClick : undefined}
      disabled={disabled && state !== "idle"}
      className={`${baseClasses} ${stateClasses[finalState] || stateClasses.idle}`}
    >
      {showIndex && (
        <span className="absolute top-2 right-2.5 text-[10px] font-mono text-[#7A526A]">
          {String.fromCharCode(65 + showIndex - 1)}
        </span>
      )}
      {state === "correct" && (
        <CircleCheck className="w-3.5 h-3.5 text-pink-400 inline-block mr-1.5 flex-shrink-0" />
      )}
      {state === "wrong" && (
        <CircleX className="w-3.5 h-3.5 text-rose-400 inline-block mr-1.5 flex-shrink-0" />
      )}
      {state === "reveal" && (
        <BadgeCheck className="w-3.5 h-3.5 text-pink-400 inline-block mr-1.5 flex-shrink-0" />
      )}
      {text}
    </button>
  );
}

// ─────────────────────────────────────────────
// Question Renderers
// ─────────────────────────────────────────────

function NextLineMCQ({ question, onAnswer, isDarkMode }) {
  const [selected, setSelected] = useState(null);
  const [answered, setAnswered] = useState(false);

  const handleSelect = (option) => {
    if (answered) return;
    setSelected(option);
    setAnswered(true);
    const isCorrect = option === question.correct;
    if (isCorrect) {
      playSuccessChime();
    } else {
      playErrorBuzz();
    }
    setTimeout(() => onAnswer(isCorrect), 1800);
  };

  const getState = (option) => {
    if (!answered) return "idle";
    if (option === question.correct) return selected === option ? "correct" : "reveal";
    if (option === selected) return "wrong";
    return "idle";
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Anchor sentence */}
      <div className={`py-2 px-3 rounded-xl border ${isDarkMode ? "bg-[#2C1A2E]/60 border-white/[0.08]" : "bg-white/80 border-[#E04D75]/30"}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-semibold text-[#7A526A] uppercase tracking-wider">Current Line:</span>
          <AudioPlayButton text={question.anchor} isDarkMode={isDarkMode} />
        </div>
        <p dir="auto" className="text-xs sm:text-sm font-serif italic leading-relaxed text-[#2C1A2E]">
          {`"${question.anchor}"`}
        </p>
      </div>

      {/* Question */}
      <p className="text-xs sm:text-sm font-semibold text-[#7A526A] px-1">{question.question}</p>

      {/* Options */}
      <div className="flex flex-col gap-2">
        {question.options.map((option, i) => (
          <OptionCard
            key={`${option}-${i}`}
            text={option}
            state={getState(option)}
            onClick={() => handleSelect(option)}
            disabled={answered}
            showIndex={i + 1}
          />
        ))}
      </div>
    </div>
  );
}

function MissingWordMCQ({ question, onAnswer, isDarkMode }) {
  const [selected, setSelected] = useState(null);
  const [answered, setAnswered] = useState(false);

  const handleSelect = (option) => {
    if (answered) return;
    setSelected(option);
    setAnswered(true);
    const isCorrect = cleanWord(option) === (question.correctClean || cleanWord(question.correct));
    if (isCorrect) {
      playSuccessChime();
    } else {
      playErrorBuzz();
    }
    setTimeout(() => onAnswer(isCorrect), 1800);
  };

  const getState = (option) => {
    if (!answered) return "idle";
    const isCorrectOption = cleanWord(option) === (question.correctClean || cleanWord(question.correct));
    if (isCorrectOption) return selected === option ? "correct" : "reveal";
    if (option === selected) return "wrong";
    return "idle";
  };

  // Highlight the blank in the sentence
  const renderSentence = (text) => {
    const parts = text.split("____");
    return parts.map((part, i) => (
      <React.Fragment key={i}>
        {part}
        {i < parts.length - 1 && (
          <span className="inline-block mx-1 px-2 py-0.5 rounded-lg bg-[#E04D75]/20 border border-[#E04D75]/50 text-[#E04D75] font-bold min-w-[50px] text-xs text-center">
            ____
          </span>
        )}
      </React.Fragment>
    ));
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Sentence with blank */}
      <div className={`py-2 px-3 rounded-xl border ${isDarkMode ? "bg-[#2C1A2E]/60 border-white/[0.08]" : "bg-white/80 border-[#E04D75]/30"}`}>
        <p dir="auto" className="text-xs sm:text-sm font-serif leading-relaxed text-[#2C1A2E]">
          {renderSentence(question.displaySentence)}
        </p>
      </div>

      {/* Question */}
      <p className="text-xs sm:text-sm font-semibold text-[#7A526A] px-1">{question.question}</p>

      {/* Options grid */}
      <div className="grid grid-cols-2 gap-2">
        {question.options.map((option, i) => (
          <OptionCard
            key={`${option}-${i}`}
            text={option}
            state={getState(option)}
            onClick={() => handleSelect(option)}
            disabled={answered}
            showIndex={i + 1}
          />
        ))}
      </div>
    </div>
  );
}

function TrueFalseMCQ({ question, onAnswer, isDarkMode }) {
  const [tfAnswer, setTfAnswer] = useState(null); // true | false | null
  const [correctionSelected, setCorrectionSelected] = useState(null);
  const [phase, setPhase] = useState("tf"); // "tf" | "correction" | "done"

  const handleTF = (userSaysTrue) => {
    if (phase !== "tf") return;
    playTapSound();
    setTfAnswer(userSaysTrue);

    if (userSaysTrue === true && question.isCorrect === true) {
      // ── CASE 4: Said True, it IS correct → full points, auto-advance
      playSuccessChime();
      setPhase("done");
      setTimeout(() => onAnswer(true), 1900);

    } else if (userSaysTrue === false && question.isCorrect === false) {
      // ── CASE 1: Said False, it HAS an error → partial win, now pick the fix
      playSuccessChime();
      setPhase("correction");

    } else if (userSaysTrue === true && question.isCorrect === false) {
      // ── CASE 2: Said True but it's wrong → incorrect, reveal error inline
      playErrorBuzz();
      setPhase("done");
      setTimeout(() => onAnswer(false), 2200);

    } else {
      // ── CASE 3: Said False but it's actually correct → incorrect
      playErrorBuzz();
      setPhase("done");
      setTimeout(() => onAnswer(false), 2200);
    }
  };

  const handleCorrection = (word) => {
    if (phase !== "correction") return;
    setCorrectionSelected(word);
    const correct = cleanWord(word) === cleanWord(question.correctWord);
    if (correct) {
      playSuccessChime();
    } else {
      playErrorBuzz();
    }
    setPhase("done");
    setTimeout(() => onAnswer(correct), 1900);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* ── Sentence display ──────────────────────────────── */}
      <div className={`py-2 px-3 rounded-xl border ${isDarkMode ? "bg-[#2C1A2E]/60 border-white/[0.08]" : "bg-white/80 border-[#E04D75]/30"}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-semibold text-[#7A526A] uppercase tracking-wider">Evaluate this line:</span>
          <AudioPlayButton text={question.displaySentence} isDarkMode={isDarkMode} />
        </div>
        <p dir="auto" className={`text-xs sm:text-sm font-serif italic leading-relaxed ${
          phase === "done" && tfAnswer === true && !question.isCorrect
            ? "text-rose-300"
            : "text-[#2C1A2E]"
        }`}>
          {`"${question.displaySentence}"`}
        </p>
      </div>

      {/* ── Question prompt ───────────────────────────────── */}
      <p className="text-xs sm:text-sm font-semibold text-[#7A526A] px-1">{question.question}</p>

      {/* ── True / False buttons ──────────────────────────── */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "True — correct",    val: true,  Icon: CircleCheck },
          { label: "False — error", val: false, Icon: CircleX },
        ].map(({ label, val, Icon }) => {
          let state = "idle";
          if (tfAnswer !== null) {
            const userPicked = val === tfAnswer;
            const isRightAnswer = val === question.isCorrect;
            if (userPicked && isRightAnswer)  state = "correct";
            else if (userPicked && !isRightAnswer) state = "wrong";
            else if (!userPicked && isRightAnswer) state = "reveal";
          }
          const isDisabled = phase !== "tf";
          return (
            <button
              key={String(val)}
              onClick={() => handleTF(val)}
              disabled={isDisabled}
              className={`flex items-center gap-2 py-2 px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-all duration-200 w-full text-left ${
                isDisabled && state === "idle"
                  ? "cursor-default bg-white/[0.02] border-[#F3B2C0]/5 text-[#7A526A] opacity-50"
                  : state === "correct"
                  ? "cursor-default bg-pink-500/15 border-pink-500/70 text-pink-200 shadow-[0_0_15px_rgba(236,72,153,0.15)]"
                  : state === "wrong"
                  ? "shake cursor-default bg-rose-500/15 border-rose-500/60 text-rose-300"
                  : state === "reveal"
                  ? "cursor-default bg-pink-500/10 border-pink-500/40 text-pink-300"
                  : "cursor-pointer bg-white border-[#F3BDCB] text-[#2C1A2E] hover:bg-[#C83B61]/8 hover:border-[#E04D75]/40 hover:text-[#2C1A2E] active:scale-[0.98]"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${
                state === "correct" || state === "reveal" ? "text-pink-400"
                : state === "wrong" ? "text-rose-400"
                : val ? "text-pink-500/50" : "text-rose-500/50"
              }`} />
              {label}
            </button>
          );
        })}
      </div>

      {/* ── CASE 1: User said False (correct) → Pick the right word ── */}
      {phase === "correction" && (
        <div className="fade-slide-up p-2.5 px-3 rounded-xl border border-[#E04D75]/30 bg-[#E04D75]/5 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#E04D75] flex items-center gap-1.5">
            <ScanSearch className="w-3.5 h-3.5 flex-shrink-0" />
            You spotted the error! What is the correct word to fix it?
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {question.correctionOptions.map((word, i) => {
              let state = "idle";
              if (correctionSelected !== null) {
                if (cleanWord(word) === cleanWord(question.correctWord))
                  state = correctionSelected === word ? "correct" : "reveal";
                else if (word === correctionSelected) state = "wrong";
              }
              return (
                <OptionCard
                  key={`${word}-${i}`}
                  text={word}
                  state={state}
                  onClick={() => handleCorrection(word)}
                  disabled={correctionSelected !== null}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SpotAuthenticMCQ({ question, onAnswer, isDarkMode }) {
  const [selected, setSelected] = useState(null);
  const [answered, setAnswered] = useState(false);

  const handleSelect = (option) => {
    if (answered) return;
    setSelected(option);
    setAnswered(true);
    const isCorrect = option === question.correct;
    if (isCorrect) {
      playSuccessChime();
    } else {
      playErrorBuzz();
    }
    setTimeout(() => onAnswer(isCorrect), 1800);
  };

  const getState = (option) => {
    if (!answered) return "idle";
    if (option === question.correct) return selected === option ? "correct" : "reveal";
    if (option === selected) return "wrong";
    return "idle";
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <p className="text-xs sm:text-sm font-semibold text-[#7A526A] px-1">{question.question}</p>
        <p className="text-[11px] text-[#7A526A] px-1 mt-0.5">Only one card is 100% authentic. The other three have subtle errors.</p>
      </div>

      <div className="flex flex-col gap-2">
        {question.options.map((option, i) => (
          <OptionCard
            key={`${option}-${i}`}
            text={option}
            state={getState(option)}
            onClick={() => handleSelect(option)}
            disabled={answered}
            showIndex={i + 1}
          />
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────

export default function MCQSmartChecksMode({ passage, isDarkMode = false, onComplete }) {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [encouragement, setEncouragement] = useState("");
  const [showEncouragement, setShowEncouragement] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [answeredCorrect, setAnsweredCorrect] = useState(null); // null | true | false
  const encouragementTimer = useRef(null);
  const isCompletingRef = useRef(false);
  const autoAdvanceTimerRef = useRef(null);

  // Build question bank from passage
  const questions = useMemo(() => {
    if (!passage?.units?.length) return [];
    const sentences = passage.units.map((u) => u.target).filter(Boolean);
    const allWords = Array.from(
      new Set(sentences.join(" ").toLowerCase().match(/[\p{L}\p{M}']+/gu) || [])
    );
    return buildQuestions(sentences, allWords);
  }, [passage]);

  const currentQuestion = questions[questionIndex] || null;
  const totalQuestions = questions.length;
  const isLastQuestion = questionIndex >= totalQuestions - 1;
  const progressPercent = totalQuestions > 0 ? Math.round((questionIndex / totalQuestions) * 100) : 0;

  const advanceToNext = useCallback(
    (lastCorrect) => {
      if (isCompletingRef.current) return;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      setAnsweredCorrect(null);
      setShowHint(false);

      const nextIndex = questionIndex + 1;
      if (nextIndex >= totalQuestions || isLastQuestion) {
        isCompletingRef.current = true;
        const finalScore = Math.round(
          ((score + (lastCorrect ? 1 : 0)) / (totalQuestions || 1)) * 100
        );
        onComplete?.({
          mode: "mcq-smart-checks",
          score: Math.min(100, finalScore),
          totalUnits: totalQuestions,
          passageTitle: passage?.title || "My Reference Material",
        });
      } else {
        setQuestionIndex(nextIndex);
      }
    },
    [questionIndex, totalQuestions, isLastQuestion, score, onComplete, passage?.title]
  );

  const handleAnswer = useCallback(
    (isCorrect) => {
      setAnsweredCorrect(isCorrect);

      if (isCorrect) {
        setScore((prev) => prev + 1);
        const msg = MICRO_ENCOURAGEMENTS[Math.floor(Math.random() * MICRO_ENCOURAGEMENTS.length)];
        setEncouragement(msg);
        setShowEncouragement(true);
        if (encouragementTimer.current) clearTimeout(encouragementTimer.current);
        encouragementTimer.current = setTimeout(() => setShowEncouragement(false), 2200);
      }

      // Auto-advance with timer ref guard
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = setTimeout(() => {
        advanceToNext(isCorrect);
      }, 1900);
    },
    [advanceToNext]
  );

  const handleNext = () => {
    playTapSound();
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    advanceToNext(answeredCorrect ?? false);
  };

  if (!questions.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-10 text-center">
        <AlertTriangle className="w-8 h-8 text-[#E04D75]" />
        <p className="text-sm text-[#7A526A]">
          Not enough sentences to generate MCQ questions. Please add more text (at least 3–4 sentences).
        </p>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-2.5 fade-slide-up">
      {/* ── HEADER: Progress + Live Score ─────────────────────── */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-[#7A526A]">
          <span className="flex items-center gap-1.5">
            <BrainCog className="w-3.5 h-3.5 text-[#E04D75]" />
            Question {Math.min(questionIndex + 1, totalQuestions)} of {totalQuestions}
          </span>
          <span className="font-mono text-[#E04D75]">
            {score} / {questionIndex} correct
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full overflow-hidden bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-[#E04D75] to-[#F3B2C0] transition-all duration-500 rounded-full"
            style={{ width: `${Math.max(4, progressPercent)}%` }}
          />
        </div>
      </div>

      {/* ── ENCOURAGEMENT TOAST ───────────────────────────────── */}
      {showEncouragement && (
        <div className="flex items-center justify-center -my-0.5">
          <div className="fade-slide-up px-4 py-1 rounded-xl text-xs font-bold bg-white border border-[#E04D75]/40 text-[#E04D75] flex items-center gap-1.5 shadow-md">
            <Zap className="w-3.5 h-3.5 text-pink-400" />
            {encouragement}
          </div>
        </div>
      )}

      {/* ── QUESTION CARD ─────────────────────────────────────── */}
      {currentQuestion && (
        <div
          key={currentQuestion.id}
          className={`p-3.5 sm:p-4 rounded-2xl border backdrop-blur-2xl transition-all fade-slide-up ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#E04D75]/40"
          }`}
        >
          {/* Type badge */}
          <div className="mb-2">
            <QuestionHeader type={currentQuestion.type} />
          </div>

          {/* Render appropriate question type */}
          {currentQuestion.type === "nextLine" && (
            <NextLineMCQ
              key={currentQuestion.id}
              question={currentQuestion}
              onAnswer={handleAnswer}
              isDarkMode={isDarkMode}
            />
          )}
          {currentQuestion.type === "missingWord" && (
            <MissingWordMCQ
              key={currentQuestion.id}
              question={currentQuestion}
              onAnswer={handleAnswer}
              isDarkMode={isDarkMode}
            />
          )}
          {currentQuestion.type === "trueFalse" && (
            <TrueFalseMCQ
              key={currentQuestion.id}
              question={currentQuestion}
              onAnswer={handleAnswer}
              isDarkMode={isDarkMode}
            />
          )}
          {currentQuestion.type === "spotAuthentic" && (
            <SpotAuthenticMCQ
              key={currentQuestion.id}
              question={currentQuestion}
              onAnswer={handleAnswer}
              isDarkMode={isDarkMode}
            />
          )}
        </div>
      )}

      {/* ── NEXT / SKIP / COMPLETE BUTTON ─────────────────────── */}
      <div className="flex items-center justify-end gap-2 pt-0.5">
        {answeredCorrect === null && (
          <button
            id="mcq-skip-finish-btn"
            onClick={handleNext}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[#7A526A] border border-[#F3BDCB] hover:border-[#E04D75] hover:text-[#2C1A2E] transition-all cursor-pointer"
          >
            {isLastQuestion ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#E04D75]" />
                <span>Finish Quiz</span>
              </>
            ) : (
              <>
                <ChevronsRight className="w-3.5 h-3.5" />
                <span>Skip</span>
              </>
            )}
          </button>
        )}
        {answeredCorrect !== null && (
          <button
            id="mcq-next-complete-btn"
            onClick={handleNext}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#E04D75] text-white hover:bg-[#C83B61]/90 transition-all cursor-pointer shadow-md active:scale-95"
          >
            {isLastQuestion ? (
              <>
                <span>Complete Quiz</span>
                <CheckCircle2 className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>Next Question</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
