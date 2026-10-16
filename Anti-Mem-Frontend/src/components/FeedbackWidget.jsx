"use client";

import React from "react";

export default function FeedbackWidget({
  formId = "D4Lgrq",
  isDarkMode = false,
  variant = "inline",
}) {
  const openFeedback = () => {
    if (typeof window !== "undefined") {
      if (window.Tally) {
        window.Tally.openPopup(formId, {
          layout: "modal",
          width: 600,
          autoClose: 3000,
        });
      } else {
        // Fallback: Opens form in new tab if script was blocked
        window.open(`https://tally.so/r/${formId}`, "_blank");
      }
    }
  };

  if (variant === "floating") {
    return (
      <button
        id="floating-beta-feedback-btn"
        type="button"
        onClick={openFeedback}
        title="Beta Feedback"
        aria-label="Beta Feedback"
        className="fixed bottom-24 right-4 sm:right-6 z-40 w-10 h-10 sm:w-auto sm:h-auto sm:px-4 sm:py-2.5 rounded-full bg-[#E04D75] text-white font-medium text-xs tracking-wide shadow-lg shadow-pink-600/25 hover:bg-[#C83B61] hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 border border-pink-400/30 cursor-pointer"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="w-5 h-5 sm:w-4 sm:h-4 shrink-0"
        >
          <path
            fillRule="evenodd"
            d="M4.804 21.644A6.707 6.707 0 0 0 6 21.75a6.721 6.721 0 0 0 3.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 0 1-.814 1.686.75.75 0 0 0 .44 1.223ZM8.25 10.875a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Zm4.875-1.125a1.125 1.125 0 1 1-2.25 0 1.125 1.125 0 0 1 2.25 0Zm3.75 1.125a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Z"
            clipRule="evenodd"
          />
        </svg>
        <span className="hidden sm:inline font-semibold">Beta Feedback</span>
      </button>
    );
  }

  return (
    <button
      id="inline-beta-feedback-btn"
      type="button"
      onClick={openFeedback}
      title="Share Beta Feedback"
      aria-label="Share Beta Feedback"
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold transition-all duration-200 border cursor-pointer hover:scale-105 active:scale-95 shrink-0 ${
        isDarkMode
          ? "bg-[#E04D75]/15 border-[#E04D75]/35 text-[#F3B2C0] hover:bg-[#E04D75]/25 hover:text-white"
          : "bg-[#FCE7EC] border-[#F3BDCB] text-[#E04D75] hover:bg-[#F3BDCB]/60 shadow-xs"
      }`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="currentColor"
        className="w-3 h-3 text-[#E04D75] shrink-0"
      >
        <path
          fillRule="evenodd"
          d="M4.804 21.644A6.707 6.707 0 0 0 6 21.75a6.721 6.721 0 0 0 3.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 0 1-.814 1.686.75.75 0 0 0 .44 1.223ZM8.25 10.875a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Zm4.875-1.125a1.125 1.125 0 1 1-2.25 0 1.125 1.125 0 0 1 2.25 0Zm3.75 1.125a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Z"
          clipRule="evenodd"
        />
      </svg>
      <span>Beta Feedback</span>
    </button>
  );
}