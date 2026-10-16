"use client";

import React, { useEffect, useRef } from "react";
import ConfettiCanvas from "./ConfettiCanvas";
import {
  Trophy,
  Medal,
  Star,
  Flame,
  RotateCcw,
  Shuffle,
  Layers,
  Sparkles,
  BrainCircuit,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import {
  playCompletionFanfare,
  playAchievementMelody,
  playCompletionChime,
  playGentleRetryChime,
  playTapSound,
} from "@/lib/soundFx";

// ─────────────────────────────────────────────────────
// Floating Sparkles for Tier 2 (Static to prevent impure render)
// ─────────────────────────────────────────────────────
const STATIC_SPARKLES = [
  { id: 0, top: "15%", left: "12%", delay: "0.20s", size: "w-1.5 h-1.5", color: "bg-pink-400" },
  { id: 1, top: "25%", left: "85%", delay: "0.45s", size: "w-1 h-1", color: "bg-[#E04D75]" },
  { id: 2, top: "45%", left: "8%", delay: "0.60s", size: "w-1.5 h-1.5", color: "bg-pink-400" },
  { id: 3, top: "60%", left: "90%", delay: "0.85s", size: "w-1 h-1", color: "bg-pink-400" },
  { id: 4, top: "75%", left: "18%", delay: "1.10s", size: "w-1.5 h-1.5", color: "bg-[#E04D75]" },
  { id: 5, top: "80%", left: "75%", delay: "1.30s", size: "w-1 h-1", color: "bg-pink-400" },
  { id: 6, top: "35%", left: "50%", delay: "0.50s", size: "w-1 h-1", color: "bg-pink-400" },
  { id: 7, top: "70%", left: "45%", delay: "1.45s", size: "w-1.5 h-1.5", color: "bg-[#E04D75]" },
  { id: 8, top: "20%", left: "30%", delay: "0.35s", size: "w-1 h-1", color: "bg-pink-400" },
  { id: 9, top: "50%", left: "70%", delay: "0.90s", size: "w-1.5 h-1.5", color: "bg-pink-400" },
  { id: 10, top: "88%", left: "35%", delay: "1.15s", size: "w-1 h-1", color: "bg-[#E04D75]" },
  { id: 11, top: "12%", left: "65%", delay: "0.75s", size: "w-1 h-1", color: "bg-pink-400" },
  { id: 12, top: "30%", left: "92%", delay: "0.40s", size: "w-1.5 h-1.5", color: "bg-pink-400" },
  { id: 13, top: "65%", left: "5%", delay: "1.00s", size: "w-1 h-1", color: "bg-[#E04D75]" },
  { id: 14, top: "82%", left: "55%", delay: "1.60s", size: "w-1.5 h-1.5", color: "bg-pink-400" },
  { id: 15, top: "18%", left: "78%", delay: "0.25s", size: "w-1 h-1", color: "bg-pink-400" },
];

function SparkleField() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-3xl">
      {STATIC_SPARKLES.map((s) => (
        <span
          key={s.id}
          className={`absolute ${s.size} ${s.color} rounded-full opacity-0 animate-[sparkle_2.2s_ease-in-out_infinite]`}
          style={{ top: s.top, left: s.left, animationDelay: s.delay }}
        />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Tier Configuration (4 tiers)
// ─────────────────────────────────────────────────────
function getTierInfo(score) {
  if (score >= 90) {
    return {
      tier: 1,
      badge: "Mastery",
      icon: Trophy,
      title: "Mastery Level!",
      message: "Flawless recall and attention to detail. You've completely mastered this passage!",
      borderColor: "border-[#E04D75]/70",
      glowColor: "shadow-[0_0_60px_rgba(224,77,117,0.35)]",
      badgeBg: "bg-[#E04D75]/20 text-[#E04D75] border-[#E04D75]/50",
      ringGradient: ["#E04D75", "#8A245C"],
      confetti: true,
      sparkles: false,
      ringPulse: false,
      soundFn: playCompletionFanfare,
    };
  }
  if (score >= 70) {
    return {
      tier: 2,
      badge: "Solid Retention",
      icon: Medal,
      title: "Great Work!",
      message: "You have a solid grasp—one more run will make it perfect.",
      borderColor: "border-pink-500/60",
      glowColor: "shadow-[0_0_50px_rgba(236,72,153,0.28)]",
      badgeBg: "bg-pink-500/20 text-pink-300 border-pink-500/40",
      ringGradient: ["#E04D75", "#F3B2C0"],
      confetti: false,
      sparkles: true,
      ringPulse: false,
      soundFn: playAchievementMelody,
    };
  }
  if (score >= 50) {
    return {
      tier: 3,
      badge: "Good Effort",
      icon: Star,
      title: "Good Effort!",
      message: "Repetition builds memory. Tap retry to try again!",
      borderColor: "border-pink-500/50",
      glowColor: "shadow-[0_0_40px_rgba(236,72,153,0.2)]",
      badgeBg: "bg-pink-500/20 text-pink-300 border-pink-500/40",
      ringGradient: ["#F3B2C0", "#E04D75"],
      confetti: false,
      sparkles: false,
      ringPulse: true,
      soundFn: playCompletionChime,
    };
  }
  return {
    tier: 4,
    badge: "Keep Going",
    icon: Flame,
    title: "Keep Going!",
    message: "Deep memorization takes a few rounds. Review the reference text and give it another shot!",
    borderColor: "border-rose-500/40",
    glowColor: "shadow-[0_0_40px_rgba(244,63,94,0.15)]",
    badgeBg: "bg-rose-500/20 text-rose-300 border-rose-500/30",
    ringGradient: ["#F3B2C0", "#C83B61"],
    confetti: false,
    sparkles: false,
    ringPulse: true,
    soundFn: playGentleRetryChime,
  };
}

export default function ScoreSummaryCard({
  result,
  isDarkMode = false,
  onRetry,
  onNextPassage,
  onSwitchMode,
  onReturnToArena,
}) {
  const score = result?.score ?? 85;
  const mode = result?.mode ?? "read-and-tap";
  const passageTitle = result?.passageTitle ?? "Recitation Passage";
  const roundScores = result?.roundScores || [];
  const hasFiredSound = useRef(false);

  const tierInfo = getTierInfo(score);
  const TierIcon = tierInfo.icon;

  // Fire tier-specific sound exactly once on mount
  useEffect(() => {
    if (hasFiredSound.current) return;
    hasFiredSound.current = true;
    tierInfo.soundFn?.();
  }, [tierInfo]);

  const circumference = 2 * Math.PI * 52;
  const dashOffset = circumference * (1 - score / 100);

  return (
    <div className="relative w-full max-w-xl mx-auto fade-slide-up">
      {/* ── Tier 1: Full confetti cannon ───────────────────────── */}
      {tierInfo.confetti && <ConfettiCanvas active={true} durationMs={5000} />}

      <div
        className={`p-8 md:p-10 rounded-3xl border transition-all text-center relative overflow-hidden backdrop-blur-3xl ${
          tierInfo.borderColor
        } ${tierInfo.glowColor} ${
          isDarkMode ? "glass-card bg-[#1A0D14]/90" : "glass-card-light bg-white/95"
        }`}
      >
        {/* ── Tier 2: floating sparkle field ────────────────────── */}
        {tierInfo.sparkles && <SparkleField />}

        {/* ── Badge ─────────────────────────────────────────────── */}
        <div className="inline-flex items-center gap-2 mb-5">
          <span
            className={`${tierInfo.badgeBg} px-3.5 py-1.5 rounded-full border flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest`}
          >
            <TierIcon className="w-3.5 h-3.5" />
            <span>{tierInfo.badge}</span>
          </span>
        </div>

        {/* ── Score Ring ────────────────────────────────────────── */}
        <div className="relative w-36 h-36 mx-auto mb-6 flex items-center justify-center">
          <svg
            className={`w-full h-full transform -rotate-90 ${
              tierInfo.ringPulse ? "animate-[ringPulse_2s_ease-in-out_infinite]" : ""
            }`}
            viewBox="0 0 120 120"
          >
            {/* Background track */}
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke="currentColor"
              strokeWidth="7"
              className={isDarkMode ? "text-white/10" : "text-[#F3BDCB]"}
              fill="transparent"
            />
            {/* Score arc */}
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke={`url(#scoreGrad-${tierInfo.tier})`}
              strokeWidth="9"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              fill="transparent"
              className="transition-all duration-1000 ease-out"
            />
            <defs>
              <linearGradient id={`scoreGrad-${tierInfo.tier}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={tierInfo.ringGradient[0]} />
                <stop offset="100%" stopColor={tierInfo.ringGradient[1]} />
              </linearGradient>
            </defs>
          </svg>

          {/* Inner number */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-4xl font-extrabold font-mono tracking-tight text-[#2C1A2E]">
              {score}%
            </span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#E04D75]">
              Accuracy
            </span>
          </div>
        </div>

        {/* ── Title & Message ───────────────────────────────────── */}
        <h2 className="text-2xl font-extrabold tracking-tight mb-2 text-[#2C1A2E]">
          {tierInfo.title}
        </h2>
        <p className="text-sm leading-relaxed text-[#7A526A] max-w-md mx-auto mb-6">
          {tierInfo.message}
        </p>

        {/* ── Mode & Passage Info ───────────────────────────────── */}
        <div className="p-4 rounded-2xl bg-[#F9E0E7] border border-[#F3BDCB] mb-8 text-left grid grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
              Passage
            </div>
            <div className="text-xs font-semibold text-[#2C1A2E] truncate">
              {passageTitle}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
              Mode Completed
            </div>
            <div className="text-xs font-semibold text-[#E04D75] capitalize flex items-center gap-1">
              {mode === "read-and-tap" ? (
                <><Layers className="w-3 h-3" /><span>Read &amp; Tap</span></>
              ) : mode === "progressive-recite" ? (
                <><Sparkles className="w-3 h-3" /><span>Progressive Recite</span></>
              ) : (
                <><BrainCircuit className="w-3 h-3" /><span>MCQ &amp; Smart Checks</span></>
              )}
            </div>
          </div>

          {/* Round-by-round breakdown */}
          {roundScores.length > 0 && (
            <div className="col-span-2 pt-2 border-t border-[#F3B2C0]/5 flex items-center justify-between text-xs font-mono">
              <span className="text-[#7A526A]">Rounds:</span>
              <div className="flex gap-2">
                {roundScores.map((s, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded bg-white/5 text-[#E04D75] border border-[#F3BDCB]"
                  >
                    R{i + 1}: {s}%
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Action Buttons ────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row items-center gap-3 justify-center">
          {tierInfo.tier === 4 ? (
            <button
              id="retry-practice-btn"
              onClick={() => { playTapSound(); onRetry?.(); }}
              className="w-full sm:w-auto px-7 py-3.5 rounded-2xl font-bold text-sm tracking-wide bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 hover:border-rose-400/70 shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 animate-pulse hover:animate-none"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Review &amp; Retry</span>
            </button>
          ) : (
            <button
              id="retry-practice-btn"
              onClick={() => { playTapSound(); onRetry?.(); }}
              className="w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider bg-[#E04D75] text-white hover:bg-[#C83B61]/90 shadow-lg hover:shadow-[0_0_20px_rgba(224,77,117,0.3)] transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Practice Again</span>
            </button>
          )}

          <button
            id="switch-mode-btn"
            onClick={() => { playTapSound(); onSwitchMode?.(); }}
            className="w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider bg-pink-500/20 hover:bg-[#C83B61]/30 text-pink-300 border border-pink-500/40 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Switch Mode</span>
          </button>

          {onReturnToArena && (
            <button
              id="return-to-reciter-btn"
              onClick={() => { playTapSound(); onReturnToArena?.(); }}
              className={`w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 border ${
                isDarkMode
                  ? "bg-white/5 hover:bg-white/10 text-[#F3B2C0] border-white/10"
                  : "bg-white hover:bg-[#F3BDCB]/30 text-[#2C1A2E] border-[#F3BDCB]"
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Reciter</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}



// "use client";

// import React, { useEffect, useRef } from "react";
// import ConfettiCanvas from "./ConfettiCanvas";
// import {
//   Trophy,
//   Medal,
//   Star,
//   Flame,
//   RotateCcw,
//   Shuffle,
//   Layers,
//   Sparkles,
//   BrainCircuit,
//   RefreshCw,
// } from "lucide-react";
// import {
//   playCompletionFanfare,
//   playAchievementMelody,
//   playCompletionChime,
//   playGentleRetryChime,
//   playTapSound,
// } from "@/lib/soundFx";

// // ─────────────────────────────────────────────────────
// // Floating Sparkles for Tier 2 (CSS canvas-free)
// // ─────────────────────────────────────────────────────
// function SparkleField() {
//   const sparkles = Array.from({ length: 16 }, (_, i) => ({
//     id: i,
//     top: `${10 + Math.random() * 80}%`,
//     left: `${5 + Math.random() * 90}%`,
//     delay: `${(Math.random() * 1.8).toFixed(2)}s`,
//     size: Math.random() > 0.5 ? "w-1.5 h-1.5" : "w-1 h-1",
//     color: i % 3 === 0 ? "bg-pink-400" : i % 3 === 1 ? "bg-[#E04D75]" : "bg-pink-400",
//   }));

//   return (
//     <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-3xl">
//       {sparkles.map((s) => (
//         <span
//           key={s.id}
//           className={`absolute ${s.size} ${s.color} rounded-full opacity-0 animate-[sparkle_2.2s_ease-in-out_infinite]`}
//           style={{ top: s.top, left: s.left, animationDelay: s.delay }}
//         />
//       ))}
//     </div>
//   );
// }

// // ─────────────────────────────────────────────────────
// // Tier Configuration (4 tiers)
// // ─────────────────────────────────────────────────────
// function getTierInfo(score) {
//   if (score >= 90) {
//     return {
//       tier: 1,
//       badge: "Mastery",
//       icon: Trophy,
//       title: "Mastery Level!",
//       message: "Flawless recall and attention to detail. You've completely mastered this passage!",
//       borderColor: "border-[#E04D75]/70",
//       glowColor: "shadow-[0_0_60px_rgba(224,77,117,0.35)]",
//       badgeBg: "bg-[#E04D75]/20 text-[#E04D75] border-[#E04D75]/50",
//       ringGradient: ["#E04D75", "#8A245C"],
//       confetti: true,
//       sparkles: false,
//       ringPulse: false,
//       soundFn: playCompletionFanfare,
//     };
//   }
//   if (score >= 70) {
//     return {
//       tier: 2,
//       badge: "Solid Retention",
//       icon: Medal,
//       title: "Great Work!",
//       message: "You have a solid grasp—one more run will make it perfect.",
//       borderColor: "border-pink-500/60",
//       glowColor: "shadow-[0_0_50px_rgba(236,72,153,0.28)]",
//       badgeBg: "bg-pink-500/20 text-pink-300 border-pink-500/40",
//       ringGradient: ["#E04D75", "#F3B2C0"],
//       confetti: false,
//       sparkles: true,
//       ringPulse: false,
//       soundFn: playAchievementMelody,
//     };
//   }
//   if (score >= 50) {
//     return {
//       tier: 3,
//       badge: "Good Effort",
//       icon: Star,
//       title: "Good Effort!",
//       message: "Repetition builds memory. Tap retry to try again!",
//       borderColor: "border-pink-500/50",
//       glowColor: "shadow-[0_0_40px_rgba(236,72,153,0.2)]",
//       badgeBg: "bg-pink-500/20 text-pink-300 border-pink-500/40",
//       ringGradient: ["#F3B2C0", "#E04D75"],
//       confetti: false,
//       sparkles: false,
//       ringPulse: true,
//       soundFn: playCompletionChime,
//     };
//   }
//   return {
//     tier: 4,
//     badge: "Keep Going",
//     icon: Flame,
//     title: "Keep Going!",
//     message: "Deep memorization takes a few rounds. Review the reference text and give it another shot!",
//     borderColor: "border-rose-500/40",
//     glowColor: "shadow-[0_0_40px_rgba(244,63,94,0.15)]",
//     badgeBg: "bg-rose-500/20 text-rose-300 border-rose-500/30",
//     ringGradient: ["#F3B2C0", "#C83B61"],
//     confetti: false,
//     sparkles: false,
//     ringPulse: true,
//     soundFn: playGentleRetryChime,
//   };
// }

// export default function ScoreSummaryCard({
//   result,
//   isDarkMode = false,
//   onRetry,
//   onNextPassage,
//   onSwitchMode,
// }) {
//   const score = result?.score ?? 85;
//   const mode = result?.mode ?? "read-and-tap";
//   const passageTitle = result?.passageTitle ?? "Recitation Passage";
//   const roundScores = result?.roundScores || [];
//   const hasFiredSound = useRef(false);

//   const tierInfo = getTierInfo(score);
//   const TierIcon = tierInfo.icon;

//   // Fire tier-specific sound exactly once on mount
//   useEffect(() => {
//     if (hasFiredSound.current) return;
//     hasFiredSound.current = true;
//     tierInfo.soundFn?.();
//   }, []);

//   const circumference = 2 * Math.PI * 52;
//   const dashOffset = circumference * (1 - score / 100);

//   return (
//     <div className="relative w-full max-w-xl mx-auto fade-slide-up">
//       {/* ── Tier 1: Full confetti cannon ───────────────────────── */}
//       {tierInfo.confetti && <ConfettiCanvas active={true} durationMs={5000} />}

//       <div
//         className={`p-8 md:p-10 rounded-3xl border transition-all text-center relative overflow-hidden backdrop-blur-3xl ${
//           tierInfo.borderColor
//         } ${tierInfo.glowColor} ${
//           isDarkMode ? "glass-card bg-[#1A0D14]/90" : "glass-card-light bg-white/95"
//         }`}
//       >
//         {/* ── Tier 2: floating sparkle field ────────────────────── */}
//         {tierInfo.sparkles && <SparkleField />}

//         {/* ── Badge ─────────────────────────────────────────────── */}
//         <div className="inline-flex items-center gap-2 mb-5">
//           <span
//             className={`${tierInfo.badgeBg} px-3.5 py-1.5 rounded-full border flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest`}
//           >
//             <TierIcon className="w-3.5 h-3.5" />
//             <span>{tierInfo.badge}</span>
//           </span>
//         </div>

//         {/* ── Score Ring ────────────────────────────────────────── */}
//         <div className="relative w-36 h-36 mx-auto mb-6 flex items-center justify-center">
//           <svg
//             className={`w-full h-full transform -rotate-90 ${
//               tierInfo.ringPulse ? "animate-[ringPulse_2s_ease-in-out_infinite]" : ""
//             }`}
//             viewBox="0 0 120 120"
//           >
//             {/* Background track */}
//             <circle
//               cx="60" cy="60" r="52"
//               stroke="currentColor" strokeWidth="7"
//               className={isDarkMode ? "text-white/10" : "text-[#F3BDCB]"}
//               fill="transparent"
//             />
//             {/* Score arc */}
//             <circle
//               cx="60" cy="60" r="52"
//               stroke={`url(#scoreGrad-${tierInfo.tier})`}
//               strokeWidth="9"
//               strokeDasharray={circumference}
//               strokeDashoffset={dashOffset}
//               strokeLinecap="round"
//               fill="transparent"
//               className="transition-all duration-1000 ease-out"
//             />
//             <defs>
//               <linearGradient id={`scoreGrad-${tierInfo.tier}`} x1="0%" y1="0%" x2="100%" y2="100%">
//                 <stop offset="0%" stopColor={tierInfo.ringGradient[0]} />
//                 <stop offset="100%" stopColor={tierInfo.ringGradient[1]} />
//               </linearGradient>
//             </defs>
//           </svg>

//           {/* Inner number */}
//           <div className="absolute inset-0 flex flex-col items-center justify-center">
//             <span className="text-4xl font-extrabold font-mono tracking-tight text-white">
//               {score}%
//             </span>
//             <span className="text-[10px] font-bold uppercase tracking-widest text-[#E04D75]">
//               Accuracy
//             </span>
//           </div>
//         </div>

//         {/* ── Title & Message ───────────────────────────────────── */}
//         <h2 className="text-2xl font-extrabold tracking-tight mb-2 text-white">
//           {tierInfo.title}
//         </h2>
//         <p className="text-sm leading-relaxed text-[#D9BDCB] max-w-md mx-auto mb-6">
//           {tierInfo.message}
//         </p>

//         {/* ── Mode & Passage Info ───────────────────────────────── */}
//         <div className="p-4 rounded-2xl bg-[#F9E0E7] border border-[#F3BDCB] mb-8 text-left grid grid-cols-2 gap-3">
//           <div>
//             <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
//               Passage
//             </div>
//             <div className="text-xs font-semibold text-[#F9E0E7] truncate">
//               {passageTitle}
//             </div>
//           </div>
//           <div>
//             <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
//               Mode Completed
//             </div>
//             <div className="text-xs font-semibold text-[#E04D75] capitalize flex items-center gap-1">
//               {mode === "read-and-tap" ? (
//                 <><Layers className="w-3 h-3" /><span>Read &amp; Tap</span></>
//               ) : mode === "progressive-recite" ? (
//                 <><Sparkles className="w-3 h-3" /><span>Progressive Recite</span></>
//               ) : (
//                 <><BrainCircuit className="w-3 h-3" /><span>MCQ &amp; Smart Checks</span></>
//               )}
//             </div>
//           </div>

//           {/* Round-by-round breakdown */}
//           {roundScores.length > 0 && (
//             <div className="col-span-2 pt-2 border-t border-[#F3B2C0]/5 flex items-center justify-between text-xs font-mono">
//               <span className="text-[#7A526A]">Rounds:</span>
//               <div className="flex gap-2">
//                 {roundScores.map((s, i) => (
//                   <span
//                     key={i}
//                     className="px-2 py-0.5 rounded bg-white/5 text-[#E04D75] border border-[#F3B2C0]/10"
//                   >
//                     R{i + 1}: {s}%
//                   </span>
//                 ))}
//               </div>
//             </div>
//           )}
//         </div>

//         {/* ── Action Buttons ────────────────────────────────────── */}
//         <div className="flex flex-col sm:flex-row items-center gap-3 justify-center">
//           {/* Tier 4: pulsing Review & Retry CTA */}
//           {tierInfo.tier === 4 ? (
//             <button
//               id="retry-practice-btn"
//               onClick={() => { playTapSound(); onRetry?.(); }}
//               className="w-full sm:w-auto px-7 py-3.5 rounded-2xl font-bold text-sm tracking-wide bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 hover:border-rose-400/70 shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 animate-pulse hover:animate-none"
//             >
//               <RefreshCw className="w-4 h-4" />
//               <span>Review &amp; Retry</span>
//             </button>
//           ) : (
//             <button
//               id="retry-practice-btn"
//               onClick={() => { playTapSound(); onRetry?.(); }}
//               className="w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider bg-[#E04D75] text-white hover:bg-[#C83B61]/90 shadow-lg hover:shadow-[0_0_20px_rgba(224,77,117,0.3)] transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
//             >
//               <RotateCcw className="w-3.5 h-3.5" />
//               <span>Practice Again</span>
//             </button>
//           )}

//           <button
//             id="switch-mode-btn"
//             onClick={() => { playTapSound(); onSwitchMode?.(); }}
//             className="w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider bg-pink-500/20 hover:bg-[#C83B61]/30 text-pink-300 border border-pink-500/40 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
//           >
//             <Shuffle className="w-3.5 h-3.5" />
//             <span>Switch Mode</span>
//           </button>
//         </div>
//       </div>
//     </div>
//   );
// }
