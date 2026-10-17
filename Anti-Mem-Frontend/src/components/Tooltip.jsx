"use client";

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";

// Safe layout effect for SSR compatibility
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export default function Tooltip({
  text,
  children,
  position = "top",
  delay = 200,
  className = "",
}) {
  const [isVisible, setIsVisible] = useState(false);
  const [isCalculated, setIsCalculated] = useState(false);
  const [coords, setCoords] = useState({
    shiftX: 0,
    shiftY: 0,
    arrowOffset: null,
    actualPosition: position,
  });

  const containerRef = useRef(null);
  const tooltipRef = useRef(null);
  const timeoutRef = useRef(null);
  const isTouchRef = useRef(false);
  const touchTimeoutRef = useRef(null);

  // Check if current device/browser supports true mouse/trackpad hover
  const isHoverSupported = useCallback(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }, []);

  const showTooltip = useCallback(
    (e) => {
      // 1. Immediately ignore if a touch event was triggered (mobile screen tap)
      if (isTouchRef.current) return;
      // 2. Ignore if pointer event type is touch
      if (e && e.pointerType === "touch") return;
      // 3. Never trigger on devices that lack fine hover capability (phones, touch-only tablets)
      if (!isHoverSupported()) return;

      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        setIsCalculated(false);
        setIsVisible(true);
      }, delay);
    },
    [delay, isHoverSupported]
  );

  const hideTooltip = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsVisible(false);
    setIsCalculated(false);
  }, []);

  // Mobile touch handlers to completely avoid stuck tooltips on mobile taps
  const handleTouchStart = useCallback(() => {
    isTouchRef.current = true;
    hideTooltip();
    if (touchTimeoutRef.current) clearTimeout(touchTimeoutRef.current);
    // Keep touch flag active for 1.2s to absorb synthetic mouseenter & focus events
    touchTimeoutRef.current = setTimeout(() => {
      isTouchRef.current = false;
    }, 1200);
  }, [hideTooltip]);

  const handleTouchEnd = useCallback(() => {
    hideTooltip();
  }, [hideTooltip]);

  // Dynamically calculate bounding box to prevent cut-off at screen edges
  const updatePosition = useCallback(() => {
    if (!containerRef.current || !tooltipRef.current) return;

    const cRect = containerRef.current.getBoundingClientRect();
    const tRect = tooltipRef.current.getBoundingClientRect();
    const screenPadding = 12; // 12px margin from screen edges
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let actualPosition = position;

    // Flip vertical position if cut off at top or bottom
    if (position === "top") {
      const topSpace = cRect.top - tRect.height - 8;
      if (topSpace < screenPadding && cRect.bottom + tRect.height + 8 < viewportHeight - screenPadding) {
        actualPosition = "bottom";
      }
    } else if (position === "bottom") {
      const bottomSpace = viewportHeight - (cRect.bottom + tRect.height + 8);
      if (bottomSpace < screenPadding && cRect.top - tRect.height - 8 > screenPadding) {
        actualPosition = "top";
      }
    } else if (position === "left") {
      const leftSpace = cRect.left - tRect.width - 8;
      if (leftSpace < screenPadding && cRect.right + tRect.width + 8 < viewportWidth - screenPadding) {
        actualPosition = "right";
      }
    } else if (position === "right") {
      const rightSpace = viewportWidth - (cRect.right + tRect.width + 8);
      if (rightSpace < screenPadding && cRect.left - tRect.width - 8 > screenPadding) {
        actualPosition = "left";
      }
    }

    let shiftX = 0;
    let shiftY = 0;
    let arrowOffset = null;

    if (actualPosition === "top" || actualPosition === "bottom") {
      // Natural horizontal center of trigger
      const cCenterX = cRect.left + cRect.width / 2;
      const naturalLeft = cCenterX - tRect.width / 2;
      const naturalRight = cCenterX + tRect.width / 2;

      const minLeft = screenPadding;
      const maxRight = viewportWidth - screenPadding;

      if (naturalRight > maxRight) {
        shiftX = maxRight - naturalRight;
      } else if (naturalLeft < minLeft) {
        shiftX = minLeft - naturalLeft;
      }

      // Arrow position relative to the shifted tooltip box
      const rawArrowX = tRect.width / 2 - shiftX;
      // Clamp arrow so it doesn't spill past rounded corners
      const minArrowX = 14;
      const maxArrowX = Math.max(minArrowX, tRect.width - 14);
      arrowOffset = Math.min(Math.max(rawArrowX, minArrowX), maxArrowX);
    } else {
      // Natural vertical center of trigger for left/right
      const cCenterY = cRect.top + cRect.height / 2;
      const naturalTop = cCenterY - tRect.height / 2;
      const naturalBottom = cCenterY + tRect.height / 2;

      const minTop = screenPadding;
      const maxBottom = viewportHeight - screenPadding;

      if (naturalBottom > maxBottom) {
        shiftY = maxBottom - naturalBottom;
      } else if (naturalTop < minTop) {
        shiftY = minTop - naturalTop;
      }

      const rawArrowY = tRect.height / 2 - shiftY;
      const minArrowY = 10;
      const maxArrowY = Math.max(minArrowY, tRect.height - 10);
      arrowOffset = Math.min(Math.max(rawArrowY, minArrowY), maxArrowY);
    }

    setCoords({
      shiftX,
      shiftY,
      arrowOffset,
      actualPosition,
    });
    setIsCalculated(true);
  }, [position]);

  // Recalculate on appearance, resize, or scroll
  useIsomorphicLayoutEffect(() => {
    if (isVisible) {
      updatePosition();
      const handleResizeOrScroll = () => updatePosition();
      window.addEventListener("resize", handleResizeOrScroll);
      window.addEventListener("scroll", handleResizeOrScroll, { passive: true });
      return () => {
        window.removeEventListener("resize", handleResizeOrScroll);
        window.removeEventListener("scroll", handleResizeOrScroll);
      };
    } else {
      setIsCalculated(false);
    }
  }, [isVisible, updatePosition]);

  // Dismiss on Escape key
  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") hideTooltip();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isVisible, hideTooltip]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (touchTimeoutRef.current) clearTimeout(touchTimeoutRef.current);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center justify-center ${className}`}
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocus={showTooltip}
      onBlur={hideTooltip}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {children}
      {isVisible && text && (
        <div
          ref={tooltipRef}
          role="tooltip"
          className={`absolute z-50 pointer-events-none w-max max-w-[min(280px,calc(100vw-24px))] sm:max-w-xs px-2.5 py-1.5 rounded-lg text-[11px] font-medium leading-tight text-white bg-[#2C1A2E] border border-[#523356] shadow-xl whitespace-normal break-words text-center transition-opacity duration-150 ${
            isCalculated ? "opacity-100" : "opacity-0"
          } ${
            coords.actualPosition === "top"
              ? "bottom-full mb-2"
              : coords.actualPosition === "bottom"
              ? "top-full mt-2"
              : coords.actualPosition === "left"
              ? "right-full mr-2"
              : "left-full ml-2"
          }`}
          style={{
            boxShadow: "0 8px 24px rgba(44, 26, 46, 0.45)",
            ...(coords.actualPosition === "top" || coords.actualPosition === "bottom"
              ? {
                  left: "50%",
                  transform: `translateX(calc(-50% + ${coords.shiftX}px))`,
                }
              : {
                  top: "50%",
                  transform: `translateY(calc(-50% + ${coords.shiftY}px))`,
                }),
          }}
        >
          <span>{text}</span>
          <div
            className={`absolute border-4 border-transparent ${
              coords.actualPosition === "top"
                ? "top-full border-t-[#2C1A2E]"
                : coords.actualPosition === "bottom"
                ? "bottom-full border-b-[#2C1A2E]"
                : coords.actualPosition === "left"
                ? "left-full border-l-[#2C1A2E]"
                : "right-full border-r-[#2C1A2E]"
            }`}
            style={
              coords.actualPosition === "top" || coords.actualPosition === "bottom"
                ? {
                    left: coords.arrowOffset !== null ? `${coords.arrowOffset}px` : "50%",
                    transform: "translateX(-50%)",
                  }
                : {
                    top: coords.arrowOffset !== null ? `${coords.arrowOffset}px` : "50%",
                    transform: "translateY(-50%)",
                  }
            }
          />
        </div>
      )}
    </div>
  );
}
