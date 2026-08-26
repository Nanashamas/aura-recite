
// GEMINI

// "use client";

// import React, { useState, useEffect, useRef } from "react";

// // ─────────────────────────────────────────────────────────────────────────────
// // SMART AI RESULT VIEW  (rendered when evaluationResult.is_smart === true)
// // ─────────────────────────────────────────────────────────────────────────────
// function SmartResultView({ evaluationResult, isDarkMode }) {
//   const {
//     overall_score = 0,
//     grade_label = "—",
//     feedback_summary = "",
//     concepts_evaluated = [],
//     unexpected_insights = [],
//     transcribed_text = "",
//     eval_latency_ms = 0,
//   } = evaluationResult;

//   // Grade colour palette
//   const gradeColour = {
//     Excellent: { ring: "ring-emerald-500/40", bg: "bg-emerald-500/10", text: "text-emerald-400", bar: "bg-emerald-400" },
//     Good:      { ring: "ring-teal-500/40",    bg: "bg-teal-500/10",    text: "text-teal-400",    bar: "bg-teal-400"    },
//     Partial:   { ring: "ring-amber-500/40",   bg: "bg-amber-500/10",   text: "text-amber-400",   bar: "bg-amber-400"   },
//     Poor:      { ring: "ring-orange-500/40",  bg: "bg-orange-500/10",  text: "text-orange-400",  bar: "bg-orange-400"  },
//     Failing:   { ring: "ring-rose-500/40",    bg: "bg-rose-500/10",    text: "text-rose-400",    bar: "bg-rose-400"    },
//   }[grade_label] ?? { ring: "ring-slate-500/40", bg: "bg-slate-500/10", text: "text-slate-400", bar: "bg-slate-400" };

//   const radius = 24;
//   const circumference = 2 * Math.PI * radius;
//   const strokeDashoffset = circumference - (overall_score / 100) * circumference;

//   return (
//     <div className={`w-full border rounded-3xl p-6 sm:p-7 shadow-xl backdrop-blur-xl flex flex-col gap-6 transition-all ${
//       isDarkMode ? "bg-slate-900/60 border-slate-800/80 shadow-black/40" : "bg-white/90 border-slate-200/80 shadow-slate-200/50"
//     }`}>

//       {/* ── HEADER: Grade + Score ── */}
//       <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 ${
//         isDarkMode ? "border-slate-800/70" : "border-slate-100"
//       }`}>
//         <div>
//           <div className="flex items-center gap-2 mb-1.5">
//             <span className={`w-2 h-2 rounded-full animate-pulse ${gradeColour.bar}`} />
//             <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
//               Smart AI · Deep Conceptual Analysis
//             </h4>
//           </div>
//           <div className="flex items-center gap-2 text-xs flex-wrap">
//             <span className={isDarkMode ? "text-slate-500" : "text-slate-400"}>Grade:</span>
//             <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full capitalize border ring-1 ${gradeColour.bg} ${gradeColour.text} ${gradeColour.ring}`}>
//               {grade_label}
//             </span>
//             {eval_latency_ms > 0 && (
//               <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${isDarkMode ? "text-slate-500 bg-slate-800/60" : "text-slate-400 bg-slate-100"}`}>
//                 {(eval_latency_ms / 1000).toFixed(1)}s
//               </span>
//             )}
//           </div>
//         </div>

//         {/* Radial score meter */}
//         <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
//           isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
//         }`}>
//           <div className="relative flex items-center justify-center w-12 h-12">
//             <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
//               <circle cx="30" cy="30" r={radius}
//                 className={`fill-none ${isDarkMode ? "stroke-slate-800" : "stroke-slate-200"}`}
//                 strokeWidth="4"
//               />
//               <circle cx="30" cy="30" r={radius}
//                 className={`fill-none transition-all duration-1000 ease-out ${gradeColour.bar.replace("bg-", "stroke-")}`}
//                 strokeWidth="4"
//                 strokeDasharray={circumference}
//                 strokeDashoffset={strokeDashoffset}
//                 strokeLinecap="round"
//               />
//             </svg>
//             <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
//               {Math.round(overall_score)}%
//             </span>
//           </div>
//           <div className="flex flex-col">
//             <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest">Conceptual</span>
//             <span className={`text-xs font-bold ${gradeColour.text}`}>{grade_label}</span>
//           </div>
//         </div>
//       </div>

//       {/* ── FEEDBACK SUMMARY ── */}
//       {feedback_summary && (
//         <div className={`rounded-2xl p-4 border-l-4 ${
//           isDarkMode
//             ? "bg-violet-950/20 border-l-violet-500/60 border border-violet-800/30"
//             : "bg-violet-50 border-l-violet-400 border border-violet-100"
//         }`}>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? "text-violet-400" : "text-violet-600"}`}>
//             ✦ Teacher Feedback
//           </p>
//           <p className={`text-sm leading-relaxed ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
//             {feedback_summary}
//           </p>
//         </div>
//       )}

//       {/* ── CONCEPT BREAKDOWN (2-COLUMN GRID & COMPACT) ── */}
//       {concepts_evaluated.length > 0 && (
//         <div>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
//             Concept Breakdown · {concepts_evaluated.filter(c => c.present).length}/{concepts_evaluated.length} Covered
//           </p>
//           <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
//             {concepts_evaluated.map((concept, idx) => {
//               const isMissing = concept.status === "missing" || !concept.present;
//               const isPartial = concept.status === "partial";
              
