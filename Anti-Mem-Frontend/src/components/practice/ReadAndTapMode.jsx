"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Check,
  RotateCcw,
  Sparkles,
  Lightbulb,
  AlertTriangle,
  X,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { playSuccessChime, playErrorBuzz, playTapSound } from "@/lib/soundFx";
import { parseSentenceTokens, cleanWord } from "@/lib/samplePassages";

const MOTIVATIONAL_QUOTES = [
  "Spot on! Outstanding cadence!",
  "Fantastic recall! Keep the momentum going!",
  "Flawless assembly! Your memory is razor-sharp!",
  "Brilliant precision! Onto the next sentence!",
  "Masterful execution! You've got this locked in!",
];

export default function ReadAndTapMode({
  passage,
  isDarkMode = false,
  onComplete,
}) {
  const [unitIndex, setUnitIndex] = useState(0);
  const [placedChips, setPlacedChips] = useState([]); // Array of chip objects placed in slots
  const [bankChips, setBankChips] = useState([]); // Array of chip objects in bank
  const [shakingChipIds, setShakingChipIds] = useState(new Set());
  const [isCheckSuccess, setIsCheckSuccess] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("info"); // success, error, info
  const [attempts, setAttempts] = useState(0);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [mistakeCount, setMistakeCount] = useState(0);

  const currentUnit = passage?.units?.[unitIndex] || null;

  // Split target sentence into pure word tokens with separated static punctuation
  const tokens = useMemo(() => {
    if (!currentUnit?.target) return [];
    return parseSentenceTokens(currentUnit.target);
  }, [currentUnit]);

  // Initialize word bank and slots when current unit changes
  useEffect(() => {
    if (!tokens.length) return;

    const distractors = currentUnit.distractors || ["indeed", "courage", "destiny"];

    const correctChipItems = tokens.map((token, idx) => ({
      id: `correct-${idx}-${token.word}-${Math.random().toString(36).substring(2, 6)}`,
      word: token.word,
      cleanWord: token.cleanWord,
      isDistractor: false,
      correctIndex: idx,
    }));

    const distractorChipItems = distractors.slice(0, 3).map((distractorWord, idx) => ({
      id: `trick-${idx}-${distractorWord}-${Math.random().toString(36).substring(2, 6)}`,
      word: distractorWord,
      cleanWord: cleanWord(distractorWord),
      isDistractor: true,
      correctIndex: -1,
    }));

    // Combine and shuffle chips
    const allChips = [...correctChipItems, ...distractorChipItems].sort(
      () => 0.5 - Math.random()
    );

    setTimeout(() => {
  setBankChips(allChips);
  setPlacedChips([]);
  setShakingChipIds(new Set());
  setIsCheckSuccess(false);
  setAttempts(0);
}, 0);
  }, [tokens, currentUnit]);

  // Click on a chip in the bank (places it into slots)
  const handleChipClick = (chip) => {
    playTapSound();
    setShakingChipIds(new Set());

    // Auto-dismiss error alert on interaction
    if (toastType === "error") {
      setToastMessage("");
    }

    // Move from bank to placed
    setBankChips((prev) => prev.filter((c) => c.id !== chip.id));
    setPlacedChips((prev) => [...prev, chip]);
  };

  // Click on a placed chip in slots (returns it to bank)
  const handleRemovePlacedChip = (chip, index) => {
    playTapSound();
    setShakingChipIds(new Set());

    // Auto-dismiss error alert on interaction
    if (toastType === "error") {
      setToastMessage("");
    }

    // Remove from placed, return to bank
    setPlacedChips((prev) => prev.filter((_, i) => i !== index));
    setBankChips((prev) => [...prev, chip]);
  };

  const handleResetSlots = () => {
    if (placedChips.length === 0) return;
    playTapSound();
    if (toastType === "error") {
      setToastMessage("");
    }
    setBankChips((prev) => [...prev, ...placedChips]);
    setPlacedChips([]);
    setShakingChipIds(new Set());
  };

  const handleHint = () => {
    if (placedChips.length >= tokens.length) return;
    playTapSound();
    if (toastType === "error") {
      setToastMessage("");
    }

    const nextIndex = placedChips.length;
    const targetToken = tokens[nextIndex];
    if (!targetToken) return;

    // Find matching chip in bank
    const matchInBank = bankChips.find(
      (c) => !c.isDistractor && c.cleanWord === targetToken.cleanWord
    ) || bankChips.find((c) => !c.isDistractor && c.correctIndex === nextIndex);

    if (matchInBank) {
      setBankChips((prev) => prev.filter((c) => c.id !== matchInBank.id));
      setPlacedChips((prev) => [...prev, matchInBank]);
      setToastMessage(`Placed "${targetToken.word}"`);
      setToastType("info");
    }
  };

  const handleCheck = () => {
    if (placedChips.length === 0) {
      setToastMessage("Tap word chips below to assemble the sentence.");
      setToastType("info");
      return;
    }

    setAttempts((prev) => prev + 1);

    // Validate placed chips against target tokens
    const wrongChipIds = new Set();
    let isCorrect = true;

    if (placedChips.length !== tokens.length) {
      isCorrect = false;
    }

    placedChips.forEach((chip, idx) => {
      const targetToken = tokens[idx];
      const isMatch = targetToken && chip.cleanWord === targetToken.cleanWord;

      if (!isMatch || chip.isDistractor) {
        wrongChipIds.add(chip.id);
        isCorrect = false;
      }
    });

    if (isCorrect) {
      // Success!
      setIsCheckSuccess(true);
      playSuccessChime();

      if (attempts === 0) {
        setFirstTryCount((prev) => prev + 1);
      }

      const randomQuote = MOTIVATIONAL_QUOTES[Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)];
      setToastMessage(randomQuote);
      setToastType("success");

      // Advance to next unit or complete
      setTimeout(() => {
        if (unitIndex + 1 < (passage?.units?.length || 0)) {
          setUnitIndex((prev) => prev + 1);
        } else {
          // Finished all sentences in user's passage
          const totalUnits = passage?.units?.length || 1;
          const score = Math.round(
            Math.max(40, 100 - (mistakeCount * 10) + (firstTryCount * 5))
          );
          onComplete?.({
            mode: "read-and-tap",
            score: Math.min(100, score),
            totalUnits,
            passageTitle: passage.title,
          });
        }
      }, 1500);
    } else {
      // Mistakes found
      playErrorBuzz();
      setShakingChipIds(wrongChipIds);
      setMistakeCount((prev) => prev + 1);

      if (wrongChipIds.size > 0) {
        setToastMessage("Watch out for trick words or wrong order! Tap marked chips to remove them.");
      } else if (placedChips.length < tokens.length) {
        setToastMessage(`Sentence incomplete. You need ${tokens.length - placedChips.length} more word(s).`);
      }
      setToastType("error");
    }
  };

  const progressPercent = Math.round(((unitIndex) / (passage?.units?.length || 1)) * 100);

  return (
    <div className="w-full flex flex-col gap-5 fade-slide-up">
      {/* ── TOP PROGRESS TRACKER ──────────────────────────────── */}
      {(passage?.units?.length || 1) > 1 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>Sentence {unitIndex + 1} of {passage?.units?.length || 1}</span>
            <span className="font-mono text-[#FEC545]">{progressPercent}%</span>
          </div>
          <div className="w-full h-1 rounded-full overflow-hidden bg-white/10 relative">
            <div
              className="h-full bg-[#FEC545] transition-all duration-500 rounded-full"
              style={{ width: `${Math.max(5, progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* ── ANCHOR PROMPT: PREVIOUS SENTENCE ─────────────────── */}
      {currentUnit?.anchor && (
        <div
          className={`p-4 rounded-2xl border transition-all ${
            isDarkMode
              ? "bg-slate-900/60 border-white/[0.08] text-slate-300"
              : "bg-white/80 border-[#FEC545]/30 text-slate-700 shadow-sm"
          }`}
        >
          <span className="text-[11px] font-semibold text-slate-400 block mb-1">
            Previous Sentence:
          </span>
          <p className="text-sm font-serif italic leading-relaxed text-slate-200">
            {`$"{currentUnit.anchor}"`}
          </p>
        </div>
      )}

      {/* ── SENTENCE BLANK SLOTS ASSEMBLY AREA WITH ATTACHED STATIC PUNCTUATION ── */}
      <div
        className={`p-6 rounded-2xl border transition-all relative overflow-hidden backdrop-blur-2xl ${
          isCheckSuccess
            ? "border-emerald-500/50 bg-emerald-950/20 shadow-[0_0_30px_rgba(16,185,129,0.15)]"
            : isDarkMode
            ? "glass-card border-white/[0.08]"
            : "glass-card-light border-[#FEC545]/40"
        }`}
      >
        <div className="flex items-center justify-between mb-3.5">
          {/* Streamlined Counter Label */}
          <div className="text-xs font-bold text-[#FEC545] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>({placedChips.length} / {tokens.length} Placed)</span>
          </div>

          {placedChips.length > 0 && !isCheckSuccess && (
            <button
              onClick={handleResetSlots}
              className="text-xs text-slate-400 hover:text-rose-400 transition-colors flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
              title="Return all words to bank"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Slot Box Container with Attached Static Punctuation */}
        <div className="min-h-[105px] p-4 rounded-xl border border-dashed flex flex-wrap items-center gap-x-2 gap-y-3 transition-all duration-300 bg-black/20 border-white/10">
          {tokens.map((token, index) => {
            const placed = placedChips[index];
            const isShaking = placed && shakingChipIds.has(placed.id);

            return (
              <div key={`slot-token-${index}`} className="inline-flex items-baseline gap-1">
                {token.leadingPunct && (
                  <span className="font-serif text-base text-slate-200 select-none">
                    {token.leadingPunct}
                  </span>
                )}

                {placed ? (
                  <button
                    onClick={() => !isCheckSuccess && handleRemovePlacedChip(placed, index)}
                    className={`group relative px-3.5 py-2 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer select-none flex items-center gap-1.5 shadow-md active:scale-95 ${
                      isShaking
                        ? "shake bg-rose-950/80 border border-rose-500 text-rose-200 shadow-[0_0_15px_rgba(244,63,94,0.4)]"
                        : isCheckSuccess
                        ? "bg-emerald-500/20 border border-emerald-500/60 text-emerald-300"
                        : isDarkMode
                        ? "bg-[#FEC545] text-black hover:bg-[#FEC545]/90 border border-[#FEC545]"
                        : "bg-[#FEC545] text-black hover:brightness-105 border border-[#FEC545]"
                    }`}
                    title="Tap to return to bank"
                  >
                    <span>{placed.word}</span>
                    {!isCheckSuccess && (
                      <X className="w-3 h-3 opacity-60 group-hover:opacity-100 transition-opacity" />
                    )}
                  </button>
                ) : (
                  <div
                    className={`h-9 min-w-[50px] px-3 rounded-xl border border-dashed flex items-center justify-center text-xs font-mono transition-colors ${
                      isDarkMode
                        ? "border-white/15 bg-white/[0.02] text-slate-500"
                        : "border-slate-300 bg-black/[0.02] text-slate-400"
                    }`}
                  >
                    {index + 1}
                  </div>
                )}

                {token.trailingPunct && (
                  <span className="font-serif text-base text-slate-200 select-none">
                    {token.trailingPunct}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── WORD CHIPS POOL ───────────────────────────────────── */}
      <div
        className={`p-5 rounded-2xl border transition-all ${
          isDarkMode
            ? "glass-card border-white/[0.06]"
            : "glass-card-light border-[#FEC545]/30"
        }`}
      >
        <div className="flex items-center justify-end mb-2.5">
          {!isCheckSuccess && placedChips.length < tokens.length && (
            <button
              onClick={handleHint}
              className="text-xs font-medium text-[#FEC545] hover:opacity-80 flex items-center gap-1 cursor-pointer"
              title="Place the next word"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Hint</span>
            </button>
          )}
        </div>

        {/* Bank Chips Grid (Pure Words Only) */}
        <div className="flex flex-wrap gap-2.5 min-h-[65px] items-center">
          {bankChips.length === 0 ? (
            <div className="w-full text-center py-2 text-xs text-slate-400 italic">
              All words placed. Tap {`$"Check Sentence"`} to verify.
            </div>
          ) : (
            bankChips.map((chip) => (
              <button
                key={chip.id}
                onClick={() => handleChipClick(chip)}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 transform hover:-translate-y-0.5 active:translate-y-0 active:scale-95 cursor-pointer shadow-sm ${
                  isDarkMode
                    ? "bg-slate-800/90 text-slate-200 border border-white/10 hover:border-[#FEC545]/60 hover:text-[#FEC545] hover:bg-slate-800"
                    : "bg-white text-slate-800 border border-slate-200 hover:border-[#FEC545] hover:text-[#FEC545] shadow-xs"
                }`}
              >
                {chip.word}
              </button>
            ))
          )}
        </div>
      </div>

      {/* ── MOTIVATIONAL TOAST & ACTION BUTTON ────────────────── */}
      <div className="flex flex-col items-center gap-3">
        {toastMessage && (
          <div
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 fade-slide-up shadow-lg border ${
              toastType === "success"
                ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                : toastType === "error"
                ? "bg-rose-950/80 border-rose-500/40 text-rose-300"
                : "bg-slate-900 border-[#FEC545]/40 text-[#FEC545]"
            }`}
          >
            {toastType === "success" ? (
              <Sparkles className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            ) : toastType === "error" ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            ) : (
              <Lightbulb className="w-4 h-4 text-[#FEC545] flex-shrink-0" />
            )}
            <span>{toastMessage}</span>
          </div>
        )}

        <button
          id="check-assembly-btn"
          onClick={handleCheck}
          disabled={isCheckSuccess}
          className={`w-full max-w-md py-3.5 px-6 rounded-2xl font-bold text-sm tracking-wide transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer ${
            isCheckSuccess
              ? "bg-emerald-500 text-black shadow-[0_0_25px_rgba(16,185,129,0.4)]"
              : "bg-[#FEC545] text-black hover:bg-[#FEC545]/90 hover:shadow-[0_0_25px_rgba(254,197,69,0.3)]"
          }`}
        >
          {isCheckSuccess ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-black" />
              <span>Perfect! Advancing...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 text-black" />
              <span>Check Sentence</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
