"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Layers,
  Sparkles,
  Edit3,
  FileText,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  BrainCircuit,
} from "lucide-react";
import ReadAndTapMode from "./ReadAndTapMode";
import ProgressiveReciteMode from "./ProgressiveReciteMode";
import MCQSmartChecksMode from "./MCQSmartChecksMode";
import ScoreSummaryCard from "./ScoreSummaryCard";
import { parseCustomTextToPracticeUnits, splitIntoSentences } from "@/lib/samplePassages";
import { playTapSound } from "@/lib/soundFx";

export default function PracticeArena({
  referenceText = "",
  setReferenceText,
  isDarkMode = false,
}) {
  // Practice modes: "read-and-tap" | "progressive-recite" | "mcq-smart-checks"
  const [activePracticeMode, setActivePracticeMode] = useState("read-and-tap");
  const [isEditingText, setIsEditingText] = useState(false);
  
  // inputText is what the user types in the textarea (draft)
  const [inputText, setInputText] = useState(referenceText || "");
  
  // confirmedText is the text explicitly generated/committed by the user clicking "Generate Quiz"
  const [confirmedText, setConfirmedText] = useState(referenceText && referenceText.trim() ? referenceText.trim() : "");
  
  const [sessionResult, setSessionResult] = useState(null);

  // Sync inputText and confirmedText if parent referenceText changes externally
  useEffect(() => {
  if (referenceText && referenceText.trim() && referenceText !== confirmedText) {
    setTimeout(() => {
      setInputText(referenceText);
      setConfirmedText(referenceText.trim());
    }, 0);
  }
}, [referenceText, confirmedText]);

  // Dynamically parse quiz sentences directly from user's confirmed text
  const currentPassage = useMemo(() => {
    if (!confirmedText || !confirmedText.trim()) return null;
    return parseCustomTextToPracticeUnits(confirmedText, "My Reference Material");
  }, [confirmedText]);

  const isQuizGenerated = Boolean(confirmedText && confirmedText.trim().length > 0 && currentPassage?.units?.length > 0);

  const handleModeToggle = (mode) => {
    playTapSound();
    setActivePracticeMode(mode);
    setSessionResult(null);
  };

  // Triggered ONLY upon explicit button click
  const handleGenerateQuiz = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    
    playTapSound();
    setConfirmedText(trimmed);
    if (setReferenceText) {
      setReferenceText(trimmed);
    }
    setIsEditingText(false);
    setSessionResult(null);
  };

  const handleResetToNewText = () => {
    playTapSound();
    setConfirmedText("");
    setInputText("");
    if (setReferenceText) {
      setReferenceText("");
    }
    setIsEditingText(false);
    setSessionResult(null);
  };

  const handleModeComplete = (result) => {
    setSessionResult(result);
  };

  const handleRetry = () => {
    setSessionResult(null);
  };

  const handleSwitchMode = () => {
    setActivePracticeMode((prev) => {
      if (prev === "read-and-tap") return "progressive-recite";
      if (prev === "progressive-recite") return "mcq-smart-checks";
      return "read-and-tap";
    });
    setSessionResult(null);
  };

  return (
    <div className="w-full flex flex-col gap-6 fade-slide-up pb-12">
      {/* ══ SETUP STATE: CLEAN TEXT ENTRY SCREEN ══════════════════ */}
      {!isQuizGenerated ? (
        <div
          className={`p-8 md:p-10 rounded-3xl border transition-all backdrop-blur-2xl ${
            isDarkMode
              ? "glass-card border-white/[0.08]"
              : "glass-card-light border-[#FEC545]/40"
          }`}
        >
          <div className="max-w-xl mx-auto flex flex-col items-center text-center gap-5">
            <div className="w-12 h-12 rounded-2xl bg-[#FEC545]/20 border border-[#FEC545]/40 flex items-center justify-center text-[#FEC545] shadow-lg">
              <FileText className="w-6 h-6" />
            </div>

            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white mb-2">
                Recitation Quiz
              </h1>
              <p className="text-sm text-slate-300 max-w-md leading-relaxed">
                Paste or type the passage you want to practice. Click {`$"Generate Quiz"`} to begin.
              </p>
            </div>

            {/* Clean Input Textarea */}
            <div className="w-full">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Paste or type your reference text here..."
                rows={5}
                className={`w-full p-4 rounded-2xl border text-sm leading-relaxed outline-none transition-all ${
                  isDarkMode
                    ? "bg-black/50 border-white/15 text-slate-100 placeholder-slate-500 focus:border-[#FEC545] focus:ring-1 focus:ring-[#FEC545]"
                    : "bg-white border-slate-300 text-black placeholder-slate-400 focus:border-[#FEC545]"
                }`}
              />

              {inputText.trim() && (
                <div className="flex items-center justify-between text-xs text-slate-400 mt-2 px-1">
                  <span>{inputText.trim().split(/\s+/).filter(Boolean).length} words</span>
                  <span>{splitIntoSentences(inputText.trim()).length} sentence(s)</span>
                </div>
              )}
            </div>

            {/* Generate Quiz Button */}
            <button
              id="start-practice-btn"
              type="button"
              disabled={!inputText.trim()}
              onClick={handleGenerateQuiz}
              className={`w-full py-3.5 px-6 rounded-2xl font-bold text-sm tracking-wide transition-all duration-300 flex items-center justify-center gap-2 shadow-xl ${
                inputText.trim()
                  ? "bg-[#FEC545] text-black hover:bg-[#FEC545]/90 hover:shadow-[0_0_25px_rgba(254,197,69,0.3)] cursor-pointer transform active:scale-98"
                  : "bg-white/5 text-slate-600 border border-white/10 cursor-not-allowed opacity-50"
              }`}
            >
              <span>Generate Quiz</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* ── CLEAN HEADER & MODE SWITCHER ───────────────────────── */}
          <div
            className={`p-5 md:p-6 rounded-3xl border transition-all backdrop-blur-2xl ${
              isDarkMode
                ? "glass-card border-white/[0.08]"
                : "glass-card-light border-[#FEC545]/40"
            }`}
          >
            <div className="flex items-center justify-between gap-4 mb-4">
              <h1 className="text-xl md:text-2xl font-black tracking-tight text-white">
                Recitation Quiz
              </h1>

              {/* Edit / Change Reference Text Button */}
              <button
                onClick={() => setIsEditingText(!isEditingText)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-1.5 cursor-pointer ${
                  isEditingText
                    ? "bg-[#FEC545] text-black border-[#FEC545] font-bold"
                    : isDarkMode
                    ? "bg-slate-900/90 text-[#FEC545] border-[#FEC545]/40 hover:border-[#FEC545]"
                    : "bg-white text-slate-900 border-[#FEC545]/60 hover:border-[#FEC545]"
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isEditingText ? "Close Editor" : "Change Reference Text"}</span>
              </button>
            </div>

            {/* ── COLLAPSIBLE REFERENCE TEXT EDITOR ───────────────── */}
            {isEditingText && (
              <div className="mb-4 p-4 rounded-2xl bg-black/40 border border-[#FEC545]/30 fade-slide-up flex flex-col gap-3">
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Update your reference text here..."
                  rows={4}
                  className={`w-full p-3.5 rounded-xl border text-sm leading-relaxed outline-none transition-all ${
                    isDarkMode
                      ? "bg-black/50 border-white/15 text-slate-100 placeholder-slate-500 focus:border-[#FEC545]"
                      : "bg-white border-slate-300 text-black placeholder-slate-400 focus:border-[#FEC545]"
                  }`}
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleResetToNewText}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 border border-rose-500/20 transition-all cursor-pointer"
                  >
                    Clear & Start New
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateQuiz}
                    disabled={!inputText.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#FEC545] text-black hover:bg-[#FEC545]/90 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    Save & Regenerate Quiz
                  </button>
                </div>
              </div>
            )}

            {/* ── SIMPLIFIED MINIMAL MODE SWITCHER ─────────────────── */}
            <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-black/40 border border-white/10">
              {/* Option 1: Read & Tap */}
              <button
                id="tab-read-and-tap"
                onClick={() => handleModeToggle("read-and-tap")}
                className={`py-3 px-3 rounded-xl text-left transition-all duration-300 cursor-pointer flex flex-col justify-center ${
                  activePracticeMode === "read-and-tap"
                    ? "bg-[#FEC545]/15 border border-[#FEC545] shadow-[0_0_15px_rgba(254,197,69,0.15)]"
                    : "border border-transparent hover:bg-white/[0.04] text-slate-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold text-xs flex items-center gap-1 ${
                      activePracticeMode === "read-and-tap"
                        ? "text-[#FEC545]"
                        : "text-slate-300"
                    }`}
                  >
                    <Layers className="w-3 h-3 flex-shrink-0" />
                    <span>Read & Tap</span>
                  </span>
                  {activePracticeMode === "read-and-tap" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FEC545] animate-pulse flex-shrink-0" />
                  )}
                </div>
                <span className="text-[10px] opacity-70 mt-0.5">Word Bank</span>
              </button>

              {/* Option 2: Progressive Recite */}
              <button
                id="tab-progressive-recite"
                onClick={() => handleModeToggle("progressive-recite")}
                className={`py-3 px-3 rounded-xl text-left transition-all duration-300 cursor-pointer flex flex-col justify-center ${
                  activePracticeMode === "progressive-recite"
                    ? "bg-[#FEC545]/15 border border-[#FEC545] shadow-[0_0_15px_rgba(254,197,69,0.15)]"
                    : "border border-transparent hover:bg-white/[0.04] text-slate-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold text-xs flex items-center gap-1 ${
                      activePracticeMode === "progressive-recite"
                        ? "text-[#FEC545]"
                        : "text-slate-300"
                    }`}
                  >
                    <Sparkles className="w-3 h-3 flex-shrink-0" />
                    <span>Progressive</span>
                  </span>
                  {activePracticeMode === "progressive-recite" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FEC545] animate-pulse flex-shrink-0" />
                  )}
                </div>
                <span className="text-[10px] opacity-70 mt-0.5">Disappearing</span>
              </button>

              {/* Option 3: MCQ & Smart Checks */}
              <button
                id="tab-mcq-smart-checks"
                onClick={() => handleModeToggle("mcq-smart-checks")}
                className={`py-3 px-3 rounded-xl text-left transition-all duration-300 cursor-pointer flex flex-col justify-center ${
                  activePracticeMode === "mcq-smart-checks"
                    ? "bg-[#FEC545]/15 border border-[#FEC545] shadow-[0_0_15px_rgba(254,197,69,0.15)]"
                    : "border border-transparent hover:bg-white/[0.04] text-slate-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold text-xs flex items-center gap-1 ${
                      activePracticeMode === "mcq-smart-checks"
                        ? "text-[#FEC545]"
                        : "text-slate-300"
                    }`}
                  >
                    <BrainCircuit className="w-3 h-3 flex-shrink-0" />
                    <span>MCQ Quiz</span>
                  </span>
                  {activePracticeMode === "mcq-smart-checks" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FEC545] animate-pulse flex-shrink-0" />
                  )}
                </div>
                <span className="text-[10px] opacity-70 mt-0.5">Smart Checks</span>
              </button>
            </div>
          </div>

          {/* ── MAIN PRACTICE CONTENT AREA ────────────────────────── */}
          {sessionResult ? (
            <ScoreSummaryCard
              result={sessionResult}
              isDarkMode={isDarkMode}
              onRetry={handleRetry}
              onNextPassage={handleRetry}
              onSwitchMode={handleSwitchMode}
            />
          ) : activePracticeMode === "read-and-tap" ? (
            <ReadAndTapMode
              key={`read-and-tap-${currentPassage?.id || "default"}`}
              passage={currentPassage}
              isDarkMode={isDarkMode}
              onComplete={handleModeComplete}
            />
          ) : activePracticeMode === "progressive-recite" ? (
            <ProgressiveReciteMode
              key={`progressive-recite-${currentPassage?.id || "default"}`}
              passage={currentPassage}
              isDarkMode={isDarkMode}
              onComplete={handleModeComplete}
            />
          ) : (
            <MCQSmartChecksMode
              key={`mcq-smart-checks-${currentPassage?.id || "default"}`}
              passage={currentPassage}
              isDarkMode={isDarkMode}
              onComplete={handleModeComplete}
            />
          )}
        </>
      )}
    </div>
  );
}
