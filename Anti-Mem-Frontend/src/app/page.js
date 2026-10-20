//aanti2 :
"use client";

import React, { useState, useEffect, useRef } from "react";
import AudioRecorder from "@/components/AudioRecorder";
import AudioVisualizer from "@/components/AudioVisualizer";
import GradingCanvas from "@/components/GradingCanvas";
import PracticeArena from "@/components/practice/PracticeArena";
import CameraCaptureModal from "@/components/CameraCaptureModal";
import useVerifyRecitation from "@/hooks/useVerifyRecitation";
import useExtractDocument from "@/hooks/useExtractDocument";
import FeedbackWidget from "@/components/FeedbackWidget";
import OnboardingTour, { TOUR_STORAGE_KEY } from "@/components/OnboardingTour";
import Tooltip from "@/components/Tooltip";
import { playTapSound } from "@/lib/soundFx";
import { containsArabic, getSpeechLang, computeLiveWordStatus } from "@/lib/arabicText";
import { Camera, ArrowLeft, ArrowRight, ChevronRight, RotateCcw, Mic, Radio, BookOpen, Sparkles, HelpCircle, Eye, Square, Play, Pause, Trash2, Check, RefreshCw, Volume2 } from "lucide-react";

function PinkRibbonIcon({ className = "w-3.5 h-3.5" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M12 2C8.69 2 6 4.69 6 8c0 2.8 1.8 6.1 3.7 9.1L6.5 22h3.2l2.3-3.8 2.3 3.8h3.2l-3.2-4.9C16.2 14.1 18 10.8 18 8c0-3.31-2.69-6-6-6zm0 3c1.66 0 3 1.34 3 3 0 1.8-1.3 4.4-3 7-1.7-2.6-3-5.2-3-7 0-1.66 1.34-3 3-3z" />
    </svg>
  );
}

