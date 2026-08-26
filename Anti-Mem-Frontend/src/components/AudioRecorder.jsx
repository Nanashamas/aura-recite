"use client";

import React, { useState, useRef, useEffect } from "react";

// تم إضافة onRecordingStart و onRecordingCancel كـ props جديدة هنا لربطها بالـ page.js
export default function AudioRecorder({ 
  onRecordingComplete, 
  onRecordingStart, 
  onRecordingCancel, 
  isLoading, 
  isDarkMode = true,
  disabled = false
}) {
  // Recording states
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);

  // Bulletproofing & UX Safety States
  const [isSilent, setIsSilent] = useState(false);
  const [silenceWarning, setSilenceWarning] = useState("");

  // Playback audio states
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0); 

  // Core references
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioTagRef = useRef(null);

  // Web Audio API References for Silence Detection
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const streamSourceRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const animationFrameRef = useRef(null);

  // Time Formatter Utility
  const formatTime = (seconds) => {
    if (isNaN(seconds) || !isFinite(seconds)) return "00:00";
    const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
    const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${mins}:${secs}`;
  };

  // Recording Timer Interval
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  // Handle Playback Speed Changes safely
  useEffect(() => {
    if (audioTagRef.current && audioUrl) {
      audioTagRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, audioUrl]);

  // EDGE-CASE FEATURE: Handle Mobile Incoming Calls & Tab Switches
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && isRecording && !isPaused) {
        pauseRecording();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [isRecording, isPaused]);

  // Clean up any remaining audio nodes on unmount
  useEffect(() => {
    return () => {
      cleanupAudioNodes();
      // Safe clean up of the stream if active on unmount
      if (mediaRecorderRef.current && mediaRecorderRef.current.stream) {
        mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const cleanupAudioNodes = () => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (streamSourceRef.current) {
      streamSourceRef.current.disconnect();
      streamSourceRef.current = null;
    }
    analyserRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch((err) => console.warn("Error closing AudioContext:", err));
      audioContextRef.current = null;
    }
  };

  // EDGE-CASE FEATURE: Real-time Audio Stream Analyzer for Silence Detection
  const monitorAudioVolume = (stream) => {
    try {
      cleanupAudioNodes(); // Clear any previous unclosed contexts safely first

      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      audioContextRef.current = new AudioContext();
      analyserRef.current = audioContextRef.current.createAnalyser();
      analyserRef.current.fftSize = 256;

      streamSourceRef.current = audioContextRef.current.createMediaStreamSource(stream);
      streamSourceRef.current.connect(analyserRef.current);

      const bufferLength = analyserRef.current.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      setIsSilent(false);
      setSilenceWarning("");
      resetSilenceCountdown();

      const checkVolume = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);

        let total = 0;
        for (let i = 0; i < bufferLength; i++) {
          total += dataArray[i];
        }
        const averageVolume = total / bufferLength;

        if (averageVolume < 3) {
          setIsSilent(true);
        } else {
          setIsSilent(false);
          setSilenceWarning("");
          resetSilenceCountdown();
        }

        animationFrameRef.current = requestAnimationFrame(checkVolume);
      };

      checkVolume();
    } catch (e) {
      console.warn("Audio Context monitoring failed to start:", e);
    }
  };

  const resetSilenceCountdown = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    
    silenceTimerRef.current = setTimeout(() => {
      setIsSilent((currentSilenceState) => {
        if (currentSilenceState) {
          setSilenceWarning("We aren't detecting any sound. Is your microphone muted?");
        }
        return currentSilenceState;
      });
    }, 4000);
  };

  const startRecording = async () => {
    audioChunksRef.current = [];
    setAudioBlob(null);
    setAudioUrl(null);
    setRecordingTime(0);
    setCurrentTime(0);
    setTotalDuration(0);
    setIsPaused(false);
    setSilenceWarning("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      mediaRecorderRef.current = new MediaRecorder(stream);

      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorderRef.current.start(250);
      setIsRecording(true);
      monitorAudioVolume(stream);
      
      if (onRecordingStart) {
        onRecordingStart();
      }
    } catch (err) {
      console.error("Microphone Access Blocked:", err);
      alert("Please check microphone permissions in your browser.");
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "paused") {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
      
      if (mediaRecorderRef.current.stream) {
        monitorAudioVolume(mediaRecorderRef.current.stream);
      }
    }
  };

  const stopAndSubmitRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      const finalDuration = recordingTime;
      setTotalDuration(finalDuration);

      mediaRecorderRef.current.onstop = () => {
        const compiledBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const generatedUrl = URL.createObjectURL(compiledBlob);
        setAudioBlob(compiledBlob);
        setAudioUrl(generatedUrl);
        setIsRecording(false);
        if (onRecordingComplete) onRecordingComplete(compiledBlob);
      };

      mediaRecorderRef.current.stop();
      if (mediaRecorderRef.current.stream) {
        mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      }
      cleanupAudioNodes();
    }
  };

  const deleteRecording = () => {
    if (audioTagRef.current) {
      audioTagRef.current.pause();
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.stream) {
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    cleanupAudioNodes();
    setAudioBlob(null);
    setAudioUrl(null);
    setRecordingTime(0);
    setCurrentTime(0);
    setTotalDuration(0);
    setIsPlaying(false);
    setIsRecording(false);
    setIsPaused(false);
    setPlaybackSpeed(1);
    setSilenceWarning("");
    audioChunksRef.current = [];
    
    // التعديل: إرسال تنبيه بإلغاء أو حذف التسجيل الحالي لفك قفل النص
    if (onRecordingCancel) {
      onRecordingCancel();
    }
  };

  const togglePlayback = () => {
    if (!audioTagRef.current) return;

    if (isPlaying) {
      audioTagRef.current.pause();
      setIsPlaying(false);
    } else {
      audioTagRef.current.play().catch(err => console.warn("Playback interrupted:", err));
      setIsPlaying(true);
    }
  };

  const handleTimeUpdate = () => {
    if (audioTagRef.current && audioUrl) {
      setCurrentTime(audioTagRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioTagRef.current) {
      const duration = audioTagRef.current.duration;
      if (duration && isFinite(duration)) {
        setTotalDuration(duration);
      }
    }
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleScrubChange = (e) => {
    const targetTime = parseFloat(e.target.value);
    if (audioTagRef.current) {
      audioTagRef.current.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  };

  return (
    <div className={`rounded-2xl p-6 transition-all duration-300 border flex flex-col justify-between h-auto w-full max-w-md mx-auto ${
      isDarkMode 
        ? "bg-[#121B2E]/60 border-slate-800/80 backdrop-blur-md text-slate-100 shadow-xl" 
        : "bg-white border-slate-100 text-slate-900 shadow-sm"
    } ${isLoading ? "opacity-40 pointer-events-none select-none" : ""}`}>
      <h2 className="text-xs font-bold tracking-widest text-slate-400 uppercase mb-4">
        Acoustic Input Controller
      </h2>

      {/* HTML5 Audio Player Core Element */}
      {audioUrl && (
        <audio
          ref={audioTagRef}
          src={audioUrl}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={handleAudioEnded}
          className="hidden"
        />
      )}

      {/* TOP COUNTDOWN TIMER CONTAINER PANEL */}
      <div className={`flex flex-col items-center justify-center py-6 rounded-xl mb-6 relative overflow-hidden border ${
        isDarkMode 
          ? "bg-slate-950/80 border-slate-800/50" 
          : "bg-slate-50 border-slate-100/70"
      }`}>
        <span className={`text-4xl font-mono font-bold tracking-tight z-10 ${
          isDarkMode ? "text-slate-100" : "text-slate-800"
        }`}>
          {formatTime(isRecording ? recordingTime : currentTime || totalDuration)}
        </span>
        <span className="text-[11px] font-semibold text-slate-400 mt-2 tracking-medium z-10">
          {isRecording ? (
            <span className="text-rose-400 flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full bg-rose-500 ${isPaused ? "" : "animate-ping"}`}></span>
              {isPaused ? "Recording Paused" : "Capturing Live Audio Stream..."}
            </span>
          ) : audioUrl ? (
            <span className="text-emerald-400 font-semibold">Audio Sample Processed Successfully</span>
          ) : (
            "Ready for audio intake sequence"
          )}
        </span>

        {/* MODERN HUD AUDIO WAVE ANIMATION */}
        {isRecording && !isPaused && (
          <div className="flex items-center gap-0.5 mt-3 h-4">
            {[...Array(9)].map((_, i) => (
              <span 
                key={i} 
                className={`w-0.75 bg-emerald-500 rounded-full transition-all duration-150 ${
                  isSilent ? "h-1 opacity-40" : "animate-pulse h-3"
                }`}
                style={{
                  animationDelay: `${i * 120}ms`,
                  animationDuration: isSilent ? '0s' : '0.6s'
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* SILENCE DETECTED TOAST WARNING NOTIFICATION BAR */}
      {isRecording && silenceWarning && (
        <div className={`border rounded-xl p-3 mb-6 flex items-start gap-2.5 animate-bounce ${
          isDarkMode 
            ? "bg-amber-950/20 border-amber-500/30 text-amber-300" 
            : "bg-amber-50 border-amber-200 text-amber-800"
        }`}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5">
            <path fillRule="evenodd" d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" clipRule="evenodd" />
          </svg>
          <p className="text-xs font-medium leading-relaxed">
            {silenceWarning}
          </p>
        </div>
      )}

      {/* REVIEW CAPTURED AUDIO PREVIEW PLAYER BAR */}
      {audioUrl && (
        <div className={`border rounded-xl p-4 mb-6 animate-fade-in ${
          isDarkMode ? "bg-slate-950/40 border-slate-800/80" : "bg-slate-50 border-slate-200/60"
        }`}>
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">
            Review Captured Audio Preview
          </div>
          
          <div className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border shadow-sm ${
            isDarkMode ? "bg-[#0E1424] border-slate-800" : "bg-white border-slate-200"
          }`}>
            {/* Play/Pause Button */}
            <button
              type="button"
              onClick={togglePlayback}
              className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-600 flex items-center justify-center text-white transition-all shadow-md shadow-emerald-500/10 hover:scale-105 active:scale-95 flex-shrink-0"
            >
              {isPlaying ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                  <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75V5.25Z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 ml-0.5">
                  <path fillRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" clipRule="evenodd" />
                </svg>
              )}
            </button>

            {/* PROGRESS SLIDER TRACK */}
            <div className="flex-grow flex items-center gap-2 px-1">
              <input
                type="range"
                min="0"
                max={totalDuration || 100}
                value={currentTime}
                onChange={handleScrubChange}
                className={`w-full h-1 rounded-lg appearance-none cursor-pointer accent-emerald-500 ${
                  isDarkMode ? "bg-slate-800" : "bg-slate-200"
                }`}
              />
              <span className={`text-[11px] font-mono font-bold flex-shrink-0 ${
                isDarkMode ? "text-slate-400" : "text-slate-500"
              }`}>
                {formatTime(totalDuration ? Math.max(0, totalDuration - currentTime) : 0)}
              </span>
            </div>

            {/* Speed Toggle Badge */}
            <button
              type="button"
              onClick={() => {
                if (playbackSpeed === 1) setPlaybackSpeed(1.5);
                else if (playbackSpeed === 1.5) setPlaybackSpeed(2);
                else setPlaybackSpeed(1);
              }}
              className={`px-2.5 py-1.5 text-[11px] font-mono font-bold rounded-md transition-colors border ${
                isDarkMode 
                  ? "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800" 
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {playbackSpeed}x
            </button>

            {/* Save Audio File Anchor */}
            <a
              href={audioUrl}
              download={`recitation_sample_${Date.now()}.webm`}
              className={`p-2 rounded-md transition-colors flex items-center justify-center hover:scale-105 active:scale-95 border ${
                isDarkMode 
                  ? "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800" 
                  : "bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-100"
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
            </a>

            {/* CLEAN TRASH BUTTON */}
            <button
              type="button"
              onClick={deleteRecording}
              className={`p-2 rounded-md transition-colors flex items-center justify-center hover:scale-105 active:scale-95 border ${
                isDarkMode 
                  ? "bg-rose-950/20 border-rose-900/50 text-rose-400 hover:bg-rose-900/40 hover:text-rose-300" 
                  : "bg-rose-50 border-rose-100 text-rose-500 hover:bg-rose-100 hover:text-rose-600"
              }`}
              title="Delete audio and reset"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4.5 h-4.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* PRIMARY CENTRAL BUTTON DOCK */}
      <div className="flex items-center justify-center pt-2">
        {!isRecording ? (
          <div className="flex flex-col items-center justify-center gap-3">
            <button
              type="button"
              onClick={startRecording}
              disabled={isLoading || !!audioUrl}
              className={`w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-105 active:scale-95 duration-300 ${
                (audioUrl || disabled)
                  ? isDarkMode
                    ? "bg-slate-900 text-slate-700 cursor-not-allowed shadow-none border border-slate-800"
                    : "bg-slate-100 text-slate-300 cursor-not-allowed shadow-none border border-slate-200" 
                  : "bg-gradient-to-tr from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-emerald-500/20"
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" className="w-6 h-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
              </svg>
            </button>
            {!audioUrl && (
              <span className="text-[11px] text-slate-400 font-bold tracking-wider uppercase">
                Tap microphone to begin recitation
              </span>
            )}
          </div>
        ) : (
          /* TRIPLE CIRCLE RECORDING DOCK CONTROL LAYOUT */
          <div className={`flex items-center justify-center gap-6 p-3 rounded-full shadow-xl animate-fade-in transition-all border ${
            isDarkMode ? "bg-slate-950 border-slate-800" : "bg-slate-900 border-slate-800"
          }`}>
            
            {/* TRASH CANCEL BUTTON */}
            <button
              type="button"
              onClick={deleteRecording}
              className="w-11 h-11 rounded-full bg-slate-800 hover:bg-rose-950/50 border border-slate-700 text-rose-400 hover:text-rose-300 flex items-center justify-center transition-all hover:scale-105 active:scale-95"
              title="Cancel recording session completely"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4.5 h-4.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>

            {/* Pause/Resume Central Action Ring */}
            {isPaused ? (
              <button
                type="button"
                onClick={resumeRecording}
                className="w-14 h-14 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center transition-all shadow-lg shadow-amber-500/10 hover:scale-105 active:scale-95"
                title="Resume recording"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" clipRule="evenodd" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                onClick={pauseRecording}
                className="w-14 h-14 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center transition-all shadow-lg shadow-amber-500/10 hover:scale-105 active:scale-95"
                title="Pause recording"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75V5.25Z" clipRule="evenodd" />
                </svg>
              </button>
            )}

            {/* STYLISH GREEN SUBMIT BUTTON (PAPER AIRPLANE) */}
            <button
              type="button"
              onClick={stopAndSubmitRecording}
              className="w-11 h-11 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center transition-all shadow-lg shadow-emerald-500/10 hover:scale-105 active:scale-95"
              title="Stop and analyze recitation"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4.5 h-4.5 -translate-x-0.25 translate-y-0.25">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}











