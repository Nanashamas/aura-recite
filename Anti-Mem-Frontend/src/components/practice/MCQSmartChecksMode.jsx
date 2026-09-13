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
    nextLine:      { Icon: Link2,          label: "Next Line",          color: "text-violet-400",   bg: "bg-violet-500/15 border-violet-500/40" },
    missingWord:   { Icon: PenLine,        label: "Missing Word",       color: "text-sky-400",      bg: "bg-sky-500/15 border-sky-500/40" },
    trueFalse:     { Icon: FlipHorizontal2,label: "True / False",        color: "text-[#FEC545]",   bg: "bg-[#FEC545]/15 border-[#FEC545]/40" },
    spotAuthentic: { Icon: ScanSearch,     label: "Spot the Authentic", color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/40" },
  };
  const { Icon, label, color, bg } = labels[type] || {};
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${bg} ${color}`}>
      <Icon className="w-3 h-3" />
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
    <div className="flex items-center gap-2">
      <button
        onClick={handlePlay}
        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
          isSpeaking
            ? "bg-[#FEC545] text-black border-[#FEC545] shadow-[0_0_15px_rgba(254,197,69,0.4)]"
            : "bg-[#FEC545]/10 text-[#FEC545] border-[#FEC545]/30 hover:bg-[#FEC545]/20"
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
        className="px-2.5 py-2 rounded-xl text-[11px] font-bold text-slate-400 border border-white/10 hover:border-[#FEC545]/40 hover:text-[#FEC545] transition-all cursor-pointer"
      >
        {speed}x
      </button>
    </div>
  );
}

function OptionCard({ text, state, onClick, disabled, showIndex }) {
  // state: "idle" | "correct" | "wrong" | "reveal"
  const baseClasses =
    "w-full text-left p-4 rounded-2xl border text-sm leading-relaxed font-medium transition-all duration-300 relative overflow-hidden";

  const stateClasses = {
    idle: `cursor-pointer bg-white/[0.03] border-white/10 text-slate-200 hover:bg-[#FEC545]/8 hover:border-[#FEC545]/40 hover:text-white active:scale-[0.98]`,
    correct: `cursor-default bg-emerald-500/15 border-emerald-500/70 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.2)]`,
    wrong: `shake cursor-default bg-rose-500/15 border-rose-500/60 text-rose-300`,
    reveal: `cursor-default bg-emerald-500/10 border-emerald-500/50 text-emerald-300`,
    disabled: `cursor-default bg-white/[0.02] border-white/5 text-slate-500 opacity-60`,
  };

  const finalState = disabled && state === "idle" ? "disabled" : state;

  return (
    <button
      onClick={!disabled || state === "idle" ? onClick : undefined}
      disabled={disabled && state !== "idle"}
      className={`${baseClasses} ${stateClasses[finalState] || stateClasses.idle}`}
    >
      {showIndex && (
        <span className="absolute top-3 right-3 text-[10px] font-mono text-slate-500">
          {String.fromCharCode(65 + showIndex - 1)}
        </span>
      )}
      {state === "correct" && (
        <CircleCheck className="w-4 h-4 text-emerald-400 inline-block mr-2 flex-shrink-0" />
      )}
      {state === "wrong" && (
        <CircleX className="w-4 h-4 text-rose-400 inline-block mr-2 flex-shrink-0" />
      )}
      {state === "reveal" && (
        <BadgeCheck className="w-4 h-4 text-emerald-400 inline-block mr-2 flex-shrink-0" />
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
    <div className="flex flex-col gap-4">
      {/* Anchor sentence */}
      <div className={`p-4 rounded-2xl border ${isDarkMode ? "bg-slate-900/60 border-white/[0.08]" : "bg-white/80 border-[#FEC545]/30"}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Current Line:</span>
          <AudioPlayButton text={question.anchor} isDarkMode={isDarkMode} />
        </div>
        <p className="text-sm font-serif italic leading-relaxed text-slate-200">
          {`$"{question.anchor}"`}
        </p>
      </div>

      {/* Question */}
      <p className="text-sm font-semibold text-slate-300 px-1">{question.question}</p>

      {/* Options */}
      <div className="flex flex-col gap-2.5">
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
          <span className="inline-block mx-1 px-3 py-0.5 rounded-lg bg-[#FEC545]/20 border border-[#FEC545]/50 text-[#FEC545] font-bold min-w-[60px] text-center">
            ____
          </span>
        )}
      </React.Fragment>
    ));
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Sentence with blank */}
      <div className={`p-5 rounded-2xl border ${isDarkMode ? "bg-slate-900/60 border-white/[0.08]" : "bg-white/80 border-[#FEC545]/30"}`}>
        <p className="text-sm font-serif leading-relaxed text-slate-100">
          {renderSentence(question.displaySentence)}
        </p>
      </div>

      {/* Question */}
      <p className="text-sm font-semibold text-slate-300 px-1">{question.question}</p>

      {/* Options grid */}
      <div className="grid grid-cols-2 gap-2.5">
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
    <div className="flex flex-col gap-4">
      {/* ── Sentence display ──────────────────────────────── */}
      <div className={`p-5 rounded-2xl border ${isDarkMode ? "bg-slate-900/60 border-white/[0.08]" : "bg-white/80 border-[#FEC545]/30"}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Evaluate this line:</span>
          <AudioPlayButton text={question.displaySentence} isDarkMode={isDarkMode} />
        </div>
        <p className={`text-sm font-serif italic leading-relaxed ${
          phase === "done" && tfAnswer === true && !question.isCorrect
            ? "text-rose-300"
            : "text-slate-100"
        }`}>
          {`$"{question.displaySentence}"`}
        </p>
      </div>

      {/* ── Question prompt ───────────────────────────────── */}
      <p className="text-sm font-semibold text-slate-300 px-1">{question.question}</p>

      {/* ── True / False buttons ──────────────────────────── */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: "True — it's correct",    val: true,  Icon: CircleCheck },
          { label: "False — there's an error", val: false, Icon: CircleX },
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
              className={`flex items-center gap-2.5 p-4 rounded-2xl border text-sm font-semibold transition-all duration-300 w-full text-left ${
                isDisabled && state === "idle"
                  ? "cursor-default bg-white/[0.02] border-white/5 text-slate-500 opacity-50"
                  : state === "correct"
                  ? "cursor-default bg-emerald-500/15 border-emerald-500/70 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                  : state === "wrong"
                  ? "shake cursor-default bg-rose-500/15 border-rose-500/60 text-rose-300"
                  : state === "reveal"
                  ? "cursor-default bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                  : "cursor-pointer bg-white/[0.03] border-white/10 text-slate-200 hover:bg-[#FEC545]/8 hover:border-[#FEC545]/40 hover:text-white active:scale-[0.98]"
              }`}
            >
              <Icon className={`w-4 h-4 flex-shrink-0 ${
                state === "correct" || state === "reveal" ? "text-emerald-400"
                : state === "wrong" ? "text-rose-400"
                : val ? "text-emerald-500/50" : "text-rose-500/50"
              }`} />
              {label}
            </button>
          );
        })}
      </div>

      {/* ── CASE 1: User said False (correct) → Pick the right word ── */}
      {phase === "correction" && (
        <div className="fade-slide-up p-4 rounded-2xl border border-[#FEC545]/30 bg-[#FEC545]/5 flex flex-col gap-3">
          <p className="text-sm font-semibold text-[#FEC545] flex items-center gap-2">
            <ScanSearch className="w-4 h-4 flex-shrink-0" />
            You spotted the error! What is the correct word to fix it?
          </p>
          <div className="grid grid-cols-2 gap-2">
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
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold text-slate-300 px-1">{question.question}</p>
      <p className="text-xs text-slate-400 px-1 -mt-2">Only one card is 100% authentic. The other three have subtle errors.</p>

      <div className="flex flex-col gap-2.5">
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

  // Build question bank from passage
  const questions = useMemo(() => {
    if (!passage?.units?.length) return [];
    const sentences = passage.units.map((u) => u.target).filter(Boolean);
    const allWords = Array.from(
      new Set(sentences.join(" ").toLowerCase().match(/\b[a-z']+\b/g) || [])
    );
    return buildQuestions(sentences, allWords);
  }, [passage]);

  const currentQuestion = questions[questionIndex] || null;
  const totalQuestions = questions.length;
  const progressPercent = totalQuestions > 0 ? Math.round((questionIndex / totalQuestions) * 100) : 0;

  const advanceToNext = useCallback(
    (lastCorrect) => {
      setAnsweredCorrect(null);
      setShowHint(false);

      const nextIndex = questionIndex + 1;
      if (nextIndex >= totalQuestions) {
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
    [questionIndex, totalQuestions, score, onComplete, passage?.title]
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

      // Auto-advance
      setTimeout(() => {
        advanceToNext(isCorrect);
      }, 1900);
    },
    [advanceToNext]
  );

  const handleNext = () => {
    playTapSound();
    advanceToNext(false);
  };

  if (!questions.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-10 text-center">
        <AlertTriangle className="w-8 h-8 text-[#FEC545]" />
        <p className="text-sm text-slate-400">
          Not enough sentences to generate MCQ questions. Please add more text (at least 3–4 sentences).
        </p>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-5 fade-slide-up">
      {/* ── HEADER: Progress + Live Score ─────────────────────── */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
          <span className="flex items-center gap-1.5">
            <BrainCog className="w-3.5 h-3.5 text-[#FEC545]" />
            Question {Math.min(questionIndex + 1, totalQuestions)} of {totalQuestions}
          </span>
          <span className="font-mono text-[#FEC545]">
            {score} / {questionIndex} correct
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full overflow-hidden bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-[#FEC545] to-emerald-400 transition-all duration-500 rounded-full"
            style={{ width: `${Math.max(4, progressPercent)}%` }}
          />
        </div>
      </div>

      {/* ── ENCOURAGEMENT TOAST ───────────────────────────────── */}
      <div className="min-h-[36px] flex items-center justify-center">
        {showEncouragement && (
          <div className="fade-slide-up px-5 py-2 rounded-2xl text-sm font-bold bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 flex items-center gap-2 shadow-lg">
            <Zap className="w-4 h-4 text-emerald-400" />
            {encouragement}
          </div>
        )}
      </div>

      {/* ── QUESTION CARD ─────────────────────────────────────── */}
      {currentQuestion && (
        <div
          key={currentQuestion.id}
          className={`p-6 rounded-3xl border backdrop-blur-2xl transition-all fade-slide-up ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#FEC545]/40"
          }`}
        >
          {/* Type badge */}
          <div className="mb-4">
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

      {/* ── NEXT / SKIP BUTTON ────────────────────────────────── */}
      <div className="flex items-center justify-end gap-3">
        {answeredCorrect === null && (
          <button
            onClick={handleNext}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 border border-white/10 hover:border-white/20 hover:text-slate-300 transition-all cursor-pointer"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
            <span>Skip</span>
          </button>
        )}
        {answeredCorrect !== null && (
          <button
            onClick={handleNext}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#FEC545] text-black hover:bg-[#FEC545]/90 transition-all cursor-pointer shadow-md"
          >
            <span>Next Question</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
