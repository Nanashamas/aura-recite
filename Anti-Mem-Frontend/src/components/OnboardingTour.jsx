"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { ArrowRight, ArrowLeft, X, Sparkles, Check } from "lucide-react";
import { playTapSound } from "@/lib/soundFx";

export const TOUR_STORAGE_KEY = "aura_recite_onboarding_completed";

export const TOUR_STEPS = [
  {
    id: 1,
    title: "Choose Your Learning Mode",
    badge: "Navigation Modes",
    targetId: "tour-step-navigation-modes",
    fallbackId: "mode-batch-btn",
    items: [
      {
        label: "Batch",
        desc: "Record complete voice note for full evaluation after you finish speaking.",
      },
      {
        label: "Live",
        desc: "Receive real-time, word-by-word streaming feedback as you recite out loud.",
      },
      {
        label: "Practice",
        desc: "Play interactive memory games, fill in blanks, and unscramble sentences to solidify memorization.",
      },
    ],
  },
  {
    id: 2,
    title: "Study Material & Camera Upload",
    badge: "Reference Input",
    targetId: "tour-step-study-material",
    fallbackId: "reference-text-input",
    message:
      "Paste your reference text, upload Word (.docx) or PDF files, or instantly snap live photos of printed study notes using your device's camera.",
  },
  {
    id: 3,
    title: "Verification Rigor Modes",
    badge: "Acoustic Standards",
    targetId: "tour-step-rigor-modes",
    fallbackId: "modern-upload-plus-btn",
    message:
      "Tailor verification to your goal: Strict for word-for-word recall, Semantic for pause-tolerant natural pacing, or Smart AI for deep conceptual grading.",
  },
  {
    id: 4,
    title: "Recitation Recording",
    badge: "Microphone Engine",
    targetId: "tour-step-mic-btn",
    fallbackId: "modern-upload-plus-btn",
    message:
      "Tap the microphone button and recite aloud. You'll receive instant phonetic alignment, acoustic scoring, and word-by-word feedback.",
  },
  {
    id: 5,
    title: "Practice & Quiz Arena",
    badge: "Active Recall",
    targetId: "tour-step-practice-banner",
    fallbackId: "mode-practice-btn",
    message:
      "Reinforce memory before final recitation! Practice problem words with interactive drag-and-drop sentence assembly and 3-step disappearing text.",
  },
];