export default function Home() {
  const [referenceText, setReferenceText] = useState("");
  const [evaluationMode, setEvaluationMode] = useState("strict");
  const [currentAudioBlob, setCurrentAudioBlob] = useState(null);
  const [isTextHidden, setIsTextHidden] = useState(false);
  const [isBatchRecording, setIsBatchRecording] = useState(false);
  const [duration, setDuration] = useState(0);

  const [isDarkMode, setIsDarkMode] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [isTourOpen, setIsTourOpen] = useState(false);

  const [experienceMode, setExperienceMode] = useState("batch");
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [liveWordsStatus, setLiveWordsStatus] = useState([]);
  const [liveSystemMessage, setLiveSystemMessage] = useState("");
  const [hasLiveAlarm, setHasLiveAlarm] = useState(false);
  const [liveIndex, setLiveIndex] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");

  const [liveSessionScore, setLiveSessionScore] = useState(100);
  const [revealedWordsCount, setRevealedWordsCount] = useState(0);
  const revealedWordsCountRef = useRef(0);

  const [hintMessage, setHintMessage] = useState("");
  const [revealMessage, setRevealMessage] = useState("");

  // Upload Modal & Multi-Image States
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [uploadTab, setUploadTab] = useState("single"); // "single" or "multi"
  const [page1File, setPage1File] = useState(null);
  const [page1Preview, setPage1Preview] = useState(null);
  const [page2File, setPage2File] = useState(null);
  const [page2Preview, setPage2Preview] = useState(null);

  const socketRef = useRef(null);
  const recognitionRef = useRef(null);
  const isLiveActiveRef = useRef(false);
  const isRestartingRef = useRef(false);
  const referenceTextRef = useRef(referenceText);
  const liveWordsStatusRef = useRef(liveWordsStatus);

  // Diagnostic toast & mobile engine refs
  const [toast, setToast] = useState(null); // { message, type: "error" | "warning" | "info" | "success" }
  const toastTimerRef = useRef(null);
  const sessionFinalTranscriptRef = useRef("");
  const activeSpeechLangRef = useRef("ar-SA");

  const showToast = (message, type = "info", duration = 4500) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, duration);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    referenceTextRef.current = referenceText;
  }, [referenceText]);

  useEffect(() => {
    liveWordsStatusRef.current = liveWordsStatus;
  }, [liveWordsStatus]);

  const singleFileInputRef = useRef(null);
  const page1InputRef = useRef(null);
  const page2InputRef = useRef(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const { verifyRecitation, cancelVerification, clearEvaluation, resetError, isLoading, error: evaluationError, evaluationResult } = useVerifyRecitation();
  const error = evaluationError;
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
  const currentWordCount = referenceText.trim() ? referenceText.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).length : 0;
  // Arabic reference text => right-to-left layout + ar-SA speech recognition
  const isArabicReference = containsArabic(referenceText);
  const isWordCapExceeded = currentWordCount > 1500;

  // Reset evaluation error / halted state when switching modes (e.g. clicking 'Live', 'Batch', 'Practice')
  useEffect(() => {
    if (resetError) resetError();
  }, [experienceMode]);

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

  // Audio streams for real-time visualizer
  const [batchAudioStream, setBatchAudioStream] = useState(null);
  const [liveAudioStream, setLiveAudioStream] = useState(null);
  const liveStreamRef = useRef(null);

  // Fake Waveform generation for styling (used by audio player)
  const waveformHeights = useRef(Array.from({ length: 30 }, () => Math.floor(Math.random() * 60) + 20));

  useEffect(() => {
    isLiveActiveRef.current = isLiveActive;
  }, [isLiveActive]);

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
      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((track) => track.stop());
        liveStreamRef.current = null;
      }
      if (mediaRecorderRef.current?.stream) {
        mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // ── ONBOARDING TOUR AUTO-LAUNCH (1-SECOND DELAY ON FIRST VISIT) ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const hasCompleted = localStorage.getItem(TOUR_STORAGE_KEY);
      if (!hasCompleted) {
        const timer = setTimeout(() => {
          setIsTourOpen(true);
        }, 1000);
        return () => clearTimeout(timer);
      }
    } catch (err) {
      console.warn("Tour storage check error:", err);
    }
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
    if (resetError) resetError();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      setBatchAudioStream(stream);
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        setBatchAudioStream(null);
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
      setLiveTranscript("");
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
    setLiveTranscript("");
    setBatchAudioStream(null);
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
    setLiveTranscript("");
    setBatchAudioStream(null);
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
    setLiveTranscript("");
    setBatchAudioStream(null);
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
      // Clear any prior live/batch transcript immediately so old attempt is never shown during analysis
      setLiveTranscript("");
      verifyRecitation(audioBlob, referenceText, evaluationMode);
      setIsSubmitted(true);
    }
  };

  const submitDirectly = () => {
    if (isLoading) return;
    setBatchAudioStream(null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        if (typeof mediaRecorderRef.current.requestData === "function") {
          mediaRecorderRef.current.requestData();
        }
      } catch (e) { }

      mediaRecorderRef.current.onstop = () => {
        setBatchAudioStream(null);
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setAudioBlob(blob);
          setAudioUrl(url);
          setRecordingStatus("recorded");
          clearInterval(recordTimerRef.current);
          setIsBatchRecording(false);
          setIsSubmitted(true);

          // Clear any prior live/batch transcript immediately so old attempt is never shown during analysis
          setLiveTranscript("");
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

  function stopVoiceCapture() {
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

  const startVoiceCapture = (explicitRefText, explicitLang) => {
    if (!isLiveActiveRef.current) return;

    stopVoiceCapture();

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      const unsupportedMsg = "Web Speech API is not supported in this browser version. Please use Google Chrome, Microsoft Edge, or Safari.";
      setLiveSystemMessage(unsupportedMsg);
      showToast(unsupportedMsg, "error");
      return;
    }

    const currentRef = (explicitRefText !== undefined ? explicitRefText : (referenceTextRef.current || referenceText || "")).trim();
    // Dynamic Arabic character check right at the exact moment of initialization
    const isArabic = /[\u0600-\u06FF]/.test(currentRef);
    const targetLang = explicitLang || activeSpeechLangRef.current || (isArabic ? "ar-SA" : "en-US");
    activeSpeechLangRef.current = targetLang;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = targetLang;

    console.log(`[SpeechRecognition] Initializing recognition with lang='${recognition.lang}' (isArabic: ${isArabic}) for text: "${currentRef.slice(0, 35)}..."`);

    recognition.onstart = () => {
      console.log(`[SpeechRecognition] onstart fired: actively listening with lang='${recognition.lang}'`);
      setLiveSystemMessage(`Live Listening Active (${isArabic ? `Arabic: ${recognition.lang}` : `English: ${recognition.lang}`}). Speak clearly into mic...`);
    };

    const sentFinalIndices = new Set();
    const refWords = currentRef.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean);
    let lastEventFinal = "";

    recognition.onresult = (event) => {
      if (!isLiveActiveRef.current) return;

      let eventFinal = "";
      let interimTranscript = "";

      for (let i = 0; i < event.results.length; ++i) {
        const item = event.results[i];
        const transcriptPart = item[0]?.transcript || "";
        if (item.isFinal) {
          eventFinal += transcriptPart + " ";
          if (!sentFinalIndices.has(i)) {
            sentFinalIndices.add(i);
            const chunkToSend = transcriptPart.trim();
            if (chunkToSend && socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
              try {
                socketRef.current.send(JSON.stringify({ text: chunkToSend }));
              } catch (e) {
                console.warn("[SpeechRecognition] Socket send note:", e);
              }
            }
          }
        } else {
          interimTranscript += transcriptPart;
        }
      }

      lastEventFinal = eventFinal;

      // 1. Real-Time Combined Stream (Interim + Final)
      const finalTranscript = (sessionFinalTranscriptRef.current + " " + eventFinal).trim();
      const currentSpeechText = (finalTranscript + " " + interimTranscript).trim();
      console.log(`[SpeechRecognition] onresult (lang: ${recognition.lang}): "${currentSpeechText}"`);

      if (currentSpeechText) {
        // Immediately push live transcript to UI state so words appear as user speaks
        setLiveTranscript(currentSpeechText);

        // Real-time client-side word alignment with Arabic normalization (reveals instantly in green)
        // Prevents word duplication by matching against the reference word index sequence
        const targetRefWords = refWords.length > 0 ? refWords : (referenceTextRef.current || "").replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean);
        const updatedStatus = computeLiveWordStatus(targetRefWords, currentSpeechText, liveWordsStatusRef.current);
        setLiveWordsStatus(updatedStatus);
        liveWordsStatusRef.current = updatedStatus;

        // Dynamic score update
        const recitedWords = updatedStatus.filter((item) => item.status !== "pending");
        const correctWords = updatedStatus.filter((item) => item.status === "correct" || item.status === "revealed" || item.overridden);
        if (recitedWords.length > 0) {
          const rawAcc = Math.round((correctWords.length / recitedWords.length) * 100);
          const liveAcc = Math.max(0, rawAcc - (revealedWordsCountRef.current * 10));
          setLiveSessionScore(liveAcc);
        }
      }
    };

    recognition.onerror = (err) => {
      console.warn(`[SpeechRecognition] onerror: ${err.error}`, err);

      let msg = "";
      let toastType = "warning";

      if (err.error === "not-allowed" || err.error === "service-not-allowed") {
        msg = "Microphone access was denied. Please allow microphone permissions in browser settings.";
        toastType = "error";
      } else if (err.error === "audio-capture") {
        msg = "Microphone hardware error. No sound capture device detected.";
        toastType = "error";
      } else if (err.error === "language-not-supported") {
        let fallbackLang = "ar";
        if (recognition.lang === "ar-SA") {
          fallbackLang = "ar";
        } else if (recognition.lang === "ar") {
          fallbackLang = typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";
        } else {
          fallbackLang = "en-US";
        }
        activeSpeechLangRef.current = fallbackLang;
        msg = `Speech recognition language '${recognition.lang}' not supported on this device. Retrying with '${fallbackLang}'...`;
        toastType = "warning";
        setLiveSystemMessage(msg);
        showToast(msg, toastType);

        stopVoiceCapture();
        if (isLiveActiveRef.current) {
          setTimeout(() => {
            if (isLiveActiveRef.current) {
              startVoiceCapture(currentRef, fallbackLang);
            }
          }, 200);
        }
        return;
      } else if (err.error === "no-speech") {
        msg = "Listening for recitation... Speak clearly into your microphone.";
        toastType = "info";
      } else if (err.error === "network") {
        msg = "Speech network connection glitch. Reconnecting speech recognition...";
        toastType = "warning";
      } else if (err.error === "aborted") {
        msg = "Microphone listening was interrupted. Reconnecting...";
        toastType = "info";
      } else {
        msg = `Microphone notice: ${err.error}`;
        toastType = "warning";
      }

      setLiveSystemMessage(msg);
      showToast(msg, toastType);

      const recoverableErrors = ["network", "no-speech", "aborted"];
      if (recoverableErrors.includes(err.error) && isLiveActiveRef.current) {
        const retryDelay = err.error === "network" ? 1500 : 300;

        if (!isRestartingRef.current) {
          isRestartingRef.current = true;
          stopVoiceCapture();

          setTimeout(() => {
            if (isLiveActiveRef.current) {
              startVoiceCapture(currentRef, activeSpeechLangRef.current);
            }
            isRestartingRef.current = false;
          }, retryDelay);
        }
      }
    };

    recognition.onend = () => {
      console.log(`[SpeechRecognition] onend fired (lang: ${recognition.lang}, active: ${isLiveActiveRef.current})`);
      if (lastEventFinal) {
        sessionFinalTranscriptRef.current = (sessionFinalTranscriptRef.current + " " + lastEventFinal).trim();
        lastEventFinal = "";
      }
      if (isLiveActiveRef.current && !isRestartingRef.current) {
        try {
          recognition.start();
          console.log(`[SpeechRecognition] Auto-restarted listening with lang='${recognition.lang}'`);
        } catch (e) {
          console.warn("[SpeechRecognition] Auto-restart note:", e);
          setTimeout(() => {
            if (isLiveActiveRef.current) {
              try {
                recognition.start();
              } catch (err) {
                startVoiceCapture(currentRef, activeSpeechLangRef.current);
              }
            }
          }, 250);
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.lang = targetLang;
      recognition.start();
      console.log(`[SpeechRecognition] recognition.start() successfully invoked with lang='${recognition.lang}'`);
    } catch (e) {
      console.error("[SpeechRecognition] Failed invoking recognition.start():", e);
      if (targetLang === "ar-SA") {
        console.warn("[SpeechRecognition] Immediate start failure with 'ar-SA', falling back to 'ar'...");
        activeSpeechLangRef.current = "ar";
        setTimeout(() => {
          if (isLiveActiveRef.current) {
            startVoiceCapture(currentRef, "ar");
          }
        }, 150);
        return;
      }
      const startErrMsg = `Could not start microphone recognition: ${e.message || e}`;
      setLiveSystemMessage(startErrMsg);
      showToast(startErrMsg, "error");
    }
  };

  const handleToggleLiveAssistant = () => {
    if (isLiveActive) {
      if (socketRef.current) {
        if (socketRef.current.readyState === WebSocket.OPEN) {
          try {
            socketRef.current.send(JSON.stringify({ action: "terminate_session" }));
          } catch (e) { }
        }
        try {
          socketRef.current.close();
        } catch (e) { }
      }
      setIsLiveActive(false);
      isLiveActiveRef.current = false;
      sessionFinalTranscriptRef.current = "";
      setToast(null);
      stopVoiceCapture();
      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((track) => track.stop());
        liveStreamRef.current = null;
      }
      setLiveAudioStream(null);
      setLiveSystemMessage("Live Session Closed.");
      setHintMessage("");
      setRevealMessage("");
    } else {
      if (!referenceText.trim()) {
        alert("Please input ground truth text before engaging the Live Assistant configuration.");
        return;
      }

      // 1. Immediately engage active flags so UI and speech capture respond instantly
      setIsLiveActive(true);
      isLiveActiveRef.current = true;
      setIsTextHidden(true);
      if (resetError) resetError();
      sessionFinalTranscriptRef.current = "";
      const isArabic = /[\u0600-\u06FF]/.test(referenceText);
      activeSpeechLangRef.current = isArabic ? "ar-SA" : "en-US";
      setToast(null);
      setLiveTranscript("");
      setLiveIndex(0);
      setLiveSessionScore(100);
      setRevealedWordsCount(0);
      revealedWordsCountRef.current = 0;
      setHasLiveAlarm(false);
      setHintMessage("");
      setRevealMessage("");

      // 2. Pre-populate initial word alignment chips from ground truth text (all visible as pending)
      const initialWords = referenceText
        .replace(/[\u2014\u2013\-]/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => ({ word: w, status: "pending" }));
      setLiveWordsStatus(initialWords);
      liveWordsStatusRef.current = initialWords;

      // 3. Immediately start speech recognition with current referenceText and target language
      startVoiceCapture(referenceText, activeSpeechLangRef.current);

      // Connect live audio stream for real-time visualizer
      if (navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          })
          .then((stream) => {
            if (isLiveActiveRef.current) {
              liveStreamRef.current = stream;
              setLiveAudioStream(stream);
            } else {
              stream.getTracks().forEach((t) => t.stop());
            }
          })
          .catch((err) => {
            console.warn("[LiveAssistant] Could not open live visualizer stream:", err);
          });
      }

      // 4. Connect WebSocket in background
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
      const wsBase = apiBase.replace(/^http/, "ws");
      const wsUrl = `${wsBase}/live-recitation`;
      console.log("[LiveAssistant] Attempting WebSocket connection to:", wsUrl);
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        console.log("[LiveAssistant] WebSocket connection established.");
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              reference_text: referenceText,
              mode: evaluationMode,
            })
          );
        }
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

            // Merge incoming status with local client status: do NOT un-reveal words already matched in real-time
            setLiveWordsStatus((prev) => {
              const currentList = prev.length > 0 ? prev : (liveWordsStatusRef.current || []);
              const merged = incomingWordsStatus.map((item, idx) => {
                const local = currentList[idx];
                if (local && (local.status === "correct" || local.status === "revealed" || local.overridden)) {
                  return local;
                }
                return item;
              });
              liveWordsStatusRef.current = merged;
              return merged;
            });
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
        console.warn("[LiveAssistant] Live Stream WebSocket notice (continuing in client live mode):", err);
      };

      ws.onclose = () => {
        console.log("[LiveAssistant] WebSocket connection closed.");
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
    playTapSound();
    const currentStatus = [...liveWordsStatusRef.current];
    const nextPendingIdx = currentStatus.findIndex((item) => item.status === "pending");
    if (nextPendingIdx === -1) {
      return; // All words already recited or revealed
    }

    // Reveal this word
    currentStatus[nextPendingIdx] = {
      ...currentStatus[nextPendingIdx],
      status: "revealed",
      revealed: true,
      assisted: true,
    };
    setLiveWordsStatus(currentStatus);
    liveWordsStatusRef.current = currentStatus;

    // Increment penalty count (-10% per revealed word)
    const nextCount = revealedWordsCountRef.current + 1;
    revealedWordsCountRef.current = nextCount;
    setRevealedWordsCount(nextCount);

    // Compute updated penalized live accuracy
    const recitedWords = currentStatus.filter((item) => item.status !== "pending");
    const correctWords = currentStatus.filter((item) => item.status === "correct");
    let baseAcc = 100;
    if (recitedWords.length > 0) {
      baseAcc = Math.round((correctWords.length / recitedWords.length) * 100);
    }
    const penalizedScore = Math.max(0, baseAcc - nextCount * 10);
    setLiveSessionScore(penalizedScore);

    // Notify backend WebSocket if active
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      try {
        socketRef.current.send(
          JSON.stringify({
            action: "request_reveal",
            word_index: nextPendingIdx,
            word: currentStatus[nextPendingIdx].word,
          })
        );
      } catch (e) { }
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
          isLiveActive: isLiveActive,
          liveIndex: liveIndex,
          session_score: parseFloat(Math.max(0, liveSessionScore).toFixed(1)),
          revealed_count: revealedWordsCount,
        }
        : null
      : evaluationResult;

  const isAssistantLocked = !referenceText.trim();
  const shouldHideText = isLiveActive || isBatchRecording;
  const hasEvaluation = !!derivedEvaluationResult || isLoading || !!error;
  const isWelcomeState = !hasEvaluation && !isLiveActive && experienceMode !== "practice";


  return (
    <div
      className={`h-screen max-h-[100dvh] mobile-app-shell flex flex-col relative overflow-hidden transition-colors duration-500 ${isDarkMode ? "bg-[#1A0D14] text-[#FCE7EC]" : "bg-[#FCE7EC] text-[#2C1A2E]"
        }`}
      style={{ fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
    >
      {/* ── DIAGNOSTIC / ERROR TOAST ──────────────────────────── */}
      {toast && (
        <div
          role="alert"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-sm sm:max-w-md w-[92%] sm:w-auto px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-2xl border transition-all animate-in fade-in slide-in-from-top-3 flex items-center justify-between gap-3 pointer-events-auto ${
            toast.type === "error"
              ? isDarkMode
                ? "bg-rose-950/95 border-rose-500/50 text-rose-200 shadow-rose-950/50"
                : "bg-rose-50 border-rose-300 text-rose-800 shadow-rose-200/50"
              : toast.type === "warning"
                ? isDarkMode
                  ? "bg-amber-950/95 border-amber-500/50 text-amber-200 shadow-amber-950/50"
                  : "bg-amber-50 border-amber-300 text-amber-800 shadow-amber-200/50"
                : isDarkMode
                  ? "bg-[#2C1A2E]/95 border-[#E04D75]/40 text-[#FCE7EC] shadow-black/50"
                  : "bg-white/95 border-[#F3BDCB] text-[#2C1A2E] shadow-pink-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base shrink-0">
              {toast.type === "error" ? "🚫" : toast.type === "warning" ? "⚠️" : "🎙️"}
            </span>
            <span className="leading-snug">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg hover:opacity-70 text-xs font-bold shrink-0 transition-opacity"
            aria-label="Dismiss alert"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── AMBIENT BACKGROUND ORBS ─────────────────────────────── */}
      {isDarkMode && (
        <div className="ambient-bg">
          <div
            className="ambient-orb ambient-orb-1"
            style={{ background: "radial-gradient(circle, rgba(224,77,117,0.18) 0%, transparent 70%)" }}
          />
          <div
            className="ambient-orb ambient-orb-2"
            style={{ background: "radial-gradient(circle, rgba(243,178,192,0.12) 0%, transparent 70%)" }}
          />
          <div
            className="ambient-orb ambient-orb-3"
            style={{ background: "radial-gradient(circle, rgba(138,36,92,0.14) 0%, transparent 70%)" }}
          />
        </div>
      )}

      {/* ── TOP NAVIGATION BAR (Slim 48-52px Mobile App Bar) ────────────────────────── */}
      <header
        className={`shrink-0 relative z-30 w-full px-3 sm:px-6 pt-[max(10px,env(safe-area-inset-top,10px))] pb-2 min-h-[48px] max-h-[52px] sm:max-h-none flex items-center justify-between gap-x-2 transition-all duration-300 ${isDarkMode
          ? "border-b border-[#E04D75]/[0.12] bg-[#1A0D14]/85 backdrop-blur-2xl"
          : "border-b border-[#F3BDCB]/40 bg-white/40 backdrop-blur-md sm:bg-transparent sm:border-transparent"
          }`}
      >
        {/* Logo & Status Indicator & Walkthrough Trigger */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="relative flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" className="w-5 h-5 sm:w-6 sm:h-6 text-[#E04D75]" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
            </svg>
            {/* Live acoustic / connection pulse indicator */}
            <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isLiveActive ? "bg-rose-400" : "bg-emerald-400"}`} />
              <span className={`relative inline-flex rounded-full h-2 w-2 ${isLiveActive ? "bg-[#E04D75]" : "bg-emerald-500"}`} />
            </span>
          </div>

          <span className="text-[#2C1A2E] dark:text-[#FCE7EC] font-extrabold tracking-wider text-xs sm:text-base hidden xs:inline">
            AURA
          </span>

          {/* Re-accessible "How It Works" Header Trigger */}
          <button
            id="how-it-works-btn"
            type="button"
            onClick={() => {
              playTapSound();
              if (experienceMode === "practice") {
                setExperienceMode("batch");
              }
              setIsTourOpen(true);
            }}
            className={`inline-flex items-center justify-center w-8 h-8 sm:w-auto sm:px-2.5 sm:py-1 rounded-full text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${isDarkMode
              ? "bg-[#2C1A2E]/80 border-[#E04D75]/40 text-[#F3B2C0] hover:bg-[#E04D75]/25 hover:text-white"
              : "bg-white/80 border-[#F3BDCB] text-[#7A526A] hover:bg-[#FCE7EC] hover:text-[#E04D75] shadow-xs"
              }`}
            title="How it works - Restart Walkthrough"
            aria-label="How it works"
          >
            <span className="hidden sm:inline mr-1">How it works</span>
            <span className="w-4 h-4 rounded-full bg-[#E04D75] text-white flex items-center justify-center text-[10px] font-bold leading-none">?</span>
          </button>
        </div>

        {/* Right: Modern segmented tab bar / pill selector [Batch | Live | Practice] */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            id="tour-step-navigation-modes"
            className="flex items-center p-0.5 sm:p-1 rounded-full gap-0.5 bg-white/85 dark:bg-[#2C1A2E]/90 backdrop-blur-md border border-[#F3BDCB] dark:border-[#E04D75]/30 shadow-xs"
          >
            <Tooltip text="Full recitation grading after recording" position="bottom">
              <button
                id="mode-batch-btn"
                onClick={() => {
                  if (resetError) resetError();
                  setExperienceMode("batch");
                  if (isLiveActive) handleToggleLiveAssistant();
                }}
                className={`min-h-[38px] sm:min-h-[30px] px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all duration-200 cursor-pointer active:scale-95 ${experienceMode === "batch"
                  ? "bg-[#E04D75] text-white shadow-sm"
                  : isDarkMode
                    ? "text-[#F3B2C0] hover:text-white"
                    : "text-[#7A526A] hover:text-[#2C1A2E]"
                  }`}
              >
                Batch
              </button>
            </Tooltip>

            <Tooltip text="Real-time acoustic feedback as you speak" position="bottom">
              <button
                id="mode-live-btn"
                onClick={() => {
                  if (resetError) resetError();
                  setExperienceMode("live");
                }}
                className={`min-h-[38px] sm:min-h-[30px] px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all duration-200 flex items-center gap-1 cursor-pointer active:scale-95 ${experienceMode === "live"
                  ? "bg-[#E04D75] text-white shadow-sm"
                  : isDarkMode
                    ? "text-[#F3B2C0] hover:text-white"
                    : "text-[#7A526A] hover:text-[#2C1A2E]"
                  }`}
              >
                {isLiveActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping flex-shrink-0" />
                )}
                Live
              </button>
            </Tooltip>

            <Tooltip text="Sentence puzzles & recall games" position="bottom">
              <button
                id="mode-practice-btn"
                onClick={() => {
                  if (resetError) resetError();
                  setExperienceMode("practice");
                  if (isLiveActive) handleToggleLiveAssistant();
                }}
                className={`min-h-[38px] sm:min-h-[30px] px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all duration-200 flex items-center gap-1 cursor-pointer active:scale-95 ${experienceMode === "practice"
                  ? "bg-[#E04D75] text-white shadow-sm"
                  : isDarkMode
                    ? "text-[#F3B2C0] hover:text-white"
                    : "text-[#7A526A] hover:text-[#2C1A2E]"
                  }`}
              >
                <span>Practice</span>
              </button>
            </Tooltip>
          </div>
        </div>
      </header>

      {/* ── GLOBAL BREADCRUMB & BACK NAVIGATION ────────────────── */}
      <div className="shrink-0 z-20 w-full px-3 sm:px-6 py-1.5 flex items-center justify-center">
        <div className="w-full max-w-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {experienceMode === "practice" ? (
              <button
                id="nav-back-to-batch-btn"
                onClick={() => setExperienceMode("batch")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${isDarkMode
                  ? "bg-[#2C1A2E]/80 border-[#E04D75]/30 text-[#F3B2C0] hover:bg-[#E04D75]/20"
                  : "bg-white/80 border-[#F3BDCB] text-[#7A526A] hover:text-[#2C1A2E] hover:bg-white shadow-xs"
                  }`}
                title="Return to Recitation"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Reciter</span>
              </button>
            ) : experienceMode === "live" ? (
              <button
                id="nav-back-to-batch-from-live-btn"
                onClick={() => {
                  if (isLiveActive) handleToggleLiveAssistant();
                  setExperienceMode("batch");
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${isDarkMode
                  ? "bg-[#2C1A2E]/80 border-[#E04D75]/30 text-[#F3B2C0] hover:bg-[#E04D75]/20"
                  : "bg-white/80 border-[#F3BDCB] text-[#7A526A] hover:text-[#2C1A2E] hover:bg-white shadow-xs"
                  }`}
                title="Return to Standard Reciter"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Batch Mode</span>
              </button>
            ) : hasEvaluation && !isLoading ? (
              <button
                id="nav-back-to-new-recitation-btn"
                onClick={cancelVerification}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${isDarkMode
                  ? "bg-[#2C1A2E]/80 border-[#E04D75]/30 text-[#F3B2C0] hover:bg-[#E04D75]/20"
                  : "bg-white/80 border-[#F3BDCB] text-[#7A526A] hover:text-[#2C1A2E] hover:bg-white shadow-xs"
                  }`}
                title="Clear current evaluation and recite again"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Reciter</span>
              </button>
            ) : null}

            {/* Breadcrumb Trail
            <div className="flex items-center gap-1.5 text-[11px] text-[#7A526A] font-medium">
              <span
                onClick={() => {
                  if (isLiveActive) handleToggleLiveAssistant();
                  setExperienceMode("batch");
                }}
                className="hover:text-[#E04D75] cursor-pointer"
              >
                Recitation
              </span>
              <span>/</span>
              {experienceMode === "practice" ? (
                <span className="font-bold text-[#E04D75]">Practice &amp; Quiz Arena</span>
              ) : experienceMode === "live" ? (
                <span className="font-bold text-[#E04D75]">Live Voice Assistant</span>
              ) : hasEvaluation ? (
                <span className="font-bold text-[#E04D75]">Evaluation Report</span>
              ) : (
                <span className="font-bold text-[#2C1A2E] dark:text-[#FCE7EC]">Standard Mode</span>
              )}
            </div> */}
          </div>

          {hasEvaluation && experienceMode === "batch" && !isLoading && (
            <button
              onClick={cancelVerification}
              className="text-[11px] text-[#E04D75] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
              title="Reset evaluation and record another take"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">New Take</span>
            </button>
          )}
        </div>
      </div>

      {/* ── MAIN CONTENT ────────────────────────────────────────── */}
      <main className={`relative z-10 flex-1 min-h-0 flex flex-col items-center justify-between px-3 sm:px-6 md:px-8 pt-1.5 overflow-hidden w-full ${
        experienceMode === "practice" ? "pb-1.5" : "pb-24 md:pb-1.5"
      }`}>
        <div className="w-full max-w-xl flex-1 min-h-0 flex flex-col justify-between gap-2.5 mx-auto">
          {experienceMode === "practice" ? (
            <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
              <PracticeArena
                referenceText={referenceText}
                setReferenceText={setReferenceText}
                isDarkMode={isDarkMode}
                onBackToRecitation={() => setExperienceMode("batch")}
              />
            </div>
          ) : (
            <>
              {/* ══ TOP SECTION: EVALUATION / WELCOME (INDEPENDENT SCROLL CONTAINER) ══════════ */}
              <div className={`flex-1 min-h-0 w-full overflow-y-auto overscroll-contain pr-1 custom-scrollbar flex flex-col ${isLiveActive || hasEvaluation ? "max-h-none" : "max-h-[45vh] sm:max-h-[60vh]"}`}>
                {/* WELCOME STATE */}
                {isWelcomeState && (
                  <div
                    className={`w-full rounded-2xl flex flex-col items-center justify-center py-5 sm:py-7 px-4 sm:px-6 text-center fade-slide-up ${isDarkMode ? "glass-card backdrop-blur-2xl" : "bg-white border border-[#F3BDCB] shadow-sm"
                      }`}
                    style={isDarkMode ? {
                      background: "rgba(26, 13, 20, 0.50)",
                      border: "1px solid rgba(224, 77, 117, 0.22)",
                    } : undefined}
                  >

                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCE7EC] border border-[#F3BDCB] text-[#E04D75] text-xs font-semibold shadow-xs mb-5">
                      <PinkRibbonIcon className="w-3.5 h-3.5 text-[#E04D75] shrink-0" />
                      <span>Pink October For Her</span>
                    </div>

                    <h2
                      className={`text-lg sm:text-xl md:text-2xl font-bold mb-1.5 ${isDarkMode ? "text-[#FCE7EC]" : "text-[#2C1A2E]"
                        }`}
                    >
                      Ready to Evaluate Your Recitation
                    </h2>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed max-w-md mx-auto mb-3.5 ${isDarkMode ? "shimmer-text font-medium" : "text-[#7A526A]"}`}
                      style={isDarkMode ? {
                        backgroundImage: "linear-gradient(90deg, #F3B2C0 0%, #E04D75 50%, #F3B2C0 100%)",
                        backgroundSize: "200% auto",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                      } : undefined}
                    >
                      Enter reference text below or upload a Word, PDF, Text, or Image file — then tap the mic to start recitation for real-time grading.
                    </p>

                    {/* Practice & Quiz Arena Direct CTA */}
                    <div
                      id="tour-step-practice-banner"
                      className={`mt-3 w-full py-2.5 px-3.5 rounded-xl flex items-center justify-between border ${isDarkMode
                        ? "bg-gradient-to-r from-[#E04D75]/20 via-[#E04D75]/10 to-[#8A245C]/05 border-[#E04D75]/40 text-[#F3B2C0]"
                        : "bg-[#FCE7EC] border-[#F3BDCB]"
                        }`}
                    >
                      <div className="text-left">
                        <div className={`font-bold text-xs sm:text-sm ${isDarkMode ? "" : "text-[#2C1A2E]"}`}>Try Practice </div>
                        <div className={`text-[11px] ${isDarkMode ? "opacity-75" : "text-[#7A526A]"}`}>Memorize Before Reciting</div>
                      </div>
                      <button
                        id="welcome-launch-practice-btn"
                        onClick={() => setExperienceMode("practice")}
                        className="flex-shrink-0 bg-[#E04D75] hover:bg-[#C83B61] text-white font-semibold text-[11px] uppercase rounded-full px-3.5 py-1.5 transition-all cursor-pointer"
                      >
                        Try Now →
                      </button>
                    </div>
                  </div>
                )}

                {/* LIVE MODE: COMPACT ACOUSTIC MONITOR STRIP */}
                {experienceMode === "live" && isLiveActive && (
                  <div
                    className={`w-full rounded-xl px-3 py-1.5 mb-2.5 fade-slide-up relative overflow-hidden backdrop-blur-xl transition-all border ${
                      isDarkMode
                        ? "bg-[#1A0D14]/85 border-[#E04D75]/25 shadow-sm text-[#FCE7EC]"
                        : "bg-white/90 border-[#F3BDCB] shadow-xs text-[#2C1A2E]"
                    }`}
                  >
                    <div
                      className={`absolute top-0 left-0 right-0 h-[2px] live-progress-bar ${
                        isDarkMode ? "bg-[#E04D75]/40" : "bg-[#E04D75]/30"
                      }`}
                    />
                    <div className="flex items-center justify-between gap-2.5">
                      {/* Left: Tiny Pulsing Listening Status */}
                      <div className="flex items-center gap-1.5 shrink-0 select-none">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E04D75]" />
                        </span>
                        <span className="text-[11px] font-semibold text-[#E04D75] tracking-tight">
                          🎙️ {isArabicReference ? "جاري الاستماع..." : "Listening..."}
                        </span>
                      </div>

                      {/* Center: Real-Time Dynamic Micro-Waveform */}
                      <div className="flex-1 max-w-[200px] h-5 overflow-hidden flex items-center">
                        <AudioVisualizer
                          stream={liveAudioStream}
                          isActive={isLiveActive}
                          isDarkMode={isDarkMode}
                          height={18}
                          barCount={22}
                          minBarHeight={2}
                          showStatusCue={false}
                        />
                      </div>

                      {/* Right: Word Progress / Penalty Badge */}
                      <div className="flex items-center gap-1.5 shrink-0 select-none">
                        {revealedWordsCount > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-400 border border-purple-500/30">
                            -{revealedWordsCount * 10}%
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                            isDarkMode ? "bg-[#E04D75]/15 text-[#F3B2C0]" : "bg-[#FCE7EC] text-[#7A526A]"
                          }`}
                        >
                          {liveWordsStatus.filter((w) => w.status === "correct" || w.status === "revealed").length} / {liveWordsStatus.length}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* EVALUATION RESULT (GradingCanvas) */}
                {hasEvaluation && (
                  <div className="w-full fade-slide-up pb-3">
                    <GradingCanvas
                      evaluationResult={derivedEvaluationResult}
                      isLoading={isLoading}
                      error={error}
                      isDarkMode={isDarkMode}
                      realTimeText={experienceMode === "live" && !isLoading ? liveTranscript : ""}
                      onCancel={cancelVerification}
                      onRetry={() => {
                        playTapSound();
                        if (cancelVerification) cancelVerification();
                        if (cancelRecording) cancelRecording();
                      }}
                      audioUrl={audioUrl}
                    />
                  </div>
                )}
              </div>

              {/* ══ BOTTOM SECTION: INPUT BAR (Gemini-style, PINNED) ══════════ */}
              <div className={`shrink-0 w-full z-20 pt-1 pb-1 ${(isLiveActive || hasEvaluation) ? "hidden md:block" : "block"}`}>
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
                      ? "bg-[#E04D75]/10 border-[#E04D75]/30 text-[#F3B2C0]"
                      : "bg-[#E04D75]/08 border-[#F3BDCB] text-[#2C1A2E]"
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
                  id="tour-step-study-material"
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`w-full rounded-3xl overflow-hidden transition-all duration-300 relative backdrop-blur-2xl ${isDraggingOver
                    ? isDarkMode
                      ? "ring-2 ring-[#E04D75] bg-[#E04D75]/10"
                      : "ring-2 ring-[#E04D75] bg-[#E04D75]/08"
                    : isDarkMode
                      ? "input-glass"
                      : "input-glass-light"
                    }`}
                >
                  {/* Dragging Overlay */}
                  {isDraggingOver && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#2C1A2E]/75 backdrop-blur-md border-2 border-dashed border-[#E04D75] rounded-3xl pointer-events-none fade-slide-up">
                      <span className="text-3xl mb-1">📄</span>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#F3B2C0]">
                        Drop Word (.docx), PDF, TXT, or 1-2 Images here
                      </span>
                      <span className="text-[10px] text-[#F3B2C0]/70 mt-0.5">
                        $0 Cost Local OCR & Parsing • 1,500 Word Soft Cap
                      </span>
                    </div>
                  )}

                  {/* Extraction in progress overlay */}
                  {isExtracting && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#2C1A2E]/65 backdrop-blur-md rounded-3xl pointer-events-none fade-slide-up">
                      <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#2C1A2E]/90 border border-[#E04D75]/40 text-[#F3B2C0] text-xs font-bold shadow-xl">
                        <svg className="w-4 h-4 animate-spin text-[#E04D75]" fill="none" viewBox="0 0 24 24">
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
                      dir={isArabicReference ? "rtl" : "ltr"}
                      lang={isArabicReference ? "ar" : "en"}
                      value={referenceText}
                      onChange={(e) => setReferenceText(e.target.value)}
                      disabled={shouldHideText || isExtracting}
                      placeholder="Enter ground truth text to recite (up to 1,500 words), or tap '+' to upload Word, PDF, TXT, or 1-2 Images…"
                      rows={2}
                      className={`w-full px-4 pt-3.5 pb-2 text-xs sm:text-sm leading-relaxed bg-transparent border-none outline-none resize-none transition-all placeholder-opacity-100 ${
                        isLiveActive
                          ? "blur-2xl opacity-0 max-h-0 min-h-0 py-0 select-none pointer-events-none"
                          : shouldHideText
                            ? "blur-md select-none pointer-events-none"
                            : ""
                      } ${isDarkMode ? "text-[#FCE7EC] placeholder-[#E04D75]/50" : "text-[#2C1A2E] placeholder-[#A88295]"}`}
                      style={{
                        minHeight: isLiveActive ? "0px" : "62px",
                        ...(isArabicReference ? { direction: "rtl", textAlign: "right" } : {}),
                      }}
                    />

                    {/* Recording / Blind Mode active overlay */}
                    {isLiveActive ? (
                      <div className="py-2.5 px-3 flex items-center justify-between gap-2 flex-wrap fade-slide-up">
                        <span
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold tracking-wide shadow-xs ${
                            isDarkMode
                              ? "bg-[#2C1A2E]/95 text-[#F3B2C0] border border-[#E04D75]/40"
                              : "bg-white/95 text-[#E04D75] border border-[#F3BDCB]"
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full bg-[#E04D75] animate-ping shrink-0" />
                          <span>{isArabicReference ? "🔒 التسميع غيباً — النص مخفي" : "🔒 Blind Recitation Active — Text Hidden"}</span>
                        </span>

                        {/* REVEAL WORD INLINE ACTION BUTTON */}
                        <button
                          type="button"
                          id="reveal-word-btn"
                          onClick={handleRequestReveal}
                          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer border ${
                            isDarkMode
                              ? "bg-purple-950/80 hover:bg-purple-900 border-purple-500/50 text-purple-200 hover:text-white"
                              : "bg-purple-600 hover:bg-purple-700 border-purple-600 text-white shadow-purple-500/20"
                          }`}
                          title={isArabicReference ? "كشف الكلمة التالية بخصم 10% من الدرجة" : "Reveal next word (-10% score penalty)"}
                        >
                          <span>👁️</span>
                          <span className="font-bold tracking-tight">
                            {isArabicReference ? "كشف كلمة (-10%)" : "REVEAL WORD (-10%)"}
                          </span>
                        </button>
                      </div>
                    ) : shouldHideText ? (
                      <div className="inset-0 flex items-center justify-center pointer-events-none">
                        <span
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${isDarkMode
                            ? "bg-[#1A0D14]/90 text-[#F3B2C0] border border-[#E04D75]/30"
                            : "bg-white/90 text-[#E04D75] border border-[#F3BDCB]"
                            }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#E04D75] animate-ping" />
                          Recording — Text Hidden
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Bottom toolbar */}
                  <div className={`flex flex-col sm:flex-row items-center sm:justify-between gap-2 px-3 sm:px-4 py-2 border-t backdrop-blur-md ${isDarkMode ? "border-[#E04D75]/[0.10]" : "border-[#F3BDCB]"}`}>
                    {/* LEFT / ROW 1: Circular Modern '+' Upload Icon + Instant Camera Snap + Mode Toggle + Word Counter */}
                    <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap w-full sm:w-auto">
                      <div className="flex items-center gap-1.5">
                        {/* MODERN CIRCULAR '+' UPLOAD BUTTON */}
                        <Tooltip text="Upload Word, PDF, or image" position="top">
                          <button
                            id="modern-upload-plus-btn"
                            type="button"
                            disabled={shouldHideText || isExtracting}
                            onClick={() => setShowUploadModal(true)}
                            aria-label="Upload Documents"
                            className={`w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all duration-300 border active:scale-95 cursor-pointer touch-manipulation ${shouldHideText || isExtracting
                              ? "opacity-40 cursor-not-allowed border-[#E04D75]/[0.10]"
                              : isDarkMode
                                ? "bg-[#E04D75]/15 hover:bg-[#E04D75]/30 text-[#F3B2C0] border-[#E04D75]/40 hover:border-[#E04D75] shadow-[0_0_12px_rgba(224,77,117,0.20)]"
                                : "bg-[#FCE7EC] hover:bg-[#F3BDCB] text-[#E04D75] border-[#F3BDCB]"
                              }`}
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              fill="none"
                              viewBox="0 0 24 24"
                              strokeWidth={2.5}
                              stroke="currentColor"
                              className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                            </svg>
                          </button>
                        </Tooltip>

                        {/* INSTANT CAMERA CAPTURE BUTTON */}
                        <Tooltip text="Snap photo of study notes" position="top">
                          <button
                            id="instant-camera-btn"
                            type="button"
                            disabled={shouldHideText || isExtracting}
                            onClick={() => setShowCameraModal(true)}
                            aria-label="Snap photo directly with device camera"
                            className={`w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all duration-300 border active:scale-95 cursor-pointer touch-manipulation ${shouldHideText || isExtracting
                              ? "opacity-40 cursor-not-allowed border-[#E04D75]/[0.10]"
                              : isDarkMode
                                ? "bg-[#E04D75]/15 hover:bg-[#E04D75]/30 text-[#F3B2C0] border-[#E04D75]/40 hover:border-[#E04D75] shadow-[0_0_12px_rgba(224,77,117,0.20)]"
                                : "bg-[#FCE7EC] hover:bg-[#F3BDCB] text-[#E04D75] border-[#F3BDCB]"
                              }`}
                          >
                            <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </Tooltip>
                      </div>

                      {/* Strict / Semantic / Smart AI — 3-option segmented control */}
                      <div
                        id="tour-step-rigor-modes"
                        className={`flex items-center gap-0.5 p-1 rounded-xl border text-xs sm:text-[10px] ${isDarkMode
                          ? "bg-[#E04D75]/[0.05] border-[#E04D75]/[0.10]"
                          : "bg-[#F9E0E7] border-[#F3BDCB]"
                          }`}
                      >
                        {/* Strict */}
                        <Tooltip text="Word-for-word accuracy" position="top">
                          <button
                            id="rigor-strict-btn"
                            disabled={shouldHideText || isExtracting}
                            onClick={() => setEvaluationMode("strict")}
                            className={`min-h-[38px] sm:min-h-[26px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-semibold transition-all duration-200 active:scale-95 touch-manipulation ${evaluationMode === "strict"
                              ? isDarkMode
                                ? "bg-[#E04D75]/20 text-[#F3B2C0]"
                                : "bg-[#E04D75] text-white shadow-sm"
                              : isDarkMode
                                ? "text-[#F3B2C0] hover:text-white"
                                : "text-[#7A526A] hover:text-[#2C1A2E]"
                              } ${shouldHideText || isExtracting
                                ? "opacity-40 cursor-not-allowed"
                                : "cursor-pointer"
                              }`}
                          >
                            Strict
                          </button>
                        </Tooltip>

                        {/* Semantic */}
                        <Tooltip text="Forgiving of minor changement for word forms like synonyms" position="top">
                          <button
                            id="rigor-semantic-btn"
                            disabled={shouldHideText || isExtracting}
                            onClick={() => setEvaluationMode("semantic")}
                            className={`min-h-[38px] sm:min-h-[26px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-semibold transition-all duration-200 active:scale-95 touch-manipulation ${evaluationMode === "semantic"
                              ? isDarkMode
                                ? "bg-[#E04D75]/20 text-[#F3B2C0]"
                                : "bg-[#E04D75] text-white shadow-sm"
                              : isDarkMode
                                ? "text-[#F3B2C0] hover:text-white"
                                : "text-[#7A526A] hover:text-[#2C1A2E]"
                              } ${shouldHideText || isExtracting
                                ? "opacity-40 cursor-not-allowed"
                                : "cursor-pointer"
                              }`}
                          >
                            Semantic
                          </button>
                        </Tooltip>

                        {/* ✨ Smart AI — Hidden in Live Mode */}
                        {experienceMode !== "live" && (
                          <Tooltip text="Analysis for whole passage concept" position="top">
                            <button
                              id="rigor-smart-btn"
                              disabled={shouldHideText || isExtracting}
                              onClick={() => setEvaluationMode("smart")}
                              className={`min-h-[38px] sm:min-h-[26px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-semibold transition-all duration-200 active:scale-95 touch-manipulation flex items-center gap-1 ${evaluationMode === "smart"
                                ? isDarkMode
                                  ? "bg-[#8A245C]/30 text-[#F3B2C0] ring-1 ring-[#E04D75]/40"
                                  : "bg-[#E04D75] text-white shadow-sm"
                                : isDarkMode
                                  ? "text-[#F3B2C0]/70 hover:text-[#F3B2C0]"
                                  : "text-[#7A526A] hover:text-[#2C1A2E]"
                                } ${shouldHideText || isExtracting
                                  ? "opacity-40 cursor-not-allowed"
                                  : "cursor-pointer"
                                }`}
                            >
                              <span>Smart AI</span>
                            </button>
                          </Tooltip>
                        )}
                      </div>

                      {/* Live Word Count Indicator */}
                      {referenceText.trim() && !audioUrl && recordingStatus === "idle" && (
                        <span
                          className={`text-[10px] font-mono font-semibold flex-shrink-0 px-2.5 py-1 rounded-lg border ${isWordCapExceeded
                            ? "bg-[#E04D75]/15 text-[#E04D75] border-[#E04D75]/30"
                            : isDarkMode
                              ? "bg-[#E04D75]/[0.06] text-[#F3B2C0]/70 border-[#E04D75]/[0.10]"
                              : "bg-[#FCE7EC] text-[#7A526A] border-[#F3BDCB]"
                            }`}
                        >
                          {currentWordCount} / 1,500 words {isWordCapExceeded && "⚠️"}
                        </span>
                      )}
                    </div>

                    {/* RIGHT / ROW 2: Desktop Audio Recording / Playback Engine (Hidden on Mobile < md) */}
                    <div className="hidden md:flex items-center justify-end gap-2 shrink-0">
                      {experienceMode === "batch" ? (
                        <>
                          {/* STATE 1: Actively Recording */}
                          {recordingStatus === "recording" || recordingStatus === "paused" ? (
                            <div className="flex items-center justify-end gap-3 flex-1 fade-slide-up">
                              <span className={`text-xs font-mono shrink-0 w-10 ${isDarkMode ? "text-[#D9BDCB]" : "text-[#2C1A2E]"}`}>
                                {formatTime(recordTime)}
                              </span>

                              {/* Real-time Dynamic Waveform & Listening Cue */}
                              <div className="flex items-center gap-2 flex-1 min-w-[120px] max-w-[210px] mx-1">
                                <AudioVisualizer
                                  stream={batchAudioStream}
                                  isActive={recordingStatus === "recording" || recordingStatus === "paused"}
                                  isPaused={recordingStatus === "paused"}
                                  isDarkMode={isDarkMode}
                                  height={22}
                                  barCount={22}
                                  minBarHeight={2.5}
                                  showStatusCue={true}
                                />
                              </div>

                              {/* Recording Controls */}
                              <div className="flex items-center gap-1.5 bg-[#E04D75]/10 rounded-full p-1">
                                <button onClick={cancelDirectly} className="p-1.5 text-[#E04D75] hover:text-rose-700 transition-colors" title="Delete">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                                {recordingStatus === "recording" ? (
                                  <button onClick={pauseRecording} className="p-1.5 text-[#E04D75] hover:text-[#8A245C] transition-colors" title="Pause">
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6" />
                                    </svg>
                                  </button>
                                ) : (
                                  <button onClick={resumeRecording} className="p-1.5 text-[#E04D75] hover:text-[#8A245C] transition-colors" title="Resume">
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                  </button>
                                )}
                                <button onClick={stopRecording} className="p-1.5 text-[#E04D75] hover:text-[#8A245C] transition-colors" title="Stop & Listen">
                                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                    <rect x="7" y="7" width="10" height="10" rx="2" />
                                  </svg>
                                </button>

                                {/* Direct Submit */}
                                <button disabled={isLoading} onClick={submitDirectly} className="disabled:opacity-50 disabled:cursor-not-allowed">
                                  <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-white bg-[#E04D75] border border-[#E04D75]" title={isLoading ? "Evaluating..." : "Submit Directly"}>
                                    {isLoading ? (
                                      <svg className="w-3.5 h-3.5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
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
                            <div className={`flex items-center justify-between w-80 fade-slide-up rounded-full px-3 py-1.5 ${isDarkMode ? "bg-[#E04D75]/[0.07]" : "bg-[#FCE7EC]"}`}>
                              <button 
                                onClick={togglePlayback} 
                                type="button"
                                className={`p-1.5 rounded-full ${isDarkMode ? "text-[#F3B2C0] bg-[#E04D75]/20" : "text-white bg-[#E04D75]"}`}
                              >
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
                                        className={`w-[2px] rounded-full transition-colors duration-100 ${isPlayed ? "bg-[#E04D75]" : isDarkMode ? "bg-[#E04D75]/25" : "bg-[#F3BDCB]"
                                          }`}
                                        style={{ height: `${h}%` }}
                                      />
                                    );
                                  })}
                                </div>
                              </div>

                              <span className={`text-[10px] font-mono mx-2 ${isDarkMode ? "text-[#F3B2C0]/70" : "text-[#E04D75]"}`}>
                                {isPlaying ? formatTime(audioRef.current?.currentTime || 0) : formatTime(recordTime || 0)}
                              </span>
                              <button onClick={cyclePlaybackSpeed} className={`px-2 py-0.5 rounded-full text-[10px] font-bold mx-1 ${isDarkMode ? "bg-[#2C1A2E] text-[#F3B2C0]" : "bg-[#E04D75]/10 text-[#E04D75]"}`}>
                                {playbackSpeed}x
                              </button>

                              {/* Action Buttons */}
                              <div className="flex items-center gap-1 border-l pl-2 ml-1 border-[#F3BDCB]">
                                <button
                                  disabled={isLoading}
                                  onClick={cancelRecording}
                                  className="p-1.5 text-[#E04D75] hover:text-rose-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                  title="Delete Audio"
                                >
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>

                                {!isSubmitted ? (
                                  <button
                                    disabled={isLoading}
                                    onClick={submitRecording}
                                    className="disabled:opacity-50 disabled:cursor-not-allowed"
                                    title={isLoading ? "Evaluating..." : "Submit Recitation"}
                                  >
                                    <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-white bg-[#E04D75] border border-[#E04D75]">
                                      {isLoading ? (
                                        <svg className="w-3.5 h-3.5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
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
                                ) : (
                                  <button
                                    disabled={isLoading}
                                    onClick={startRecording}
                                    className="disabled:opacity-50 disabled:cursor-not-allowed"
                                    title="Re-record"
                                  >
                                    <span className="w-7 h-7 flex items-center justify-center rounded-full hover:scale-105 active:scale-95 transition-all text-white bg-[#E04D75] border border-[#E04D75]">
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
                            <Tooltip text="Click to start recitation" position="top">
                              <button
                                id="tour-step-mic-btn"
                                type="button"
                                disabled={!referenceText || isLoading}
                                onClick={startRecording}
                                className={`w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer ${!referenceText || isLoading
                                  ? isDarkMode
                                    ? "bg-[#E04D75]/[0.04] text-[#E04D75]/30 cursor-not-allowed"
                                    : "bg-[#F3BDCB]/30 text-[#E04D75]/30 cursor-not-allowed"
                                  : "hover:scale-105 active:scale-95 shadow-md shadow-pink-500/20 hover:brightness-90"
                                  }`}
                                style={
                                  !referenceText || isLoading
                                    ? {}
                                    : {
                                      background: isDarkMode ? "rgba(224,77,117,0.18)" : "#E04D75",
                                      border: isDarkMode ? "1px solid rgba(224,77,117,0.40)" : "1px solid #E04D75",
                                      color: isDarkMode ? "#F3B2C0" : "#FFFFFF",
                                    }
                                }
                              >
                                {isLoading ? (
                                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                  </svg>
                                ) : (
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.75} stroke="currentColor" className="w-5 h-5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                                  </svg>
                                )}
                              </button>
                            </Tooltip>
                          )}
                        </>
                      ) : (
                        /* Live mode controls */
                        <>
                          {isLiveActive && (
                            <div className="hidden xs:flex items-center gap-2 flex-1 min-w-[110px] max-w-[190px]">
                              <AudioVisualizer
                                stream={liveAudioStream}
                                isActive={isLiveActive}
                                isDarkMode={isDarkMode}
                                height={22}
                                barCount={20}
                                minBarHeight={2.5}
                                showStatusCue={true}
                              />
                            </div>
                          )}
                          <button
                            id="live-engage-inline-btn"
                            disabled={isAssistantLocked}
                            onClick={handleToggleLiveAssistant}
                            className={`flex items-center justify-center gap-1.5 px-5 py-2.5 sm:px-3.5 sm:py-2 rounded-xl text-xs sm:text-[11px] font-bold uppercase tracking-wider transition-all duration-200 border w-full sm:w-auto ${isAssistantLocked
                              ? isDarkMode
                                ? "bg-[#E04D75]/[0.04] border-[#E04D75]/[0.08] text-[#E04D75]/30 cursor-not-allowed"
                                : "bg-[#F3BDCB]/30 border-[#F3BDCB] text-[#E04D75]/30 cursor-not-allowed"
                              : isLiveActive
                                ? "text-rose-400 hover:scale-105 active:scale-95"
                                : "hover:scale-105 active:scale-95 shadow-md"
                              }`}
                            style={
                              isAssistantLocked
                                ? {}
                                : isLiveActive
                                  ? {
                                    background: isDarkMode ? "rgba(224,77,117,0.14)" : "rgba(224,77,117,0.10)",
                                    border: "1px solid rgba(224,77,117,0.30)",
                                  }
                                  : {
                                    background: isDarkMode ? "rgba(224,77,117,0.18)" : "#E04D75",
                                    border: isDarkMode ? "1px solid rgba(224,77,117,0.40)" : "1px solid #E04D75",
                                    color: isDarkMode ? "#F3B2C0" : "#FFFFFF",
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
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Helper text & Beta Feedback Trigger */}
                <div className="mt-2.5 flex items-center justify-center gap-2 flex-wrap text-center">
                  <p className={`text-[10px] font-medium tracking-wide ${isDarkMode ? "text-[#F3B2C0]/60" : "text-[#E04D75]/75"}`}>
                    {experienceMode === "batch"
                      ? "Paste or upload reference text above, then tap the mic to begin recitation"
                      : "Paste or upload reference text above, then engage the Live Assistant to start"}
                  </p>
                  <span className={`text-[10px] opacity-40 select-none ${isDarkMode ? "text-[#F3B2C0]" : "text-[#E04D75]"}`}>•</span>
                  <FeedbackWidget formId="D4Lgrq" isDarkMode={isDarkMode} />
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* ── PERSISTENT AUDIO ELEMENT FOR AUDIO PLAYER SYNC ── */}
      {audioUrl && (
        <audio 
          ref={audioRef} 
          src={audioUrl} 
          preload="metadata"
          playsInline
          onTimeUpdate={handleTimeUpdate} 
          onEnded={handleAudioEnd} 
          onLoadedMetadata={(e) => {
            const d = e.target.duration;
            if (d && isFinite(d)) {
              setDuration(d);
            }
          }} 
          className="hidden" 
        />
      )}

      {/* ── MOBILE FIXED BOTTOM DOCKS (Thumb Zone < md) ── */}

      {/* SCREEN 2: ACTIVE LIVE RECITATION DOCK */}
      {experienceMode === "live" && isLiveActive && (
        <div className="block md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[max(16px,env(safe-area-inset-bottom,16px))] pt-2.5 px-4 backdrop-blur-2xl border-t bg-white/95 dark:bg-[#1A0D14]/95 border-[#F3BDCB] dark:border-[#E04D75]/30 shadow-2xl animate-in fade-in slide-in-from-bottom-2">
          {/* Subtle shield indicator */}
          <div className="flex items-center justify-center gap-1.5 mb-2.5 select-none">
            <span className="w-2 h-2 rounded-full bg-[#E04D75] animate-ping" />
            <span className="text-xs font-semibold tracking-wide text-[#E04D75] dark:text-[#F3B2C0]">
              {isArabicReference ? "🔒 وضع التسميع الأعمى — النص مخفي" : "🔒 Blind Recitation Active — Text Hidden"}
            </span>
          </div>

          {/* Two-column split actions in thumb zone */}
          <div className="grid grid-cols-2 gap-3 w-full">
            {/* Left: Secondary outline button "👁️ Reveal Word (-10%)" */}
            <button
              type="button"
              id="mobile-reveal-word-btn"
              onClick={handleRequestReveal}
              className={`min-h-[48px] px-3 py-2.5 rounded-2xl text-xs font-bold transition-all active:scale-95 flex items-center justify-center gap-1.5 border shadow-sm touch-manipulation cursor-pointer ${
                isDarkMode
                  ? "bg-purple-950/70 hover:bg-purple-900 border-purple-500/50 text-purple-200"
                  : "bg-white hover:bg-purple-50 border-purple-300 text-purple-700 shadow-purple-500/10"
              }`}
              title={isArabicReference ? "كشف الكلمة التالية بخصم 10% من الدرجة" : "Reveal next word (-10% score penalty)"}
            >
              <span className="text-base">👁️</span>
              <span>{isArabicReference ? "كشف كلمة (-10%)" : "Reveal Word (-10%)"}</span>
            </button>

            {/* Right: Bold, prominent danger button "🛑 STOP" */}
            <button
              type="button"
              id="mobile-stop-live-btn"
              onClick={handleToggleLiveAssistant}
              className="min-h-[48px] px-3 py-2.5 rounded-2xl text-xs font-bold uppercase tracking-wider text-white bg-rose-600 hover:bg-rose-700 active:scale-95 transition-all shadow-md flex items-center justify-center gap-1.5 border border-rose-500 touch-manipulation cursor-pointer"
            >
              <span className="text-base">🛑</span>
              <span>{isArabicReference ? "إنهاء التسميع" : "STOP"}</span>
            </button>
          </div>
        </div>
      )}

      {/* SCREEN 1: SETUP & REFERENCE DOCK (Batch Recording & Live Launch) */}
      {!isLiveActive && !hasEvaluation && experienceMode !== "practice" && (
        <div className="block md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[max(16px,env(safe-area-inset-bottom,16px))] pt-2.5 px-4 backdrop-blur-2xl border-t bg-white/95 dark:bg-[#1A0D14]/95 border-[#F3BDCB] dark:border-[#E04D75]/30 shadow-2xl animate-in fade-in slide-in-from-bottom-2">
          {experienceMode === "batch" ? (
            <>
              {recordingStatus === "idle" ? (
                /* FLOATING PRIMARY CTA: RECORD RECITATION */
                <button
                  id="mobile-start-recording-btn"
                  type="button"
                  disabled={!referenceText.trim() || isLoading}
                  onClick={startRecording}
                  className={`w-full min-h-[50px] py-3 px-5 rounded-2xl font-bold text-sm tracking-wide transition-all active:scale-95 flex items-center justify-center gap-2 shadow-lg touch-manipulation cursor-pointer ${
                    !referenceText.trim() || isLoading
                      ? isDarkMode
                        ? "bg-[#E04D75]/10 text-[#E04D75]/30 border border-[#E04D75]/20 cursor-not-allowed"
                        : "bg-[#F3BDCB]/40 text-[#E04D75]/40 border border-[#F3BDCB] cursor-not-allowed"
                      : "bg-gradient-to-r from-[#E04D75] to-[#C83B61] text-white shadow-[#E04D75]/25 border border-[#E04D75]"
                  }`}
                >
                  {isLoading ? (
                    <svg className="w-5 h-5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  ) : (
                    <>
                      <Mic className="w-5 h-5 shrink-0" />
                      <span>{isArabicReference ? "ابدأ التسميع • RECORD RECITATION" : "RECORD RECITATION • ابدأ التسميع"}</span>
                    </>
                  )}
                </button>
              ) : recordingStatus === "recording" || recordingStatus === "paused" ? (
                /* MOBILE RECORDING BAR (Timer + Waveform + Controls) */
                <div className="flex items-center justify-between gap-2.5 w-full">
                  <span className={`text-xs font-mono font-bold shrink-0 w-11 ${isDarkMode ? "text-[#D9BDCB]" : "text-[#2C1A2E]"}`}>
                    {formatTime(recordTime)}
                  </span>

                  {/* Dynamic Waveform */}
                  <div className="flex-1 h-6 flex items-center overflow-hidden">
                    <AudioVisualizer
                      stream={batchAudioStream}
                      isActive={recordingStatus === "recording" || recordingStatus === "paused"}
                      isPaused={recordingStatus === "paused"}
                      isDarkMode={isDarkMode}
                      height={22}
                      barCount={18}
                      minBarHeight={2.5}
                      showStatusCue={false}
                    />
                  </div>

                  {/* Touch-Friendly Action Buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Discard */}
                    <button
                      type="button"
                      onClick={cancelDirectly}
                      className="w-11 h-11 rounded-full flex items-center justify-center bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 active:scale-95 transition-all touch-manipulation"
                      title="Discard Recording"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    {/* Pause / Resume */}
                    {recordingStatus === "recording" ? (
                      <button
                        type="button"
                        onClick={pauseRecording}
                        className="w-11 h-11 rounded-full flex items-center justify-center bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 active:scale-95 transition-all touch-manipulation"
                        title="Pause"
                      >
                        <Pause className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={resumeRecording}
                        className="w-11 h-11 rounded-full flex items-center justify-center bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 active:scale-95 transition-all touch-manipulation"
                        title="Resume"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </button>
                    )}

                    {/* Stop & Submit Direct */}
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={submitDirectly}
                      className="w-11 h-11 rounded-full flex items-center justify-center bg-[#E04D75] text-white hover:bg-[#C83B61] active:scale-95 transition-all shadow-md touch-manipulation disabled:opacity-50"
                      title="Submit Directly"
                    >
                      <Check className="w-5 h-5 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              ) : recordingStatus === "recorded" && audioUrl ? (
                /* MOBILE RECORDED AUDIO REVIEW PLAYER */
                <div className="flex items-center justify-between gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={togglePlayback}
                    className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-all touch-manipulation ${
                      isDarkMode ? "bg-[#E04D75]/25 text-[#F3B2C0]" : "bg-[#E04D75] text-white"
                    }`}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  {/* Waveform Progress Scrub Bars */}
                  <div className="flex-1 h-3 flex items-center justify-between gap-0.5 px-1">
                    {waveformHeights.current.slice(0, 20).map((h, i) => {
                      const fillPercentage = (i / 20) * 100;
                      const isPlayed = playbackProgress > fillPercentage;
                      return (
                        <div
                          key={i}
                          className={`flex-1 rounded-full transition-colors duration-100 ${
                            isPlayed ? "bg-[#E04D75]" : isDarkMode ? "bg-[#E04D75]/25" : "bg-[#F3BDCB]"
                          }`}
                          style={{ height: `${Math.max(4, (h / 100) * 16)}px` }}
                        />
                      );
                    })}
                  </div>

                  <span className={`text-[11px] font-mono shrink-0 ${isDarkMode ? "text-[#F3B2C0]/70" : "text-[#E04D75]"}`}>
                    {isPlaying ? formatTime(audioRef.current?.currentTime || 0) : formatTime(recordTime || 0)}
                  </span>

                  {/* Speed toggle */}
                  <button
                    type="button"
                    onClick={cyclePlaybackSpeed}
                    className={`min-h-[38px] px-2 py-1 rounded-lg text-xs font-bold shrink-0 ${
                      isDarkMode ? "bg-[#2C1A2E] text-[#F3B2C0] border border-[#E04D75]/30" : "bg-[#E04D75]/10 text-[#E04D75]"
                    }`}
                  >
                    {playbackSpeed}x
                  </button>

                  {/* Trash button */}
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={cancelRecording}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-rose-500 hover:bg-rose-500/10 active:scale-95 transition-all touch-manipulation"
                    title="Delete Audio"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  {/* Submit button */}
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={submitRecording}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E04D75] hover:bg-[#C83B61] text-white font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all touch-manipulation disabled:opacity-50"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>{isArabicReference ? "تقييم" : "Submit"}</span>
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            /* LIVE MODE PRIMARY CTA: GO LIVE */
            <button
              id="mobile-go-live-btn"
              type="button"
              disabled={isAssistantLocked}
              onClick={handleToggleLiveAssistant}
              className={`w-full min-h-[50px] py-3 px-5 rounded-2xl font-bold text-sm tracking-wide transition-all active:scale-95 flex items-center justify-center gap-2 shadow-lg touch-manipulation cursor-pointer ${
                isAssistantLocked
                  ? isDarkMode
                    ? "bg-[#E04D75]/10 text-[#E04D75]/30 border border-[#E04D75]/20 cursor-not-allowed"
                    : "bg-[#F3BDCB]/40 text-[#E04D75]/40 border border-[#F3BDCB] cursor-not-allowed"
                  : "bg-gradient-to-r from-[#E04D75] to-[#C83B61] text-white shadow-[#E04D75]/25 border border-[#E04D75]"
              }`}
            >
              <Radio className="w-5 h-5 shrink-0 animate-pulse" />
              <span>{isArabicReference ? "ابدأ التسميع المباشر • GO LIVE" : "GO LIVE • ابدأ التسميع المباشر"}</span>
            </button>
          )}
        </div>
      )}

      {/* ── MODERN GLASSMORPHISM UPLOAD MODAL (BLURRED DIALOG) ── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A0D14]/60 backdrop-blur-md fade-slide-up">
          <div
            className={`w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl border transition-all ${isDarkMode
              ? "bg-[#1A0D14]/92 border-[#E04D75]/[0.15] text-[#FCE7EC]"
              : "bg-[#FCE7EC]/97 border-[#F3BDCB] text-[#2C1A2E]"
              }`}
            style={{
              backdropFilter: "blur(24px)",
              WebkitBackdropFilter: "blur(24px)",
            }}
          >
            {/* Modal Header with Back Navigation */}
            <div className={`flex items-center justify-between px-5 sm:px-6 py-3.5 border-b ${isDarkMode ? "border-[#E04D75]/[0.12]" : "border-[#F3BDCB]"}`}>
              <div className="flex items-center gap-2">
                <button
                  id="upload-modal-back-btn"
                  onClick={() => setShowUploadModal(false)}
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
                <span className="w-6 h-6 rounded-lg bg-[#E04D75]/15 text-[#E04D75] flex items-center justify-center font-bold text-xs">
                  +
                </span>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold tracking-wide">Document &amp; Image Extractor</h3>
                  <p className={`text-[10px] ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
                    1,500 Word Soft Cap
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className={`p-1.5 rounded-xl transition-all cursor-pointer ${isDarkMode ? "text-[#F3B2C0]/60 hover:text-[#FCE7EC] hover:bg-[#E04D75]/10" : "text-[#2C1A2E]/60 hover:text-[#2C1A2E] hover:bg-[#F3BDCB]/30"}`}
                title="Close modal"
              >
                ✕
              </button>
            </div>

            {/* Modal Tabs */}
            <div className={`flex items-center p-1.5 mx-5 sm:mx-6 mt-4 rounded-xl border gap-1 ${isDarkMode ? "bg-[#E04D75]/[0.04] border-[#E04D75]/[0.10]" : "bg-[#FCE7EC] border-[#F3BDCB]"}`}>
              <button
                onClick={() => setUploadTab("single")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${uploadTab === "single"
                  ? isDarkMode
                    ? "bg-[#E04D75] text-white shadow-sm"
                    : "bg-[#E04D75] text-white shadow-sm"
                  : isDarkMode
                    ? "text-[#F3B2C0] hover:text-white"
                    : "text-[#E04D75] hover:text-[#2C1A2E]"
                  }`}
              >
                Single Doc / Image
              </button>
              <button
                onClick={() => setUploadTab("multi")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${uploadTab === "multi"
                  ? isDarkMode
                    ? "bg-[#E04D75] text-white shadow-sm"
                    : "bg-[#E04D75] text-white shadow-sm"
                  : isDarkMode
                    ? "text-[#F3B2C0] hover:text-white"
                    : "text-[#E04D75] hover:text-[#2C1A2E]"
                  }`}
              >
                2-Image Ordered
              </button>
              <button
                type="button"
                id="modal-camera-snap-trigger-btn"
                onClick={() => {
                  setShowUploadModal(false);
                  setShowCameraModal(true);
                }}
                className={`py-1.5 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${isDarkMode
                  ? "text-[#F3B2C0] hover:text-white hover:bg-white/10"
                  : "text-[#E04D75] hover:text-[#2C1A2E] hover:bg-[#F3BDCB]/40"
                  }`}
                title="Snap photo directly with camera"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Camera</span>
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
                      ? "border-[#E04D75]/[0.20] bg-[#E04D75]/[0.03] hover:bg-[#E04D75]/[0.07] hover:border-[#E04D75]/50"
                      : "border-[#F3BDCB] bg-[#E04D75]/[0.03] hover:bg-[#E04D75]/[0.07] hover:border-[#E04D75]"
                      }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#E04D75]/15 text-[#E04D75] flex items-center justify-center mb-3 text-xl">
                      📄
                    </div>
                    <p className="text-xs font-bold mb-1">Click to browse or drop file here</p>
                    <p className={`text-[10px] text-center max-w-xs ${isDarkMode ? "text-[#7A526A]" : "text-[#7A526A]"}`}>
                      Supports <strong>.docx, .txt, .md</strong> (max 5 MB) or <strong>PDF, .jpg, .png, .heic, .webp</strong> (max 10 MB / 2 pages)
                    </p>
                  </div>

                  {/* Limits Summary Table */}
                  <div className={`p-3 rounded-xl border text-[11px] flex flex-col gap-1.5 ${isDarkMode ? "bg-[#E04D75]/[0.04] border-[#E04D75]/[0.10] text-[#F3B2C0]/70" : "bg-[#FCE7EC] border-[#F3BDCB] text-[#2C1A2E]/70"}`}>
                    <div className="flex justify-between font-semibold">
                      <span>• Word Documents (.docx, .txt, .md):</span>
                      <span className="text-[#E04D75]">5 MB / ~1,500 words</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>• PDF Files:</span>
                      <span className="text-[#E04D75]">10 MB / 2 Pages Max</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>• Images (.jpg, .png, .heic, .webp):</span>
                      <span className="text-[#E04D75]">10 MB / 2 Images </span>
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
                          ? "bg-[#E04D75]/[0.07] hover:bg-[#E04D75]/[0.15] text-[#F3B2C0] border-[#E04D75]/[0.20]"
                          : "bg-[#FCE7EC] hover:bg-[#E04D75]/10 text-[#E04D75] border-[#F3BDCB]"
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
                          ? "border-[#E04D75]/50 bg-[#E04D75]/[0.07]"
                          : "border-[#E04D75] bg-[#E04D75]/[0.07]"
                        : isDarkMode
                          ? "border-[#E04D75]/[0.18] bg-[#E04D75]/[0.03] hover:border-[#E04D75]/40"
                          : "border-[#F3BDCB] bg-[#E04D75]/[0.02] hover:border-[#E04D75]"
                        }`}
                    >
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E04D75] text-white">
                        Page 1
                      </span>

                      {page1Preview ? (
                        <div className="flex flex-col items-center gap-1.5 w-full pt-4">
                          <img
                            src={page1Preview}
                            alt="Page 1 Preview"
                            className="h-16 w-auto object-contain rounded-lg border border-[#F3B2C0]/10 shadow-sm"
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
                          <span className="text-xs font-bold text-[#E04D75]">Upload Slot 1</span>
                          <span className="text-[9px] opacity-70">PNG, JPG, HEIC (≤10MB)</span>
                        </div>
                      )}
                    </div>

                    {/* Slot 2: [Page 2] */}
                    <div
                      className={`relative border-2 border-dashed rounded-2xl p-3 flex flex-col items-center justify-center min-h-[140px] transition-all ${page2File
                        ? isDarkMode
                          ? "border-[#E04D75]/50 bg-[#E04D75]/[0.07]"
                          : "border-[#E04D75] bg-[#E04D75]/[0.07]"
                        : isDarkMode
                          ? "border-[#E04D75]/[0.18] bg-[#E04D75]/[0.03] hover:border-[#E04D75]/40"
                          : "border-[#F3BDCB] bg-[#E04D75]/[0.02] hover:border-[#E04D75]"
                        }`}
                    >
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E04D75] text-white">
                        Page 2
                      </span>

                      {page2Preview ? (
                        <div className="flex flex-col items-center gap-1.5 w-full pt-4">
                          <img
                            src={page2Preview}
                            alt="Page 2 Preview"
                            className="h-16 w-auto object-contain rounded-lg border border-[#F3B2C0]/10 shadow-sm"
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
                          <span className="text-xs font-bold text-[#E04D75]">Upload Slot 2</span>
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
                      ? "opacity-40 cursor-not-allowed bg-[#2C1A2E] text-[#F3B2C0]/30"
                      : "bg-[#E04D75] hover:bg-[#8A245C] text-white hover:scale-[1.01] active:scale-95 shadow-[0_4px_20px_rgba(224,77,117,0.30)]"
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

      {/* ── INSTANT CAMERA CAPTURE MODAL ── */}
      <CameraCaptureModal
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onCapture={handleDocumentFile}
        isDarkMode={isDarkMode}
      />

      {/* ── FIRST-TIME USER SPOTLIGHT ONBOARDING TOUR ── */}
      <OnboardingTour
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        isDarkMode={isDarkMode}
      />
    </div>
  );
}