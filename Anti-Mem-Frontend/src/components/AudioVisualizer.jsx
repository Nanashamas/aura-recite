"use client";

import React, { useRef, useEffect, useState, useCallback } from "react";
import { Mic } from "lucide-react";

/**
 * Real-time dynamic audio visualizer for Batch and Live recitation modes.
 *
 * Highlights:
 * - 60fps GPU-accelerated Canvas rendering (zero React re-renders on audio frames).
 * - Calibrated voice detection: flat resting line on silence, bouncing dynamic waveform on voice.
 * - Smooth exponential attack & decay between words for an organic Gemini-style aesthetic.
 * - Zero audio feedback: streams are routed strictly to AnalyserNode, never audioContext.destination.
 * - Clear, lively "Listening..." status cue.
 */
export default function AudioVisualizer({
  stream = null,
  isActive = false,
  isPaused = false,
  isDarkMode = false,
  height = 32,
  barCount = 28,
  minBarHeight = 2.5,
  isSpeaking: externalIsSpeaking = undefined,
  showStatusCue = false,
  className = "",
  onSpeakingChange = null,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  // Audio pipeline refs
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const animationFrameRef = useRef(null);

  // Bar height interpolation buffers
  const currentHeightsRef = useRef(new Float32Array(barCount).fill(minBarHeight));
  const isSpeakingRef = useRef(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const effectiveIsSpeaking = externalIsSpeaking !== undefined ? externalIsSpeaking : isSpeaking;

  // Safely cleanup Web Audio nodes
  const cleanupAudioPipeline = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch (e) {
        // Source already disconnected
      }
      sourceRef.current = null;
    }
    analyserRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }, []);

  // Update speaking state with debounce for UI stability
  const updateSpeakingState = useCallback((speaking) => {
    if (isSpeakingRef.current !== speaking) {
      isSpeakingRef.current = speaking;
      setIsSpeaking(speaking);
      if (onSpeakingChange) {
        onSpeakingChange(speaking);
      }
    }
  }, [onSpeakingChange]);

  // Helper to draw horizontal bars centered vertically
  const drawBars = useCallback((ctx, width, drawHeight, heights) => {
    const centerY = drawHeight / 2;
    const barW = Math.max(2, Math.min(4, (width - (barCount - 1) * 2.5) / barCount));
    const gap = Math.max(1.5, (width - barCount * barW) / (barCount - 1));
    const totalW = barCount * barW + (barCount - 1) * gap;
    const startX = Math.max(0, (width - totalW) / 2);

    // Dynamic gradient
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    if (isDarkMode) {
      gradient.addColorStop(0, "#FF7597");
      gradient.addColorStop(0.5, "#E04D75");
      gradient.addColorStop(1, "#FF7597");
    } else {
      gradient.addColorStop(0, "#E04D75");
      gradient.addColorStop(0.5, "#C83B61");
      gradient.addColorStop(1, "#E04D75");
    }

    ctx.fillStyle = gradient;

    for (let i = 0; i < barCount; i++) {
      const h = Math.max(minBarHeight, heights[i]);
      const x = startX + i * (barW + gap);
      const y = centerY - h / 2;
      const radius = barW / 2;

      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barW, h, radius);
      } else {
        ctx.rect(x, y, barW, h);
      }
      ctx.fill();
    }
  }, [barCount, minBarHeight, isDarkMode]);

  // Draw resting flat line when idle or unmounted
  const drawFlatLine = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const displayWidth = container.clientWidth || 200;
    const displayHeight = height;

    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, displayWidth, displayHeight);

    const flatHeights = new Float32Array(barCount).fill(minBarHeight);
    drawBars(ctx, displayWidth, displayHeight, flatHeights);
    ctx.restore();
  }, [height, barCount, minBarHeight, drawBars]);

  // Audio Analysis & Render Loop
  useEffect(() => {
    if (!isActive) {
      cleanupAudioPipeline();
      updateSpeakingState(false);
      drawFlatLine();
      return;
    }

    let isMounted = true;

    // SCENARIO 1: Simulated / Lifecycle Event-Driven Animation (Sole Access to Hardware Mic in Live Mode)
    if (!stream) {
      cleanupAudioPipeline();
      updateSpeakingState(effectiveIsSpeaking);
      let phase = 0;

      const renderSimulatedFrame = () => {
        if (!isMounted) return;

        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) {
          animationFrameRef.current = requestAnimationFrame(renderSimulatedFrame);
          return;
        }

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        const displayWidth = container.clientWidth || 200;
        const displayHeight = height;

        if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
          canvas.width = displayWidth * dpr;
          canvas.height = displayHeight * dpr;
        }

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, displayWidth, displayHeight);

        if (isPaused) {
          for (let i = 0; i < barCount; i++) {
            currentHeightsRef.current[i] += (minBarHeight - currentHeightsRef.current[i]) * 0.2;
          }
          drawBars(ctx, displayWidth, displayHeight, currentHeightsRef.current);
          animationFrameRef.current = requestAnimationFrame(renderSimulatedFrame);
          ctx.restore();
          return;
        }

        phase += 0.08;
        const maxBarH = displayHeight * 0.9;

        for (let i = 0; i < barCount; i++) {
          const normPos = (i - (barCount - 1) / 2) / ((barCount - 1) / 2);
          const centerBell = Math.max(0.35, 1 - 0.55 * Math.pow(normPos, 2));

          let targetH;
          if (effectiveIsSpeaking) {
            const wave1 = Math.sin(phase * 2.2 + i * 0.5);
            const wave2 = Math.cos(phase * 1.6 - i * 0.35);
            const energy = Math.abs(wave1 * 0.6 + wave2 * 0.4);
            targetH = minBarHeight + energy * (maxBarH - minBarHeight) * centerBell * 1.3;
            targetH = Math.min(maxBarH, Math.max(minBarHeight, targetH));
          } else {
            // Gentle rhythmic breathing pulse while listening
            const gentlePulse = Math.sin(phase + i * 0.25) * 0.5 + 0.5;
            targetH = minBarHeight + gentlePulse * 3.8 * centerBell;
          }

          const currentH = currentHeightsRef.current[i];
          if (targetH > currentH) {
            currentHeightsRef.current[i] = currentH + (targetH - currentH) * 0.4;
          } else {
            currentHeightsRef.current[i] = currentH + (targetH - currentH) * 0.18;
          }
        }

        drawBars(ctx, displayWidth, displayHeight, currentHeightsRef.current);
        ctx.restore();

        animationFrameRef.current = requestAnimationFrame(renderSimulatedFrame);
      };

      renderSimulatedFrame();

      return () => {
        isMounted = false;
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = null;
        }
      };
    }

    // SCENARIO 2: Real Audio Stream via Web Audio API (e.g., Batch Mode)
    try {
      cleanupAudioPipeline();

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        drawFlatLine();
        return;
      }

      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;

      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      analyserRef.current = analyser;

      // Connect mic stream strictly to analyser (NEVER destination to avoid speaker feedback)
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      sourceRef.current = source;

      const bufferLength = analyser.frequencyBinCount; // 128 bins
      const frequencyData = new Uint8Array(bufferLength);

      // Animation Loop
      const renderFrame = () => {
        if (!isMounted) return;

        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) {
          animationFrameRef.current = requestAnimationFrame(renderFrame);
          return;
        }

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Ensure canvas width matches container with devicePixelRatio for Retina crispness
        const dpr = window.devicePixelRatio || 1;
        const displayWidth = container.clientWidth || 200;
        const displayHeight = height;

        if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
          canvas.width = displayWidth * dpr;
          canvas.height = displayHeight * dpr;
        }

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, displayWidth, displayHeight);

        // If paused, drop smoothly to resting line
        if (isPaused) {
          updateSpeakingState(false);
          for (let i = 0; i < barCount; i++) {
            currentHeightsRef.current[i] += (minBarHeight - currentHeightsRef.current[i]) * 0.2;
          }
          drawBars(ctx, displayWidth, displayHeight, currentHeightsRef.current);
          animationFrameRef.current = requestAnimationFrame(renderFrame);
          ctx.restore();
          return;
        }

        // Read frequency data
        analyser.getByteFrequencyData(frequencyData);

        // Human vocal band energy (approx 100 Hz to 3500 Hz, bins 2 to 45)
        const startBin = 2;
        const endBin = Math.min(48, bufferLength);
        let vocalSum = 0;
        for (let b = startBin; b < endBin; b++) {
          vocalSum += frequencyData[b];
        }
        const avgVocalEnergy = vocalSum / (endBin - startBin); // 0 - 255

        // Silence vs speech threshold: ambient noise floor is typically < 7.5
        const speechThreshold = 7.5;
        const isVoiceDetected = avgVocalEnergy > speechThreshold;
        updateSpeakingState(isVoiceDetected);

        const maxBarH = displayHeight * 0.92;

        for (let i = 0; i < barCount; i++) {
          let targetH = minBarHeight;

          if (isVoiceDetected) {
            // Symmetrical vocal envelope (highest in center, tapering organically at ends like Gemini)
            const normPos = (i - (barCount - 1) / 2) / ((barCount - 1) / 2);
            const centerBell = Math.max(0.4, 1 - 0.55 * Math.pow(normPos, 2));

            // Map bar index to frequency spectrum
            const binIdx = Math.min(
              bufferLength - 1,
              Math.floor(startBin + (i / barCount) * (endBin - startBin))
            );
            const binVal = frequencyData[binIdx] || 0;

            // Blend local frequency band with global speech loudness
            const barEnergy = (binVal * 0.65 + avgVocalEnergy * 0.35) / 255;
            targetH = minBarHeight + barEnergy * (maxBarH - minBarHeight) * centerBell * 1.4;
            targetH = Math.min(maxBarH, targetH);
          }

          const currentH = currentHeightsRef.current[i];
          if (targetH > currentH) {
            // Fast attack on speech (responsive rhythm)
            currentHeightsRef.current[i] = currentH + (targetH - currentH) * 0.45;
          } else {
            // Smooth natural decay when pausing
            currentHeightsRef.current[i] = currentH + (targetH - currentH) * 0.18;
          }
        }

        drawBars(ctx, displayWidth, displayHeight, currentHeightsRef.current);
        ctx.restore();

        animationFrameRef.current = requestAnimationFrame(renderFrame);
      };

      renderFrame();
    } catch (err) {
      console.warn("[AudioVisualizer] Failed to initialize AudioContext:", err);
      drawFlatLine();
    }

    return () => {
      isMounted = false;
      cleanupAudioPipeline();
    };
  }, [isActive, stream, isPaused, effectiveIsSpeaking, barCount, minBarHeight, height, cleanupAudioPipeline, updateSpeakingState, drawBars, drawFlatLine]);

  // Render resting line on initial layout mount or window resize
  useEffect(() => {
    drawFlatLine();
    const handleResize = () => {
      if (!isActive || !stream) {
        drawFlatLine();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isActive, stream, drawFlatLine]);

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col justify-center items-center w-full ${className}`}
    >
      {/* Optional Status Cue Badge */}
      {showStatusCue && (
        <div className="flex items-center gap-1.5 mb-1.5 transition-all select-none">
          <div className="flex items-center gap-1">
            <Mic className={`w-3 h-3 ${effectiveIsSpeaking ? "text-rose-500 animate-bounce" : "text-[#E04D75]/70"}`} />
            <span className="relative flex h-2 w-2">
              <span
                className={`absolute inline-flex h-full w-full rounded-full transition-opacity ${
                  isPaused
                    ? "bg-amber-400 opacity-50"
                    : effectiveIsSpeaking
                    ? "bg-rose-400 animate-ping opacity-90"
                    : "bg-[#E04D75]/40 animate-pulse opacity-60"
                }`}
              />
              <span
                className={`relative inline-flex rounded-full h-2 w-2 transition-all duration-200 ${
                  isPaused
                    ? "bg-amber-500"
                    : effectiveIsSpeaking
                    ? "bg-rose-500 scale-125"
                    : "bg-[#E04D75]"
                }`}
              />
            </span>
          </div>

          <span
            className={`text-[11px] font-semibold tracking-wide transition-colors ${
              isPaused
                ? "text-amber-500"
                : effectiveIsSpeaking
                ? isDarkMode
                  ? "text-[#F3B2C0]"
                  : "text-[#E04D75]"
                : isDarkMode
                ? "text-[#D9BDCB]/80"
                : "text-[#7A526A]"
            }`}
          >
            {isPaused
              ? "Paused"
              : effectiveIsSpeaking
              ? "Hearing voice..."
              : "Listening..."}
          </span>
        </div>
      )}

      {/* Dynamic 60fps Waveform Canvas */}
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: `${height}px`,
          display: "block",
        }}
      />
    </div>
  );
}