//               const borderColor = isMissing ? (isDarkMode ? "border-rose-800/30" : "border-rose-200") : isPartial ? (isDarkMode ? "border-amber-700/30" : "border-amber-200") : (isDarkMode ? "border-emerald-800/30" : "border-emerald-200");
//               const bgColor = isMissing ? (isDarkMode ? "bg-rose-950/20" : "bg-rose-50") : isPartial ? (isDarkMode ? "bg-amber-950/20" : "bg-amber-50") : (isDarkMode ? "bg-emerald-950/20" : "bg-emerald-50");
//               const textColor = isMissing ? "text-rose-400" : isPartial ? "text-amber-400" : "text-emerald-400";
//               const icon = isMissing ? "✗" : isPartial ? "≈" : "✓";

//               return (
//                 <div
//                   key={idx}
//                   className={`rounded-2xl p-3.5 border transition-all flex flex-col gap-1.5 ${bgColor} ${borderColor}`}
//                 >
//                   <div className="flex items-start justify-between gap-2 mb-1">
//                     <div className="flex items-start gap-2 min-w-0">
//                       <span className={`text-sm shrink-0 font-bold ${textColor} mt-[-1px]`}>
//                         {icon}
//                       </span>
//                       <p className={`text-xs font-semibold leading-snug ${
//                         isDarkMode ? "text-slate-200" : "text-slate-800"
//                       }`}>
//                         {concept.concept}
//                       </p>
//                     </div>
//                     {/* Confidence badge */}
//                     <span className={`text-[10px] font-mono shrink-0 px-1.5 py-0.5 rounded-md ${
//                       isDarkMode ? "bg-slate-800 text-slate-400" : "bg-slate-100 text-slate-500"
//                     }`}>
//                       {Math.round(concept.confidence * 100)}%
//                     </span>
//                   </div>

//                   {/* Compact Evidence / Notes */}
//                   {!isMissing ? (
//                     <div className="flex flex-col gap-1 mt-0.5">
//                       {concept.evidence && concept.evidence !== "Not mentioned" && concept.evidence !== "None" && (
//                         <p className={`text-[11px] italic pl-5 leading-relaxed ${
//                           isDarkMode ? "text-slate-400" : "text-slate-500"
//                         }`}>
//                           "{concept.evidence}"
//                         </p>
//                       )}
//                       {concept.notes && (
//                         <p className={`text-[10px] mt-0.5 pl-5 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
//                           {concept.notes}
//                         </p>
//                       )}
//                     </div>
//                   ) : (
//                     <div className="pl-5 mt-0.5">
//                       <span className={`text-[10px] italic font-medium ${isDarkMode ? "text-rose-400/70" : "text-rose-500/70"}`}>
//                         Not mentioned in transcript.
//                       </span>
//                     </div>
//                   )}
//                 </div>
//               );
//             })}
//           </div>
//         </div>
//       )}

//       {/* ── UNEXPECTED INSIGHTS / BONUS ── */}
//       {unexpected_insights.length > 0 && (
//         <div>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
//             ✨ Bonus Insights
//           </p>
//           <div className="flex flex-wrap gap-2">
//             {unexpected_insights.map((insight, idx) => (
//               <span key={idx} className={`text-[11px] px-2.5 py-1 rounded-full border ${
//                 isDarkMode
//                   ? "bg-violet-950/20 border-violet-800/40 text-violet-300"
//                   : "bg-violet-50 border-violet-200 text-violet-700"
//               }`}>
//                 {insight}
//               </span>
//             ))}
//           </div>
//         </div>
//       )}

//       {/* ── SCROLLABLE TRANSCRIPT READOUT ── */}
//       <div className={`pt-4 border-t ${isDarkMode ? "border-slate-800/70" : "border-slate-100"}`}>
//         <span className="text-[10px] font-bold tracking-widest text-slate-500 block mb-2">Transcript Log</span>
//         <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic max-h-32 overflow-y-auto ${
//           isDarkMode ? "bg-slate-950/60 border-slate-800/80 text-slate-400" : "bg-slate-50/80 border-slate-200/60 text-slate-600"
//         }`}>
//           "{transcribed_text || "No active speech input"}"
//         </p>
//       </div>
//     </div>
//   );
// }


// // ─────────────────────────────────────────────────────────────────────────────
// // CLASSIC TOKEN DIFF VIEW  (rendered when evaluationResult.is_smart === false)
// // ─────────────────────────────────────────────────────────────────────────────
// function ClassicResultView({ evaluationResult, isDarkMode, realTimeText }) {
//   const [activeTooltipIndex, setActiveTooltipIndex] = useState(null);
//   const containerRef = useRef(null);

//   useEffect(() => {
//     function handleClickOutside(event) {
//       if (containerRef.current && !containerRef.current.contains(event.target)) {
//         setActiveTooltipIndex(null);
//       }
//     }
//     document.addEventListener("mousedown", handleClickOutside);
//     return () => document.removeEventListener("mousedown", handleClickOutside);
//   }, []);

//   const { analysis = [], mode_used, transcribed_text, realTimeText: streamText } = evaluationResult;

