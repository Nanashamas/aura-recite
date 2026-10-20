
// ANTIGRAVITY OR GEMINI BEFORE


// "use client";

// import React, { useState, useEffect, useRef } from "react";

// // ─────────────────────────────────────────────────────────────────────────────
// // SMART AI RESULT VIEW  (rendered when evaluationResult.is_smart === true)
// // ─────────────────────────────────────────────────────────────────────────────
// function SmartResultView({ evaluationResult, isDarkMode }) {
//   const {
//     overall_score = 0,
//     grade_label = "—",
//     concepts_evaluated = [],
//     missing_concepts = [],
//     unexpected_insights = [],
//     transcribed_text = "",
//     eval_latency_ms = 0,
//   } = evaluationResult;

//   // Grade colour palette
//   const gradeColour = {
//     Excellent: { ring: "ring-pink-500/40", bg: "bg-pink-500/10", text: "text-pink-400", bar: "bg-pink-400" },
//     Good: { ring: "ring-pink-500/40", bg: "bg-pink-500/10", text: "text-pink-400", bar: "bg-pink-400" },
//     Partial: { ring: "ring-fuchsia-500/40", bg: "bg-fuchsia-500/10", text: "text-fuchsia-400", bar: "bg-fuchsia-400" },
//     Poor: { ring: "ring-fuchsia-500/40", bg: "bg-fuchsia-500/10", text: "text-fuchsia-400", bar: "bg-fuchsia-400" },
//     Failing: { ring: "ring-rose-500/40", bg: "bg-rose-500/10", text: "text-rose-400", bar: "bg-rose-400" },
//   }[grade_label] ?? { ring: "ring-[#7A526A]/40", bg: "bg-[#7A526A]/10", text: "text-[#7A526A]", bar: "bg-[#7A526A]" };

//   const radius = 24;
//   const circumference = 2 * Math.PI * radius;
//   const strokeDashoffset = circumference - (overall_score / 100) * circumference;

//   return (
//     <div className={`w-full border rounded-3xl p-6 sm:p-7 shadow-xl backdrop-blur-xl flex flex-col gap-6 transition-all ${
//       isDarkMode ? "bg-[#2C1A2E]/60 border-[#3D2640]/80 shadow-[#2C1A2E]/40" : "bg-white/90 border-[#F3BDCB]/80 shadow-[#F3BDCB]/50"
//     }`}>

//       {/* ── HEADER: Grade + Score ── */}
//       <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 ${
//         isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"
//       }`}>
//         <div>
//           <div className="flex items-center gap-2 mb-1.5">
//             <span className={`w-2 h-2 rounded-full animate-pulse ${gradeColour.bar}`} />
//             <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//               Smart AI · Deep Conceptual Analysis
//             </h4>
//           </div>
//           <div className="flex items-center gap-2 text-xs flex-wrap">
//             <span className={isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}>Grade:</span>
//             <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full capitalize border ring-1 ${gradeColour.bg} ${gradeColour.text} ${gradeColour.ring}`}>
//               {grade_label}
//             </span>
//             {eval_latency_ms > 0 && (
//               <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${isDarkMode ? "text-[#7A526A] bg-[#3D2640]/60" : "text-[#7A526A] bg-[#F9E0E7]"}`}>
//                 {(eval_latency_ms / 1000).toFixed(1)}s
//               </span>
//             )}
//           </div>
//         </div>

//         {/* Radial score meter */}
//         <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
//           isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]/60"
//         }`}>
//           <div className="relative flex items-center justify-center w-12 h-12">
//             <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
//               <circle cx="30" cy="30" r={radius}
//                 className={`fill-none ${isDarkMode ? "stroke-[#3D2640]" : "stroke-[#F3BDCB]"}`}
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
//             <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-[#F9E0E7]" : "text-[#3D2640]"}`}>
//               {Math.round(overall_score)}%
//             </span>
//           </div>
//           <div className="flex flex-col">
//             <span className="text-[9px] font-bold text-[#7A526A] block uppercase tracking-widest">Conceptual</span>
//             <span className={`text-xs font-bold ${gradeColour.text}`}>{grade_label}</span>
//           </div>
//         </div>
//       </div>

//       {/* ── CONCEPT BREAKDOWN ── */}
//       {concepts_evaluated.length > 0 && (
//         <div>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//             Concept Breakdown · {concepts_evaluated.filter(c => c.present).length}/{concepts_evaluated.length} Covered
//           </p>
//           <div className="flex flex-col gap-2">
//             {concepts_evaluated.map((concept, idx) => (
//               <div
//                 key={idx}
//                 className={`rounded-xl p-3 border transition-all flex items-start justify-between gap-3 ${
//                   concept.present
//                     ? isDarkMode
//                       ? "bg-pink-950/20 border-pink-800/30"
//                       : "bg-pink-50 border-pink-100"
//                     : isDarkMode
//                       ? "bg-rose-950/20 border-rose-800/30"
//                       : "bg-rose-50 border-rose-100"
//                 }`}
//               >
//                 {/* Status icon + explanation note */}
//                 <div className="flex items-start gap-2.5 min-w-0 flex-1">
//                   <span className={`text-sm shrink-0 mt-0.5 ${concept.present ? "text-pink-400" : "text-rose-400"}`}>
//                     {concept.present ? "✓" : "✗"}
//                   </span>
//                   <p className={`text-xs leading-relaxed ${isDarkMode ? "text-[#D9BDCB]" : "text-[#5A3E5C]"}`}>
//                     {concept.notes || "Concept evaluation completed."}
//                   </p>
//                 </div>

//                 {/* Confidence badge */}
//                 {concept.confidence !== undefined && (
//                   <span className={`text-[10px] font-mono shrink-0 px-1.5 py-0.5 rounded-md ${
//                     isDarkMode ? "bg-[#3D2640] text-[#7A526A]" : "bg-[#F9E0E7] text-[#7A526A]"
//                   }`}>
//                     {Math.round(concept.confidence * 100)}%
//                   </span>
//                 )}
//               </div>
//             ))}
//           </div>
//         </div>
//       )}

//       {/* ── MISSING CONCEPTS ── */}
//       {missing_concepts.length > 0 && (
//         <div>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//             Missing Concepts
//           </p>
//           <div className="flex flex-wrap gap-2">
//             {missing_concepts.map((c, idx) => (
//               <span key={idx} className={`text-[11px] px-2.5 py-1 rounded-full border ${
//                 isDarkMode
//                   ? "bg-rose-950/20 border-rose-800/40 text-rose-300"
//                   : "bg-rose-50 border-rose-200 text-rose-700"
//               }`}>
//                 {c}
//               </span>
//             ))}
//           </div>
//         </div>
//       )}

//       {/* ── UNEXPECTED INSIGHTS / BONUS ── */}
//       {unexpected_insights.length > 0 && (
//         <div>
//           <p className={`text-[10px] font-bold uppercase tracking-widest mb-2 ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//             ✨ Bonus Insights
//           </p>
//           <div className="flex flex-wrap gap-2">
//             {unexpected_insights.map((insight, idx) => (
//               <span key={idx} className={`text-[11px] px-2.5 py-1 rounded-full border ${
//                 isDarkMode
//                   ? "bg-fuchsia-950/20 border-fuchsia-800/40 text-fuchsia-300"
//                   : "bg-fuchsia-50 border-fuchsia-200 text-fuchsia-700"
//               }`}>
//                 {insight}
//               </span>
//             ))}
//           </div>
//         </div>
//       )}

