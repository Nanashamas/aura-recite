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
  GripVertical,
  MoveRight,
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

  // Drag and Drop & Arbitrary Positional Insertion State
  const [draggedItem, setDraggedItem] = useState(null); // { chip, source: "bank" | "placed", index }
  const [dragOverIndex, setDragOverIndex] = useState(null); // target slot index
  const [isOverBank, setIsOverBank] = useState(false);
  const [selectedInsertIndex, setSelectedInsertIndex] = useState(null); // arbitrary click insertion target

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
      setSelectedInsertIndex(null);
    }, 0);
  }, [tokens, currentUnit]);

  // ── Drag & Drop Event Handlers ────────────────────────────────
  const handleDragStart = (e, chip, source, index = null) => {
    if (isCheckSuccess) return;
    const item = { chip, source, index };
    setDraggedItem(item);
    e.dataTransfer.setData("application/json", JSON.stringify(item));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
    setDragOverIndex(null);
    setIsOverBank(false);
  };

  const handleDragOverSlot = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragLeaveSlot = (e, index) => {
    e.preventDefault();
    if (dragOverIndex === index) {
      setDragOverIndex(null);
    }
  };

  const handleDropOnSlot = (e, targetIndex) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverIndex(null);

    let item = draggedItem;
    if (!item) {
      try {
        const raw = e.dataTransfer.getData("application/json");
        if (raw) item = JSON.parse(raw);
      } catch (err) {
        console.warn("Failed to parse drag data:", err);
      }
    }

    if (!item || !item.chip) return;

    playTapSound();
    setShakingChipIds(new Set());
    if (toastType === "error") setToastMessage("");

    const { chip, source, index: sourceIndex } = item;

    if (source === "bank") {
      // Remove from bank and insert at targetIndex
      setBankChips((prev) => prev.filter((c) => c.id !== chip.id));
      setPlacedChips((prev) => {
        const next = [...prev];
        const clampedIndex = Math.min(targetIndex, next.length);
        next.splice(clampedIndex, 0, chip);
        return next;
      });
      setSelectedInsertIndex(null);
    } else if (source === "placed" && sourceIndex !== null) {
      // Reorder within placed chips
      if (sourceIndex === targetIndex) return;
      setPlacedChips((prev) => {
        const next = [...prev];
        const [movedChip] = next.splice(sourceIndex, 1);
        const adjustedTarget = targetIndex > sourceIndex ? targetIndex : targetIndex;
        const clampedIndex = Math.min(adjustedTarget, next.length);
        next.splice(clampedIndex, 0, movedChip);
        return next;
      });
      setSelectedInsertIndex(null);
    }

    setDraggedItem(null);
  };

  const handleDragOverBank = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!isOverBank) setIsOverBank(true);
  };

  const handleDragLeaveBank = () => {
    setIsOverBank(false);
  };

  const handleDropOnBank = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOverBank(false);

    let item = draggedItem;
    if (!item) {
      try {
        const raw = e.dataTransfer.getData("application/json");
        if (raw) item = JSON.parse(raw);
      } catch (err) {
        console.warn("Failed to parse drag data:", err);
      }
    }

    if (!item || !item.chip) return;

    if (item.source === "placed" && item.index !== null) {
      playTapSound();
      setShakingChipIds(new Set());
      if (toastType === "error") setToastMessage("");

      // Remove from placed, return to bank
      setPlacedChips((prev) => prev.filter((_, i) => i !== item.index));
      setBankChips((prev) => [...prev, item.chip]);
      setSelectedInsertIndex(null);
    }

    setDraggedItem(null);
  };

  // ── Arbitrary Positional Click Insertion ──────────────────────
  const handleChipClick = (chip) => {
    playTapSound();
    setShakingChipIds(new Set());

    if (toastType === "error") {
      setToastMessage("");
    }

    // Check if an arbitrary insertion point is selected
    if (selectedInsertIndex !== null && selectedInsertIndex <= placedChips.length) {
      setBankChips((prev) => prev.filter((c) => c.id !== chip.id));
      setPlacedChips((prev) => {
        const next = [...prev];
        next.splice(selectedInsertIndex, 0, chip);
        return next;
      });
      // Advance insertion index to the next slot
      setSelectedInsertIndex(selectedInsertIndex + 1);
    } else {
      // Append to the end
      setBankChips((prev) => prev.filter((c) => c.id !== chip.id));
      setPlacedChips((prev) => [...prev, chip]);
    }
  };

  // Click on a placed chip in slots (returns it to bank)
  const handleRemovePlacedChip = (chip, index) => {
    playTapSound();
    setShakingChipIds(new Set());

    if (toastType === "error") {
      setToastMessage("");
    }

    setPlacedChips((prev) => prev.filter((_, i) => i !== index));
    setBankChips((prev) => [...prev, chip]);
    if (selectedInsertIndex !== null && selectedInsertIndex >= index) {
      setSelectedInsertIndex(Math.max(0, selectedInsertIndex - 1));
    }
  };

  const handleSelectSlotIndex = (index) => {
    playTapSound();
    if (selectedInsertIndex === index) {
      setSelectedInsertIndex(null);
    } else {
      setSelectedInsertIndex(index);
    }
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
    setSelectedInsertIndex(null);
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
    const matchInBank =
      bankChips.find(
        (c) => !c.isDistractor && c.cleanWord === targetToken.cleanWord
      ) || bankChips.find((c) => !c.isDistractor && c.correctIndex === nextIndex);

    if (matchInBank) {
      setBankChips((prev) => prev.filter((c) => c.id !== matchInBank.id));
      setPlacedChips((prev) => [...prev, matchInBank]);
      setToastMessage(`Placed "${targetToken.word}"`);
      setToastType("info");
      setSelectedInsertIndex(null);
    }
  };

  const handleCheck = () => {
    if (placedChips.length === 0) {
      setToastMessage("Assemble sentence by dragging words or tapping into slots.");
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

      const randomQuote =
        MOTIVATIONAL_QUOTES[Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)];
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
            Math.max(40, 100 - mistakeCount * 10 + firstTryCount * 5)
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
        setToastMessage("Wrong order or distractor found! Drag chips to reorder or tap to return.");
      } else if (placedChips.length < tokens.length) {
        setToastMessage(
          `Sentence incomplete. You need ${tokens.length - placedChips.length} more word(s).`
        );
      }
      setToastType("error");
    }
  };

  const progressPercent = Math.round(
    (unitIndex / (passage?.units?.length || 1)) * 100
  );

  return (
    <div className="w-full flex flex-col gap-2.5 fade-slide-up">
      {/* ── TOP PROGRESS TRACKER ──────────────────────────────── */}
      {(passage?.units?.length || 1) > 1 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#7A526A]">
            <span>
              Sentence {unitIndex + 1} of {passage?.units?.length || 1}
            </span>
            <span className="font-mono text-[#E04D75]">{progressPercent}%</span>
          </div>
          <div className="w-full h-1 rounded-full overflow-hidden bg-white/10 relative">
            <div
              className="h-full bg-[#E04D75] transition-all duration-500 rounded-full"
              style={{ width: `${Math.max(5, progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* ── ANCHOR PROMPT: PREVIOUS SENTENCE ─────────────────── */}
      {currentUnit?.anchor && (
        <div className="py-1.5 px-3 rounded-xl bg-[#FCE7EC] border border-[#F3BDCB] flex flex-wrap sm:flex-nowrap items-center gap-1.5 text-xs">
          <span className="font-bold uppercase tracking-wider text-[10px] text-[#7A526A] shrink-0">
            Previous Sentence:
          </span>
          <p className="font-medium text-[#2C1A2E] italic text-xs leading-snug">
            &ldquo;{currentUnit.anchor}&rdquo;
          </p>
        </div>
      )}

      {/* ── SENTENCE BLANK SLOTS ASSEMBLY AREA (DRAG & DROP CONTAINER) ── */}
      <div
        className={`p-3 sm:p-3.5 rounded-2xl border transition-all relative overflow-hidden backdrop-blur-2xl ${isCheckSuccess
            ? "border-pink-500/50 bg-pink-950/20 shadow-[0_0_30px_rgba(236,72,153,0.15)]"
            : isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#E04D75]/40"
          }`}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-bold text-[#E04D75] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>
              ({placedChips.length} / {tokens.length} Placed)
            </span>
            <span className="hidden sm:inline text-[11px] font-normal text-[#7A526A] ml-2">
              • Drag to reorder or tap any slot to insert
            </span>
          </div>

          <div className="flex items-center gap-2">
            {selectedInsertIndex !== null && (
              <span className="text-[10px] font-semibold text-[#E04D75] bg-[#FCE7EC] px-2 py-0.5 rounded-md border border-[#F3BDCB]">
                Insert at slot {selectedInsertIndex + 1}
              </span>
            )}
            {placedChips.length > 0 && !isCheckSuccess && (
              <button
                onClick={handleResetSlots}
                className="text-xs text-[#7A526A] hover:text-rose-400 transition-colors flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                title="Return all words to bank"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Slot Box Container with Attached Static Punctuation & Drop Zones */}
        <div
          dir="auto"
          className="min-h-[50px] p-2 rounded-xl border border-dashed flex flex-wrap items-center gap-x-2 gap-y-2 transition-all duration-300 bg-[#F9E0E7] border-[#F3BDCB]"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          onDrop={(e) => {
            // Drop anywhere in container if not on specific slot
            if (dragOverIndex === null) {
              handleDropOnSlot(e, placedChips.length);
            }
          }}
        >
          {tokens.map((token, index) => {
            const placed = placedChips[index];
            const isShaking = placed && shakingChipIds.has(placed.id);
            const isTargetedDrop = dragOverIndex === index;
            const isSelectedInsertion = selectedInsertIndex === index;

            return (
              <div
                key={`slot-token-${index}`}
                className="inline-flex items-center gap-1 relative group"
                onDragOver={(e) => handleDragOverSlot(e, index)}
                onDragLeave={(e) => handleDragLeaveSlot(e, index)}
                onDrop={(e) => handleDropOnSlot(e, index)}
              >
                {/* Active Drop Indicator Line */}
                {isTargetedDrop && (
                  <div className="absolute -left-1.5 top-0 bottom-0 w-1 bg-[#E04D75] rounded-full animate-pulse z-20 shadow-[0_0_8px_#E04D75]" />
                )}

                {token.leadingPunct && (
                  <span className="font-serif text-base text-[#2C1A2E] select-none">
                    {token.leadingPunct}
                  </span>
                )}

                {placed ? (
                  /* Placed Word Chip (Draggable & Clickable) */
                  <div
                    draggable={!isCheckSuccess}
                    onDragStart={(e) => handleDragStart(e, placed, "placed", index)}
                    onDragEnd={handleDragEnd}
                    className={`group/chip relative min-h-[32px] px-2.5 py-1 rounded-lg font-medium text-xs transition-all duration-200 cursor-grab active:cursor-grabbing select-none flex items-center gap-1.5 shadow-xs active:scale-95 ${isTargetedDrop
                        ? "ring-2 ring-[#E04D75] scale-105"
                        : isShaking
                          ? "shake bg-rose-950/80 border border-rose-500 text-rose-200 shadow-[0_0_15px_rgba(244,63,94,0.4)]"
                          : isCheckSuccess
                            ? "bg-pink-500/20 border border-pink-500/60 text-pink-300"
                            : isDarkMode
                              ? "bg-[#E04D75] text-white hover:bg-[#C83B61]/90 border border-[#E04D75]"
                              : "bg-[#E04D75] text-white hover:brightness-105 border border-[#E04D75]"
                      }`}
                    title="Drag to reposition, or tap '✕' to return to bank"
                  >
                    {!isCheckSuccess && (
                      <GripVertical className="w-3 h-3 opacity-40 group-hover/chip:opacity-80 transition-opacity -ml-0.5 shrink-0" />
                    )}
                    <span>{placed.word}</span>
                    {!isCheckSuccess && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemovePlacedChip(placed, index);
                        }}
                        className="p-0.5 rounded-full hover:bg-black/20 text-white/80 hover:text-white transition-colors cursor-pointer"
                        title="Remove word"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ) : (
                  /* Empty Target Slot (Accepts Drop & Click Selection) */
                  <button
                    type="button"
                    onClick={() => handleSelectSlotIndex(index)}
                    className={`min-h-[32px] h-[32px] min-w-[38px] px-2 rounded-lg border border-dashed flex items-center justify-center text-xs font-mono transition-all cursor-pointer ${isTargetedDrop
                        ? "border-[#E04D75] bg-[#E04D75]/20 text-[#E04D75] ring-2 ring-[#E04D75] scale-105 shadow-md"
                        : isSelectedInsertion
                          ? "border-[#E04D75] bg-[#E04D75]/15 text-[#E04D75] ring-1 ring-[#E04D75]"
                          : isDarkMode
                            ? "border-[#F3B2C0]/25 bg-white/[0.02] text-[#7A526A] hover:border-[#E04D75] hover:bg-[#E04D75]/10"
                            : "border-[#F3BDCB] bg-white/40 text-[#7A526A] hover:border-[#E04D75] hover:bg-white"
                      }`}
                    title={`Click to set insert position at slot ${index + 1}`}
                  >
                    {isSelectedInsertion ? (
                      <span className="font-bold text-[#E04D75]">▼</span>
                    ) : (
                      <span>{index + 1}</span>
                    )}
                  </button>
                )}

                {token.trailingPunct && (
                  <span className="font-serif text-base text-[#2C1A2E] select-none">
                    {token.trailingPunct}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── WORD CHIPS POOL (BANK & DROP ZONE TO RETURN) ──────── */}
      <div
        className={`p-3 sm:p-3.5 rounded-2xl border transition-all ${isOverBank
            ? "border-[#E04D75] bg-[#E04D75]/10 ring-2 ring-[#E04D75]/40"
            : isDarkMode
              ? "glass-card border-white/[0.06]"
              : "glass-card-light border-[#E04D75]/30"
          }`}
        onDragOver={handleDragOverBank}
        onDragLeave={handleDragLeaveBank}
        onDrop={handleDropOnBank}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
            Word Bank {isOverBank && "• Drop word here to return"}
          </span>

          {!isCheckSuccess && placedChips.length < tokens.length && (
            <button
              onClick={handleHint}
              className="text-xs font-medium text-[#E04D75] hover:opacity-80 flex items-center gap-1 cursor-pointer"
              title="Place the next word"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Hint</span>
            </button>
          )}
        </div>

        {/* Bank Chips Grid (Pure Words Only, Draggable & Clickable) */}
        <div dir="auto" className="flex flex-wrap gap-1.5 min-h-[38px] items-center">
          {bankChips.length === 0 ? (
            <div className="w-full text-center py-1 text-xs text-[#7A526A] italic">
              All words placed! Review above and tap &ldquo;Check Sentence&rdquo; to verify.
            </div>
          ) : (
            bankChips.map((chip) => (
              <button
                key={chip.id}
                draggable={!isCheckSuccess}
                onDragStart={(e) => handleDragStart(e, chip, "bank")}
                onDragEnd={handleDragEnd}
                onClick={() => handleChipClick(chip)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-200 transform hover:-translate-y-0.5 active:translate-y-0 active:scale-95 cursor-grab active:cursor-grabbing shadow-xs flex items-center gap-1.5 ${isDarkMode
                    ? "bg-[#3D2640]/90 text-[#F3BDCB] border border-[#F3B2C0]/10 hover:border-[#E04D75]/60 hover:text-[#E04D75] hover:bg-[#3D2640]"
                    : "bg-white text-[#3D2640] border border-[#F3BDCB] hover:border-[#E04D75] hover:text-[#E04D75] shadow-xs"
                  }`}
                title="Drag to specific slot or click to insert"
              >
                <GripVertical className="w-3 h-3 opacity-30 -ml-0.5" />
                <span>{chip.word}</span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* ── MOTIVATIONAL TOAST & ACTION BUTTON ────────────────── */}
      <div className="flex flex-col items-center gap-2">
        {toastMessage && (
          <div
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 fade-slide-up shadow-md border ${toastType === "success"
                ? "bg-pink-950/80 border-pink-500/40 text-pink-300"
                : toastType === "error"
                  ? "bg-rose-950/80 border-rose-500/40 text-rose-300"
                  : "bg-white border-[#F3BDCB] text-[#E04D75]"
              }`}
          >
            {toastType === "success" ? (
              <Sparkles className="w-3.5 h-3.5 text-pink-400 flex-shrink-0" />
            ) : toastType === "error" ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
            ) : (
              <Lightbulb className="w-3.5 h-3.5 text-[#E04D75] flex-shrink-0" />
            )}
            <span>{toastMessage}</span>
          </div>
        )}

        <button
          id="check-assembly-btn"
          onClick={handleCheck}
          disabled={isCheckSuccess}
          className={`w-full py-2.5 px-5 rounded-xl font-bold text-xs sm:text-sm tracking-wide transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer mt-1 ${isCheckSuccess
              ? "bg-[#E04D75] text-white shadow-[0_0_20px_rgba(236,72,153,0.4)]"
              : "bg-[#E04D75] text-white hover:bg-[#C83B61]/90 hover:shadow-[0_0_20px_rgba(224,77,117,0.3)]"
            }`}
        >
          {isCheckSuccess ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-white" />
              <span>Perfect! Advancing...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 text-white" />
              <span>Check Sentence</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