//   const reversedActiveIdx = [...analysis].reverse().findIndex(
//     (item) =>
//       item.status === "correct" ||
//       item.status.includes("substituted") ||
//       item.status.includes("variation") ||
//       item.status.includes("family") ||
//       item.status.includes("contextual")
//   );

//   let cutoffIndex = analysis.length;
//   if (reversedActiveIdx !== -1) {
//     cutoffIndex = analysis.length - reversedActiveIdx;
//   } else {
//     cutoffIndex = 0;
//   }

//   const activeAnalysis = analysis.slice(0, cutoffIndex);
//   const totalWords = activeAnalysis.length;
//   const passedWordsCount = activeAnalysis.filter(
//     (item) =>
//       item.status === "correct" ||
//       item.status.includes("variation") ||
//       item.status.includes("family") ||
//       item.status.includes("contextual")
//   ).length;

//   const accuracyScore = totalWords > 0 ? Math.round((passedWordsCount / totalWords) * 100) : 0;

//   const radius = 24;
//   const circumference = 2 * Math.PI * radius;
//   const strokeDashoffset = circumference - (accuracyScore / 100) * circumference;

//   const handleWordInteraction = (idx, hasDetails) => {
//     if (!hasDetails) return;
//     setActiveTooltipIndex((prev) => (prev === idx ? null : idx));
//   };

//   return (
//     <div className={`w-full border rounded-3xl p-6 sm:p-7 shadow-xl backdrop-blur-xl flex flex-col h-full justify-between transition-all ${
//       isDarkMode ? "bg-slate-900/60 border-slate-800/80 shadow-black/40" : "bg-white/90 border-slate-200/80 shadow-slate-200/50"
//     }`}>

//       {/* 1. Header */}
//       <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 mb-6 ${
//         isDarkMode ? "border-slate-800/70" : "border-slate-100"
//       }`}>
//         <div>
//           <div className="flex items-center gap-2 mb-1">
//             <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
//             <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
//               Speech Assessment Engine
//             </h4>
//           </div>
//           <div className="flex items-center gap-2 text-xs">
//             <span className={isDarkMode ? "text-slate-500" : "text-slate-400"}>Metric Mode:</span>
//             <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize border ${
//               isDarkMode ? "text-slate-300 bg-slate-950/80 border-slate-800" : "text-slate-700 bg-slate-100 border-slate-200"
//             }`}>
//               {mode_used || "Standard"}
//             </span>
//           </div>
//         </div>

//         {/* Metrics */}
//         <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
//           <div className={`rounded-2xl px-4 py-2 border flex flex-col items-center justify-center min-w-[100px] ${
//             isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
//           }`}>
//             <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest mb-0.5">Processed</span>
//             <span className={`text-lg font-mono font-bold tracking-tight ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
//               {totalWords} <span className="text-xs font-normal text-slate-500">words</span>
//             </span>
//           </div>

//           <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
//             isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
//           }`}>
//             <div className="relative flex items-center justify-center w-12 h-12">
//               <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
//                 <circle cx="30" cy="30" r={radius}
//                   className={`fill-none ${isDarkMode ? "stroke-slate-800" : "stroke-slate-200"}`}
//                   strokeWidth="4"
//                 />
//                 <circle cx="30" cy="30" r={radius}
//                   className="stroke-emerald-400 fill-none transition-all duration-1000 ease-out"
//                   strokeWidth="4"
//                   strokeDasharray={circumference}
//                   strokeDashoffset={strokeDashoffset}
//                   strokeLinecap="round"
//                 />
//               </svg>
//               <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
//                 {accuracyScore}%
//               </span>
//             </div>
//             <div className="flex flex-col">
//               <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest">Accuracy</span>
//               <span className={`text-xs font-bold ${
//                 accuracyScore >= 85 ? "text-emerald-400" : accuracyScore >= 60 ? "text-amber-400" : "text-rose-400"
//               }`}>
//                 {accuracyScore >= 85 ? "Excellent Match" : accuracyScore >= 60 ? "Good Progress" : "Needs Review"}
//               </span>
//             </div>
//           </div>
//         </div>
//       </div>

//       {/* 2. Token Diff Canvas */}
//       <div
//         ref={containerRef}
//         className="flex flex-wrap gap-2 text-lg sm:text-xl leading-relaxed tracking-wide select-none min-h-[140px] items-start align-top p-1"
//       >
//         {activeAnalysis.map((item, idx) => {
//           const isSubstituted = item.status.includes("substituted");
//           const isOmitted = item.status.includes("omitted");
//           const isVariation = item.status.includes("variation") || item.status.includes("family") || item.status.includes("contextual");
//           const isCorrect = item.status === "correct";
//           const hasDetails = isSubstituted || isVariation;

//           let badgeStyles = "px-3 py-1.5 rounded-xl font-medium transition-all duration-200 relative inline-flex items-center justify-center text-sm sm:text-base ";

