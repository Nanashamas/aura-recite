//aanti2 :
"use client";

import React, { useState, useEffect, useRef } from "react";
import AudioRecorder from "@/components/AudioRecorder";
import GradingCanvas from "@/components/GradingCanvas";
import PracticeArena from "@/components/practice/PracticeArena";
import useVerifyRecitation from "@/hooks/useVerifyRecitation";
import useExtractDocument from "@/hooks/useExtractDocument";

export default function Home() {
  const [referenceText, setReferenceText] = useState("");
  const [evaluationMode, setEvaluationMode] = useState("strict");
  const [currentAudioBlob, setCurrentAudioBlob] = useState(null);
  const [isTextHidden, setIsTextHidden] = useState(false);
  const [isBatchRecording, setIsBatchRecording] = useState(false);
  const [duration, setDuration] = useState(0);

  const [isDarkMode, setIsDarkMode] = useState(true);
  const [loadingStep, setLoadingStep] = useState(0);

  const [experienceMode, setExperienceMode] = useState("batch");
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [liveWordsStatus, setLiveWordsStatus] = useState([]);
  const [liveSystemMessage, setLiveSystemMessage] = useState("");
  const [hasLiveAlarm, setHasLiveAlarm] = useState(false);
  const [liveIndex, setLiveIndex] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");

  const [liveSessionScore, setLiveSessionScore] = useState(100);

  const [hintMessage, setHintMessage] = useState("");
  const [revealMessage, setRevealMessage] = useState("");
  // const [inputLanguageError, setInputLanguageError] = useState("");

  // Upload Modal & Multi-Image States
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTab, setUploadTab] = useState("single"); // "single" or "multi"
  const [page1File, setPage1File] = useState(null);
  const [page1Preview, setPage1Preview] = useState(null);
  const [page2File, setPage2File] = useState(null);
  const [page2Preview, setPage2Preview] = useState(null);

  const socketRef = useRef(null);
  const recognitionRef = useRef(null);
  const isLiveActiveRef = useRef(false);
  const isRestartingRef = useRef(false);
  const singleFileInputRef = useRef(null);
  const page1InputRef = useRef(null);
  const page2InputRef = useRef(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const { verifyRecitation, cancelVerification, isLoading, error, evaluationResult } = useVerifyRecitation();
  const {
    extractDocument,
    extractMultiImages,
    isExtracting,
    extractError,
    clearExtractError,
    extractedMeta,
    clearExtractedMeta,
  } = useExtractDocument();

  // Calculate current word count for input limits & soft cap
  const currentWordCount = referenceText.trim() ? referenceText.trim().split(/\s+/).length : 0;
  const isWordCapExceeded = currentWordCount > 1500;

  const handleDocumentFile = async (file) => {
    if (!file) return;

    // 1. Immediately dismiss modal so user returns to the arena
    setShowUploadModal(false);

    // 2. Perform extraction in the background
    const text = await extractDocument(file);
    if (text) {
      setReferenceText(text);
    }
  };

  const handleMultiImageExtract = async () => {
    const files = [];
    if (page1File) files.push(page1File);
    if (page2File) files.push(page2File);

    if (files.length === 0) {
      alert("Please upload at least one image in Page 1 or Page 2 slot.");
      return;
    }

    // 1. Immediately dismiss modal
    setShowUploadModal(false);

    // 2. Perform extraction and reset preview state
    const text = await extractMultiImages(files);
    if (text) {
      setReferenceText(text);
      setPage1File(null);
      setPage1Preview(null);
      setPage2File(null);
      setPage2Preview(null);
    }
  };

  const swapPageImages = () => {
    const tempFile = page1File;
    const tempPrev = page1Preview;
    setPage1File(page2File);
    setPage1Preview(page2Preview);
    setPage2File(tempFile);
    setPage2Preview(tempPrev);
  };

  const handleSingleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleDocumentFile(file);
    }
    if (singleFileInputRef.current) {
      singleFileInputRef.current.value = "";
    }
  };

  const handlePage1FileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPage1File(file);
      setPage1Preview(URL.createObjectURL(file));
    }
  };

  const handlePage2FileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPage2File(file);
      setPage2Preview(URL.createObjectURL(file));
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 1) {
      handleDocumentFile(files[0]);
    } else if (files.length === 2) {
      // 2 images dropped directly
      setPage1File(files[0]);
      setPage1Preview(URL.createObjectURL(files[0]));
      setPage2File(files[1]);
      setPage2Preview(URL.createObjectURL(files[1]));
      setUploadTab("multi");
      setShowUploadModal(true);
    }
  };

  const loadingMessages = [
    "Analyzing pronunciation acoustics...",
    "Comparing semantic context tokens...",
    "Calculating final match accuracy matrix...",
  ];

  // --- Inline Audio Recorder States ---
  const [recordingStatus, setRecordingStatus] = useState("idle"); // idle, recording, paused, recorded
  const [recordTime, setRecordTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackProgress, setPlaybackProgress] = useState(0);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const audioRef = useRef(null);

  // Fake Waveform generation for styling
  const waveformHeights = useRef(Array.from({ length: 30 }, () => Math.floor(Math.random() * 60) + 20));

  useEffect(() => {
    isLiveActiveRef.current = isLiveActive;
  }, [isLiveActive]);

  // useEffect(() => {
  //   if (!referenceText.trim()) {
  //     setInputLanguageError("");
  //     return;
  //   }
  //   const nonEnglishRegex = /[^\P{L}\p{Script=Latin}]/u;
  //   if (nonEnglishRegex.test(referenceText)) {
  //     setInputLanguageError("Validation Error: Only English text input is supported. Voice features have been locked.");
  //   } else {
  //     setInputLanguageError("");
  //   }
  // }, [referenceText]);

  const nonEnglishRegex = /[^\P{L}\p{Script=Latin}]/u;
  const inputLanguageError = !referenceText.trim()
  ? ""
  : nonEnglishRegex.test(referenceText)
  ? "Please input English text only."
  : "";

  useEffect(() => {
    let interval;
    if (isLoading) {
      setTimeout(() => setLoadingStep(0), 0);
      interval = setInterval(() => {
        setLoadingStep((prev) => (prev < loadingMessages.length - 1 ? prev + 1 : prev));
      }, 2500);
    }
    return () => clearInterval(interval);
  }, [isLoading, loadingMessages.length]);

  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.close();
      }
      stopVoiceCapture();
    };
  }, []);

  // --- Audio Recording Logic (Single Click) ---
  const startRecording = async () => {
    if (isLoading) return;
    if (cancelVerification) cancelVerification();

    // Stop and clean up any existing recording stream
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) { }
    }
    if (mediaRecorderRef.current?.stream) {
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setAudioBlob(null);
    setIsSubmitted(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setAudioBlob(blob);
          setAudioUrl(url);
          setRecordingStatus("recorded");
        } else {
          setRecordingStatus("idle");
        }
        clearInterval(recordTimerRef.current);
        setIsBatchRecording(false);
      };

      recorder.start(250);
      setIsSubmitted(false);
      setRecordingStatus("recording");
      setIsBatchRecording(true);
      setRecordTime(0);
      recordTimerRef.current = setInterval(() => setRecordTime((prev) => prev + 1), 1000);
    } catch (err) {
      console.error("Mic access denied or error:", err);
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.pause();
      setRecordingStatus("paused");
      clearInterval(recordTimerRef.current);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "paused") {
      mediaRecorderRef.current.resume();
      setRecordingStatus("recording");
      recordTimerRef.current = setInterval(() => setRecordTime((prev) => prev + 1), 1000);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        if (typeof mediaRecorderRef.current.requestData === "function") {
          mediaRecorderRef.current.requestData();
        }
      } catch (e) { }
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
    }
  };

  const cancelRecording = () => {
    if (cancelVerification) cancelVerification();
    stopRecording();
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setRecordingStatus("idle");
    setAudioBlob(null);
    setAudioUrl(null);
    setRecordTime(0);
    setIsBatchRecording(false);
    setIsSubmitted(false);
  };

  const cancelDirectly = () => {
    if (cancelVerification) cancelVerification();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
      if (mediaRecorderRef.current.stream) {
        mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      }
    }

    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
    }
    audioChunksRef.current = [];

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setRecordingStatus("idle");
    setAudioBlob(null);
    setAudioUrl(null);
    setRecordTime(0);
    setIsBatchRecording(false);
    setIsSubmitted(false);
  };

  const submitRecording = () => {
    if (isLoading) return;
    if (audioBlob && audioBlob.size > 0) {
      verifyRecitation(audioBlob, referenceText, evaluationMode);
      setIsSubmitted(true);
    }
  };

  const submitDirectly = () => {
    if (isLoading) return;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        if (typeof mediaRecorderRef.current.requestData === "function") {
          mediaRecorderRef.current.requestData();
        }
      } catch (e) { }

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setAudioBlob(blob);
          setAudioUrl(url);
          setRecordingStatus("recorded");
          clearInterval(recordTimerRef.current);
          setIsBatchRecording(false);
          setIsSubmitted(true);

          verifyRecitation(blob, referenceText, evaluationMode);
        } else {
          cancelDirectly();
        }
      };
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
    }
  };

  // --- Audio Player Logic ---
  const togglePlayback = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  // const handleTimeUpdate = () => {
  //   if (audioRef.current) {
  //     const progress = (audioRef.current.currentTime / audioRef.current.duration) * 100;
  //     setPlaybackProgress(progress || 0);
  //   }
  // };
  const handleTimeUpdate = () => {
  if (!audioRef.current) return;

  const totalDuration =
    Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
      ? audioRef.current.duration
      : recordTime;

  if (totalDuration > 0) {
    const progress = (audioRef.current.currentTime / totalDuration) * 100;
    setPlaybackProgress(Math.min(100, Math.max(0, progress)));
  } else {
    setPlaybackProgress(0);
  }
};

  const handleAudioEnd = () => {
    setIsPlaying(false);
    setPlaybackProgress(0);
  };

  const cyclePlaybackSpeed = () => {
    if (!audioRef.current) return;
    const nextSpeed = playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1;
    audioRef.current.playbackRate = nextSpeed;
    setPlaybackSpeed(nextSpeed);
  };

 const formatTime = (seconds) => {
  if (!seconds || !Number.isFinite(seconds)) return "00:00";
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
};

  function stopVoiceCapture  () {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onresult = null;
      try {
        recognitionRef.current.abort();
      } catch (e) { }
      recognitionRef.current = null;
    }
  };

  const startVoiceCapture = () => {
    if (!isLiveActiveRef.current) return;

    stopVoiceCapture();

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setLiveSystemMessage("Web Speech API is not supported in this browser version.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      if (!isLiveActiveRef.current) return;

      let interimTranscript = "";
      let finalWordChunk = "";

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalWordChunk += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      const displayingText = (finalWordChunk || interimTranscript).trim();
      if (displayingText) {
        setLiveTranscript(displayingText);

        if (finalWordChunk.trim() && socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
          socketRef.current.send(JSON.stringify({ text: finalWordChunk.trim() }));
        }
      }
    };

    recognition.onerror = (err) => {
      const recoverableErrors = ["network", "no-speech", "aborted"];

      if (recoverableErrors.includes(err.error)) {
        console.warn("Browser mic stream warning:", err.error);
      } else {
        console.error("Browser mic stream error:", err.error);
      }

      if (recoverableErrors.includes(err.error) && isLiveActiveRef.current) {
        const retryDelay = err.error === "network" ? 1500 : 300;

        if (!isRestartingRef.current) {
          isRestartingRef.current = true;
          stopVoiceCapture();

          if (err.error === "network") {
            setLiveSystemMessage("Network connection glitch. Reconnecting microphone in 1.5s...");
          }

          setTimeout(() => {
            if (isLiveActiveRef.current) {
              startVoiceCapture();
            }
            isRestartingRef.current = false;
          }, retryDelay);
        }
      }
    };

    recognition.onend = () => {
      if (isLiveActiveRef.current && !isRestartingRef.current) {
        try {
          recognition.start();
        } catch (e) { }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      console.warn("Failed starting recognition flow:", e);
    }
  };

  const handleToggleLiveAssistant = () => {
    if (isLiveActive) {
      if (socketRef.current) {
        if (socketRef.current.readyState === WebSocket.OPEN) {
          socketRef.current.send(JSON.stringify({ action: "terminate_session" }));
        }
        socketRef.current.close();
      }
      setIsLiveActive(false);
      isLiveActiveRef.current = false;
      stopVoiceCapture();
      setLiveSystemMessage("Live Session Closed.");
      setHintMessage("");
      setRevealMessage("");
    } else {
      if (!referenceText.trim()) {
        alert("Please input ground truth text before engaging the Live Assistant configuration.");
        return;
      }
      if (inputLanguageError) {
        alert("Please clean your input text. Only English is allowed.");
        return;
      }

      setLiveTranscript("");
      setLiveWordsStatus([]);
      setLiveIndex(0);
      setLiveSessionScore(100);
      setHasLiveAlarm(false);
      setLiveSystemMessage("Connecting to real-time evaluation node...");
      setHintMessage("");
      setRevealMessage("");
      setIsTextHidden(true);

      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
      const wsBase = apiBase.replace(/^http/, "ws");
      const wsUrl = `${wsBase}/live-recitation`;
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        setIsLiveActive(true);
        isLiveActiveRef.current = true;
        setLiveSystemMessage("Session Active. Start speaking smoothly...");

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              reference_text: referenceText,
              mode: evaluationMode,
            })
          );
        }

        startVoiceCapture();
      };

      ws.onmessage = (event) => {
        try {
          const response = JSON.parse(event.data);

          if (response.status === "welcome") {
            if (response.words_status) {
              setLiveWordsStatus(response.words_status);
            }
            if (response.session_score !== undefined) {
              setLiveSessionScore(response.session_score);
            }
            return;
          }

          if (response.live_text !== undefined) {
            setLiveTranscript(response.live_text);
          }

          if (response.status === "hint_provided") {
            setHintMessage(response.message);
            if (response.session_score !== undefined) {
              setLiveSessionScore(response.session_score);
            }
            if (response.audio) {
              playBase64Audio(response.audio);
            }
            return;
          }

          if (response.status === "reveal_provided") {
            setRevealMessage(response.message);
            if (response.session_score !== undefined) {
              setLiveSessionScore(response.session_score);
            }
            if (response.audio) {
              playBase64Audio(response.audio);
            }
            return;
          }

          if (response.status === "update") {
            const incomingWordsStatus = response.words_status || [];
            const incomingIdx = response.current_word_idx || 0;

            setLiveWordsStatus(incomingWordsStatus);
            setLiveIndex(incomingIdx);

            if (response.session_score !== undefined) {
              setLiveSessionScore(response.session_score);
            }

            if (response.flag_alarm) {
              setHasLiveAlarm(true);
              setLiveSystemMessage(`Correction Alert: Found "${response.cause || "misalignment"}"`);
            } else {
              setHasLiveAlarm(false);
              setLiveSystemMessage("Recitation pace synchronized.");
            }
          }
        } catch (err) {
          console.error("Malformed Live Frame Stream:", err);
        }
      };

      ws.onerror = (err) => {
        console.error("Live Stream Node Socket Exception:", err);
        setLiveSystemMessage("Stream handshake failed. Check backend port logs.");
        setIsLiveActive(false);
        isLiveActiveRef.current = false;
      };

      ws.onclose = () => {
        setIsLiveActive(false);
        isLiveActiveRef.current = false;
        stopVoiceCapture();
        setLiveSystemMessage("Connection closed safely.");
      };
    }
  };

  const playBase64Audio = (base64String, isCompletionPlayback = false) => {
    try {
      stopVoiceCapture();

      const audio = new Audio(`data:audio/mp3;base64,${base64String}`);

      audio.onended = () => {
        if (isLiveActiveRef.current && !isCompletionPlayback) {
          startVoiceCapture();
        }
      };

      audio.onerror = () => {
        if (isLiveActiveRef.current && !isCompletionPlayback) {
          startVoiceCapture();
        }
      };

      audio.play().catch((e) => {
        console.error("Playback autoplay blocked or failed:", e);
        if (isLiveActiveRef.current && !isCompletionPlayback) {
          startVoiceCapture();
        }
      });
    } catch (e) {
      console.error("Could not play synthesized helper voice:", e);
      if (isLiveActiveRef.current && !isCompletionPlayback) {
        startVoiceCapture();
      }
    }
  };

  const handleRequestReveal = () => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      setHintMessage("");
      setLiveSessionScore((prev) => Math.max(0, parseFloat((prev - 1).toFixed(2))));
      socketRef.current.send(JSON.stringify({ action: "request_reveal" }));
    }
  };

  const derivedEvaluationResult =
    experienceMode === "live"
      ? isLiveActive || liveWordsStatus.length > 0
        ? {
          mode_used: evaluationMode,
          transcribed_text: liveTranscript,
          analysis: liveWordsStatus,
          isLiveMatrix: true,
          liveIndex: liveIndex,
          session_score: parseFloat(liveSessionScore.toFixed(2)),
        }
        : null
      : evaluationResult;

  const isAssistantLocked = !!inputLanguageError || !referenceText.trim();
  const shouldHideText = isLiveActive || isBatchRecording;
  const hasEvaluation = !!derivedEvaluationResult || isLoading || !!error;
  const isWelcomeState = !hasEvaluation && !isLiveActive && experienceMode !== "practice";

  return (
    <div
      className={`min-h-screen flex flex-col relative overflow-hidden transition-colors duration-500 ${isDarkMode ? "bg-[#08090f] text-slate-100" : "bg-[#F8F9FA] text-black"
        }`}
      style={{ fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
    >
      {/* ── AMBIENT BACKGROUND ORBS ─────────────────────────────── */}
      {isDarkMode && (
        <div className="ambient-bg">
          <div
            className="ambient-orb ambient-orb-1"
            style={{ background: "radial-gradient(circle, rgba(254,197,229,0.12) 0%, transparent 70%)" }}
          />
          <div
            className="ambient-orb ambient-orb-2"
            style={{ background: "radial-gradient(circle, rgba(169,171,175,0.08) 0%, transparent 70%)" }}
          />
          <div
            className="ambient-orb ambient-orb-3"
            style={{ background: "radial-gradient(circle, rgba(254,197,229,0.08) 0%, transparent 70%)" }}
          />
        </div>
      )}

      {/* ── TOP NAVIGATION BAR ──────────────────────────────────── */}
      <header
        className={`relative z-20 w-full px-6 py-3.5 flex items-center justify-between border-b transition-all duration-300 ${isDarkMode
          ? "border-white/[0.06] bg-[#08090f]/75 backdrop-blur-2xl"
          : "border-[#FEC545]/30 bg-white/75 backdrop-blur-2xl"
          }`}
      >
        {/* Logo */}
        <div className="flex items-center justify-center px-4">
          <a className="flex items-center justify-center transition-transform active:scale-95">
            <img
              src="/LOGO1.png"
              alt="AURA RECITE Logo"
              className="h-6 md:h-8 w-auto mix-blend-screen object-contain"
            />
          </a>
        </div>

        {/* Right: Controls */}
        <div className="flex items-center gap-2">
          {/* Mode Switcher */}
          <div
            className={`flex items-center p-1 rounded-xl gap-0.5 ${isDarkMode
              ? "bg-white/[0.04] border border-white/[0.06]"
              : "bg-black/[0.04] border border-[#FEC545]/30"
              }`}
          >
            <button
              id="mode-batch-btn"
              onClick={() => {
                setExperienceMode("batch");
                if (isLiveActive) handleToggleLiveAssistant();
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${experienceMode === "batch"
                ? "bg-[#FEC545] text-black shadow-sm font-bold"
                : isDarkMode
                  ? "text-[#FEC545] hover:text-slate-300"
                  : "text-[#FEC545] hover:text-black"
                }`}
            >
              Batch
            </button>
            <button
              id="mode-live-btn"
              onClick={() => setExperienceMode("live")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 flex items-center gap-1.5 ${experienceMode === "live"
                ? "bg-[#FEC545] text-black shadow-sm font-bold"
                : isDarkMode
                  ? "text-[#FEC545] hover:text-slate-300"
                  : "text-[#FEC545] hover:text-black"
                }`}
            >
              {isLiveActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping flex-shrink-0" />
              )}
              Live
            </button>
            <button
              id="mode-practice-btn"
              onClick={() => {
                setExperienceMode("practice");
                if (isLiveActive) handleToggleLiveAssistant();
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 flex items-center gap-1.5 ${experienceMode === "practice"
                ? "bg-[#FEC545] text-black shadow-sm font-bold"
                : isDarkMode
                  ? "text-[#FEC545] hover:text-slate-300"
                  : "text-[#FEC545] hover:text-black"
                }`}
            >

              <span>Practice & Quiz</span>
            </button>
          </div>

          {/* Dark/Light toggle */}
          <button
            id="theme-toggle-btn"
            onClick={() => setIsDarkMode(!isDarkMode)}
            className={`p-2 rounded-xl transition-all duration-200 border ${isDarkMode
              ? "border-white/[0.07] text-[#FEC545] hover:text-slate-300 hover:bg-white/[0.05]"
              : "border-[#FEC545]/40 text-[#FEC545] hover:text-black hover:bg-black/[0.04]"
              }`}
          >
            {isDarkMode ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
                className="w-4 h-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
                />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
                className="w-4 h-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z"
                />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT ────────────────────────────────────────── */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-between px-4 py-6 min-h-0">
        <div className="w-full max-w-2xl flex-1 flex flex-col justify-between gap-6">
          {experienceMode === "practice" ? (
            <PracticeArena
              referenceText={referenceText}
              setReferenceText={setReferenceText}
              isDarkMode={isDarkMode}
            />
          ) : (
            <>
              {/* ══ TOP SECTION: EVALUATION / WELCOME ══════════════════ */}
              <div className="flex-1 flex flex-col items-center justify-center w-full">
                {/* WELCOME STATE */}
                {isWelcomeState && (
                  <div
                    className={`w-full rounded-2xl flex flex-col items-center justify-center py-14 px-8 text-center fade-slide-up backdrop-blur-2xl ${isDarkMode ? "glass-card" : "glass-card-light"
                      }`}
                    style={{
                      background: isDarkMode ? "rgba(18, 20, 36, 0.45)" : "rgba(255, 255, 255, 0.8)",
                      border: isDarkMode ? "1px solid rgba(254, 197, 69, 0.25)" : "1px solid rgba(254, 197, 69, 0.6)",
                    }}
                  >
                    <div className="relative mb-6">
                      <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center"
                        style={{
                          background: isDarkMode ? "rgba(254,197,69,0.15)" : "#FEC545",
                          border: "1px solid #FEC545",
                        }}
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={1.5}
                          stroke="currentColor"
                          className={`w-8 h-8 ${isDarkMode ? "text-[#FEC545]" : "text-black"}`}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z"
                          />
                        </svg>
                      </div>
                      <div
                        className="absolute inset-0 rounded-2xl opacity-40"
                        style={{ boxShadow: "0 0 32px rgba(254,197,69,0.3)" }}
                      />
                    </div>

                    <h2
                      className={`text-xl font-semibold mb-2 ${isDarkMode ? "text-slate-100" : "text-black"
                        }`}
                    >
                      Ready to Evaluate Your Recitation
                    </h2>
                    <p
                      className="shimmer-text text-sm font-medium mb-6 max-w-sm leading-relaxed"
                      style={{
                        backgroundImage: isDarkMode
                          ? "linear-gradient(90deg, #94a3b8 0%, #FEC545 50%, #94a3b8 100%)"
                          : "linear-gradient(90deg, #FEC545 0%, #d97706 50%, #FEC545 100%)",
                        backgroundSize: "200% auto",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                      }}
                    >
                      Enter reference text below or upload a Word, PDF, Text, or Image file — then recite aloud for real-time acoustic grading.
                    </p>

                    {/* Feature chips */}
                    <div className="flex flex-wrap justify-center gap-3">
                      {[
                        {
                          icon: (
                            <svg className="w-3.5 h-3.5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                            </svg>
                          ),
                          label: "Real-time Feedback",
                        },
                        {
                          icon: (
                            <svg className="w-3.5 h-3.5 text-[#FEC545]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          ),
                          label: "Word Accuracy",
                        },
                        {
                          icon: (
                            <svg className="w-3.5 h-3.5 text-[#FEC545]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                            </svg>
                          ),
                          label: "Dual-Image OCR & Docs",
                        },
                      ].map((chip) => (
                        <span
                          key={chip.label}
                          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-semibold border shadow-sm transition-all duration-300 ${isDarkMode
                            ? "bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.08] backdrop-blur-md"
                            : "bg-white/90 border-[#FEC545]/40 text-black hover:bg-slate-50 backdrop-blur-md"
                            }`}
                        >
                          {chip.icon}
                          {chip.label}
                        </span>
                      ))}
                    </div>

                    {/* Practice & Quiz Arena Direct CTA */}
                    <button
                      id="welcome-launch-practice-btn"
                      onClick={() => setExperienceMode("practice")}
                      className={`mt-6 w-full max-w-md py-3 px-5 rounded-2xl font-bold text-xs transition-all flex items-center justify-between border shadow-lg transform hover:-translate-y-0.5 active:translate-y-0 active:scale-98 cursor-pointer ${isDarkMode
                        ? "bg-gradient-to-r from-[#FEC545]/20 via-[#FEC545]/10 to-amber-500/5 border-[#FEC545]/40 text-[#FEC545] hover:border-[#FEC545] hover:shadow-[0_0_25px_rgba(254,197,69,0.2)]"
                        : "bg-[#FEC545]/20 border-[#FEC545]/60 text-black hover:bg-[#FEC545]/30"
                        }`}
                    >
                      <div className="flex items-center gap-2.5">

                        <div className="text-left">
                          <div className="font-extrabold text-xs">Practice & Quiz Arena</div>
                          <div className="text-[10px] opacity-75 font-normal">Word Bank Assembly & 3-Step Disappearing Recitation</div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-[#FEC545] text-black shadow-xs">
                        Try Now →
                      </span>
                    </button>
                  </div>
                )}

                {/* LIVE MODE: STATUS PANEL */}
                {experienceMode === "live" && isLiveActive && (
                  <div
                    className={`w-full rounded-2xl p-5 mb-6 fade-slide-up relative overflow-hidden backdrop-blur-2xl transition-all ${isDarkMode ? "glass-card shadow-2xl shadow-amber-950/20" : "glass-card-light shadow-lg"
                      } ${hasLiveAlarm ? "border-rose-500/40" : isLiveActive ? "border-[#FEC545]/40" : ""}`}
                  >
                    {isLiveActive && (
                      <div
                        className={`absolute top-0 left-0 right-0 h-[2px] live-progress-bar ${isDarkMode ? "bg-slate-900" : "bg-[#FEC545]/40"
                          }`}
                      />
                    )}

                    {/* Reveal Action Bar */}
                    {isLiveActive && (
                      <div className="mt-4 pt-4 border-t border-white/[0.06] flex flex-col items-center justify-center gap-3">
                        <button
                          id="reveal-btn"
                          onClick={handleRequestReveal}
                          className={`group flex items-center gap-3 px-4 py-2.5 rounded-2xl transition-all duration-300 border active:scale-95 ${isDarkMode
                            ? "bg-slate-900/80 border-[#FEC545]/40 text-[#FEC545] hover:bg-[#FEC545]/10 hover:border-[#FEC545]/60 shadow-[0_0_20px_rgba(254,197,69,0.15)]"
                            : "bg-[#FEC545] border-[#FEC545] text-black hover:bg-[#FEC545]/90 shadow-sm"
                            }`}
                        >
                          <div
                            className={`flex items-center justify-center w-7 h-7 rounded-xl transition-transform group-hover:scale-110 ${isDarkMode ? "bg-[#FEC545]/20 text-[#FEC545]" : "bg-black/10 text-black"
                              }`}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                          </div>

                          <span className="font-bold text-xs tracking-wider uppercase pr-1">
                            Reveal Word
                          </span>

                          <span
                            className={`text-[10px] font-semibold px-2.5 py-1 rounded-lg tracking-tight border ${isDarkMode
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                          >
                            - Score Penalty
                          </span>
                        </button>

                        {revealMessage && (
                          <div
                            className={`w-full max-w-md p-3 rounded-xl text-xs font-mono font-bold leading-relaxed border fade-slide-up flex items-center justify-center gap-2.5 ${isDarkMode
                              ? "bg-slate-900/90 border-[#FEC545]/40 text-[#FEC545]"
                              : "bg-[#FEC545]/20 border-[#FEC545]/60 text-black"
                              }`}
                          >
                            <span className="text-base">🔊</span>
                            <span>{revealMessage}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* EVALUATION RESULT (GradingCanvas) */}
                {hasEvaluation && (
                  <div className="w-full fade-slide-up">
                    <GradingCanvas
                      evaluationResult={derivedEvaluationResult}
                      isLoading={isLoading}
                      error={error}
                      isDarkMode={isDarkMode}
                      realTimeText={liveTranscript}
                    />
                  </div>
                )}
              </div>

              {/* ══ BOTTOM SECTION: INPUT BAR (Gemini-style) ══════════ */}
              <div className="w-full">
                {/* Language validation error */}
                {inputLanguageError && (
                  <div
                    className={`mb-3 px-4 py-3 rounded-xl text-xs font-semibold leading-relaxed border fade-slide-up ${isDarkMode
                      ? "bg-rose-950/30 border-rose-500/30 text-rose-400"
                      : "bg-rose-50 border-rose-200 text-rose-600"
                      }`}
                  >
                    ⚠️ {inputLanguageError}
                  </div>
                )}

                {/* Document Extraction Error Alert */}
                {extractError && (
                  <div
                    className={`mb-3 px-4 py-3 rounded-xl text-xs font-semibold leading-relaxed border fade-slide-up flex items-center justify-between gap-3 ${isDarkMode
                      ? "bg-rose-950/40 border-rose-500/40 text-rose-300"
                      : "bg-rose-50 border-rose-200 text-rose-700"
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span>⚠️</span>
                      <span>{extractError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={clearExtractError}
                      className="p-1 hover:opacity-75 text-xs font-bold"
                      title="Dismiss"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {/* Document Extraction Success / Info Badge */}
                {extractedMeta && (
                  <div
                    className={`mb-3 px-4 py-2 rounded-xl text-xs font-medium border fade-slide-up flex items-center justify-between gap-2 backdrop-blur-md ${isDarkMode
                      ? "bg-[#FEC545]/10 border-[#FEC545]/30 text-[#FEC545]"
                      : "bg-[#FEC545]/20 border-[#FEC545]/50 text-black"
                      }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-sm">{extractedMeta.type === "multi-image" ? "🖼️🖼️" : "📄"}</span>
                      <span className="font-bold truncate max-w-[200px] sm:max-w-xs">{extractedMeta.filename}</span>
                      <span className="opacity-80">
                        • {extractedMeta.wordCount} words extracted ({extractedMeta.pagesProcessed} {extractedMeta.pagesProcessed === 1 ? "page" : "pages"})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={clearExtractedMeta}
                      className="p-1 hover:opacity-75 text-xs font-bold"
                      title="Dismiss notification"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {/* Hidden Single File Input */}
                <input
                  ref={singleFileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.markdown,image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,image/bmp,image/tiff"
                  onChange={handleSingleFileInputChange}
                  className="hidden"
                />

                {/* ── THE GEMINI INPUT CARD (Modern Frosted Glass) ── */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`w-full rounded-2xl overflow-hidden transition-all duration-300 relative backdrop-blur-2xl ${isDraggingOver
                    ? isDarkMode
                      ? "ring-2 ring-[#FEC545] bg-[#FEC545]/10"
                      : "ring-2 ring-[#FEC545] bg-[#FEC545]/15"
                    : isDarkMode
                      ? "input-glass"
                      : "input-glass-light"
                    }`}
                >
                  {/* Dragging Overlay */}
                  {isDraggingOver && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/70 backdrop-blur-md border-2 border-dashed border-[#FEC545] rounded-2xl pointer-events-none fade-slide-up">
                      <span className="text-3xl mb-1">📄</span>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#FEC545]">
                        Drop Word (.docx), PDF, TXT, or 1-2 Images here
                      </span>
                      <span className="text-[10px] text-slate-300 mt-0.5">
                        $0 Cost Local OCR & Parsing • 1,500 Word Soft Cap
                      </span>
                    </div>
                  )}

                  {/* Extraction in progress overlay */}
                  {isExtracting && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/60 backdrop-blur-md rounded-2xl pointer-events-none fade-slide-up">
                      <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-black/85 border border-[#FEC545]/40 text-[#FEC545] text-xs font-bold shadow-xl">
                        <svg className="w-4 h-4 animate-spin text-[#FEC545]" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                        <span>Extracting clean reference text locally (0$ LLM-free)...</span>
                      </div>
                    </div>
                  )}

                  {/* Textarea */}
                  <div className="relative">
                    <textarea
                      id="reference-text-input"
                      value={referenceText}
                      onChange={(e) => setReferenceText(e.target.value)}
                      disabled={shouldHideText || isExtracting}
                      placeholder="Enter ground truth text to recite (up to 1,500 words), or tap '+' to upload Word, PDF, TXT, or 1-2 Images…"
                      rows={3}
                      className={`w-full px-5 pt-5 pb-3 text-sm leading-relaxed bg-transparent border-none outline-none resize-none transition-all placeholder-opacity-60 ${shouldHideText ? "blur-sm select-none pointer-events-none" : ""
                        } ${isDarkMode ? "text-slate-100 placeholder-[#FEC545]/60" : "text-black placeholder-[#FEC545]"}`}
                      style={{ minHeight: "85px" }}
                    />

                    {/* Recording active overlay */}
                    {shouldHideText && (
                      <div className="inset-0 flex items-center justify-center pointer-events-none">
                        <span
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${isDarkMode
                            ? "bg-[#08090f]/90 text-slate-400 border border-slate-800"
                            : "bg-white/90 text-[#FEC545] border border-[#FEC545]/30"
                            }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                          Recording — Text Hidden
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bottom toolbar */}
                  <div className={`flex items-center justify-between px-3.5 py-2.5 border-t backdrop-blur-md ${isDarkMode ? "border-white/[0.06]" : "border-[#FEC545]/20"}`}>
                    {/* LEFT: Circular Modern '+' Upload Icon + Mode Toggle + Word Counter */}
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {/* MODERN CIRCULAR '+' UPLOAD BUTTON */}
                      <button
                        id="modern-upload-plus-btn"
                        type="button"
                        disabled={shouldHideText || isExtracting}
                        onClick={() => setShowUploadModal(true)}
                        title="Upload Documents (Word .docx, PDF, .txt, .md, or up to 2 Images)"
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 border active:scale-90 ${shouldHideText || isExtracting
                          ? "opacity-40 cursor-not-allowed border-white/[0.08]"
                          : isDarkMode
                            ? "bg-[#FEC545]/15 hover:bg-[#FEC545]/30 text-[#FEC545] border-[#FEC545]/40 hover:border-[#FEC545] hover:scale-105 shadow-[0_0_12px_rgba(254,197,69,0.15)]"
                            : "bg-[#FEC545] hover:bg-[#FEC545]/90 text-black border-[#FEC545] hover:scale-105 shadow-sm"
                          }`}
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={2.5}
                          stroke="currentColor"
                          className="w-4 h-4"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                      </button>

                      {/* Strict / Semantic / Smart AI — 3-option segmented control */}
<div
  className={`flex items-center gap-0.5 p-0.5 rounded-lg border text-[10px] ${
    isDarkMode
      ? "bg-white/[0.03] border-white/[0.05]"
      : "bg-black/[0.03] border-[#FEC545]/30"
  }`}
>
  {/* Strict */}
  <button
    disabled={!!inputLanguageError || shouldHideText || isExtracting}
    onClick={() => setEvaluationMode("strict")}
    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all duration-200 ${
      evaluationMode === "strict"
        ? isDarkMode
          ? "bg-white/[0.12] text-[#FEC545]"
          : "bg-[#FEC545] text-black shadow-sm"
        : isDarkMode
          ? "text-[#FEC545] hover:text-slate-400"
          : "text-[#FEC545] hover:text-black"
    } ${
      !!inputLanguageError || shouldHideText || isExtracting
        ? "opacity-40 cursor-not-allowed"
        : "cursor-pointer"
    }`}
  >
    Strict
  </button>

  {/* Semantic */}
  <button
    disabled={!!inputLanguageError || shouldHideText || isExtracting}
    onClick={() => setEvaluationMode("semantic")}
    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all duration-200 ${
      evaluationMode === "semantic"
        ? isDarkMode
          ? "bg-white/[0.12] text-[#FEC545]"
          : "bg-[#FEC545] text-black shadow-sm"
        : isDarkMode
          ? "text-[#FEC545] hover:text-slate-400"
          : "text-[#FEC545] hover:text-black"
    } ${
      !!inputLanguageError || shouldHideText || isExtracting
        ? "opacity-40 cursor-not-allowed"
        : "cursor-pointer"
    }`}
  >
    Semantic
  </button>

  {/* ✨ Smart AI — Hidden in Live Mode */}
  {experienceMode !== "live" && (
    <button
      disabled={!!inputLanguageError || shouldHideText || isExtracting}
      onClick={() => setEvaluationMode("smart")}
      className={`px-3 py-1 rounded-md text-xs font-semibold transition-all duration-200 flex items-center gap-1 ${
        evaluationMode === "smart"
          ? isDarkMode
            ? "bg-violet-500/20 text-violet-300 ring-1 ring-violet-500/40"
            : "bg-violet-500 text-white shadow-sm"
          : isDarkMode
            ? "text-violet-400 hover:text-violet-300"
            : "text-violet-600 hover:text-violet-800"
      } ${
        !!inputLanguageError || shouldHideText || isExtracting
          ? "opacity-40 cursor-not-allowed"
          : "cursor-pointer"
      }`}
    >
      <span>Smart AI</span>
    </button>
  )}
</div>

{/* Live Word Count Indicator */}
{referenceText.trim() && !audioUrl && recordingStatus === "idle" && (
  <span
    className={`text-[10px] font-mono font-semibold flex-shrink-0 px-2 py-0.5 rounded-md border ${
      isWordCapExceeded
        ? "bg-amber-500/20 text-amber-400 border-amber-500/30"
        : isDarkMode
          ? "bg-white/[0.04] text-slate-400 border-white/[0.06]"
          : "bg-black/[0.04] text-slate-600 border-[#FEC545]/20"
    }`}
  >
    {currentWordCount} / 1,500 words {isWordCapExceeded && "⚠️"}
  </span>
)}
                    </div>

                    {/* RIGHT: Audio Recording / Playback Engine */}
                    <div className="flex items-center justify-end gap-2 shrink-0">
                      {experienceMode === "batch" ? (
                        <>
                          {/* STATE 1: Actively Recording */}
                          {recordingStatus === "recording" || recordingStatus === "paused" ? (
                            <div className="flex items-center justify-end gap-3 flex-1 fade-slide-up">
                              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                              <span className={`text-xs font-mono w-10 ${isDarkMode ? "text-slate-300" : "text-black"}`}>
                                {formatTime(recordTime)}
                              </span>

                              {/* Waveform */}
                              <div className="flex items-center gap-0.5 flex-1 max-w-[100px] h-6 overflow-hidden mx-2">
                                {waveformHeights.current.map((h, i) => (
                                  <div
                                    key={i}
                                    className="w-1 rounded-full bg-[#FEC545] transition-all duration-75"
                                    style={{
                                      height: recordingStatus === "paused" ? "10%" : `${h}%`,
                                      animation:
                                        recordingStatus === "recording"
                                          ? `pulse ${Math.random() * 1 + 0.5}s infinite alternate`
                                          : "none",
                                    }}
                                  />
                                ))}
                              </div>

                              {/* Recording Controls */}
                              <div className="flex items-center gap-1.5 bg-black/10 dark:bg-white/5 rounded-full p-1">
                                <button onClick={cancelDirectly} className="p-1.5 text-[#FEC545] hover:text-rose-500 transition-colors" title="Delete">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                                {recordingStatus === "recording" ? (
                                  <button onClick={pauseRecording} className="p-1.5 text-[#FEC545] hover:text-black dark:hover:text-slate-300 transition-colors" title="Pause">
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6" />
                                    </svg>
                                  </button>
                                ) : (
                                  <button onClick={resumeRecording} className="p-1.5 text-[#FEC545] hover:text-[#FEC545] transition-colors" title="Resume">
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                  </button>
                                )}
                                <button onClick={stopRecording} className="p-1.5 text-[#FEC545] hover:text-black dark:hover:text-slate-200 transition-colors" title="Stop & Listen">
                                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                    <rect x="7" y="7" width="10" height="10" rx="2" />
                                  </svg>
                                </button>

                                {/* Direct Submit */}
                                <button disabled={isLoading} onClick={submitDirectly} className="disabled:opacity-50 disabled:cursor-not-allowed">
                                  <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-black bg-[#FEC545] border border-[#FEC545]" title={isLoading ? "Evaluating..." : "Submit Directly"}>
                                    {isLoading ? (
                                      <svg className="w-3.5 h-3.5 animate-spin text-black" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                      </svg>
                                    ) : (
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                      </svg>
                                    )}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ) : recordingStatus === "recorded" && audioUrl ? (
                            /* STATE 2: Recorded Audio Player */
                            <div className={`flex items-center justify-between w-80 fade-slide-up rounded-full px-3 py-1.5 ${isDarkMode ? "bg-white/[0.04]" : "bg-slate-100"}`}>
                              <audio ref={audioRef} src={audioUrl} onTimeUpdate={handleTimeUpdate} onEnded={handleAudioEnd} onLoadedMetadata={(e) => setDuration(e.target.duration)} className="hidden" />

                              <button onClick={togglePlayback} className={`p-1.5 rounded-full ${isDarkMode ? "text-[#FEC545] bg-[#FEC545]/15" : "text-black bg-[#FEC545]"}`}>
                                {isPlaying ? (
                                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                                  </svg>
                                ) : (
                                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M8 5v14l11-7z" />
                                  </svg>
                                )}
                              </button>

                              {/* Player Waveform */}
                              <div className="flex w-23 relative h-2 justify-center">
                                <div className="flex items-center justify-between w-full h-full gap-0.5">
                                  {waveformHeights.current.map((h, i) => {
                                    const fillPercentage = (i / 30) * 100;
                                    const isPlayed = playbackProgress > fillPercentage;
                                    return (
                                      <div
                                        key={i}
                                        className={`w-[2px] rounded-full transition-colors duration-100 ${isPlayed ? "bg-[#FEC545]" : isDarkMode ? "bg-slate-600" : "bg-[#FEC545]/40"
                                          }`}
                                        style={{ height: `${h}%` }}
                                      />
                                    );
                                  })}
                                </div>
                              </div>

                              <span className={`text-[10px] font-mono mx-2 ${isDarkMode ? "text-slate-400" : "text-[#FEC545]"}`}>
                                {isPlaying ? formatTime(audioRef.current?.currentTime || 0) : formatTime(recordTime || 0)}
                              </span>
                              <button onClick={cyclePlaybackSpeed} className={`px-2 py-0.5 rounded-full text-[10px] font-bold mx-1 ${isDarkMode ? "bg-slate-800 text-slate-300" : "bg-[#FEC545]/20 text-black"}`}>
                                {playbackSpeed}x
                              </button>

                              {/* Action Buttons */}
                              <div className="flex items-center gap-1 border-l pl-2 ml-1 border-[#FEC545]/30">
                                {/* Trash: Discards audio and resets state */}
                                <button
                                  disabled={isLoading}
                                  onClick={cancelRecording}
                                  className="p-1.5 text-[#FEC545] hover:text-rose-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                  title="Delete Audio"
                                >
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>

                                {!isSubmitted ? (
                                  /* BEFORE SUBMIT: Checkmark Submit Button */
                                  <button
                                    disabled={isLoading}
                                    onClick={submitRecording}
                                    className="disabled:opacity-50 disabled:cursor-not-allowed"
                                    title={isLoading ? "Evaluating..." : "Submit Recitation"}
                                  >
                                    <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-black bg-[#FEC545] border border-[#FEC545]">
                                      {isLoading ? (
                                        <svg className="w-3.5 h-3.5 animate-spin text-black" fill="none" viewBox="0 0 24 24">
                                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={3} />
                                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                      ) : (
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                        </svg>
                                      )}
                                    </span>
                                  </button>
                                ) : (
                                  /* AFTER SUBMIT: One-Tap Re-Record Mic */
                                  <button
                                    disabled={isLoading}
                                    onClick={startRecording}
                                    className="disabled:opacity-50 disabled:cursor-not-allowed"
                                    title="Re-record"
                                  >
                                    <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-black bg-[#FEC545] border border-[#FEC545]">
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                                      </svg>
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            /* STATE 3: Idle Mic Button */
                            <button
                              type="button"
                              disabled={!referenceText || isLoading || !!inputLanguageError}
                              onClick={startRecording}
                              className={`w-11 h-11 rounded-4xl flex items-center justify-center transition-all duration-200 ${!referenceText || isLoading || !!inputLanguageError
                                ? isDarkMode
                                  ? "bg-white/[0.03] text-slate-700 cursor-not-allowed"
                                  : "bg-black/[0.03] text-[#FEC545]/50 cursor-not-allowed"
                                : "hover:scale-105 active:scale-95 shadow-md"
                                }`}
                              style={
                                !referenceText || isLoading || !!inputLanguageError
                                  ? {}
                                  : {
                                    background: isDarkMode ? "rgba(254,197,69,0.15)" : "#FEC545",
                                    border: isDarkMode ? "1px solid rgba(254,197,69,0.35)" : "1px solid #FEC545",
                                    color: isDarkMode ? "#FEC545" : "#000000",
                                  }
                              }
                            >
                              {isLoading ? (
                                <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={3} />
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                </svg>
                              ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                                </svg>
                              )}
                            </button>
                          )}
                        </>
                      ) : (
                        /* Live mode button */
                        <button
                          id="live-engage-inline-btn"
                          disabled={isAssistantLocked}
                          onClick={handleToggleLiveAssistant}
                          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-all duration-200 border ${isAssistantLocked
                            ? isDarkMode
                              ? "bg-white/[0.03] border-white/[0.05] text-slate-700 cursor-not-allowed"
                              : "bg-black/[0.03] border-[#FEC545]/30 text-[#FEC545]/50 cursor-not-allowed"
                            : isLiveActive
                              ? "text-rose-500 hover:scale-105 active:scale-95"
                              : "hover:scale-105 active:scale-95 shadow-md"
                            }`}
                          style={
                            isAssistantLocked
                              ? {}
                              : isLiveActive
                                ? {
                                  background: isDarkMode ? "rgba(244,63,94,0.12)" : "rgba(244,63,94,0.08)",
                                  border: "1px solid rgba(244,63,94,0.25)",
                                }
                                : {
                                  background: isDarkMode ? "rgba(254,197,69,0.15)" : "#FEC545",
                                  border: isDarkMode ? "1px solid rgba(254,197,69,0.35)" : "1px solid #FEC545",
                                  color: isDarkMode ? "#FEC545" : "#000000",
                                }
                          }
                        >
                          {isLiveActive ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                              Stop
                            </>
                          ) : (
                            <>
                              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                              </svg>
                              Go Live
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Helper text */}
                <p className={`mt-2.5 text-center text-[10px] font-medium tracking-wide ${isDarkMode ? "text-slate-500" : "text-[#FEC545]"}`}>
                  {experienceMode === "batch"
                    ? "Paste or upload reference text above, then tap the mic to begin recitation"
                    : "Paste or upload reference text above, then engage the Live Assistant to start"}
                </p>
              </div>
            </>
          )}
        </div>
      </main>

      {/* ── MODERN GLASSMORPHISM UPLOAD MODAL (BLURRED DIALOG) ── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md fade-slide-up">
          <div
            className={`w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl border transition-all ${isDarkMode
              ? "bg-[#0b0d18]/90 border-white/[0.1] text-slate-100"
              : "bg-white/95 border-[#FEC545]/40 text-black"
              }`}
            style={{
              backdropFilter: "blur(24px)",
              WebkitBackdropFilter: "blur(24px)",
            }}
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between px-6 py-4 border-b ${isDarkMode ? "border-white/[0.08]" : "border-[#FEC545]/20"}`}>
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#FEC545]/20 text-[#FEC545] flex items-center justify-center font-bold text-sm">
                  +
                </span>
                <div>
                  <h3 className="text-sm font-bold tracking-wide">Document & Image Extractor</h3>
                  <p className={`text-[10px] ${isDarkMode ? "text-slate-400" : "text-slate-600"}`}>
                    1,500 Word Soft Cap
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className={`p-1.5 rounded-xl hover:bg-white/10 transition-all ${isDarkMode ? "text-slate-400 hover:text-white" : "text-black"}`}
              >
                ✕
              </button>
            </div>

            {/* Modal Tabs */}
            <div className={`flex items-center p-1.5 mx-6 mt-4 rounded-xl border ${isDarkMode ? "bg-white/[0.03] border-white/[0.06]" : "bg-black/[0.03] border-[#FEC545]/30"}`}>
              <button
                onClick={() => setUploadTab("single")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${uploadTab === "single"
                  ? isDarkMode
                    ? "bg-[#FEC545] text-black shadow-sm"
                    : "bg-[#FEC545] text-black shadow-sm"
                  : isDarkMode
                    ? "text-[#FEC545] hover:text-slate-200"
                    : "text-[#FEC545] hover:text-black"
                  }`}
              >
                Single Document / Image
              </button>
              <button
                onClick={() => setUploadTab("multi")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${uploadTab === "multi"
                  ? isDarkMode
                    ? "bg-[#FEC545] text-black shadow-sm"
                    : "bg-[#FEC545] text-black shadow-sm"
                  : isDarkMode
                    ? "text-[#FEC545] hover:text-slate-200"
                    : "text-[#FEC545] hover:text-black"
                  }`}
              >
                2-Image Ordered Upload
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6">
              {uploadTab === "single" ? (
                /* TAB 1: Single Document / Image */
                <div className="flex flex-col gap-4">
                  <div
                    onClick={() => singleFileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-[1.01] ${isDarkMode
                      ? "border-white/[0.15] bg-white/[0.02] hover:bg-white/[0.05] hover:border-[#FEC545]/60"
                      : "border-[#FEC545]/50 bg-[#FEC545]/5 hover:bg-[#FEC545]/15 hover:border-[#FEC545]"
                      }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#FEC545]/20 text-[#FEC545] flex items-center justify-center mb-3 text-xl">
                      📄
                    </div>
                    <p className="text-xs font-bold mb-1">Click to browse or drop file here</p>
                    <p className={`text-[10px] text-center max-w-xs ${isDarkMode ? "text-slate-400" : "text-slate-600"}`}>
                      Supports <strong>.docx, .txt, .md</strong> (max 5 MB) or <strong>PDF, .jpg, .png, .heic, .webp</strong> (max 10 MB / 2 pages)
                    </p>
                  </div>

                  {/* Limits Summary Table */}
                  <div className={`p-3 rounded-xl border text-[11px] flex flex-col gap-1.5 ${isDarkMode ? "bg-white/[0.02] border-white/[0.05] text-slate-400" : "bg-black/[0.02] border-[#FEC545]/20 text-slate-700"}`}>
                    <div className="flex justify-between font-semibold">
                      <span>• Word Documents (.docx, .txt, .md):</span>
                      <span className="text-[#FEC545]">5 MB / ~1,500 words</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>• PDF Files:</span>
                      <span className="text-[#FEC545]">10 MB / 2 Pages Max</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>• Images (.jpg, .png, .heic, .webp):</span>
                      <span className="text-[#FEC545]">10 MB / 2 Images </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* TAB 2: 2-Image Ordered Upload */
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-80">
                      Upload and arrange pages in reading sequence:
                    </span>
                    <button
                      type="button"
                      onClick={swapPageImages}
                      disabled={!page1File && !page2File}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition-all ${!page1File && !page2File
                        ? "opacity-40 cursor-not-allowed"
                        : isDarkMode
                          ? "bg-white/[0.05] hover:bg-white/[0.1] text-[#FEC545] border-white/[0.1]"
                          : "bg-black/[0.05] hover:bg-[#FEC545]/20 text-black border-[#FEC545]/40"
                        }`}
                      title="Swap Page 1 and Page 2"
                    >
                      <span>⇄</span>
                      <span>Swap Pages</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Hidden Inputs for Page 1 and Page 2 */}
                    <input
                      ref={page1InputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif"
                      onChange={handlePage1FileChange}
                      className="hidden"
                    />
                    <input
                      ref={page2InputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif"
                      onChange={handlePage2FileChange}
                      className="hidden"
                    />

                    {/* Slot 1: [Page 1] */}
                    <div
                      className={`relative border-2 border-dashed rounded-2xl p-3 flex flex-col items-center justify-center min-h-[140px] transition-all ${page1File
                        ? isDarkMode
                          ? "border-[#FEC545]/60 bg-[#FEC545]/5"
                          : "border-[#FEC545] bg-[#FEC545]/10"
                        : isDarkMode
                          ? "border-white/[0.15] bg-white/[0.02] hover:border-[#FEC545]/40"
                          : "border-[#FEC545]/30 bg-[#FEC545]/5 hover:border-[#FEC545]"
                        }`}
                    >
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FEC545] text-black">
                        Page 1
                      </span>

                      {page1Preview ? (
                        <div className="flex flex-col items-center gap-1.5 w-full pt-4">
                          <img
                            src={page1Preview}
                            alt="Page 1 Preview"
                            className="h-16 w-auto object-contain rounded-lg border border-white/10 shadow-sm"
                          />
                          <span className="text-[10px] font-mono truncate max-w-[120px]">
                            {page1File.name}
                          </span>
                          <button
                            type="button"
                            className="text-xs text-rose-400 hover:text-rose-300 transition-colors p-1"
                            onClick={() => {
                              setPage1File(null);
                              setPage1Preview(null);
                            }}
                            title="Remove Page 1"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => page1InputRef.current?.click()}
                          className="flex flex-col items-center justify-center cursor-pointer w-full h-full pt-4"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-2xl mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1M12 12V3m0 9l-4-4m4 4l4-4" />
                          </svg>
                          <span className="text-xs font-bold text-[#FEC545]">Upload Slot 1</span>
                          <span className="text-[9px] opacity-70">PNG, JPG, HEIC (≤10MB)</span>
                        </div>
                      )}
                    </div>

                    {/* Slot 2: [Page 2] */}
                    <div
                      className={`relative border-2 border-dashed rounded-2xl p-3 flex flex-col items-center justify-center min-h-[140px] transition-all ${page2File
                        ? isDarkMode
                          ? "border-[#FEC545]/60 bg-[#FEC545]/5"
                          : "border-[#FEC545] bg-[#FEC545]/10"
                        : isDarkMode
                          ? "border-white/[0.15] bg-white/[0.02] hover:border-[#FEC545]/40"
                          : "border-[#FEC545]/30 bg-[#FEC545]/5 hover:border-[#FEC545]"
                        }`}
                    >
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FEC545] text-black">
                        Page 2
                      </span>

                      {page2Preview ? (
                        <div className="flex flex-col items-center gap-1.5 w-full pt-4">
                          <img
                            src={page2Preview}
                            alt="Page 2 Preview"
                            className="h-16 w-auto object-contain rounded-lg border border-white/10 shadow-sm"
                          />
                          <span className="text-[10px] font-mono truncate max-w-[120px]">
                            {page2File.name}
                          </span>
                          <button
                            type="button"
                            className="text-xs text-rose-400 hover:text-rose-300 transition-colors p-1"
                            onClick={() => {
                              setPage2File(null);
                              setPage2Preview(null);
                            }}
                            title="Remove Page 2"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => page2InputRef.current?.click()}
                          className="flex flex-col items-center justify-center cursor-pointer w-full h-full pt-4"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-2xl mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1M12 12V3m0 9l-4-4m4 4l4-4" />
                          </svg>
                          <span className="text-xs font-bold text-[#FEC545]">Upload Slot 2</span>
                          <span className="text-[9px] opacity-70">Optional 2nd Page</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Multi Extract Action Button */}
                  <button
                    type="button"
                    disabled={!page1File && !page2File}
                    onClick={handleMultiImageExtract}
                    className={`w-full py-3 rounded-2xl text-xs font-bold tracking-wider uppercase transition-all duration-300 shadow-md ${!page1File && !page2File
                      ? "opacity-40 cursor-not-allowed bg-slate-800 text-slate-500"
                      : "bg-[#FEC545] hover:bg-[#FEC545]/90 text-black hover:scale-[1.01] active:scale-95"
                      }`}
                  >
                    Extract & Merge Text (Page 1 + Page 2)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}