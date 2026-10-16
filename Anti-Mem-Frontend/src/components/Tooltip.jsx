"use client";

import React, { useState, useRef, useEffect } from "react";

export default function Tooltip({
  text,
  children,
  position = "top",
  delay = 280,
  className = "",
}) {
  const [isVisible, setIsVisible] = useState(false);
  const timeoutRef = useRef(null);

  const showTooltip = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, delay);
  };

  const hideTooltip = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsVisible(false);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocus={showTooltip}
      onBlur={hideTooltip}
    >
      {children}
      {isVisible && text && (
        <div
          role="tooltip"
          className={`absolute z-50 pointer-events-none whitespace-nowrap px-2.5 py-1.5 rounded-lg text-[11px] font-medium leading-tight text-white bg-[#2C1A2E] border border-[#523356] shadow-xl fade-slide-up transition-opacity duration-200 ${
            position === "top"
              ? "bottom-full left-1/2 -translate-x-1/2 mb-2"
              : position === "bottom"
              ? "top-full left-1/2 -translate-x-1/2 mt-2"
              : position === "left"
              ? "right-full top-1/2 -translate-y-1/2 mr-2"
              : "left-full top-1/2 -translate-y-1/2 ml-2"
          }`}
          style={{
            boxShadow: "0 8px 24px rgba(44, 26, 46, 0.45)",
          }}
        >
          <span>{text}</span>
          <div
            className={`absolute border-4 border-transparent ${
              position === "top"
                ? "top-full left-1/2 -translate-x-1/2 border-t-[#2C1A2E]"
                : position === "bottom"
                ? "bottom-full left-1/2 -translate-x-1/2 border-b-[#2C1A2E]"
                : position === "left"
                ? "left-full top-1/2 -translate-y-1/2 border-l-[#2C1A2E]"
                : "right-full top-1/2 -translate-y-1/2 border-r-[#2C1A2E]"
            }`}
          />
        </div>
      )}
    </div>
  );
}