//           if (isCorrect) {
//             badgeStyles += isDarkMode
//               ? "text-emerald-300 bg-emerald-500/10 ring-1 ring-emerald-500/20 hover:bg-emerald-500/20"
//               : "text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 hover:bg-emerald-100";
//           } else if (isVariation) {
//             badgeStyles += isDarkMode
//               ? "text-teal-300 bg-teal-500/10 ring-1 ring-teal-500/30 hover:bg-teal-500/20 cursor-pointer"
//               : "text-teal-800 bg-teal-50 ring-1 ring-teal-200 hover:bg-teal-100 cursor-pointer";
//           } else if (isSubstituted) {
//             badgeStyles += isDarkMode
//               ? "text-rose-300 bg-rose-500/10 ring-1 ring-rose-500/30 hover:bg-rose-500/20 cursor-pointer"
//               : "text-rose-800 bg-rose-50 ring-1 ring-rose-200 hover:bg-rose-100 cursor-pointer";
//           } else if (isOmitted) {
//             badgeStyles += isDarkMode
//               ? "text-slate-600 line-through decoration-rose-500/60 bg-slate-900/40"
//               : "text-slate-400 line-through decoration-slate-300 bg-slate-100/50";
//           } else {
//             badgeStyles += isDarkMode ? "text-slate-400 bg-slate-800/40" : "text-slate-600 bg-slate-100";
//           }

//           return (
//             <div
//               key={idx}
//               className={`${badgeStyles} ${hasDetails ? "hover:scale-[1.03] active:scale-95" : ""}`}
//               onMouseEnter={() => hasDetails && setActiveTooltipIndex(idx)}
//               onMouseLeave={() => setActiveTooltipIndex(null)}
//               onClick={() => handleWordInteraction(idx, hasDetails)}
//             >
//               <span>{item.word}</span>

//               {activeTooltipIndex === idx && (
//                 <div className={`absolute z-30 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-3 rounded-2xl text-xs font-normal shadow-2xl backdrop-blur-xl transition-all border animate-in fade-in zoom-in-95 pointer-events-none ${
//                   isDarkMode ? "bg-slate-950/90 border-slate-800 text-slate-200" : "bg-slate-900 text-slate-100 border-slate-700"
//                 }`}>
//                   <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
//                     <span>Alignment Info</span>
//                     <span className={isSubstituted ? "text-rose-400" : "text-teal-400"}>
//                       {isSubstituted ? "Mismatch" : "Variation"}
//                     </span>
//                   </div>
//                   <p className="text-[11px] leading-relaxed text-slate-300">
//                     {isSubstituted
//                       ? "Acoustic variation rejected. The engine found a phonetic mismatch."
//                       : `Accepted match: ${item.status.split("(")[1]?.replace(")", "") || "Valid Context"}`}
//                   </p>
//                   <div className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
//                     isDarkMode ? "border-t-slate-950" : "border-t-slate-900"
//                   }`} />
//                 </div>
//               )}
//             </div>
//           );
//         })}
//       </div>

//       {/* 3. Transcript Log */}
//       <div className={`mt-8 pt-4 border-t ${isDarkMode ? "border-slate-800/70" : "border-slate-100"}`}>
//         <div className="flex items-center justify-between mb-2">
//           <span className="text-[10px] font-bold tracking-widest text-slate-500">Transcript Log</span>
//         </div>
//         <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic max-h-32 overflow-y-auto ${
//           isDarkMode ? "bg-slate-950/60 border-slate-800/80 text-slate-400" : "bg-slate-50/80 border-slate-200/60 text-slate-600"
//         }`}>
//           "{transcribed_text || streamText || "No active speech input"}"
//         </p>
//       </div>
//     </div>
//   );
// }


// // ─────────────────────────────────────────────────────────────────────────────
// // MAIN EXPORT: GradingCanvas — routes to Smart or Classic view
// // ─────────────────────────────────────────────────────────────────────────────
// export default function GradingCanvas({ evaluationResult, isLoading, error, isDarkMode = true, realTimeText = "" }) {

//   // ── Loading state ──
//   if (isLoading) {
//     return (
//       <div className={`w-full border rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] backdrop-blur-xl transition-all ${
//         isDarkMode ? "bg-slate-900/50 border-slate-800/80" : "bg-white/80 border-slate-200/80 shadow-sm"
//       }`}>
//         <div className="relative flex items-center justify-center mb-5">
//           <div className={`w-12 h-12 rounded-full border-2 animate-spin ${
//             isDarkMode ? "border-slate-800 border-t-emerald-400" : "border-slate-200 border-t-emerald-600"
//           }`} />
//           <div className="absolute w-6 h-6 bg-emerald-500/20 rounded-full blur-md animate-pulse" />
//         </div>
//         <p className={`text-xs font-semibold tracking-wider uppercase ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
//           Analyzing Speech Alignment & Phonetics...
//         </p>

//         {realTimeText && (
//           <div className="w-full mt-6 pt-5 border-t border-dashed border-slate-800/60 max-w-lg">
//             <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase block mb-2 text-center">
//               Streaming Audio Transcripts
//             </span>
//             <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic text-center ${
//               isDarkMode ? "bg-slate-950/80 border-slate-800/80 text-teal-400" : "bg-slate-50 border-slate-200/60 text-teal-700"
//             }`}>
//               "{realTimeText}"
//             </p>
//           </div>
//         )}
//       </div>
//     );
//   }

//   // ── Error state ──
//   if (error) {
//     return (
//       <div className={`w-full border rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] text-center backdrop-blur-xl ${
//         isDarkMode ? "bg-rose-950/20 border-rose-900/40 text-rose-200" : "bg-rose-50/60 border-rose-200 text-rose-900"
//       }`}>
//         <div className="w-10 h-10 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-3">
//           <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-5 h-5 text-rose-500">
//             <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
//           </svg>
//         </div>
//         <h5 className="font-bold text-xs uppercase tracking-widest mb-1 text-rose-400">Evaluation Interface Halted</h5>
//         <p className={`text-xs max-w-xs leading-relaxed ${isDarkMode ? "text-rose-300/70" : "text-rose-700"}`}>{error}</p>
//       </div>
//     );
//   }