//       {/* ── TRANSCRIPT READOUT (COLLAPSIBLE) ── */}
//       <div className={`pt-4 border-t ${isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"}`}>
//   <div className="mb-2">
//     <span className="text-[10px] font-bold tracking-widest text-[#7A526A] uppercase">
//       Transcript Log
//     </span>
//   </div>
//   <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
//     isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80 text-[#7A526A]" : "bg-[#FCE7EC]/80 border-[#F3BDCB]/60 text-[#7A526A]"
//   }`}>
//     {`"${transcribed_text || "No active speech input"}"`}
//   </p>
// </div>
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
//       isDarkMode ? "bg-[#2C1A2E]/60 border-[#3D2640]/80 shadow-[#2C1A2E]/40" : "bg-white/90 border-[#F3BDCB]/80 shadow-[#F3BDCB]/50"
//     }`}>

//       {/* 1. Header */}
//       <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 mb-6 ${
//         isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"
//       }`}>
//         <div>
//           <div className="flex items-center gap-2 mb-1">
//             <span className="w-2 h-2 rounded-full bg-[#E04D75] animate-pulse" />
//             <h4 className={`text-[11px] font-bold tracking-widest ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//               Speech Assessment Engine
//             </h4>
//           </div>
//           <div className="flex items-center gap-2 text-xs">
//             <span className={isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}>Metric Mode:</span>
//             <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize border ${
//               isDarkMode ? "text-[#D9BDCB] bg-[#1A0D14]/80 border-[#3D2640]" : "text-[#5A3E5C] bg-[#F9E0E7] border-[#F3BDCB]"
//             }`}>
//               {mode_used || "Standard"}
//             </span>
//           </div>
//         </div>

//         {/* Metrics */}
//         <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
//           <div className={`rounded-2xl px-4 py-2 border flex flex-col items-center justify-center min-w-[100px] ${
//             isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]/60"
//           }`}>
//             <span className="text-[9px] font-bold text-[#7A526A] block uppercase tracking-widest mb-0.5">Processed</span>
//             <span className={`text-lg font-mono font-bold tracking-tight ${isDarkMode ? "text-[#F9E0E7]" : "text-[#3D2640]"}`}>
//               {totalWords} <span className="text-xs font-normal text-[#7A526A]">words</span>
//             </span>
//           </div>

//           <div className={`flex items-center gap-3 rounded-2xl pl-3 pr-4 py-2 border ${
//             isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]/60"
//           }`}>
//             <div className="relative flex items-center justify-center w-12 h-12">
//               <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
//                 <circle cx="30" cy="30" r={radius}
//                   className={`fill-none ${isDarkMode ? "stroke-[#3D2640]" : "stroke-[#F3BDCB]"}`}
//                   strokeWidth="4"
//                 />
//                 <circle cx="30" cy="30" r={radius}
//                   className="stroke-pink-400 fill-none transition-all duration-1000 ease-out"
//                   strokeWidth="4"
//                   strokeDasharray={circumference}
//                   strokeDashoffset={strokeDashoffset}
//                   strokeLinecap="round"
//                 />
//               </svg>
//               <span className={`absolute text-[11px] font-mono font-bold ${isDarkMode ? "text-[#F9E0E7]" : "text-[#3D2640]"}`}>
//                 {accuracyScore}%
//               </span>
//             </div>
//             <div className="flex flex-col">
//               <span className="text-[9px] font-bold text-[#7A526A] block uppercase tracking-widest">Accuracy</span>
//               <span className={`text-xs font-bold ${
//                 accuracyScore >= 85 ? "text-pink-400" : accuracyScore >= 60 ? "text-fuchsia-400" : "text-rose-400"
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
//               ? "text-pink-300 bg-pink-500/10 ring-1 ring-pink-500/20 hover:bg-[#C83B61]/20"
//               : "text-pink-800 bg-pink-50 ring-1 ring-pink-200 hover:bg-pink-100";
//           } else if (isVariation) {
//             badgeStyles += isDarkMode
//               ? "text-pink-300 bg-pink-500/10 ring-1 ring-pink-500/30 hover:bg-pink-500/20 cursor-pointer"
//               : "text-pink-800 bg-pink-50 ring-1 ring-pink-200 hover:bg-pink-100 cursor-pointer";
//           } else if (isSubstituted) {
//             badgeStyles += isDarkMode
//               ? "text-rose-300 bg-rose-500/10 ring-1 ring-rose-500/30 hover:bg-rose-500/20 cursor-pointer"
//               : "text-rose-800 bg-rose-50 ring-1 ring-rose-200 hover:bg-rose-100 cursor-pointer";
//           } else if (isOmitted) {
//             badgeStyles += isDarkMode
//               ? "text-[#7A526A] line-through decoration-rose-500/60 bg-[#2C1A2E]/40"
//               : "text-[#7A526A] line-through decoration-[#D9BDCB] bg-[#F9E0E7]/50";
//           } else {
//             badgeStyles += isDarkMode ? "text-[#7A526A] bg-[#3D2640]/40" : "text-[#7A526A] bg-[#F9E0E7]";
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
//                   isDarkMode ? "bg-[#1A0D14]/90 border-[#3D2640] text-[#F3BDCB]" : "bg-[#2C1A2E] text-[#F9E0E7] border-[#5A3E5C]"
//                 }`}>
//                   <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#F3B2C0]/10 text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
//                     <span>Alignment Info</span>
//                     <span className={isSubstituted ? "text-rose-400" : "text-pink-400"}>
//                       {isSubstituted ? "Mismatch" : "Variation"}
//                     </span>
//                   </div>
//                   <p className="text-[11px] leading-relaxed text-[#D9BDCB]">
//                     {isSubstituted
//                       ? "Acoustic variation rejected. The engine found a phonetic mismatch."
//                       : `Accepted match: ${item.status.split("(")[1]?.replace(")", "") || "Valid Context"}`}
//                   </p>
//                   <div className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
//                     isDarkMode ? "border-t-[#1A0D14]" : "border-t-[#2C1A2E]"
//                   }`} />
//                 </div>
//               )}
//             </div>
//           );
//         })}
//       </div>

//       {/* 3. Transcript Log (COLLAPSIBLE) */}
//       <div className={`pt-4 border-t ${isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"}`}>
//   <div className="mb-2">
//     <span className="text-[10px] font-bold tracking-widest uppercase text-[#7A526A]">
//       Transcript Log
//     </span>
//   </div>
//   <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
//     isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80 text-[#7A526A]" : "bg-[#FCE7EC]/80 border-[#F3BDCB]/60 text-[#7A526A]"
//   }`}>
//     {`"${transcribed_text || "No active speech input"}"`}
//   </p>
// </div>
//     </div>
//   );
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // MAIN EXPORT: GradingCanvas — routes to Smart or Classic view
// // ─────────────────────────────────────────────────────────────────────────────
// export default function GradingCanvas({ evaluationResult, isLoading, error, isDarkMode = false, realTimeText = "" }) {

