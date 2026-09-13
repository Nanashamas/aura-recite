"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Keyboard,
  Check,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  AlertCircle,
  Lightbulb,
} from "lucide-react";
import {
  playSuccessChime,
  playErrorBuzz,
  playTapSound,
  speakAnchorText,
  stopSpeaking,
} from "@/lib/soundFx";
import { parseSentenceTokens, cleanWord } from "@/lib/samplePassages";

const ROUND_CONFIGS = [
  {
    roundNum: 1,
    label: " 20% Hidden",
    hideRatio: 0.2,
  },
  {
    roundNum: 2,
    label: " 50% Hidden",
    hideRatio: 0.5,
  },
  {
    roundNum: 3,
    label: " Full Recitation",
    hideRatio: 1.0,
  },
];

const MOTIVATIONAL_TOASTS = [
  "Spot on! Brilliant memory recall!",
  "Fantastic cadence! Flawless rhythm!",
  "Masterful precision! You've got this down!",
  "Exceptional flow! On to the next challenge!",
  "Keep going! Your recall is remarkable!",
];

export default function ProgressiveReciteMode({
  passage,
  isDarkMode = false,
  onComplete,
}) {
  const [currentRoundIndex, setCurrentRoundIndex] = useState(0); // 0 = R1, 1 = R2, 2 = R3
  const [unitIndex, setUnitIndex] = useState(0);

  // Audio anchor state
  const [isAnchorPlaying, setIsAnchorPlaying] = useState(false);

  // Blank inputs mapped by token index (used for Stage 1, 2, and Stage 3 typing)
  const [blankValues, setBlankValues] = useState({}); // { [tokenIndex]: "user typed text" }
  const [activeBlankIndex, setActiveBlankIndex] = useState(null);
  
  // Progressive letter reveal hint counts { [tokenIndex]: number of letters revealed }
  const [revealedLetterCounts, setRevealedLetterCounts] = useState({});

  // Stage 3: Voice / Typing state
  const [stage3InputMode, setStage3InputMode] = useState("voice"); // "voice" | "type"
  const [isRecording, setIsRecording] = useState(false);
  const [speechTranscript, setSpeechTranscript] = useState("");
  const [liveVolume, setLiveVolume] = useState(0);

  // Evaluation state
  const [evaluatedResults, setEvaluatedResults] = useState(null); // Array of word statuses
  const [roundScore, setRoundScore] = useState(null);
  const [roundScores, setRoundScores] = useState([null, null, null]);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("info");
  const [isRoundPassed, setIsRoundPassed] = useState(false);

  // Refs for speech and media
  const recognitionRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const micStreamRef = useRef(null);
  const animationFrameRef = useRef(null);
  const inputRefs = useRef({});

  const currentUnit = passage?.units?.[unitIndex] || null;
  const currentRound = ROUND_CONFIGS[currentRoundIndex];

  // Tokenize target sentence into pure word tokens with separated static punctuation
  const tokens = useMemo(() => {
    if (!currentUnit?.target) return [];
    return parseSentenceTokens(currentUnit.target);
  }, [currentUnit]);

  // Determine hidden word indices for current round
  const hiddenWordIndices = useMemo(() => {
    if (!tokens.length) return new Set();
    if (currentRound.hideRatio >= 1.0) {
      return new Set(tokens.map((_, i) => i));
    }
    const countToHide = Math.max(1, Math.ceil(tokens.length * currentRound.hideRatio));
    const indices = [];
    const step = Math.max(1, Math.floor(tokens.length / countToHide));
    for (let i = 0; i < tokens.length; i += step) {
      if (indices.length < countToHide) {
        indices.push((i + currentRoundIndex) % tokens.length);
      }
    }
    return new Set(indices);
  }, [tokens, currentRound, currentRoundIndex]);

  // List of hidden indices sorted for easy Tab / Enter navigation
  const sortedHiddenIndices = useMemo(() => {
    return Array.from(hiddenWordIndices).sort((a, b) => a - b);
  }, [hiddenWordIndices]);

  // Clean up audio & speech on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
      stopVoiceRecording();
    };
  }, []);

  // Reset state when changing round or passage unit
  useEffect(() => {
    stopSpeaking();
    stopVoiceRecording();
    setTimeout(() => {
  setIsAnchorPlaying(false);
  setBlankValues({});
  setActiveBlankIndex(null);
  setRevealedLetterCounts({});
  setSpeechTranscript("");
  setEvaluatedResults(null);
  setRoundScore(null);
  setIsRoundPassed(false);
  setToastMessage("");
}, 0);   
  }, [currentRoundIndex, unitIndex]);

  // Play Anchor sentence via speech synthesis
  const handlePlayAnchor = () => {
    if (!currentUnit?.anchor) return;
    if (isAnchorPlaying) {
      stopSpeaking();
      setIsAnchorPlaying(false);
      return;
    }

    setIsAnchorPlaying(true);
    speakAnchorText(
      currentUnit.anchor,
      () => setIsAnchorPlaying(true),
      () => setIsAnchorPlaying(false)
    );
  };

  // --- Blank Input Handler (Non-linear direct click in any stage) ---
  const handleBlankChange = (index, value) => {
    setBlankValues((prev) => ({ ...prev, [index]: value }));
    if (toastType === "error") {
      setToastMessage("");
    }
  };

  const handleBlankKeyDown = (index, e) => {
    if (e.key === "Enter" || e.key === " ") {
      if (e.key === " ") {
        e.preventDefault();
      }
      // Jump to next blank slot
      const currentPos = sortedHiddenIndices.indexOf(index);
      if (currentPos !== -1 && currentPos + 1 < sortedHiddenIndices.length) {
        const nextIdx = sortedHiddenIndices[currentPos + 1];
        inputRefs.current[nextIdx]?.focus();
      } else {
        // Last blank, trigger evaluation
        if (currentRoundIndex < 2) {
          handleEvaluateStage12();
        } else {
          handleEvaluateStage3();
        }
      }
    }
  };

  // --- Progressive Letter Reveal Hint in Stage 2 (50% Hidden) ---
  const handleStage2ProgressiveHint = () => {
    playTapSound();

    // Find the target blank: activeBlankIndex if valid, else first incomplete blank
    let targetIdx = activeBlankIndex;
    if (targetIdx === null || targetIdx === undefined || !hiddenWordIndices.has(targetIdx)) {
      targetIdx = sortedHiddenIndices.find((idx) => {
        const token = tokens[idx];
        const typed = cleanWord(blankValues[idx]);
        return typed !== token?.cleanWord;
      });
      if (targetIdx === undefined || targetIdx === null) {
        targetIdx = sortedHiddenIndices[0];
      }
    }

    if (targetIdx === undefined || targetIdx === null) return;

    const token = tokens[targetIdx];
    if (!token) return;

    const pureWord = token.word;
    const cleanLetters = pureWord.replace(/[^a-zA-Z0-9]/g, "");
    const totalLetters = cleanLetters.length || pureWord.length;

    // Count how many letters currently revealed
    const currentCount = revealedLetterCounts[targetIdx] || 0;
    const newCount = Math.min(totalLetters, currentCount + 1);

    setRevealedLetterCounts((prev) => ({ ...prev, [targetIdx]: newCount }));

    // Extract the substring up to the revealed count
    const revealedSubstring = cleanLetters.substring(0, newCount);
    setBlankValues((prev) => ({ ...prev, [targetIdx]: revealedSubstring }));

    if (newCount >= totalLetters) {
      // Entire word is revealed! Complete slot and auto-advance focus
      setBlankValues((prev) => ({ ...prev, [targetIdx]: pureWord }));
      setToastMessage(`Blank #${targetIdx + 1} completed: "${pureWord}"`);
      setToastType("info");

      // Auto-advance focus to next empty blank
      const nextUnfilled = sortedHiddenIndices.find((idx) => {
        if (idx <= targetIdx) return false;
        const val = cleanWord(blankValues[idx]);
        return val !== tokens[idx]?.cleanWord;
      }) || sortedHiddenIndices.find((idx) => {
        const val = cleanWord(blankValues[idx]);
        return val !== tokens[idx]?.cleanWord;
      });

      if (nextUnfilled !== undefined && nextUnfilled !== null) {
        setActiveBlankIndex(nextUnfilled);
        setTimeout(() => {
          inputRefs.current[nextUnfilled]?.focus();
        }, 50);
      }
    } else {
      inputRefs.current[targetIdx]?.focus();
      setToastMessage(`Hint: "${revealedSubstring}" (${newCount}/${totalLetters} letters)`);
      setToastType("info");
    }
  };

  // --- Web Speech Recording for Stage 3 Voice Mode ---
  const startVoiceRecording = async () => {
    playTapSound();
    setSpeechTranscript("");
    setEvaluatedResults(null);
    setIsRoundPassed(false);
    if (toastType === "error") setToastMessage("");

    try {
      // 1. Audio Visualizer
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        const analyser = audioCtx.createAnalyser();
        const source = audioCtx.createMediaStreamSource(stream);
        analyser.fftSize = 64;
        source.connect(analyser);

        audioContextRef.current = audioCtx;
        analyserRef.current = analyser;

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const updateMeter = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < bufferLength; i++) {
            sum += dataArray[i];
          }
          const avg = sum / bufferLength;
          setLiveVolume(Math.min(100, Math.round((avg / 128) * 100)));
          animationFrameRef.current = requestAnimationFrame(updateMeter);
        };
        updateMeter();
      }

      // 2. Speech Recognition
      const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = "en-US";

        recognition.onresult = (event) => {
          let fullTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            fullTranscript += event.results[i][0].transcript + " ";
          }
          setSpeechTranscript(fullTranscript.trim());
        };

        recognition.onerror = (err) => {
          console.warn("Speech recognition error:", err);
        };

        recognition.start();
        recognitionRef.current = recognition;
      } else {
        setToastMessage("Speech recognition unavailable. You can switch to typing mode!");
        setToastType("info");
      }

      setIsRecording(true);
    } catch (err) {
      console.error("Mic access failed:", err);
      setToastMessage("Microphone permission required for voice recitation.");
      setToastType("error");
    }
  };

  function stopVoiceRecording() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
      recognitionRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    setIsRecording(false);
    setLiveVolume(0);
  };

  // --- Evaluation for Stage 1 & 2 (Typing Blanks) ---
  const handleEvaluateStage12 = () => {
    const results = [];
    let correctCount = 0;

    tokens.forEach((token, idx) => {
      const isHidden = hiddenWordIndices.has(idx);
      if (!isHidden) {
        results.push({
          word: token.word,
          expected: token.word,
          userValue: token.word,
          status: "correct",
          isHidden: false,
        });
      } else {
        const userTyped = (blankValues[idx] || "").trim();
        const isMatch = cleanWord(userTyped) === token.cleanWord;
        if (isMatch) correctCount++;

        results.push({
          word: token.word,
          expected: token.word,
          userValue: userTyped,
          status: !userTyped ? "missing" : isMatch ? "correct" : "incorrect",
          isHidden: true,
        });
      }
    });

    const totalHidden = hiddenWordIndices.size;
    const scorePct = Math.round((correctCount / totalHidden) * 100);

    setEvaluatedResults(results);
    setRoundScore(scorePct);

    const updated = [...roundScores];
    updated[currentRoundIndex] = scorePct;
    setRoundScores(updated);

    if (scorePct >= 80) {
      setIsRoundPassed(true);
      playSuccessChime();
      const quote =
        MOTIVATIONAL_TOASTS[
          Math.floor(Math.random() * MOTIVATIONAL_TOASTS.length)
        ];
      setToastMessage(`${quote} (${scorePct}% accuracy)`);
      setToastType("success");
    } else {
      playErrorBuzz();
      // Exact required error banner text
      setToastMessage(`Accuracy: ${scorePct}%. Review the correct words and try again!`);
      setToastType("error");
    }
  };

  // --- Evaluation for Stage 3 (Full Blind Recitation / Typing) ---
  const handleEvaluateStage3 = () => {
    let inputWords = [];

    if (stage3InputMode === "voice") {
      if (!speechTranscript.trim()) {
        setToastMessage("Please speak your recitation before evaluating.");
        setToastType("info");
        return;
      }
      if (isRecording) {
        stopVoiceRecording();
      }
      inputWords = speechTranscript.trim().split(/\s+/).filter(Boolean);
    } else {
      // Stage 3 Typing mode: read directly from non-linear blankValues
      const hasAnyInput = Object.values(blankValues).some((v) => (v || "").trim().length > 0);
      if (!hasAnyInput) {
        setToastMessage("Please type words into the blanks before evaluating.");
        setToastType("info");
        return;
      }
      inputWords = tokens.map((_, idx) => (blankValues[idx] || "").trim());
    }

    const results = [];
    let correctCount = 0;

    tokens.forEach((token, idx) => {
      const userWord = inputWords[idx] || "";
      const isMatch = cleanWord(userWord) === token.cleanWord;

      if (!userWord) {
        results.push({
          word: token.word,
          expected: token.word,
          userValue: "",
          status: "missing",
          isHidden: true,
        });
      } else if (isMatch) {
        correctCount++;
        results.push({
          word: token.word,
          expected: token.word,
          userValue: userWord,
          status: "correct",
          isHidden: true,
        });
      } else {
        results.push({
          word: token.word,
          expected: token.word,
          userValue: userWord,
          status: "incorrect",
          isHidden: true,
        });
      }
    });

    // Handle extra spoken words if in voice mode
    if (stage3InputMode === "voice" && inputWords.length > tokens.length) {
      for (let i = tokens.length; i < inputWords.length; i++) {
        results.push({
          word: "",
          expected: "",
          userValue: inputWords[i],
          status: "extra",
          isHidden: true,
        });
      }
    }

    const scorePct = Math.round((correctCount / tokens.length) * 100);
    setEvaluatedResults(results);
    setRoundScore(scorePct);

    const updated = [...roundScores];
    updated[currentRoundIndex] = scorePct;
    setRoundScores(updated);

    if (scorePct >= 75) {
      setIsRoundPassed(true);
      playSuccessChime();
      const quote =
        MOTIVATIONAL_TOASTS[
          Math.floor(Math.random() * MOTIVATIONAL_TOASTS.length)
        ];
      setToastMessage(`${quote} (${scorePct}% accuracy)`);
      setToastType("success");
    } else {
      playErrorBuzz();
      // Exact required error banner text
      setToastMessage(`Accuracy: ${scorePct}%. Review the correct words and try again!`);
      setToastType("error");
    }
  };

  // Proceed to next round or finalize
  const handleProceedNextRound = () => {
    if (currentRoundIndex < 2) {
      setCurrentRoundIndex((prev) => prev + 1);
    } else {
      // Completed all 3 rounds
      const validScores = roundScores.filter((s) => s !== null);
      const avgScore = validScores.length
        ? Math.round(
            validScores.reduce((a, b) => a + b, 0) / validScores.length
          )
        : roundScore || 90;

      onComplete?.({
        mode: "progressive-recite",
        score: avgScore,
        roundScores: roundScores.map((s) => s || avgScore),
        passageTitle: passage.title,
      });
    }
  };

  // Spoken transcript words streamed live in Stage 3 Voice Mode
  const stage3StreamedWords = useMemo(() => {
    if (stage3InputMode !== "voice") return [];
    return speechTranscript.trim().split(/\s+/).filter(Boolean);
  }, [stage3InputMode, speechTranscript]);

  return (
    <div className="w-full flex flex-col gap-5 fade-slide-up">
      {/* ── UNIFIED 3-SEGMENT PROGRESS STEPPER ────────────────── */}
      <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-black/40 border border-white/10">
        {ROUND_CONFIGS.map((step, i) => {
          const isCurrent = i === currentRoundIndex;
          const isCompleted = i < currentRoundIndex || (isCurrent && isRoundPassed);
          const score = roundScores[i];

          return (
            <button
              key={step.roundNum}
              onClick={() => {
                playTapSound();
                setCurrentRoundIndex(i);
              }}
              className={`py-2.5 px-3 rounded-xl border text-center transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                isCurrent
                  ? "border-[#FEC545] bg-[#FEC545]/15 shadow-[0_0_15px_rgba(254,197,69,0.15)] text-[#FEC545] font-bold"
                  : isCompleted
                  ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-300 font-semibold"
                  : isDarkMode
                  ? "border-transparent text-slate-400 hover:text-slate-200"
                  : "border-transparent text-slate-600 hover:text-black"
              }`}
            >
              <span className="text-xs truncate">{step.label}</span>
              {isCompleted ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
              ) : score !== null ? (
                <span className="text-[10px] font-mono text-[#FEC545]">{score}%</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── ANCHOR PROMPT: PREVIOUS SENTENCE (ICON AUDIO BUTTON) ── */}
      {currentUnit?.anchor && (
        <div
          className={`p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
            isDarkMode
              ? "bg-slate-900/60 border-white/[0.08] text-slate-300"
              : "bg-white/80 border-[#FEC545]/30 text-slate-700 shadow-sm"
          }`}
        >
          <div className="flex-1">
            <span className="text-[11px] font-semibold text-slate-400 block mb-1">
              Previous Sentence:
            </span>
            <p className="text-sm font-serif italic leading-relaxed text-slate-200">
              {`$"{currentUnit.anchor}"`}
            </p>
          </div>

          {/* Icon-Only Audio Button */}
          <button
            id="play-anchor-audio-btn"
            onClick={handlePlayAnchor}
            className={`p-2 rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer flex-shrink-0 ${
              isAnchorPlaying
                ? "bg-rose-500 text-white animate-pulse"
                : "bg-[#FEC545] text-black hover:bg-[#FEC545]/90 hover:shadow-[0_0_15px_rgba(254,197,69,0.3)]"
            }`}
            title={isAnchorPlaying ? "Stop Audio" : "Play audio"}
          >
            {isAnchorPlaying ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      )}

      {/* ── STAGES 1 & 2: INLINE NON-LINEAR BLANK INPUTS WITH ATTACHED STATIC PUNCTUATION ── */}
      {currentRoundIndex < 2 && (
        <div
          className={`p-6 rounded-2xl border transition-all ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#FEC545]/30"
          }`}
        >
          {/* Subtle Stage 2 Hint Button Header */}
          {currentRoundIndex === 1 && (
            <div className="flex items-center justify-end mb-3">
              <button
                id="stage2-hint-btn"
                onClick={handleStage2ProgressiveHint}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#FEC545] hover:opacity-80 transition-all flex items-center gap-1 cursor-pointer border border-[#FEC545]/30 bg-[#FEC545]/10"
                title="Reveal the next letter of the active blank"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Hint</span>
              </button>
            </div>
          )}

          {/* Interactive Sentence with inline editable blanks & attached static punctuation */}
          <div className="flex flex-wrap gap-x-2 gap-y-3 items-center leading-loose text-base font-serif">
            {tokens.map((token, idx) => {
              const isHidden = hiddenWordIndices.has(idx);

              if (isHidden) {
                const evalItem = evaluatedResults?.find((r) => r.word === token.word && r.isHidden);
                const isCorrect = evalItem?.status === "correct";
                const isIncorrect = evalItem?.status === "incorrect";
                const isMissing = evalItem?.status === "missing";
                const userVal = blankValues[idx] || "";

                return (
                  <div
                    key={`blank-input-${idx}`}
                    className="inline-flex items-baseline gap-1 my-0.5 group"
                  >
                    {token.leadingPunct && (
                      <span className="font-serif text-base text-slate-200 select-none">
                        {token.leadingPunct}
                      </span>
                    )}

                    <div className="relative inline-flex flex-col items-center">
                      <input
                        ref={(el) => (inputRefs.current[idx] = el)}
                        type="text"
                        value={userVal}
                        onChange={(e) => handleBlankChange(idx, e.target.value)}
                        onKeyDown={(e) => handleBlankKeyDown(idx, e)}
                        onFocus={() => setActiveBlankIndex(idx)}
                        placeholder={`${"_ ".repeat(Math.min(5, token.letterCount)).trim()}`}
                        style={{
                          width: `${Math.max(68, Math.min(140, token.letterCount * 12 + 28))}px`,
                        }}
                        className={`h-9 px-2.5 text-center text-sm font-sans font-bold rounded-xl border transition-all outline-none ${
                          isCorrect
                            ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                            : isIncorrect || isMissing
                            ? "bg-rose-950/80 border-rose-500 text-rose-300 shake shadow-[0_0_12px_rgba(244,63,94,0.3)]"
                            : activeBlankIndex === idx
                            ? "bg-[#FEC545]/15 border-[#FEC545] text-white shadow-[0_0_15px_rgba(254,197,69,0.3)] ring-1 ring-[#FEC545]"
                            : isDarkMode
                            ? "bg-black/40 border-white/15 text-slate-100 hover:border-[#FEC545]/50"
                            : "bg-white border-slate-300 text-slate-900 hover:border-[#FEC545]"
                        }`}
                      />
                      {/* Letter count badge */}
                      <span className="absolute -top-2.5 right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#FEC545] text-black border border-black/20 shadow-xs pointer-events-none">
                        {token.letterCount}L
                      </span>

                      {/* Reveal correction if failed */}
                      {(isIncorrect || isMissing) && (
                        <span className="text-[10px] text-emerald-400 font-sans font-medium mt-0.5">
                          {token.word}
                        </span>
                      )}
                    </div>

                    {token.trailingPunct && (
                      <span className="font-serif text-base text-slate-200 select-none">
                        {token.trailingPunct}
                      </span>
                    )}
                  </div>
                );
              }

              return (
                <span
                  key={`token-word-${idx}`}
                  className={`inline-flex items-center font-serif text-base ${
                    isDarkMode ? "text-slate-100" : "text-black"
                  }`}
                >
                  {token.leadingPunct}{token.word}{token.trailingPunct}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* ── STAGE 3: 100% BLIND FULL SENTENCE (Voice or Non-Linear Typing) ── */}
      {currentRoundIndex === 2 && (
        <div
          className={`p-6 rounded-2xl border transition-all ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#FEC545]/30"
          }`}
        >
          {/* Header & Mode Switcher */}
          <div className="flex items-center justify-end mb-4">
            {/* Switcher: Voice vs Type */}
            <div
              className={`flex items-center p-0.5 rounded-xl border text-xs font-semibold ${
                isDarkMode ? "bg-black/40 border-white/10" : "bg-slate-100 border-slate-200"
              }`}
            >
              <button
                onClick={() => {
                  playTapSound();
                  setStage3InputMode("voice");
                  setEvaluatedResults(null);
                }}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  stage3InputMode === "voice"
                    ? "bg-[#FEC545] text-black shadow-sm font-bold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voice</span>
              </button>
              <button
                onClick={() => {
                  playTapSound();
                  setStage3InputMode("type");
                  if (isRecording) stopVoiceRecording();
                  setEvaluatedResults(null);
                }}
                className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  stage3InputMode === "type"
                    ? "bg-[#FEC545] text-black shadow-sm font-bold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Type Blanks</span>
              </button>
            </div>
          </div>

          {/* ══ STAGE 3 INTERACTIVE BLANKS / VISUAL REAL-TIME SLOTS ══ */}
          {stage3InputMode === "type" ? (
            /* Mode A: Interactive Non-Linear Blank Typing for All Words with Attached Static Punctuation */
            <div className="flex flex-wrap gap-x-2 gap-y-3 items-center leading-loose text-base font-serif py-2">
              {tokens.map((token, idx) => {
                const evalItem = evaluatedResults?.[idx];
                const isCorrect = evalItem?.status === "correct";
                const isIncorrect = evalItem?.status === "incorrect";
                const isMissing = evalItem?.status === "missing";
                const userVal = blankValues[idx] || "";

                return (
                  <div
                    key={`stage3-blank-${idx}`}
                    className="inline-flex items-baseline gap-1 my-0.5 group"
                  >
                    {token.leadingPunct && (
                      <span className="font-serif text-base text-slate-200 select-none">
                        {token.leadingPunct}
                      </span>
                    )}

                    <div className="relative inline-flex flex-col items-center">
                      <input
                        ref={(el) => (inputRefs.current[idx] = el)}
                        type="text"
                        value={userVal}
                        onChange={(e) => handleBlankChange(idx, e.target.value)}
                        onKeyDown={(e) => handleBlankKeyDown(idx, e)}
                        onFocus={() => setActiveBlankIndex(idx)}
                        placeholder={`${"_ ".repeat(Math.min(5, token.letterCount)).trim()}`}
                        style={{
                          width: `${Math.max(68, Math.min(140, token.letterCount * 12 + 28))}px`,
                        }}
                        className={`h-9 px-2.5 text-center text-sm font-sans font-bold rounded-xl border transition-all outline-none ${
                          isCorrect
                            ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                            : isIncorrect || isMissing
                            ? "bg-rose-950/80 border-rose-500 text-rose-300 shake shadow-[0_0_12px_rgba(244,63,94,0.3)]"
                            : activeBlankIndex === idx
                            ? "bg-[#FEC545]/15 border-[#FEC545] text-white shadow-[0_0_15px_rgba(254,197,69,0.3)] ring-1 ring-[#FEC545]"
                            : isDarkMode
                            ? "bg-black/40 border-white/15 text-slate-100 hover:border-[#FEC545]/50"
                            : "bg-white border-slate-300 text-slate-900 hover:border-[#FEC545]"
                        }`}
                      />
                      {/* Letter count badge */}
                      <span className="absolute -top-2.5 right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#FEC545] text-black border border-black/20 shadow-xs pointer-events-none">
                        {token.letterCount}L
                      </span>

                      {/* Reveal correction if failed */}
                      {(isIncorrect || isMissing) && (
                        <span className="text-[10px] text-emerald-400 font-sans font-medium mt-0.5">
                          {token.word}
                        </span>
                      )}
                    </div>

                    {token.trailingPunct && (
                      <span className="font-serif text-base text-slate-200 select-none">
                        {token.trailingPunct}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Mode B: Voice Recitation with Live Slot Streaming & Attached Static Punctuation */
            <div className="flex flex-col gap-5">
              <div className="min-h-[100px] p-4 rounded-xl border border-dashed flex flex-wrap items-center gap-2.5 bg-black/30 border-white/10">
                {tokens.map((token, idx) => {
                  const streamedWord = stage3StreamedWords[idx];

                  return (
                    <div key={`slot-voice-${idx}`} className="inline-flex items-center gap-1">
                      {token.leadingPunct && (
                        <span className="font-serif text-sm text-slate-300 select-none">
                          {token.leadingPunct}
                        </span>
                      )}

                      {streamedWord ? (
                        <div className="px-3 py-1.5 rounded-xl text-sm font-semibold bg-[#FEC545] text-black border border-[#FEC545] shadow-md chip-pop flex items-center">
                          <span>{streamedWord}</span>
                        </div>
                      ) : (
                        <div className="h-9 min-w-[50px] px-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.02] flex flex-col items-center justify-center text-xs font-mono text-slate-400">
                          <span className="text-[9px] text-[#FEC545] font-bold">{token.letterCount}L</span>
                        </div>
                      )}

                      {token.trailingPunct && (
                        <span className="font-serif text-base text-slate-300 select-none">
                          {token.trailingPunct}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Live Mic Button & Waveform */}
              <div className="flex flex-col items-center gap-4 py-2">
                <button
                  id="stage3-mic-toggle-btn"
                  onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                  className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-all duration-300 transform active:scale-95 shadow-xl cursor-pointer ${
                    isRecording
                      ? "bg-rose-500 text-white mic-pulse shadow-[0_0_35px_rgba(244,63,94,0.6)]"
                      : "bg-[#FEC545] text-black hover:bg-[#FEC545]/90 shadow-[0_0_25px_rgba(254,197,69,0.3)]"
                  }`}
                >
                  {isRecording ? (
                    <MicOff className="w-8 h-8" />
                  ) : (
                    <Mic className="w-8 h-8" />
                  )}
                </button>

                <span className="text-xs font-semibold text-slate-300">
                  {isRecording ? "Listening... Recite full continuation aloud" : "Tap Mic to Begin Voice Recitation"}
                </span>

                {/* Dynamic Waveform Visualizer */}
                {isRecording && (
                  <div className="flex items-center gap-1.5 h-8">
                    {Array.from({ length: 16 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-1.5 rounded-full bg-gradient-to-t from-[#FEC545] to-emerald-400 transition-all duration-75"
                        style={{
                          height: `${Math.max(6, Math.min(32, liveVolume * (0.4 + Math.sin(i + Date.now() / 180) * 0.6)))}px`,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══ STAGE 3 RESULTS ACCURACY DIFF DISPLAY ══ */}
          {evaluatedResults && (
            <div className="mt-5 p-4 rounded-2xl bg-black/40 border border-white/10 fade-slide-up">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center justify-between">
                <span>Accuracy Result</span>
                <span className="text-xs font-mono text-[#FEC545] font-bold">
                  {roundScore}% Score
                </span>
              </div>

              <div className="flex flex-wrap gap-2 items-center">
                {evaluatedResults
                  .filter((item) => item.userValue && item.userValue.trim().length > 0)
                  .map((item, idx) => {
                    const isCorrect = item.status === "correct";
                    return (
                      <div
                        key={`eval-diff-${idx}`}
                        className={`px-3 py-1.5 rounded-xl text-sm font-semibold shadow-sm border ${
                          isCorrect
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                            : "bg-rose-500/20 text-rose-300 border-rose-500/50"
                        }`}
                        title={!isCorrect && item.expected ? `Expected: "${item.expected}"` : "Correct"}
                      >
                        <span>{item.userValue}</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MOTIVATIONAL TOAST & SUBMIT / ADVANCE ACTIONS ───────── */}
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
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            ) : (
              <Lightbulb className="w-4 h-4 text-[#FEC545] flex-shrink-0" />
            )}
            <span>{toastMessage}</span>
          </div>
        )}

        <div className="w-full max-w-md flex items-center gap-3">
          {!isRoundPassed ? (
            <button
              id="submit-recitation-btn"
              onClick={
                currentRoundIndex < 2
                  ? handleEvaluateStage12
                  : handleEvaluateStage3
              }
              className="flex-1 py-3.5 px-6 rounded-2xl font-bold text-sm bg-[#FEC545] text-black hover:bg-[#FEC545]/90 shadow-xl hover:shadow-[0_0_25px_rgba(254,197,69,0.3)] transition-all transform active:scale-98 cursor-pointer flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4 text-black" />
              <span>
                {currentRoundIndex < 2 ? "Check Blanks" : "Evaluate Recitation"}
              </span>
            </button>
          ) : (
            <button
              id="proceed-round-btn"
              onClick={handleProceedNextRound}
              className="flex-1 py-3.5 px-6 rounded-2xl font-bold text-sm bg-emerald-500 text-black hover:bg-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.4)] transition-all transform active:scale-98 cursor-pointer flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-black" />
              <span>
                {currentRoundIndex < 2
                  ? `Proceed to Round ${currentRoundIndex + 2}`
                  : "View Session Score Card"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
