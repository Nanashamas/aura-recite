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
import { containsArabic, getSpeechLang } from "@/lib/arabicText";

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
  // Arabic target text => right-to-left rendering of the sentence / blanks / results
  const isArabicUnit = containsArabic(currentUnit?.target || "");
  const textDir = isArabicUnit ? "rtl" : "ltr";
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
    const cleanLetters = pureWord.replace(/[^\p{L}\p{N}]/gu, "");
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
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
        // Language follows the text being recited: Arabic => ar-SA, otherwise en-US
        const currentText =
          currentUnit?.target || (passage?.units || []).map((u) => u.target).join(" ") || "";
        recognition.lang = getSpeechLang(currentText);

        // Each final result is kept once (keyed by result index) so interim updates never duplicate text
        const finalizedResults = new Map();

        recognition.onresult = (event) => {
          let interimTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            const result = event.results[i];
            const part = result[0].transcript;
            if (result.isFinal) {
              if (!finalizedResults.has(i)) finalizedResults.set(i, part.trim());
            } else {
              interimTranscript += part + " ";
            }
          }
          const finalTranscript = Array.from(finalizedResults.values()).join(" ");
          setSpeechTranscript(`${finalTranscript} ${interimTranscript}`.trim());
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
      inputWords = speechTranscript.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean);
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

    // 1. Retrieve all learned overrides from localStorage
    let savedOverrides = {};
    try {
      savedOverrides = JSON.parse(localStorage.getItem("aura_recitation_overrides") || "{}");
    } catch (e) {
      savedOverrides = {};
    }

    const results = [];
    let correctCount = 0;

    tokens.forEach((token, idx) => {
      const userWord = inputWords[idx] || "";
      const cleanedUser = cleanWord(userWord);
      const cleanedTarget = token.cleanWord;

      // 2. Direct match OR previously learned phonetic/spelling variation
      const isExactMatch = cleanedUser === cleanedTarget;
      const isOverrideMatch =
        savedOverrides[cleanedUser] === cleanedTarget ||
        savedOverrides[cleanedTarget] === cleanedUser;

      const isMatch = isExactMatch || isOverrideMatch;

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
          overridden: isOverrideMatch && !isExactMatch,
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

    // 3. Compute accuracy score and update round completion state
    const totalWords = tokens.length || 1;
    const computedScore = Math.min(100, Math.round((correctCount / totalWords) * 100));

    setEvaluatedResults(results);
    setRoundScore(computedScore);
    setRoundScores((prev) => {
      const next = [...prev];
      next[currentRoundIndex] = computedScore;
      return next;
    });

    if (computedScore >= 80 || correctCount === totalWords) {
      setIsRoundPassed(true);
      setToastMessage(`Stage 3 Passed with ${computedScore}% accuracy!`);
      setToastType("success");
    } else {
      setToastMessage(`Evaluation complete (${computedScore}%). Tap any misheard word to verify.`);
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
    return speechTranscript.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean);
  }, [stage3InputMode, speechTranscript]);