export default function OnboardingTour({
  isOpen,
  onClose,
  onStepChange,
  isDarkMode = false,
}) {
  const [currentStep, setCurrentStep] = useState(1);
  const [targetRect, setTargetRect] = useState(null);
  const cardRef = useRef(null);

  // Locate the target DOM element and its bounding rect
  const updateRect = useCallback(() => {
    const step = TOUR_STEPS[currentStep - 1];
    if (!step) return;

    let el = document.getElementById(step.targetId);
    if (!el && step.fallbackId) {
      el = document.getElementById(step.fallbackId);
    }

    if (el) {
      // If element is partially outside the viewport, scroll into view
      const elRect = el.getBoundingClientRect();
      const inViewport = (
        elRect.top >= 20 &&
        elRect.bottom <= (window.innerHeight || document.documentElement.clientHeight) - 20
      );
      if (!inViewport) {
        try {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch {
          // ignore scroll errors
        }
      }

      const rect = el.getBoundingClientRect();
      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
      });
    } else {
      // Centered fallback if element not found
      setTargetRect({
        top: window.innerHeight / 2 - 60,
        left: window.innerWidth / 2 - 150,
        width: 300,
        height: 120,
        bottom: window.innerHeight / 2 + 60,
        right: window.innerWidth / 2 + 150,
      });
    }
  }, [currentStep]);

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setCurrentStep(1);
    }
  }

  useEffect(() => {
    if (!isOpen) return;

    const rafId = requestAnimationFrame(() => {
      updateRect();
    });

    const handleResize = () => updateRect();
    const handleScroll = () => updateRect();

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);

    const timer1 = setTimeout(updateRect, 80);
    const timer2 = setTimeout(updateRect, 300);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [isOpen, currentStep, updateRect]);

  const handleNext = () => {
    playTapSound();
    if (currentStep < TOUR_STEPS.length) {
      const nextStep = currentStep + 1;
      setCurrentStep(nextStep);
      onStepChange?.(nextStep);
    } else {
      // Completed Tour permanently
      if (typeof window !== "undefined") {
        localStorage.setItem(TOUR_STORAGE_KEY, "true");
      }
      onClose();
    }
  };

  const handleBack = () => {
    playTapSound();
    if (currentStep > 1) {
      const prevStep = currentStep - 1;
      setCurrentStep(prevStep);
      onStepChange?.(prevStep);
    }
  };

  const handleSkip = () => {
    playTapSound();
    if (typeof window !== "undefined") {
      localStorage.setItem(TOUR_STORAGE_KEY, "true");
    }
    onClose();
  };

  if (!isOpen) return null;

  const currentStepData = TOUR_STEPS[currentStep - 1] || TOUR_STEPS[0];
  const pad = 8;
  const isTargetBelow = targetRect ? targetRect.top > window.innerHeight / 2 : false;

  // Calculate position of the floating tour card
  let cardStyle = {};
  if (targetRect) {
    const cardWidth = 440;
    let cardLeft = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    // Keep card horizontally within screen bounds
    cardLeft = Math.max(16, Math.min(cardLeft, window.innerWidth - cardWidth - 16));

    if (isTargetBelow) {
      // Place above target
      cardStyle = {
        bottom: window.innerHeight - targetRect.top + 16,
        left: cardLeft,
        maxWidth: "min(440px, 92vw)",
      };
    } else {
      // Place below target
      cardStyle = {
        top: targetRect.bottom + 16,
        left: cardLeft,
        maxWidth: "min(440px, 92vw)",
      };
    }
  }

  return (
    <div
      id="onboarding-tour-root"
      className="fixed inset-0 z-[100] overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Onboarding Tour"
    >
      {/* ── SOFT FROSTED OVERLAY WITH SPOTLIGHT CUTOUT ─────────── */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-auto"
        onClick={handleNext}
      >
        <defs>
          <mask id="aura-spotlight-mask">
            {/* White reveals the dark overlay */}
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {/* Black cuts out the illuminated spotlight hole */}
            {targetRect && (
              <rect
                x={targetRect.left - pad}
                y={targetRect.top - pad}
                width={Math.max(10, targetRect.width + pad * 2)}
                height={Math.max(10, targetRect.height + pad * 2)}
                rx="20"
                ry="20"
                fill="black"
              />
            )}
          </mask>
        </defs>

        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(26, 13, 20, 0.72)"
          mask="url(#aura-spotlight-mask)"
          className="backdrop-blur-[3px] transition-all duration-300"
        />
      </svg>

      {/* ── GLOWING PINK SPOTLIGHT FRAME ───────────────────────── */}
      {targetRect && (
        <div
          className="fixed pointer-events-none rounded-2xl border-2 border-[#E04D75] transition-all duration-500 ease-out z-[101]"
          style={{
            top: targetRect.top - pad,
            left: targetRect.left - pad,
            width: targetRect.width + pad * 2,
            height: targetRect.height + pad * 2,
            boxShadow:
              "0 0 0 2px rgba(243, 178, 192, 0.4), 0 0 28px rgba(224, 77, 117, 0.65)",
          }}
        >
          <span className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-[#E04D75] animate-ping" />
        </div>
      )}

      {/* ── FLOATING TOUR CARD ─────────────────────────────────── */}
      <div
        ref={cardRef}
        className="fixed z-[102] transition-all duration-300 ease-out fade-slide-up"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`w-full rounded-3xl border transition-all shadow-2xl p-5 sm:p-6 backdrop-blur-2xl ${
            isDarkMode
              ? "border-[#E04D75]/40 shadow-[0_12px_45px_rgba(224,77,117,0.25)]"
              : "border-[#F3BDCB] shadow-[0_16px_50px_rgba(44,26,46,0.18)]"
          }`}
          style={{
            backgroundColor: isDarkMode ? "rgba(26, 13, 20, 0.96)" : "#FFFFFF",
            color: isDarkMode ? "#FFF0F4" : "#1A0D14",
          }}
        >
          {/* Card Top: Step Badge & Skip Action */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-[#FCE7EC] text-[#E04D75] border border-[#F3BDCB]">
                <Sparkles className="w-3 h-3 text-[#E04D75]" />
                Step {currentStep} of {TOUR_STEPS.length}
              </span>
              <span
                className="text-[10px] font-bold uppercase tracking-wider hidden sm:inline"
                style={{ color: isDarkMode ? "#F3BDCB" : "#7A526A" }}
              >
                {currentStepData.badge}
              </span>
            </div>

            <button
              id="tour-skip-btn"
              onClick={handleSkip}
              className="text-xs font-bold hover:text-[#E04D75] transition-colors cursor-pointer px-1 py-0.5"
              style={{ color: isDarkMode ? "#F3BDCB" : "#7A526A" }}
              title="Skip tour permanently"
            >
              Skip
            </button>
          </div>

          {/* Title — Enforce bold, dark, crystal-clear color */}
          <h3
            className="text-base sm:text-lg font-black tracking-tight mb-2.5"
            style={{ color: isDarkMode ? "#FFF0F4" : "#1A0D14" }}
          >
            {currentStepData.title}
          </h3>

          {/* Structured Items List (Step 1) */}
          {currentStepData.items && (
            <div className="flex flex-col gap-2.5 mb-5">
              {currentStepData.items.map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs sm:text-[13px] leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E04D75] mt-1.5 shrink-0" />
                  <div className="leading-snug">
                    <strong
                      className="font-black"
                      style={{ color: isDarkMode ? "#FFFFFF" : "#1A0D14" }}
                    >
                      {item.label}:{" "}
                    </strong>
                    <span
                      className="font-semibold"
                      style={{ color: isDarkMode ? "#F3BDCB" : "#4A283C" }}
                    >
                      {item.desc}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Single Description Message (Other steps) */}
          {currentStepData.message && (
            <p
              className="text-xs sm:text-sm leading-relaxed mb-5 font-semibold"
              style={{ color: isDarkMode ? "#F3BDCB" : "#4A283C" }}
            >
              {currentStepData.message}
            </p>
          )}

          {/* Card Controls & Step Dots */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#F3BDCB]/50">
            {/* 4 Progress Dots */}
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((s, idx) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all duration-300 ${idx + 1 === currentStep
                      ? "w-6 bg-[#E04D75]"
                      : idx + 1 < currentStep
                        ? "w-1.5 bg-[#E04D75]/60"
                        : "w-1.5 bg-[#F3BDCB]"
                    }`}
                />
              ))}
            </div>

            {/* Actions: Back & Next / Got It */}
            <div className="flex items-center gap-2">
              {currentStep > 1 && (
                <button
                  id="tour-back-btn"
                  onClick={handleBack}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${isDarkMode
                      ? "border-white/10 text-[#F3B2C0] hover:bg-white/10"
                      : "border-[#F3BDCB] text-[#7A526A] hover:bg-[#FCE7EC] hover:text-[#2C1A2E]"
                    }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                id="tour-next-btn"
                onClick={handleNext}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E04D75] hover:bg-[#C83B61] text-white shadow-md shadow-[#E04D75]/30 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
              >
                {currentStep === TOUR_STEPS.length ? (
                  <>
                    <span>Start Reciting</span>
                    <Check className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