//   // ── Empty state ──
//   if (!evaluationResult) {
//     return (
//       <div className={`w-full border border-dashed rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] text-center ${
//         isDarkMode ? "bg-slate-950/20 border-slate-800/80" : "bg-slate-50/50 border-slate-200"
//       }`}>
//         {!realTimeText && (
//           <div className={`w-10 h-10 rounded-full border flex items-center justify-center font-bold text-sm mb-3 ${
//             isDarkMode ? "bg-slate-900/80 border-slate-800 text-slate-500" : "bg-slate-100 border-slate-200 text-slate-400"
//           }`}>
//             i
//           </div>
//         )}
//         <p className={`text-xs font-medium max-w-xs ${isDarkMode ? "text-slate-500" : "text-slate-400"} ${realTimeText ? "mb-4" : ""}`}>
//           {realTimeText ? "Listening to audio input stream..." : "Your graded evaluation overview will display here automatically."}
//         </p>

//         {realTimeText && (
//           <div className="w-full mt-2 max-w-lg">
//             <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase block mb-2">Live Speech Stream</span>
//             <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
//               isDarkMode ? "bg-slate-950/80 border-slate-800/80 text-emerald-400" : "bg-slate-50 border-slate-200 text-emerald-700"
//             }`}>
//               "{realTimeText}"
//             </p>
//           </div>
//         )}
//       </div>
//     );
//   }

//   // ── Route to Smart or Classic view based on is_smart flag ──
//   if (evaluationResult.is_smart) {
//     return <SmartResultView evaluationResult={evaluationResult} isDarkMode={isDarkMode} />;
//   }

//   return <ClassicResultView evaluationResult={evaluationResult} isDarkMode={isDarkMode} realTimeText={realTimeText} />;
// }


// ANTIGRAVITY OR GEMINI BEFORE

"use client";

import React, { useState, useEffect, useRef } from "react";