//   // ── Loading state ──
//   if (isLoading) {
//     return (
//       <div className={`w-full border rounded-3xl p-8 flex flex-col items-center justify-center min-h-[360px] backdrop-blur-xl transition-all ${
//         isDarkMode ? "bg-[#2C1A2E]/50 border-[#3D2640]/80" : "bg-white/80 border-[#F3BDCB]/80 shadow-sm"
//       }`}>
//         <div className="relative flex items-center justify-center mb-5">
//           <div className={`w-12 h-12 rounded-full border-2 animate-spin ${
//             isDarkMode ? "border-[#3D2640] border-t-pink-400" : "border-[#F3BDCB] border-t-pink-600"
//           }`} />
//           <div className="absolute w-6 h-6 bg-pink-500/20 rounded-full blur-md animate-pulse" />
//         </div>
//         <p className={`text-xs font-semibold tracking-wider uppercase ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
//           Analyzing Speech Alignment &amp; Phonetics...
//         </p>

//         {realTimeText && (
//           <div className="w-full mt-6 pt-5 border-t border-dashed border-[#3D2640]/60 max-w-lg">
//             <span className="text-[10px] font-bold tracking-widest text-[#7A526A] uppercase block mb-2 text-center">
//               Streaming Audio Transcripts
//             </span>
//             <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic text-center ${
//               isDarkMode ? "bg-[#1A0D14]/80 border-[#3D2640]/80 text-pink-400" : "bg-[#FCE7EC] border-[#F3BDCB]/60 text-pink-700"
//             }`}>
//               {`"${realTimeText}"`}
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
//         isDarkMode ? "bg-[#1A0D14]/20 border-[#3D2640]/80" : "bg-[#FCE7EC]/50 border-[#F3BDCB]"
//       }`}>
//         {!realTimeText && (
//           <div className={`w-10 h-10 rounded-full border flex items-center justify-center font-bold text-sm mb-3 ${
//             isDarkMode ? "bg-[#2C1A2E]/80 border-[#3D2640] text-[#7A526A]" : "bg-[#F9E0E7] border-[#F3BDCB] text-[#7A526A]"
//           }`}>
//             i
//           </div>
//         )}
//         <p className={`text-xs font-medium max-w-xs ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"} ${realTimeText ? "mb-4" : ""}`}>
//           {realTimeText ? "Listening to audio input stream..." : "Your graded evaluation overview will display here automatically."}
//         </p>

//         {realTimeText && (
//           <div className="w-full mt-2 max-w-lg">
//             <span className="text-[10px] font-bold tracking-widest text-[#7A526A] uppercase block mb-2">Live Speech Stream</span>
//             <p className={`text-xs font-mono border rounded-2xl p-3.5 leading-relaxed italic ${
//               isDarkMode ? "bg-[#1A0D14]/80 border-[#3D2640]/80 text-pink-400" : "bg-[#FCE7EC] border-[#F3BDCB] text-pink-700"
//             }`}>
//               {`"${realTimeText}"`}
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

// {/* Post-Recitation Feedback Banner */}
// <div className="mt-8 p-5 rounded-2xl bg-[#E04D75]/10 border border-[#E04D75]/30 flex flex-col sm:flex-row items-center justify-between gap-4">
//   <div>
//     <h4 className="text-sm font-bold text-[#F9E0E7] mb-0.5">
//       Help us improve your experience
//     </h4>
//     <p className="text-xs text-[#7A526A]">
//       Takes 60 seconds • Your suggestions directly shape the next update.
//     </p>
//   </div>

//   <button
//     type="button"
//     data-tally-open="YOUR_FORM_ID"
//     data-tally-layout="modal"
//     data-tally-overlay="1"
//     className="whitespace-nowrap px-4 py-2 rounded-xl bg-[#E04D75] text-white text-xs font-bold hover:bg-[#C83B61]/90 transition-all shadow-sm"
//   >
//     Share Feedback →
//   </button>
// </div>



"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, RotateCcw, Play, Pause, Volume2 } from "lucide-react";
import { playTapSound } from "@/lib/soundFx";
import { containsArabic } from "@/lib/arabicText";

