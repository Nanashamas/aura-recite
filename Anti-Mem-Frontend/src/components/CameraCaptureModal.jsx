"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera,
  RotateCcw,
  Check,
  X,
  FlipHorizontal,
  AlertTriangle,
  ArrowLeft,
  Sparkles,
} from "lucide-react";

export default function CameraCaptureModal({
  isOpen,
  onClose,
  onCapture,
  isDarkMode = false,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const fileFallbackRef = useRef(null);

  const [hasCamera, setHasCamera] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState(null);
  const [facingMode, setFacingMode] = useState("environment"); // "environment" or "user"

  // ── Stop camera stream cleanly & detach source ──────────────────────────────
  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.onloadedmetadata = null;
      videoRef.current.srcObject = null;
    }
    queueMicrotask(() => {
      setIsStreaming(false);
    });
  }, []);

  // ── Safely attach stream to <video> and wait for metadata ──────────────────
  const bindStreamToVideo = useCallback((stream) => {
    const video = videoRef.current;
    if (!video) return;

    video.srcObject = stream;
    video.onloadedmetadata = () => {
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsStreaming(true);
          })
          .catch((err) => {
            // Ignore benign AbortError caused by quick re-renders or modal close
            if (err.name !== "AbortError") {
              console.warn("Video playback failed:", err);
            }
          });
      }
    };
  }, []);

  // ── Start camera stream ───────────────────────────────────────────────────
  const startStream = useCallback(
    async (mode) => {
      stopStream();
      setCameraError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setHasCamera(false);
        setCameraError(
          "Camera access is not supported by your current browser environment."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;
        bindStreamToVideo(stream);
      } catch (err) {
        console.warn("Failed to acquire ideal camera stream:", err);

        // Fallback: try default generic video constraints
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          streamRef.current = fallbackStream;
          bindStreamToVideo(fallbackStream);
        } catch (fallbackErr) {
          setHasCamera(false);
          setCameraError(
            "Unable to access camera. Please allow camera permissions, or use native file capture below."
          );
        }
      }
    },
    [stopStream, bindStreamToVideo]
  );

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setCapturedPhotoUrl(null);
    }
  }

  // ── Lifecycle management (opens, closes, facing mode changes) ───────────────
  useEffect(() => {
    let isActive = true;

    if (isOpen) {
      if (isActive) {
        queueMicrotask(() => {
          if (isActive) {
            startStream(facingMode);
          }
        });
      }
    } else {
      stopStream();
    }

    return () => {
      isActive = false;
      stopStream();
    };
  }, [isOpen, facingMode, startStream, stopStream]);

  // ── Switch facing camera (front vs back) ───────────────────────────────────
  const handleToggleFacingMode = () => {
    // Only toggles state; useEffect handles restarting stream safely
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  // ── Snap photo onto canvas ─────────────────────────────────────────────────
  const handleSnapPhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const canvas = canvasRef.current || document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (facingMode === "user") {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCapturedPhotoUrl(dataUrl);
    stopStream();
  };

  // ── Retake photo ───────────────────────────────────────────────────────────
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    startStream(facingMode);
  };

  // ── Confirm photo and send to extractor ───────────────────────────────────
  const handleConfirmPhoto = () => {
    if (!capturedPhotoUrl) return;

    stopStream();
    onClose();

    fetch(capturedPhotoUrl)
      .then((res) => res.blob())
      .then((blob) => {
        const file = new File(
          [blob],
          `camera_capture_${Date.now()}.jpg`,
          { type: "image/jpeg" }
        );
        onCapture(file);
      })
      .catch((err) => {
        console.error("Failed to convert captured photo:", err);
      });
  };

  // ── Fallback native file capture trigger ───────────────────────────────────
  const handleFallbackFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      stopStream();
      onClose();
      onCapture(file);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-[#1A0D14]/85 backdrop-blur-md fade-slide-up">
      <div
        className={`w-full h-full sm:h-auto max-w-lg rounded-none sm:rounded-3xl overflow-hidden shadow-2xl border-0 sm:border transition-all flex flex-col justify-between sm:max-h-[92vh] ${isDarkMode
            ? "bg-[#1A0D14]/95 border-[#E04D75]/25 text-[#FCE7EC]"
            : "bg-[#FCE7EC]/98 border-[#F3BDCB] text-[#2C1A2E]"
          }`}
        style={{
          backdropFilter: "blur(24px)",
          WebkitBackdropFilter: "blur(24px)",
        }}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${isDarkMode ? "border-[#E04D75]/[0.15]" : "border-[#F3BDCB]"
            }`}
        >
          <div className="flex items-center gap-2">
            <button
              id="camera-back-nav-btn"
              onClick={onClose}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${isDarkMode
                  ? "text-[#F3B2C0] hover:bg-white/10"
                  : "text-[#7A526A] hover:bg-[#F3BDCB]/40 hover:text-[#2C1A2E]"
                }`}
              title="Return to Recitation"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <span className="text-xs text-[#7A526A] opacity-60">/</span>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#E04D75]/15 text-[#E04D75] flex items-center justify-center">
                <Camera className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-bold tracking-tight">
                Instant Camera Capture
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-1.5 rounded-xl transition-all cursor-pointer ${isDarkMode
                ? "text-[#F3B2C0]/60 hover:text-[#FCE7EC] hover:bg-[#E04D75]/10"
                : "text-[#2C1A2E]/60 hover:text-[#2C1A2E] hover:bg-[#F3BDCB]/30"
              }`}
            title="Close camera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewfinder / Preview Body */}
        <div className="p-4 sm:p-5 flex-1 flex flex-col items-center justify-center overflow-y-auto">
          {capturedPhotoUrl ? (
            /* Snapshot Review View */
            <div className="w-full flex flex-col items-center gap-4 fade-slide-up">
              <div className="relative w-full rounded-2xl overflow-hidden border-2 border-[#E04D75] shadow-xl bg-black aspect-[4/3] flex items-center justify-center">
                <img
                  src={capturedPhotoUrl}
                  alt="Captured document snapshot"
                  className="w-full h-full object-contain"
                />
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#E04D75] text-white flex items-center gap-1 shadow-md">
                  <Sparkles className="w-3 h-3" />
                  <span>Photo Ready</span>
                </span>
              </div>

              <div className="w-full flex items-center justify-between gap-3 pt-2 pb-6 sm:pb-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRetake}
                  className={`flex-1 py-3 px-4 rounded-2xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${isDarkMode
                      ? "bg-white/5 border-white/10 text-[#F3B2C0] hover:bg-white/10"
                      : "bg-white border-[#F3BDCB] text-[#7A526A] hover:text-[#2C1A2E]"
                    }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake Photo</span>
                </button>

                <button
                  type="button"
                  onClick={handleConfirmPhoto}
                  className="flex-1 py-3 px-4 rounded-2xl text-xs font-bold bg-[#E04D75] hover:bg-[#C83B61] text-white transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-[#E04D75]/25 active:scale-98"
                >
                  <Check className="w-4 h-4" />
                  <span>Extract Reference Text</span>
                </button>
              </div>
            </div>
          ) : cameraError || !hasCamera ? (
            /* Camera Error / Permission Fallback View */
            <div className="w-full py-8 px-4 flex flex-col items-center text-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shadow-lg">
                <AlertTriangle className="w-7 h-7" />
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#2C1A2E] dark:text-[#FCE7EC] mb-1">
                  Camera Unavailable
                </h4>
                <p className="text-xs text-[#7A526A] max-w-sm leading-relaxed">
                  {cameraError ||
                    "Please check that camera permissions are enabled in your browser settings."}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 w-full max-w-xs mt-2 pb-6 sm:pb-2">
                <button
                  type="button"
                  onClick={() => fileFallbackRef.current?.click()}
                  className="w-full py-3 px-4 rounded-2xl text-xs font-bold bg-[#E04D75] text-white hover:bg-[#C83B61] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <Camera className="w-4 h-4" />
                  <span>Snap with Device Camera</span>
                </button>
                <input
                  ref={fileFallbackRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFallbackFileChange}
                  className="hidden"
                />
              </div>
            </div>
          ) : (
            /* Live Camera Viewfinder */
            <div className="w-full flex-1 flex flex-col items-center justify-between gap-4">
              <div className="relative w-full rounded-2xl overflow-hidden border-2 border-[#F3BDCB] bg-black aspect-[4/3] flex items-center justify-center shadow-inner">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""
                    }`}
                />

                {/* Framing Guidelines */}
                <div className="absolute inset-4 sm:inset-6 pointer-events-none border border-dashed border-white/40 rounded-xl flex flex-col justify-between p-3">
                  <div className="flex justify-between">
                    <span className="w-3 h-3 border-t-2 border-l-2 border-[#E04D75]" />
                    <span className="w-3 h-3 border-t-2 border-r-2 border-[#E04D75]" />
                  </div>
                  <div className="text-center">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-black/60 text-white backdrop-blur-sm">
                      Align document or text page here
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="w-3 h-3 border-b-2 border-l-2 border-[#E04D75]" />
                    <span className="w-3 h-3 border-b-2 border-r-2 border-[#E04D75]" />
                  </div>
                </div>

                {/* Flip Camera Button */}
                <button
                  type="button"
                  onClick={handleToggleFacingMode}
                  className="absolute bottom-3 right-3 p-2.5 rounded-full bg-black/60 text-white hover:bg-black/80 backdrop-blur-md border border-white/20 transition-all cursor-pointer shadow-md"
                  title="Switch Front / Back Camera"
                >
                  <FlipHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Shutter Capture Button - Fixed at bottom for effortless thumb reach on mobile */}
              <div className="w-full flex items-center justify-center pt-2 pb-6 sm:pb-2 shrink-0">
                <button
                  type="button"
                  id="snap-photo-trigger-btn"
                  onClick={handleSnapPhoto}
                  disabled={!isStreaming}
                  className="group relative p-1.5 rounded-full border-2 border-[#E04D75] transition-all hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer shadow-lg shadow-[#E04D75]/20"
                  title="Snap Photo"
                >
                  <div className="w-16 h-16 sm:w-14 sm:h-14 rounded-full bg-[#E04D75] group-hover:bg-[#C83B61] transition-colors flex items-center justify-center text-white">
                    <Camera className="w-7 h-7 sm:w-6 sm:h-6" />
                  </div>
                </button>
              </div>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>
      </div>
    </div>
  );
}