// ─────────────────────────────────────────────────────────────────────────────
// SMART AI RESULT VIEW  (rendered when evaluationResult.is_smart === true)
// ─────────────────────────────────────────────────────────────────────────────
function SmartResultView({ evaluationResult, isDarkMode }) {
  const {
    overall_score = 0,
    grade_label = "—",
    feedback_summary = "",
    concepts_evaluated = [],
    missing_concepts = [],
    unexpected_insights = [],
    transcribed_text = "",
    eval_latency_ms = 0,
  } = evaluationResult;

  // Grade colour palette
  const gradeColour = {
    Excellent: { ring: "ring-emerald-500/40", bg: "bg-emerald-500/10", text: "text-emerald-400", bar: "bg-emerald-400" },
    Good:      { ring: "ring-teal-500/40",    bg: "bg-teal-500/10",    text: "text-teal-400",    bar: "bg-teal-400"    },
    Partial:   { ring: "ring-amber-500/40",   bg: "bg-amber-500/10",   text: "text-amber-400",   bar: "bg-amber-400"   },
    Poor:      { ring: "ring-orange-500/40",  bg: "bg-orange-500/10",  text: "text-orange-400",  bar: "bg-orange-400"  },
    Failing:   { ring: "ring-rose-500/40",    bg: "bg-rose-500/10",    text: "text-rose-400",    bar: "bg-rose-400"    },
  }[grade_label] ?? { ring: "ring-slate-500/40", bg: "bg-slate-500/10", text: "text-slate-400", bar: "bg-slate-400" };

  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (overall_score / 100) * circumference;

  return (
    <div className={`w-full border rounded-3xl p-6 sm:p-7 shadow-xl backdrop-blur-xl flex flex-col gap-6 transition-all ${
      isDarkMode ? "bg-slate-900/60 border-slate-800/80 shadow-black/40" : "bg-white/90 border-slate-200/80 shadow-slate-200/50"
    }`}>

      {/* ── HEADER: Grade + Score ── */}
      <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 ${
        isDarkMode ? "border-slate-800/70" : "border-slate-100"
      }`}>
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className={`w-2 h-2 rounded-full animate-pulse ${gradeColour.bar}`} />
            <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
              Smart AI · Deep Conceptual Analysis
            </h4>
          </div>
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className={isDarkMode ? "text-slate-500" : "text-slate-400"}>Grade:</span>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full capitalize border ring-1 ${gradeColour.bg} ${gradeColour.text} ${gradeColour.ring}`}>
              {grade_label}
            </span>
            {eval_latency_ms > 0 && (
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${isDarkMode ? "text-slate-500 bg-slate-800/60" : "text-slate-400 bg-slate-100"}`}>
                {(eval_latency_ms / 1000).toFixed(1)}s
              </span>
            )}
          </div>
        </div>

        {/* Radial score meter */}
        <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
          isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
        }`}>
          <div className="relative flex items-center justify-center w-12 h-12">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
              <circle cx="30" cy="30" r={radius}
                className={`fill-none ${isDarkMode ? "stroke-slate-800" : "stroke-slate-200"}`}
                strokeWidth="4"
              />
              <circle cx="30" cy="30" r={radius}
                className={`fill-none transition-all duration-1000 ease-out ${gradeColour.bar.replace("bg-", "stroke-")}`}
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
              {Math.round(overall_score)}%
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest">Conceptual</span>
            <span className={`text-xs font-bold ${gradeColour.text}`}>{grade_label}</span>
          </div>
        </div>
      </div>

      {/* ── FEEDBACK SUMMARY ── */}
      {feedback_summary && (
        <div className={`rounded-2xl p-4 border-l-4 ${
          isDarkMode
            ? "bg-violet-950/20 border-l-violet-500/60 border border-violet-800/30"
            : "bg-violet-50 border-l-violet-400 border border-violet-100"
        }`}>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? "text-violet-400" : "text-violet-600"}`}>
            ✦ Teacher Feedback
          </p>
          <p className={`text-sm leading-relaxed ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
            {feedback_summary}
          </p>
        </div>
      )}

      {/* ── CONCEPT BREAKDOWN ── */}
      {concepts_evaluated.length > 0 && (
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
            Concept Breakdown · {concepts_evaluated.filter(c => c.present).length}/{concepts_evaluated.length} Covered
          </p>
          <div className="flex flex-col gap-2.5">
            {concepts_evaluated.map((concept, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-3.5 border transition-all ${
                  concept.present
                    ? isDarkMode
                      ? "bg-emerald-950/20 border-emerald-800/30"
                      : "bg-emerald-50 border-emerald-100"
                    : isDarkMode
                      ? "bg-rose-950/20 border-rose-800/30"
                      : "bg-rose-50 border-rose-100"
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`text-sm shrink-0 ${concept.present ? "text-emerald-400" : "text-rose-400"}`}>
                      {concept.present ? "✓" : "✗"}
                    </span>
                    <p className={`text-xs font-semibold leading-snug ${
                      isDarkMode ? "text-slate-200" : "text-slate-800"
                    }`}>
                      {concept.concept}
                    </p>
                  </div>
                  {/* Confidence badge */}
                  <span className={`text-[10px] font-mono shrink-0 px-1.5 py-0.5 rounded-md ${
                    isDarkMode ? "bg-slate-800 text-slate-400" : "bg-slate-100 text-slate-500"
                  }`}>
                    {Math.round(concept.confidence * 100)}%
                  </span>
                </div>

                {/* Evidence quote */}
                {concept.evidence && concept.evidence !== "Not mentioned" && (
                  <p className={`text-[11px] mt-1.5 italic pl-5 leading-relaxed ${
                    isDarkMode ? "text-slate-400" : "text-slate-500"
                  }`}>
                    "{concept.evidence}"
                  </p>
                )}

                {/* Notes */}
                {concept.notes && (
                  <p className={`text-[10px] mt-1 pl-5 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
                    {concept.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── MISSING CONCEPTS ── */}
      {missing_concepts.length > 0 && (
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
            Missing Concepts
          </p>
          <div className="flex flex-wrap gap-2">
            {missing_concepts.map((c, idx) => (
              <span key={idx} className={`text-[11px] px-2.5 py-1 rounded-full border ${
                isDarkMode
                  ? "bg-rose-950/20 border-rose-800/40 text-rose-300"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}>
                {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── UNEXPECTED INSIGHTS / BONUS ── */}
      {unexpected_insights.length > 0 && (
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
            ✨ Bonus Insights
          </p>
          <div className="flex flex-wrap gap-2">
            {unexpected_insights.map((insight, idx) => (
              <span key={idx} className={`text-[11px] px-2.5 py-1 rounded-full border ${
                isDarkMode
                  ? "bg-violet-950/20 border-violet-800/40 text-violet-300"
                  : "bg-violet-50 border-violet-200 text-violet-700"
              }`}>
                {insight}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── TRANSCRIPT READOUT ── */}
      <div className={`pt-4 border-t ${isDarkMode ? "border-slate-800/70" : "border-slate-100"}`}>
        <span className="text-[10px] font-bold tracking-widest text-slate-500 block mb-2">Transcript Log</span>
        <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
          isDarkMode ? "bg-slate-950/60 border-slate-800/80 text-slate-400" : "bg-slate-50/80 border-slate-200/60 text-slate-600"
        }`}>
          "{transcribed_text || "No active speech input"}"
        </p>
      </div>
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// CLASSIC TOKEN DIFF VIEW  (rendered when evaluationResult.is_smart === false)
// ─────────────────────────────────────────────────────────────────────────────
function ClassicResultView({ evaluationResult, isDarkMode, realTimeText }) {
  const [activeTooltipIndex, setActiveTooltipIndex] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setActiveTooltipIndex(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { analysis = [], mode_used, transcribed_text, realTimeText: streamText } = evaluationResult;

  const reversedActiveIdx = [...analysis].reverse().findIndex(
    (item) =>
      item.status === "correct" ||
      item.status.includes("substituted") ||
      item.status.includes("variation") ||
      item.status.includes("family") ||
      item.status.includes("contextual")
  );

  let cutoffIndex = analysis.length;
  if (reversedActiveIdx !== -1) {
    cutoffIndex = analysis.length - reversedActiveIdx;
  } else {
    cutoffIndex = 0;
  }

  const activeAnalysis = analysis.slice(0, cutoffIndex);
  const totalWords = activeAnalysis.length;
  const passedWordsCount = activeAnalysis.filter(
    (item) =>
      item.status === "correct" ||
      item.status.includes("variation") ||
      item.status.includes("family") ||
      item.status.includes("contextual")
  ).length;

  const accuracyScore = totalWords > 0 ? Math.round((passedWordsCount / totalWords) * 100) : 0;

  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (accuracyScore / 100) * circumference;

  const handleWordInteraction = (idx, hasDetails) => {
    if (!hasDetails) return;
    setActiveTooltipIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <div className={`w-full border rounded-3xl p-6 sm:p-7 shadow-xl backdrop-blur-xl flex flex-col h-full justify-between transition-all ${
      isDarkMode ? "bg-slate-900/60 border-slate-800/80 shadow-black/40" : "bg-white/90 border-slate-200/80 shadow-slate-200/50"
    }`}>

      {/* 1. Header */}
      <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 mb-6 ${
        isDarkMode ? "border-slate-800/70" : "border-slate-100"
      }`}>
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
              Speech Assessment Engine
            </h4>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className={isDarkMode ? "text-slate-500" : "text-slate-400"}>Metric Mode:</span>
            <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize border ${
              isDarkMode ? "text-slate-300 bg-slate-950/80 border-slate-800" : "text-slate-700 bg-slate-100 border-slate-200"
            }`}>
              {mode_used || "Standard"}
            </span>
          </div>
        </div>

        {/* Metrics */}
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <div className={`rounded-2xl px-4 py-2 border flex flex-col items-center justify-center min-w-[100px] ${
            isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
          }`}>
            <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest mb-0.5">Processed</span>
            <span className={`text-lg font-mono font-bold tracking-tight ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
              {totalWords} <span className="text-xs font-normal text-slate-500">words</span>
            </span>
          </div>

          <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
            isDarkMode ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
          }`}>
            <div className="relative flex items-center justify-center w-12 h-12">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r={radius}
                  className={`fill-none ${isDarkMode ? "stroke-slate-800" : "stroke-slate-200"}`}
                  strokeWidth="4"
                />
                <circle cx="30" cy="30" r={radius}
                  className="stroke-emerald-400 fill-none transition-all duration-1000 ease-out"
                  strokeWidth="4"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                />
              </svg>
              <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
                {accuracyScore}%
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[9px] font-bold text-slate-500 block uppercase tracking-widest">Accuracy</span>
              <span className={`text-xs font-bold ${
                accuracyScore >= 85 ? "text-emerald-400" : accuracyScore >= 60 ? "text-amber-400" : "text-rose-400"
              }`}>
                {accuracyScore >= 85 ? "Excellent Match" : accuracyScore >= 60 ? "Good Progress" : "Needs Review"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Token Diff Canvas */}
      <div
        ref={containerRef}
        className="flex flex-wrap gap-2 text-lg sm:text-xl leading-relaxed tracking-wide select-none min-h-[140px] items-start align-top p-1"
      >
        {activeAnalysis.map((item, idx) => {
          const isSubstituted = item.status.includes("substituted");
          const isOmitted = item.status.includes("omitted");
          const isVariation = item.status.includes("variation") || item.status.includes("family") || item.status.includes("contextual");
          const isCorrect = item.status === "correct";
          const hasDetails = isSubstituted || isVariation;

          let badgeStyles = "px-3 py-1.5 rounded-xl font-medium transition-all duration-200 relative inline-flex items-center justify-center text-sm sm:text-base ";

          if (isCorrect) {
            badgeStyles += isDarkMode
              ? "text-emerald-300 bg-emerald-500/10 ring-1 ring-emerald-500/20 hover:bg-emerald-500/20"
              : "text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 hover:bg-emerald-100";
          } else if (isVariation) {
            badgeStyles += isDarkMode
              ? "text-teal-300 bg-teal-500/10 ring-1 ring-teal-500/30 hover:bg-teal-500/20 cursor-pointer"
              : "text-teal-800 bg-teal-50 ring-1 ring-teal-200 hover:bg-teal-100 cursor-pointer";
          } else if (isSubstituted) {
            badgeStyles += isDarkMode
              ? "text-rose-300 bg-rose-500/10 ring-1 ring-rose-500/30 hover:bg-rose-500/20 cursor-pointer"
              : "text-rose-800 bg-rose-50 ring-1 ring-rose-200 hover:bg-rose-100 cursor-pointer";
          } else if (isOmitted) {
            badgeStyles += isDarkMode
              ? "text-slate-600 line-through decoration-rose-500/60 bg-slate-900/40"
              : "text-slate-400 line-through decoration-slate-300 bg-slate-100/50";
          } else {
            badgeStyles += isDarkMode ? "text-slate-400 bg-slate-800/40" : "text-slate-600 bg-slate-100";
          }

          return (
            <div
              key={idx}
              className={`${badgeStyles} ${hasDetails ? "hover:scale-[1.03] active:scale-95" : ""}`}
              onMouseEnter={() => hasDetails && setActiveTooltipIndex(idx)}
              onMouseLeave={() => setActiveTooltipIndex(null)}
              onClick={() => handleWordInteraction(idx, hasDetails)}
            >
              <span>{item.word}</span>

              {activeTooltipIndex === idx && (
                <div className={`absolute z-30 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-3 rounded-2xl text-xs font-normal shadow-2xl backdrop-blur-xl transition-all border animate-in fade-in zoom-in-95 pointer-events-none ${
                  isDarkMode ? "bg-slate-950/90 border-slate-800 text-slate-200" : "bg-slate-900 text-slate-100 border-slate-700"
                }`}>
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Alignment Info</span>
                    <span className={isSubstituted ? "text-rose-400" : "text-teal-400"}>
                      {isSubstituted ? "Mismatch" : "Variation"}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-300">
                    {isSubstituted
                      ? "Acoustic variation rejected. The engine found a phonetic mismatch."
                      : `Accepted match: ${item.status.split("(")[1]?.replace(")", "") || "Valid Context"}`}
                  </p>
                  <div className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
                    isDarkMode ? "border-t-slate-950" : "border-t-slate-900"
                  }`} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 3. Transcript Log */}
      <div className={`mt-8 pt-4 border-t ${isDarkMode ? "border-slate-800/70" : "border-slate-100"}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-bold tracking-widest text-slate-500">Transcript Log</span>
        </div>
        <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
          isDarkMode ? "bg-slate-950/60 border-slate-800/80 text-slate-400" : "bg-slate-50/80 border-slate-200/60 text-slate-600"
        }`}>
          "{transcribed_text || streamText || "No active speech input"}"
        </p>
      </div>
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// MAIN EXPORT: GradingCanvas — routes to Smart or Classic view
// ─────────────────────────────────────────────────────────────────────────────
export default function GradingCanvas({ evaluationResult, isLoading, error, isDarkMode = true, realTimeText = "" }) {

  // ── Loading state ──
  if (isLoading) {
    return (
      <div className={`w-full border rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] backdrop-blur-xl transition-all ${
        isDarkMode ? "bg-slate-900/50 border-slate-800/80" : "bg-white/80 border-slate-200/80 shadow-sm"
      }`}>
        <div className="relative flex items-center justify-center mb-5">
          <div className={`w-12 h-12 rounded-full border-2 animate-spin ${
            isDarkMode ? "border-slate-800 border-t-emerald-400" : "border-slate-200 border-t-emerald-600"
          }`} />
          <div className="absolute w-6 h-6 bg-emerald-500/20 rounded-full blur-md animate-pulse" />
        </div>
        <p className={`text-xs font-semibold tracking-wider uppercase ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
          Analyzing Speech Alignment &amp; Phonetics...
        </p>

        {realTimeText && (
          <div className="w-full mt-6 pt-5 border-t border-dashed border-slate-800/60 max-w-lg">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase block mb-2 text-center">
              Streaming Audio Transcripts
            </span>
            <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic text-center ${
              isDarkMode ? "bg-slate-950/80 border-slate-800/80 text-teal-400" : "bg-slate-50 border-slate-200/60 text-teal-700"
            }`}>
              "{realTimeText}"
            </p>
          </div>
        )}
      </div>
    );
  }

  // ── Error state ──
  if (error) {
    return (
      <div className={`w-full border rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] text-center backdrop-blur-xl ${
        isDarkMode ? "bg-rose-950/20 border-rose-900/40 text-rose-200" : "bg-rose-50/60 border-rose-200 text-rose-900"
      }`}>
        <div className="w-10 h-10 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-3">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-5 h-5 text-rose-500">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
          </svg>
        </div>
        <h5 className="font-bold text-xs uppercase tracking-widest mb-1 text-rose-400">Evaluation Interface Halted</h5>
        <p className={`text-xs max-w-xs leading-relaxed ${isDarkMode ? "text-rose-300/70" : "text-rose-700"}`}>{error}</p>
      </div>
    );
  }

  // ── Empty state ──
  if (!evaluationResult) {
    return (
      <div className={`w-full border border-dashed rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] text-center ${
        isDarkMode ? "bg-slate-950/20 border-slate-800/80" : "bg-slate-50/50 border-slate-200"
      }`}>
        {!realTimeText && (
          <div className={`w-10 h-10 rounded-full border flex items-center justify-center font-bold text-sm mb-3 ${
            isDarkMode ? "bg-slate-900/80 border-slate-800 text-slate-500" : "bg-slate-100 border-slate-200 text-slate-400"
          }`}>
            i
          </div>
        )}
        <p className={`text-xs font-medium max-w-xs ${isDarkMode ? "text-slate-500" : "text-slate-400"} ${realTimeText ? "mb-4" : ""}`}>
          {realTimeText ? "Listening to audio input stream..." : "Your graded evaluation overview will display here automatically."}
        </p>

        {realTimeText && (
          <div className="w-full mt-2 max-w-lg">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase block mb-2">Live Speech Stream</span>
            <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
              isDarkMode ? "bg-slate-950/80 border-slate-800/80 text-emerald-400" : "bg-slate-50 border-slate-200 text-emerald-700"
            }`}>
              "{realTimeText}"
            </p>
          </div>
        )}
      </div>
    );
  }

  // ── Route to Smart or Classic view based on is_smart flag ──
  if (evaluationResult.is_smart) {
    return <SmartResultView evaluationResult={evaluationResult} isDarkMode={isDarkMode} />;
  }

  return <ClassicResultView evaluationResult={evaluationResult} isDarkMode={isDarkMode} realTimeText={realTimeText} />;
}