const handleStage3Override = async (index, expectedWord, spokenWord) => {
  const expected = cleanWord(expectedWord || tokens[index]?.word || "");
  const spoken = cleanWord(spokenWord || "");

  // 1. Save locally in localStorage so the app learns it permanently across sessions
  if (expected && spoken) {
    try {
      const stored = JSON.parse(localStorage.getItem("aura_recitation_overrides") || "{}");
      stored[spoken] = expected;
      localStorage.setItem("aura_recitation_overrides", JSON.stringify(stored));
    } catch (e) {
      console.error("Failed to save local override:", e);
    }
  }

  // 2. Persist to your Railway backend
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "https://aura-recite-production.up.railway.app";
    await fetch(`${apiUrl}/api/recitation/override`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expected, spoken }),
    });
  } catch (err) {
    console.error("Failed to sync backend override:", err);
  }

  // 3. Update evaluation state and recalculate the score (the note)
  if (evaluatedResults) {
    const updated = [...evaluatedResults];
    if (updated[index]) {
      updated[index] = {
        ...updated[index],
        status: "correct",
        overridden: true,
      };
      setEvaluatedResults(updated);

      // Recalculate the percentage score based on total tokens
      const correctCount = updated.filter(
        (r) => r.status === "correct" || r.overridden
      ).length;
      const totalWords = tokens.length || 1;
      const newScore = Math.min(100, Math.round((correctCount / totalWords) * 100));

      // Update both the current round score and the round stepper progress
      setRoundScore(newScore);
      setRoundScores((prev) => {
        const next = [...prev];
        next[currentRoundIndex] = newScore;
        return next;
      });

      // If passing threshold is reached (e.g. >= 80% or all words passed)
      if (newScore >= 80 || correctCount === totalWords) {
        setIsRoundPassed(true);
        setToastMessage(`Score updated to ${newScore}%! Round passed.`);
        setToastType("success");
      }
    }
  }
};

  return (
    <div className="w-full flex flex-col gap-3 fade-slide-up">
      {/* ── UNIFIED 3-SEGMENT PROGRESS STEPPER ────────────────── */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F9E0E7] border border-[#F3BDCB]">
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
              className={`py-1.5 px-2.5 rounded-lg border text-center transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                isCurrent
                  ? "border-[#E04D75] bg-[#E04D75]/15 shadow-xs text-[#E04D75] font-bold"
                  : isCompleted
                  ? "border-pink-500/40 bg-pink-950/20 text-pink-300 font-semibold"
                  : isDarkMode
                  ? "border-transparent text-[#7A526A] hover:text-[#F3BDCB]"
                  : "border-transparent text-[#7A526A] hover:text-[#2C1A2E]"
              }`}
            >
              <span className="text-xs truncate">{step.label}</span>
              {isCompleted ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-pink-400 flex-shrink-0" />
              ) : score !== null ? (
                <span className="text-[10px] font-mono text-[#E04D75]">{score}%</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── ANCHOR PROMPT: PREVIOUS SENTENCE (ICON AUDIO BUTTON) ── */}
      {currentUnit?.anchor && (
        <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-[#FCE7EC] border border-[#F3BDCB] gap-2 text-xs">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 truncate">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A] shrink-0">
              Previous Sentence:
            </span>
            <p
              dir={containsArabic(currentUnit.anchor) ? "rtl" : "ltr"}
              className={`text-xs font-medium text-[#2C1A2E] truncate ${containsArabic(currentUnit.anchor) ? "" : "italic"}`}
            >
              &ldquo;{currentUnit.anchor}&rdquo;
            </p>
          </div>

          {/* Icon-Only Audio Button */}
          <button
            id="play-anchor-audio-btn"
            onClick={handlePlayAnchor}
            className={`p-1.5 rounded-lg transition-all shadow-xs active:scale-95 cursor-pointer shrink-0 ${
              isAnchorPlaying
                ? "bg-rose-500 text-white animate-pulse"
                : "bg-[#E04D75] text-white hover:bg-[#C83B61]/90"
            }`}
            title={isAnchorPlaying ? "Stop Audio" : "Play audio"}
          >
            {isAnchorPlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {/* ── STAGES 1 & 2: INLINE NON-LINEAR BLANK INPUTS WITH ATTACHED STATIC PUNCTUATION ── */}
      {currentRoundIndex < 2 && (
        <div
          className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#E04D75]/30"
          }`}
        >
          {/* Subtle Stage 2 Hint Button Header */}
          {currentRoundIndex === 1 && (
            <div className="flex items-center justify-end mb-3">
              <button
                id="stage2-hint-btn"
                onClick={handleStage2ProgressiveHint}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#E04D75] hover:opacity-80 transition-all flex items-center gap-1 cursor-pointer border border-[#E04D75]/30 bg-[#E04D75]/10"
                title="Reveal the next letter of the active blank"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Hint</span>
              </button>
            </div>
          )}

          {/* Interactive Sentence with inline editable blanks & attached static punctuation */}
          <div dir={textDir} className="flex flex-wrap gap-x-2 gap-y-3 items-center leading-loose text-base font-serif">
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
                      <span className="font-serif text-base text-[#2C1A2E] select-none">
                        {token.leadingPunct}
                      </span>
                    )}

                    <div className="relative inline-flex flex-col items-center">
                      <input
                        ref={(el) => (inputRefs.current[idx] = el)}
                        type="text"
                        dir={textDir}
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
                            ? "bg-pink-500/20 border-pink-500/60 text-pink-300 shadow-[0_0_12px_rgba(236,72,153,0.2)]"
                            : isIncorrect || isMissing
                            ? "bg-rose-950/80 border-rose-500 text-rose-300 shake shadow-[0_0_12px_rgba(244,63,94,0.3)]"
                            : activeBlankIndex === idx
                            ? "bg-[#E04D75]/15 border-[#E04D75] text-white shadow-[0_0_15px_rgba(224,77,117,0.3)] ring-1 ring-[#E04D75]"
                            : isDarkMode
                            ? "bg-[#1A0D14]/40 border-[#F3B2C0]/15 text-[#F9E0E7] hover:border-[#E04D75]/50"
                            : "bg-white border-[#F3BDCB] text-[#2C1A2E] hover:border-[#E04D75]"
                        }`}
                      />
                      {/* Letter count badge */}
                      <span className="absolute -top-2.5 right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#E04D75] text-white border border-[#2C1A2E]/20 shadow-xs pointer-events-none">
                        {token.letterCount}L
                      </span>

                      {/* Reveal correction if failed */}
                      {(isIncorrect || isMissing) && (
                        <span className="text-[10px] text-pink-400 font-sans font-medium mt-0.5">
                          {token.word}
                        </span>
                      )}
                    </div>

                    {token.trailingPunct && (
                      <span className="font-serif text-base text-[#2C1A2E] select-none">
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
                    isDarkMode ? "text-[#F9E0E7]" : "text-[#2C1A2E]"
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
          className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#E04D75]/30"
          }`}
        >
          {/* Header & Mode Switcher */}
          <div className="flex items-center justify-end mb-2.5">
            {/* Switcher: Voice vs Type */}
            <div
              className={`flex items-center p-0.5 rounded-xl border text-xs font-semibold ${
                isDarkMode ? "bg-[#1A0D14]/40 border-[#F3B2C0]/10" : "bg-[#F9E0E7] border-[#F3BDCB]"
              }`}
            >
              <button
                onClick={() => {
                  playTapSound();
                  setStage3InputMode("voice");
                  setEvaluatedResults(null);
                }}
                className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  stage3InputMode === "voice"
                    ? "bg-[#E04D75] text-white shadow-sm font-bold"
                    : "text-[#7A526A] hover:text-[#2C1A2E]"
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
                className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  stage3InputMode === "type"
                    ? "bg-[#E04D75] text-white shadow-sm font-bold"
                    : "text-[#7A526A] hover:text-[#2C1A2E]"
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
            <div dir={textDir} className="flex flex-wrap gap-x-2 gap-y-2.5 items-center leading-loose text-base font-serif py-1">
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
                      <span className="font-serif text-base text-[#2C1A2E] select-none">
                        {token.leadingPunct}
                      </span>
                    )}

                    <div className="relative inline-flex flex-col items-center">
                      <input
                        ref={(el) => (inputRefs.current[idx] = el)}
                        type="text"
                        dir={textDir}
                        value={userVal}
                        onChange={(e) => handleBlankChange(idx, e.target.value)}
                        onKeyDown={(e) => handleBlankKeyDown(idx, e)}
                        onFocus={() => setActiveBlankIndex(idx)}
                        placeholder={`${"_ ".repeat(Math.min(5, token.letterCount)).trim()}`}
                        style={{
                          width: `${Math.max(68, Math.min(140, token.letterCount * 12 + 28))}px`,
                        }}
                        className={`h-8 px-2.5 text-center text-xs sm:text-sm font-sans font-bold rounded-xl border transition-all outline-none ${
                          isCorrect
                            ? "bg-pink-500/20 border-pink-500/60 text-pink-300 shadow-[0_0_12px_rgba(236,72,153,0.2)]"
                            : isIncorrect || isMissing
                            ? "bg-rose-950/80 border-rose-500 text-rose-300 shake shadow-[0_0_12px_rgba(244,63,94,0.3)]"
                            : activeBlankIndex === idx
                            ? "bg-[#E04D75]/15 border-[#E04D75] text-white shadow-[0_0_15px_rgba(224,77,117,0.3)] ring-1 ring-[#E04D75]"
                            : isDarkMode
                            ? "bg-[#1A0D14]/40 border-[#F3B2C0]/15 text-[#F9E0E7] hover:border-[#E04D75]/50"
                            : "bg-white border-[#F3BDCB] text-[#2C1A2E] hover:border-[#E04D75]"
                        }`}
                      />
                      {/* Letter count badge */}
                      <span className="absolute -top-2.5 right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#E04D75] text-white border border-[#2C1A2E]/20 shadow-xs pointer-events-none">
                        {token.letterCount}L
                      </span>

                      {/* Reveal correction if failed */}
                      {(isIncorrect || isMissing) && (
                        <span className="text-[10px] text-pink-400 font-sans font-medium mt-0.5">
                          {token.word}
                        </span>
                      )}
                    </div>

                    {token.trailingPunct && (
                      <span className="font-serif text-base text-[#2C1A2E] select-none">
                        {token.trailingPunct}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Mode B: Voice Recitation with Live Slot Streaming & Attached Static Punctuation */
            <div className="flex flex-col gap-3">
              <div dir={textDir} className="min-h-[50px] p-2.5 rounded-xl border border-dashed flex flex-wrap items-center gap-2 bg-[#F9E0E7] border-[#F3BDCB]">
                {tokens.map((token, idx) => {
                  const streamedWord = stage3StreamedWords[idx];

                  return (
                    <div key={`slot-voice-${idx}`} className="inline-flex items-center gap-1">
                      {token.leadingPunct && (
                        <span className="font-serif text-sm text-[#7A526A] select-none">
                          {token.leadingPunct}
                        </span>
                      )}

                      {streamedWord ? (
                        <div className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#E04D75] text-white border border-[#E04D75] shadow-xs chip-pop flex items-center">
                          <span>{streamedWord}</span>
                        </div>
                      ) : (
                        <div className="h-8 min-w-[42px] px-2 rounded-lg border border-dashed border-[#F3B2C0]/15 bg-white/[0.02] flex flex-col items-center justify-center text-xs font-mono text-[#7A526A]">
                          <span className="text-[9px] text-[#E04D75] font-bold">{token.letterCount}L</span>
                        </div>
                      )}

                      {token.trailingPunct && (
                        <span className="font-serif text-base text-[#7A526A] select-none">
                          {token.trailingPunct}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Live Mic Button & Waveform */}
              <div className="flex flex-col items-center gap-2 py-1">
                <button
                  id="stage3-mic-toggle-btn"
                  onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                  className={`relative w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 transform active:scale-95 shadow-md cursor-pointer ${
                    isRecording
                      ? "bg-rose-500 text-white mic-pulse shadow-[0_0_25px_rgba(244,63,94,0.6)]"
                      : "bg-[#E04D75] text-white hover:bg-[#C83B61]/90 shadow-[0_0_15px_rgba(224,77,117,0.3)]"
                  }`}
                >
                  {isRecording ? (
                    <MicOff className="w-6 h-6" />
                  ) : (
                    <Mic className="w-6 h-6" />
                  )}
                </button>

                <span className="text-xs font-semibold text-[#7A526A]">
                  {isRecording ? "Listening... Recite full continuation aloud" : "Tap Mic to Begin Voice Recitation"}
                </span>

                {/* Dynamic Waveform Visualizer */}
                {isRecording && (
                  <div className="flex items-center gap-1 h-6">
                    {Array.from({ length: 16 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-1.5 rounded-full bg-gradient-to-t from-[#E04D75] to-[#F3B2C0] transition-all duration-75"
                        style={{
                          height: `${Math.max(4, Math.min(24, liveVolume * (0.4 + Math.sin(i + Date.now() / 180) * 0.6)))}px`,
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
            <div className="mt-3 p-3 rounded-xl bg-[#F9E0E7] border border-[#F3BDCB] fade-slide-up">
              <div className="text-xs font-bold uppercase tracking-wider text-[#7A526A] mb-2 flex items-center justify-between">
                <span>Accuracy Result</span>
                <span className="text-xs font-mono text-[#E04D75] font-bold">
                  {roundScore}% Score
                </span>
              </div>

              <div dir={textDir} className="flex flex-wrap gap-1.5 items-center">
                {evaluatedResults
                  .filter((item) => item.userValue && item.userValue.trim().length > 0)
                  .map((item, idx) => {
                    const isCorrect = item.status === "correct" || item.overridden;
                    return (
                      <div
                        key={`eval-diff-${idx}`}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shadow-xs border inline-flex items-center gap-1.5 ${
                          isCorrect
                            ? "bg-pink-500/20 text-pink-300 border-pink-500/50"
                            : "bg-rose-500/20 text-rose-300 border-rose-500/50"
                        }`}
                        title={!isCorrect && item.expected ? `Expected: "${item.expected}"` : "Correct"}
                      >
                        <span>{item.userValue}</span>
                        {item.overridden && (
                          <span className="text-[10px] font-black text-[#1B5E20] dark:text-[#A5D6A7]">✓</span>
                        )}

                        {!isCorrect && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStage3Override(idx, item.expected, item.userValue);
                            }}
                            className="ml-1 px-1.5 py-0.5 text-[9px] font-bold rounded bg-[#E04D75] text-white hover:bg-[#C83B61] active:scale-95 transition-all shadow-xs cursor-pointer flex items-center gap-1"
                            title="Tap if you pronounced this correctly"
                          >
                            <span>✓</span>
                            <span>I said this correctly</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MOTIVATIONAL TOAST & SUBMIT / ADVANCE ACTIONS ───────── */}
      <div className="flex flex-col items-center gap-2 mt-1">
        {toastMessage && (
          <div
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 fade-slide-up shadow-md border ${
              toastType === "success"
                ? "bg-pink-950/80 border-pink-500/40 text-pink-300"
                : toastType === "error"
                ? "bg-rose-950/80 border-rose-500/40 text-rose-300"
                : "bg-white border-[#F3BDCB] text-[#E04D75]"
            }`}
          >
            {toastType === "success" ? (
              <Sparkles className="w-3.5 h-3.5 text-pink-400 flex-shrink-0" />
            ) : toastType === "error" ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
            ) : (
              <Lightbulb className="w-3.5 h-3.5 text-[#E04D75] flex-shrink-0" />
            )}
            <span>{toastMessage}</span>
          </div>
        )}

        <div className="w-full flex items-center gap-2">
          {!isRoundPassed ? (
            <button
              id="submit-recitation-btn"
              onClick={
                currentRoundIndex < 2
                  ? handleEvaluateStage12
                  : handleEvaluateStage3
              }
              className="flex-1 py-2.5 px-5 rounded-xl font-bold text-xs sm:text-sm bg-[#E04D75] text-white hover:bg-[#C83B61]/90 shadow-md transition-all transform active:scale-98 cursor-pointer flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4 text-white" />
              <span>
                {currentRoundIndex < 2 ? "Check Blanks" : "Evaluate Recitation"}
              </span>
            </button>
          ) : (
            <button
              id="proceed-round-btn"
              onClick={handleProceedNextRound}
              className="flex-1 py-2.5 px-5 rounded-xl font-bold text-xs sm:text-sm bg-[#E04D75] text-white hover:bg-[#C83B61] shadow-md transition-all transform active:scale-98 cursor-pointer flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-white" />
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