// ─────────────────────────────────────────────────────────────────────────────
// REUSABLE FEEDBACK BANNER (Tally Form ID: D4Lgrq)
// ─────────────────────────────────────────────────────────────────────────────
function FeedbackBanner({ isDarkMode }) {
  const openFeedback = () => {
    if (typeof window !== "undefined") {
      if (window.Tally) {
        window.Tally.openPopup("D4Lgrq", { layout: "modal", width: 600 });
      } else {
        window.open("https://tally.so/r/D4Lgrq", "_blank");
      }
    }
  };

  return (
    <div
      className={`mt-2.5 p-2 px-3 rounded-xl border flex flex-col sm:flex-row items-center justify-between gap-2.5 transition-all ${isDarkMode
        ? "bg-[#E04D75]/10 border-[#E04D75]/20 text-[#FCE7EC]"
        : "bg-[#FCE7EC] border-[#F3BDCB] text-[#2C1A2E]"
        }`}
    >
      <div className="text-center sm:text-left">
        <h4 className="text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
          <span>Help shape Aura Recite Takes 60 seconds </span>
          <span className="text-xs">🫰</span>
        </h4>
      </div>

      <button
        type="button"
        onClick={openFeedback}
        data-tally-layout="modal"
        data-tally-overlay="1"
        className="whitespace-nowrap px-3 py-1 rounded-lg bg-[#E04D75] text-white text-[11px] font-bold hover:bg-[#8A245C] active:scale-95 transition-all shadow-xs shrink-0"
      >
        Beta Feedback →
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SMART AI RESULT VIEW  (rendered when evaluationResult.is_smart === true)
// ─────────────────────────────────────────────────────────────────────────────
function SmartResultView({ evaluationResult, isDarkMode, onRetry }) {
  const {
    overall_score = 0,
    grade_label = "—",
    concepts_evaluated = [],
    missing_concepts = [],
    unexpected_insights = [],
    transcribed_text = "",
    eval_latency_ms = 0,
  } = evaluationResult;

  const gradeColour = {
    Excellent: { ring: "ring-pink-500/40", bg: "bg-pink-500/10", text: "text-pink-400", bar: "bg-pink-400" },
    Good: { ring: "ring-pink-500/40", bg: "bg-pink-500/10", text: "text-pink-400", bar: "bg-pink-400" },
    Partial: { ring: "ring-fuchsia-500/40", bg: "bg-fuchsia-500/10", text: "text-fuchsia-400", bar: "bg-fuchsia-400" },
    Poor: { ring: "ring-fuchsia-500/40", bg: "bg-fuchsia-500/10", text: "text-fuchsia-400", bar: "bg-fuchsia-400" },
    Failing: { ring: "ring-rose-500/40", bg: "bg-rose-500/10", text: "text-rose-400", bar: "bg-rose-400" },
  }[grade_label] ?? { ring: "ring-[#7A526A]/40", bg: "bg-[#7A526A]/10", text: "text-[#7A526A]", bar: "bg-[#7A526A]" };

  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (overall_score / 100) * circumference;

  return (
    <div
      className={`w-full border rounded-2xl p-3.5 sm:p-4 shadow-md backdrop-blur-xl flex flex-col gap-3 transition-all ${isDarkMode ? "bg-[#2C1A2E]/60 border-[#3D2640]/80 shadow-[#2C1A2E]/40" : "bg-white/90 border-[#F3BDCB]/80 shadow-[#F3BDCB]/50"
        }`}
    >
      {/* ── HEADER: Grade + Score ── */}
      <div
        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-2.5 ${isDarkMode ? "border-[#E04D75]/15" : "border-[#F3BDCB]"
          }`}
      >
        <div>
          <div className="flex items-center gap-1.5 mb-1">
            <span className={`w-2 h-2 rounded-full animate-pulse ${gradeColour.bar}`} />
            <h4 className={`text-[10px] font-bold tracking-widest ${isDarkMode ? "text-[#F3B2C0]/60" : "text-[#2C1A2E]/60"}`}>
              Smart AI · Conceptual Analysis
            </h4>
          </div>
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className="text-[#7A526A] text-[11px]">Grade:</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize border ring-1 ${gradeColour.bg} ${gradeColour.text} ${gradeColour.ring}`}
            >
              {grade_label}
            </span>
            {eval_latency_ms > 0 && (
              <span
                className={`text-[9px] font-mono px-1.5 py-0.5 rounded-md ${isDarkMode ? "text-[#7A526A] bg-[#3D2640]/60" : "text-[#7A526A] bg-[#F9E0E7]"
                  }`}
              >
                {(eval_latency_ms / 1000).toFixed(1)}s
              </span>
            )}
          </div>
        </div>

        {/* Radial score meter */}
        <div
          className={`flex items-center gap-2.5 rounded-xl pl-2.5 pr-3 py-1 border ${isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]/60"
            }`}
        >
          <div className="relative flex items-center justify-center w-10 h-10">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
              <circle
                cx="30"
                cy="30"
                r={radius}
                className={`fill-none ${isDarkMode ? "stroke-[#3D2640]" : "stroke-[#F3BDCB]"}`}
                strokeWidth="4"
              />
              <circle
                cx="30"
                cy="30"
                r={radius}
                className={`fill-none transition-all duration-1000 ease-out ${gradeColour.bar.replace("bg-", "stroke-")}`}
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <span className={`absolute text-[10px] font-mono font-bold ${isDarkMode ? "text-[#F9E0E7]" : "text-[#3D2640]"}`}>
              {Math.round(overall_score)}%
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[8px] font-bold text-[#7A526A] block uppercase tracking-widest">Conceptual</span>
            <span className={`text-[11px] font-bold ${gradeColour.text}`}>{grade_label}</span>
          </div>
        </div>
      </div>

      {/* ── CONCEPT BREAKDOWN ── */}
      {concepts_evaluated.length > 0 && (
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest mb-1.5 text-[#7A526A]">
            Concept Breakdown · {concepts_evaluated.filter((c) => c.present).length}/{concepts_evaluated.length} Covered
          </p>
          <div className="flex flex-col gap-1.5">
            {concepts_evaluated.map((concept, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-2 px-2.5 border transition-all flex items-start justify-between gap-2.5 ${concept.present
                  ? isDarkMode
                    ? "bg-[#1B5E20]/20 border-[#2E7D32]/40 text-[#A5D6A7]"
                    : "bg-[#E8F5E9] border-[#A5D6A7] text-[#1B5E20]"
                  : isDarkMode
                    ? "bg-[#9F1239]/20 border-[#BE123C]/40 text-[#FDA4AF]"
                    : "bg-[#FFE4E8] border-[#FDA4AF] text-[#9F1239]"
                  }`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span className={`text-xs shrink-0 mt-0.5 font-bold ${concept.present ? "text-[#1B5E20] dark:text-[#A5D6A7]" : "text-[#9F1239] dark:text-[#FDA4AF]"}`}>
                    {concept.present ? "✓" : "✗"}
                  </span>
                  <p className={`text-xs leading-relaxed ${isDarkMode ? "text-[#D9BDCB]" : "text-[#2C1A2E]"}`}>
                    {concept.notes || "Concept evaluation completed."}
                  </p>
                </div>

                {concept.confidence !== undefined && (
                  <span
                    className={`text-[9px] font-mono shrink-0 px-1.5 py-0.5 rounded-md ${isDarkMode ? "bg-[#3D2640] text-[#7A526A]" : "bg-white/80 text-[#7A526A] border border-black/5"
                      }`}
                  >
                    {Math.round(concept.confidence * 100)}%
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── MISSING CONCEPTS ── */}
      {missing_concepts.length > 0 && (
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest mb-1.5 text-[#7A526A]">
            Missing Concepts
          </p>
          <div className="flex flex-wrap gap-1.5">
            {missing_concepts.map((c, idx) => (
              <span
                key={idx}
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isDarkMode
                  ? "bg-[#92400E]/25 border-[#B45309]/50 text-[#FDE68A]"
                  : "bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]"
                  }`}
              >
                {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── UNEXPECTED INSIGHTS ── */}
      {unexpected_insights.length > 0 && (
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest mb-1.5 text-[#7A526A]">
            ✨ Bonus Insights
          </p>
          <div className="flex flex-wrap gap-1.5">
            {unexpected_insights.map((insight, idx) => (
              <span
                key={idx}
                className={`text-[10px] px-2 py-0.5 rounded-full border ${isDarkMode
                  ? "bg-fuchsia-950/20 border-fuchsia-800/40 text-fuchsia-300"
                  : "bg-fuchsia-50 border-fuchsia-200 text-fuchsia-700"
                  }`}
              >
                {insight}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── TRANSCRIPT READOUT ── */}
      <div className={`pt-2 border-t ${isDarkMode ? "border-[#E04D75]/12" : "border-[#F3BDCB]"}`}>
        <div className="mb-1">
          <span className="text-[9px] font-bold tracking-widest text-[#E04D75]/70 uppercase">
            Transcript Log
          </span>
        </div>
        <p
          className={`text-xs font-mono border rounded-xl p-2 px-2.5 leading-relaxed italic ${isDarkMode ? "bg-[#2C1A2E]/50 border-[#E04D75]/15 text-[#F3B2C0]/70" : "bg-[#FCE7EC]/80 border-[#F3BDCB] text-[#2C1A2E]/60"
            }`}
        >
          <span
            dir={containsArabic(transcribed_text) ? "rtl" : "ltr"}
            className={`block ${containsArabic(transcribed_text) ? "font-sans not-italic text-sm text-right" : ""}`}
          >
            {`"${transcribed_text || "No active speech input"}"`}
          </span>
        </p>
      </div>

      {/* ── STICKY RETRY TAKE ACTION BUTTON (Thumb Zone) ── */}
      {onRetry && (
        <div className="sticky bottom-0 pt-2 pb-0.5 mt-2 bg-inherit backdrop-blur-md">
          <button
            type="button"
            onClick={onRetry}
            className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#E04D75] to-[#C83B61] text-white font-bold text-xs sm:text-sm tracking-wide shadow-md shadow-pink-500/20 active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>محاولة جديدة • Retry Take</span>
          </button>
        </div>
      )}

      {/* ── INLINE FEEDBACK ── */}
      <FeedbackBanner isDarkMode={isDarkMode} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CLASSIC TOKEN DIFF VIEW  (With Word Override & Instant Score Update)
// ─────────────────────────────────────────────────────────────────────────────
function ClassicResultView({
  evaluationResult,
  isDarkMode,
  realTimeText = "",
  onRetry,
  audioUrl,
}) {
  const [activeTooltipIndex, setActiveTooltipIndex] = useState(null);
  // Audio playback state
  const [inlineIsPlaying, setInlineIsPlaying] = useState(false);
  const [inlineCurrentTime, setInlineCurrentTime] = useState(0);
  const [inlineDuration, setInlineDuration] = useState(0);
  const [inlinePlaybackSpeed, setInlinePlaybackSpeed] = useState(1);
  const inlineAudioRef = useRef(null);

  const formatTime = (seconds) => {
    if (isNaN(seconds) || !isFinite(seconds)) return "00:00";
    const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
    const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${mins}:${secs}`;
  };

  const handleToggleInlinePlay = () => {
    playTapSound();
    if (!inlineAudioRef.current) return;
    if (inlineIsPlaying) {
      inlineAudioRef.current.pause();
      setInlineIsPlaying(false);
    } else {
      inlineAudioRef.current.play().then(() => setInlineIsPlaying(true)).catch(() => {});
    }
  };

  const handleCycleInlineSpeed = () => {
    playTapSound();
    const speeds = [1, 1.25, 1.5, 2];
    const nextIdx = (speeds.indexOf(inlinePlaybackSpeed) + 1) % speeds.length;
    const next = speeds[nextIdx];
    setInlinePlaybackSpeed(next);
    if (inlineAudioRef.current) {
      inlineAudioRef.current.playbackRate = next;
    }
  };
  // Initialize state immediately from evaluationResult prop so initial render is never empty
  const [analysisState, setAnalysisState] = useState(() => evaluationResult?.analysis || []);
  const [currentTranscript, setCurrentTranscript] = useState(() => evaluationResult?.transcribed_text || "");
  const [isBannerDismissed, setIsBannerDismissed] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        return localStorage.getItem("aura_eval_helper_dismissed") === "true";
      } catch {
        return false;
      }
    }
    return false;
  });
  const containerRef = useRef(null);

  const handleDismissBanner = () => {
    playTapSound();
    setIsBannerDismissed(true);
    try {
      localStorage.setItem("aura_eval_helper_dismissed", "true");
    } catch {
      // ignore
    }
  };

  // Sync state during render when evaluationResult prop changes
  const [prevEvaluationResult, setPrevEvaluationResult] = useState(evaluationResult);
  if (prevEvaluationResult !== evaluationResult) {
    setPrevEvaluationResult(evaluationResult);
    setAnalysisState(evaluationResult?.analysis || []);
    setCurrentTranscript(evaluationResult?.transcribed_text || "");
    setActiveTooltipIndex(null);
  }


  // Close tooltip on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setActiveTooltipIndex(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { mode_used } = evaluationResult;

  const activeTranscript = currentTranscript || realTimeText || evaluationResult?.transcribed_text || "";

  // Arabic detection drives right-to-left rendering of the diff chips + transcript
  const isArabicResult = containsArabic(analysisState.map((item) => item.word).join(" "));
  const isArabicTranscript = containsArabic(activeTranscript);

  const isLive = !!evaluationResult?.isLiveMatrix || analysisState.some((item) => item.status === "pending" || item.status === "hinted" || item.status === "revealed");
  const isBlindActive = isLive && evaluationResult?.isLiveActive !== false;

  // Calculate cutoff for active recited tokens
  const reversedActiveIdx = [...analysisState].reverse().findIndex(
    (item) =>
      item.status === "correct" ||
      item.status?.includes("substituted") ||
      item.status?.includes("variation") ||
      item.status?.includes("family") ||
      item.status?.includes("contextual")
  );

  const cutoffIndex = reversedActiveIdx !== -1 ? analysisState.length - reversedActiveIdx : 0;
  // In Live mode, render all words so student sees full text; in Batch mode, render full analysis if cutoffIndex is 0
  const rawWordsToRender = isLive
    ? analysisState
    : (cutoffIndex > 0 ? analysisState.slice(0, cutoffIndex) : analysisState);
  const wordsToRender = (rawWordsToRender || []).filter(
    (item) => item && item.word && !/^[\u2014\u2013\-\s]+$/.test(item.word)
  );
  const totalWords = wordsToRender.length;

  const passedWordsCount = wordsToRender.filter(
    (item) =>
      item.status === "correct" ||
      item.status?.includes("variation") ||
      item.status?.includes("family") ||
      item.status?.includes("contextual")
  ).length;

  const accuracyScore = evaluationResult?.accuracy_score !== undefined
    ? Math.round(evaluationResult.accuracy_score)
    : evaluationResult?.overall_score !== undefined
      ? Math.round(evaluationResult.overall_score)
      : evaluationResult?.session_score !== undefined
        ? Math.round(evaluationResult.session_score)
        : (totalWords > 0 ? Math.round((passedWordsCount / totalWords) * 100) : 100);

  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (accuracyScore / 100) * circumference;

  // Dual-Sync Override Handler (0ms Latency UI + Async Backend Sync)
  const handleOverrideWord = (index, targetWord, misheardSnippet) => {
    playTapSound();
    // 1. Optimistically flip word state to "correct"
    setAnalysisState((prev) =>
      prev.map((item, idx) => {
        if (idx === index) {
          return {
            ...item,
            originalStatus: item.originalStatus || item.status,
            status: "correct",
            overridden: true,
          };
        }
        return item;
      })
    );

    // 2. Optimistically update local transcript
    setCurrentTranscript((prevText) => {
      if (!prevText) return targetWord;
      if (misheardSnippet && prevText.toLowerCase().includes(misheardSnippet.toLowerCase())) {
        // NOTE: JS `\b` is ASCII-only and never matches around Arabic letters, so use whitespace anchors.
        const escaped = misheardSnippet.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, "i");
        if (regex.test(prevText)) {
          return prevText.replace(regex, (_, lead) => `${lead}${targetWord}`);
        }
      }
      return `${prevText} (${targetWord}*)`;
    });

    setActiveTooltipIndex(null);

    // 3. Fire-and-forget async backend logging
    try {
      fetch("http://localhost:8000/api/recitation/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_word: targetWord,
          misheard_as: misheardSnippet || "",
          context: analysisState.map((w) => w.word).join(" "),
        }),
      }).catch((err) => console.warn("Override sync note:", err));
    } catch {
      // Ignore background fetch exceptions
    }
  };

  const handleRevertOverride = (index) => {
    playTapSound();
    setAnalysisState((prev) =>
      prev.map((item, idx) => {
        if (idx === index) {
          const orig = item.originalStatus || (item.spoken ? "substituted" : "omitted");
          const { overridden, originalStatus: _, ...rest } = item;
          return {
            ...rest,
            status: orig,
          };
        }
        return item;
      })
    );
    setActiveTooltipIndex(null);
  };

  return (
    <div
      className={`w-full border rounded-2xl p-3.5 sm:p-4 shadow-md backdrop-blur-xl flex flex-col h-full justify-between transition-all ${isDarkMode ? "bg-[#2C1A2E]/60 border-[#3D2640]/80 shadow-[#2C1A2E]/40" : "bg-white/90 border-[#F3BDCB]/80 shadow-[#F3BDCB]/50"
        }`}
    >
      {/* ── DISMISSIBLE HELPER BANNER AT TOP OF EVALUATION REPORT ── */}
      {!isBannerDismissed && (
        <div
          id="evaluation-helper-banner"
          className={`mb-2 px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2.5 text-xs leading-relaxed transition-all fade-slide-up shadow-xs ${isDarkMode
              ? "bg-[#9F1239]/15 border-[#FDA4AF]/30 text-[#FDA4AF]"
              : "bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]"
            }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-sm select-none leading-none">💡</span>
            <span>
              <strong>AI misheard you?</strong> Tap any red word to mark it correct.
            </span>
          </div>
          <button
            type="button"
            onClick={handleDismissBanner}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer text-[#9F1239] dark:text-[#FDA4AF] opacity-70 hover:opacity-100 shrink-0"
            title="Dismiss banner"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Header with Compact Metrics */}
      <div
        className={`flex items-center justify-between gap-3 border-b pb-2 mb-2 ${isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"
          }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A526A]">
            Speech Assessment
          </span>
          {mode_used && (
            <span
              className={`text-[9px] font-semibold px-2 py-0.5 rounded-full capitalize border ${isDarkMode ? "text-[#D9BDCB] bg-[#1A0D14]/80 border-[#3D2640]" : "text-[#5A3E5C] bg-[#F9E0E7] border-[#F3BDCB]"
                }`}
            >
              {mode_used}
            </span>
          )}
        </div>

        {/* Compact Radial Score Meter - Hidden during blind recitation until Stop is clicked */}
        {isBlindActive ? (
          <div
            className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 border transition-all ${isDarkMode
              ? "bg-[#2C1A2E]/70 border-[#E04D75]/30 text-[#F3B2C0]"
              : "bg-[#FCE7EC] border-[#F3BDCB] text-[#E04D75]"
              }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#E04D75] animate-ping" />
            <span className="text-[10px] font-bold tracking-wide uppercase">
              Blind Mode • Listening
            </span>
            {evaluationResult?.revealed_count > 0 && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30">
                -{evaluationResult.revealed_count * 10}%
              </span>
            )}
          </div>
        ) : (
          <div
            className={`flex items-center gap-2 rounded-xl pl-2 pr-2.5 py-1 border ${isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]/60"
              }`}
          >
            <div className="relative flex items-center justify-center w-9 h-9">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 60 60">
                <circle
                  cx="30"
                  cy="30"
                  r={radius}
                  className={`fill-none ${isDarkMode ? "stroke-[#3D2640]" : "stroke-[#F3BDCB]"}`}
                  strokeWidth="4"
                />
                <circle
                  cx="30"
                  cy="30"
                  r={radius}
                  className="stroke-pink-400 fill-none transition-all duration-1000 ease-out"
                  strokeWidth="4"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                />
              </svg>
              <span className={`absolute text-[10px] font-mono font-bold ${isDarkMode ? "text-[#F9E0E7]" : "text-[#3D2640]"}`}>
                {accuracyScore}%
              </span>
            </div>

            <div className="flex flex-col">
              <span className="text-[8px] font-bold text-[#E04D75]/70 block uppercase tracking-widest">Accuracy</span>
              <span
                className={`text-[11px] font-bold ${accuracyScore >= 85 ? "text-[#1B5E20] dark:text-[#A5D6A7]" : accuracyScore >= 60 ? "text-fuchsia-500" : "text-[#9F1239] dark:text-[#FDA4AF]"
                  }`}
              >
                {accuracyScore >= 85 ? "Excellent • ممتاز" : accuracyScore >= 60 ? "Good • جيد" : "Review • مراجعة"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Semantic Legend Bar */}
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#F9E0E7] dark:border-[#3D2640]/50 text-xs">
        <span className="text-[9px] font-bold uppercase tracking-wider text-[#7A526A]">
          Word Alignment Diff
        </span>
        <div className="flex items-center gap-2.5 text-[9px] sm:text-[10px] font-semibold flex-wrap">
          <span className="inline-flex items-center gap-1 text-[#1B5E20] dark:text-[#A5D6A7]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1B5E20] dark:bg-[#A5D6A7]" /> Correct
          </span>
          <span className="inline-flex items-center gap-1 text-[#9F1239] dark:text-[#FDA4AF]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF]" /> Misheard
          </span>
          <span className="inline-flex items-center gap-1 text-[#92400E] dark:text-[#FDE68A]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#92400E] dark:bg-[#FDE68A]" /> Omitted
          </span>
        </div>
      </div>

      {/* 2. Token Diff Canvas with Interactive Semantic Chips & Overrides */}
      <div
        ref={containerRef}
        dir={isArabicResult ? "rtl" : "ltr"}
        style={isArabicResult ? { direction: "rtl", textAlign: "right" } : undefined}
        className="flex flex-wrap gap-1.5 text-sm sm:text-base leading-snug tracking-normal select-none min-h-[38px] items-start align-top p-0.5"
      >
        {wordsToRender.map((item, idx) => {
          const isSubstituted = item.status?.includes("substituted");
          const isOmitted = item.status?.includes("omitted");
          const isVariation =
            item.status?.includes("variation") || item.status?.includes("family") || item.status?.includes("contextual");
          const isCorrect = item.status === "correct";
          const isPending = item.status === "pending";
          const isHinted = item.status === "hinted";
          const isRevealed = item.status === "revealed";
          const isOverridden = !!item.overridden;
          const isMissed = isSubstituted || isOmitted;

          let badgeStyles =
            "min-h-[38px] sm:min-h-[32px] px-3 py-1.5 rounded-xl font-medium transition-all duration-150 relative inline-flex items-center justify-center text-xs sm:text-sm cursor-pointer select-none active:scale-95 touch-manipulation ";

          // Semantic Color Harmony:
          // Correct Words: bg-[#E8F5E9] text-[#1B5E20] border border-[#A5D6A7]
          // Incorrect / Misheard Words: bg-[#FFE4E8] text-[#9F1239] border border-[#FDA4AF]
          // Omitted / Assisted Words: soft amber / golden badges
          if (isOverridden || isCorrect || isVariation) {
            badgeStyles += isDarkMode
              ? "bg-[#1B5E20]/25 text-[#A5D6A7] border border-[#2E7D32]/60 hover:bg-[#1B5E20]/35 shadow-xs animate-in fade-in zoom-in-95"
              : "bg-[#E8F5E9] text-[#1B5E20] border border-[#A5D6A7] hover:bg-[#DCEDC8] shadow-xs animate-in fade-in zoom-in-95";
          } else if (isSubstituted) {
            badgeStyles += isDarkMode
              ? "bg-[#9F1239]/25 text-[#FDA4AF] border border-[#BE123C]/60 hover:bg-[#9F1239]/35 shadow-xs"
              : "bg-[#FFE4E8] text-[#9F1239] border border-[#FDA4AF] hover:bg-[#FED7DF] shadow-xs";
          } else if (isOmitted) {
            badgeStyles += isDarkMode
              ? "bg-[#92400E]/25 text-[#FDE68A] border border-[#B45309]/60 hover:bg-[#92400E]/35 line-through decoration-[#FDE68A]/60 shadow-xs"
              : "bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] hover:bg-[#FDE68A]/70 line-through decoration-[#B45309]/60 shadow-xs";
          } else if (isHinted || isRevealed) {
            badgeStyles += isDarkMode
              ? "bg-amber-950/30 text-amber-300 border border-amber-600/50 shadow-xs animate-in fade-in zoom-in-95"
              : "bg-amber-50 text-amber-800 border border-amber-300 shadow-xs animate-in fade-in zoom-in-95";
          } else if (isPending) {
            badgeStyles += isDarkMode
              ? "text-[#F3B2C0]/30 bg-[#2C1A2E]/20 border border-dashed border-[#E04D75]/25 font-mono tracking-widest min-w-[36px]"
              : "text-[#7A526A]/40 bg-white/40 border border-dashed border-[#F3BDCB] font-mono tracking-widest min-w-[36px]";
          } else {
            badgeStyles += isDarkMode ? "text-[#7A526A] bg-[#3D2640]/40 border border-transparent" : "text-[#7A526A] bg-[#F9E0E7] border border-[#F3BDCB]";
          }

          const isBlindHidden = isBlindActive && isPending;

          return (
            <div
              key={idx}
              className={`${badgeStyles} ${isBlindHidden ? "cursor-default select-none" : "hover:scale-[1.03] active:scale-95"}`}
              title={
                isBlindHidden
                  ? "Blind Recitation: Recite this word to reveal it"
                  : isRevealed
                    ? "Revealed word (assisted with -10% score penalty)"
                    : isSubstituted && !isOverridden
                      ? `Misheard: "${item.spoken || item.spoken_word || item.hypothesis || "..."}" • Tap to mark correct`
                      : isOmitted && !isOverridden
                        ? "Omitted in recitation • Tap to mark correct"
                        : isOverridden
                          ? "Marked as correct by user"
                          : "Correct pronunciation match"
              }
              onClick={(e) => {
                if (isBlindHidden) return;
                if ((isSubstituted || isOmitted) && !isOverridden) {
                  // Direct tap to override and mark it correct
                  handleOverrideWord(idx, item.word, item.spoken || item.spoken_word || item.hypothesis || "");
                } else {
                  setActiveTooltipIndex((prev) => (prev === idx ? null : idx));
                }
              }}
            >
              <span>{isBlindHidden ? "___" : item.word}</span>
              {isOverridden && <span className="ml-1 text-[11px] text-[#1B5E20] dark:text-[#A5D6A7] font-black">✓</span>}
              {isRevealed && <span className="ml-1 text-[10px] font-bold text-purple-400 select-none">👁️</span>}

              {/* Action Popover */}
              {activeTooltipIndex === idx && (
                <div
                  className={`absolute z-30 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-3 rounded-2xl text-xs font-normal shadow-2xl backdrop-blur-xl transition-all border animate-in fade-in zoom-in-95 pointer-events-auto ${isDarkMode ? "bg-[#1A0D14]/95 border-[#3D2640] text-[#F3BDCB]" : "bg-[#2C1A2E] text-[#F9E0E7] border-[#5A3E5C]"
                    }`}
                  onClick={(e) => e.stopPropagation()}
                  dir="ltr"
                >
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#F3BDCB]/20 text-[10px] font-bold uppercase tracking-wider text-[#F3BDCB]">
                    <span>Word Inspection</span>
                    <span className={isSubstituted ? "text-[#FDA4AF]" : isOmitted ? "text-[#FDE68A]" : "text-[#A5D6A7]"}>
                      {isOverridden ? "Verified ✓" : isSubstituted ? "Acoustic Gap" : isOmitted ? "Omitted" : "Accepted"}
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#FCE7EC] mb-2">
                    {isOverridden
                      ? "Marked as correct by user override."
                      : isSubstituted
                        ? `Heard: "${item.spoken || item.spoken_word || item.hypothesis || "..."}"`
                        : isOmitted
                          ? "Word was not detected in recitation."
                          : `Acoustic match verified: ${item.status}`}
                  </p>

                  {/* Override Button for false negatives */}
                  {isMissed && !isOverridden && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOverrideWord(idx, item.word, item.spoken || item.spoken_word || item.hypothesis || "");
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-[#E04D75] text-white hover:bg-[#C83B61] transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <span>✓</span>
                      <span>I said this correctly</span>
                    </button>
                  )}

                  {/* Revert Button if overridden */}
                  {isOverridden && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRevertOverride(idx);
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-white/10 text-white hover:bg-white/20 transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer border border-white/20"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Revert to misheard</span>
                    </button>
                  )}

                  <div
                    className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${isDarkMode ? "border-t-[#1A0D14]" : "border-t-[#2C1A2E]"
                      }`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 3. Transcript Log */}
      <div className={`pt-2 border-t ${isDarkMode ? "border-[#3D2640]/70" : "border-[#F9E0E7]"}`}>
        <div className="mb-1">
          <span className="text-[9px] font-bold tracking-widest uppercase text-[#7A526A]">
            Transcript Log
          </span>
        </div>
        <p
          className={`text-xs font-mono border rounded-xl p-2 px-2.5 leading-relaxed italic ${isDarkMode ? "bg-[#1A0D14]/60 border-[#3D2640]/80 text-[#7A526A]" : "bg-[#FCE7EC]/80 border-[#F3BDCB]/60 text-[#7A526A]"
            }`}
        >
          <span
            dir={isArabicTranscript ? "rtl" : "ltr"}
            className={`block ${isArabicTranscript ? "font-sans not-italic text-sm text-right" : ""}`}
          >
            {`"${activeTranscript || (isLive ? "Listening for recitation... Speak clearly into your microphone" : "No active speech input")}"`}
          </span>
        </p>
      </div>

      {/* Inline Audio Playback Widget */}
      {audioUrl && (
        <div
          className={`mt-2.5 p-2.5 sm:p-3 rounded-2xl border flex items-center justify-between gap-2.5 transition-all ${
            isDarkMode ? "bg-[#1A0D14]/70 border-[#3D2640]/80" : "bg-[#FCE7EC] border-[#F3BDCB]"
          }`}
        >
          <audio
            ref={inlineAudioRef}
            src={audioUrl}
            preload="metadata"
            playsInline
            onTimeUpdate={() => setInlineCurrentTime(inlineAudioRef.current?.currentTime || 0)}
            onEnded={() => setInlineIsPlaying(false)}
            onLoadedMetadata={(e) => {
              const d = e.target.duration;
              if (d && isFinite(d)) setInlineDuration(d);
            }}
            className="hidden"
          />

          {/* Play / Pause button with 44px min touch target */}
          <button
            type="button"
            onClick={handleToggleInlinePlay}
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-[#E04D75] text-white active:scale-95 transition-transform shadow-xs shrink-0 cursor-pointer"
            aria-label={inlineIsPlaying ? "Pause audio playback" : "Play audio playback"}
          >
            {inlineIsPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          {/* Waveform / Timeline Scrub Bar */}
          <div className="flex-1 flex flex-col gap-1 min-w-0">
            <input
              type="range"
              min={0}
              max={inlineDuration || 1}
              step={0.1}
              value={inlineCurrentTime}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setInlineCurrentTime(val);
                if (inlineAudioRef.current) inlineAudioRef.current.currentTime = val;
              }}
              className="w-full accent-[#E04D75] cursor-pointer h-1.5 bg-[#F3BDCB] dark:bg-[#3D2640] rounded-lg"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#7A526A] dark:text-[#F3B2C0]/70">
              <span>{formatTime(inlineCurrentTime)}</span>
              <span>{formatTime(inlineDuration)}</span>
            </div>
          </div>

          {/* Speed Toggle */}
          <button
            type="button"
            onClick={handleCycleInlineSpeed}
            className={`min-h-[40px] px-2.5 py-1 rounded-xl text-xs font-bold border active:scale-95 transition-transform shrink-0 cursor-pointer ${
              isDarkMode ? "bg-[#2C1A2E] text-[#F3B2C0] border-[#E04D75]/30" : "bg-white text-[#E04D75] border-[#F3BDCB] shadow-xs"
            }`}
          >
            {inlinePlaybackSpeed}x
          </button>
        </div>
      )}

      {/* ── STICKY RETRY TAKE ACTION BUTTON (Mobile Thumb Zone) ── */}
      {onRetry && (
        <div className="sticky bottom-0 pt-2 pb-0.5 mt-2 bg-inherit backdrop-blur-md z-10">
          <button
            type="button"
            onClick={onRetry}
            className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#E04D75] to-[#C83B61] text-white font-bold text-xs sm:text-sm tracking-wide shadow-md shadow-pink-500/20 active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>محاولة جديدة • Retry Take</span>
          </button>
        </div>
      )}

      {/* 4. Post-Recitation Feedback Banner */}
      <FeedbackBanner isDarkMode={isDarkMode} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN EXPORT: GradingCanvas — routes to Smart, Classic, Loading, or Empty state
// ─────────────────────────────────────────────────────────────────────────────
export default function GradingCanvas({
  evaluationResult,
  isLoading,
  error,
  isDarkMode = false,
  realTimeText = "",
  onCancel,
  onRetry,
  audioUrl,
}) {
  // Loading state (Screen 3: Audio Processing / Analysis State)
  if (isLoading) {
    return (
      <div
        className={`w-full border rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center min-h-[260px] sm:min-h-[280px] backdrop-blur-2xl transition-all shadow-lg ${
          isDarkMode ? "bg-[#1A0D14]/85 border-[#E04D75]/30 shadow-[#1A0D14]/60" : "bg-white/95 border-[#F3BDCB] shadow-pink-100/60"
        }`}
      >
        {/* Minimalist Mobile Loader with Spinning Gradient Ring & Pulsating Acoustic Wave */}
        <div className="relative flex items-center justify-center mb-5">
          {/* Smooth Spinning Gradient Ring */}
          <div className="w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-[#E04D75] via-[#F3B2C0] to-transparent animate-spin">
            <div className={`w-full h-full rounded-full ${isDarkMode ? "bg-[#1A0D14]" : "bg-white"}`} />
          </div>

          {/* Pulsating Acoustic Wave Indicator */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-9 h-9 rounded-full bg-[#E04D75]/15 flex items-center justify-center animate-pulse">
              <svg className="w-4 h-4 text-[#E04D75]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
              </svg>
            </div>
          </div>
        </div>

        {/* Crisp Bilingual Status Label */}
        <div className="text-center mb-4 space-y-1">
          <p className={`text-sm sm:text-base font-bold tracking-tight ${isDarkMode ? "text-[#FCE7EC]" : "text-[#2C1A2E]"}`} dir="rtl">
            جاري تحليل الصوت ومخارج الحروف...
          </p>
          <p className={`text-xs font-medium tracking-wide uppercase ${isDarkMode ? "text-[#F3B2C0]/70" : "text-[#7A526A]"}`}>
            Analyzing speech alignment &amp; phonetics...
          </p>
        </div>

        {realTimeText && realTimeText.trim() && (
          <div className="w-full mt-2 pt-3 border-t border-dashed border-[#F3BDCB]/50 dark:border-[#3D2640]/60 max-w-lg">
            <span className="text-[9px] font-bold tracking-widest text-[#7A526A] uppercase block mb-1 text-center">
              Streaming Audio Transcripts
            </span>
            <p
              className={`text-xs font-mono border rounded-xl p-2 px-2.5 leading-relaxed italic text-center ${
                isDarkMode ? "bg-[#1A0D14]/80 border-[#3D2640]/80 text-pink-400" : "bg-[#FCE7EC] border-[#F3BDCB]/60 text-pink-700"
              }`}
            >
              <span
                dir={containsArabic(realTimeText) ? "rtl" : "ltr"}
                className={`block ${containsArabic(realTimeText) ? "font-sans not-italic text-sm" : ""}`}
              >
                {`"${realTimeText}"`}
              </span>
            </p>
          </div>
        )}

        {/* Clean, Low-Emphasis Cancel Button */}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className={`mt-3 px-5 py-2 min-h-[44px] rounded-full text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
              isDarkMode
                ? "bg-[#2C1A2E]/60 border-[#E04D75]/25 text-[#F3B2C0]/80 hover:text-white hover:bg-[#E04D75]/15"
                : "bg-white/80 border-[#F3BDCB] text-[#7A526A] hover:text-[#2C1A2E] hover:bg-[#FCE7EC] shadow-xs"
            }`}
          >
            <span>إلغاء التحليل • Cancel</span>
          </button>
        )}
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className={`w-full border rounded-2xl p-5 flex flex-col items-center justify-center min-h-[220px] text-center backdrop-blur-xl ${isDarkMode ? "bg-rose-950/20 border-rose-900/40 text-rose-200" : "bg-rose-50/60 border-rose-200 text-rose-900"
          }`}
      >
        <div className="w-9 h-9 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-2.5">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.8}
            stroke="currentColor"
            className="w-4 h-4 text-rose-500"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
            />
          </svg>
        </div>
        <h5 className="font-bold text-xs uppercase tracking-widest mb-1 text-rose-400">Evaluation Interface Halted</h5>
        <p className={`text-xs max-w-xs leading-relaxed ${isDarkMode ? "text-rose-300/70" : "text-rose-700"}`}>{error}</p>
      </div>
    );
  }

  // Empty state
  if (!evaluationResult) {
    return (
      <div
        className={`w-full border border-dashed rounded-2xl p-5 flex flex-col items-center justify-center min-h-[200px] text-center ${isDarkMode ? "bg-[#1A0D14]/20 border-[#3D2640]/80" : "bg-[#FCE7EC]/50 border-[#F3BDCB]"
          }`}
      >
        {!realTimeText && (
          <div
            className={`w-9 h-9 rounded-full border flex items-center justify-center font-bold text-xs mb-2.5 ${isDarkMode ? "bg-[#2C1A2E]/80 border-[#3D2640] text-[#7A526A]" : "bg-[#F9E0E7] border-[#F3BDCB] text-[#7A526A]"
              }`}
          >
            i
          </div>
        )}
        <p className={`text-xs font-medium max-w-xs ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"} ${realTimeText ? "mb-2.5" : ""}`}>
          {realTimeText ? "Listening to audio input stream..." : "Your graded evaluation overview will display here automatically."}
        </p>

        {realTimeText && (
          <div className="w-full mt-2 max-w-lg">
            <span className="text-[9px] font-bold tracking-widest text-[#7A526A] uppercase block mb-1">Live Speech Stream</span>
            <p
              className={`text-xs font-mono border rounded-xl p-2 px-2.5 leading-relaxed italic ${isDarkMode ? "bg-[#1A0D14]/80 border-[#3D2640]/80 text-pink-400" : "bg-[#FCE7EC] border-[#F3BDCB]/60 text-pink-700"
                }`}
            >
              <span
                dir={containsArabic(realTimeText) ? "rtl" : "ltr"}
                className={`block ${containsArabic(realTimeText) ? "font-sans not-italic text-sm text-right" : ""}`}
              >
                {`"${realTimeText}"`}
              </span>
            </p>
          </div>
        )}
      </div>
    );
  }

  // Route to Smart or Classic view
  if (evaluationResult.is_smart) {
    return <SmartResultView evaluationResult={evaluationResult} isDarkMode={isDarkMode} onRetry={onRetry} />;
  }

  return (
    <ClassicResultView
      evaluationResult={evaluationResult}
      isDarkMode={isDarkMode}
      realTimeText={realTimeText}
      onRetry={onRetry}
      audioUrl={audioUrl}
    />
  );
}