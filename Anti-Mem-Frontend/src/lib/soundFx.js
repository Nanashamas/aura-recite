// Web Audio API Sound Synthesizer & Speech Synthesis Utility
// Zero external audio files required - works instantly & reliably in all modern browsers.

import { containsArabic } from "@/lib/arabicText";

let audioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => { });
  }
  return audioCtx;
}

/**
 * Play a bright, crisp success chime (major arpeggio C5 -> E5 -> G5 -> C6)
 */
export function playSuccessChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    const now = ctx.currentTime;

    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + index * 0.07);

      gain.gain.setValueAtTime(0.001, now + index * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.25, now + index * 0.07 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.07 + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + index * 0.07);
      osc.stop(now + index * 0.07 + 0.45);
    });
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Play a gentle error buzz with a soft low-pass filter (for misplaced word chips)
 */
export function playErrorBuzz() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.linearRampToValueAtTime(120, now + 0.22);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(450, now);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.26);
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Play a light tactile tap/pop sound when clicking chips
 */
export function playTapSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.04);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.06);
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Play an uplifting victory fanfare for mode completion
 */
export function playCompletionFanfare() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Fanfare melody notes: C5, E5, G5, C6 (held) + harmony
    const melody = [
      { f: 523.25, time: 0, dur: 0.12 },
      { f: 523.25, time: 0.14, dur: 0.12 },
      { f: 523.25, time: 0.28, dur: 0.12 },
      { f: 659.25, time: 0.44, dur: 0.28 },
      { f: 783.99, time: 0.74, dur: 0.28 },
      { f: 1046.5, time: 1.04, dur: 0.7 },
      // Harmony high tone
      { f: 1318.51, time: 1.04, dur: 0.7 },
    ];

    melody.forEach(({ f, time, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + time);

      gain.gain.setValueAtTime(0.001, now + time);
      gain.gain.exponentialRampToValueAtTime(0.22, now + time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + time + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + time);
      osc.stop(now + time + dur + 0.05);
    });
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Tier 2: Upbeat, cheerful achievement melody (70–89%)
 * Bright ascending thirds — celebratory but not overblown.
 */
export function playAchievementMelody() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const melody = [
      { f: 523.25, t: 0, d: 0.12 },   // C5
      { f: 659.25, t: 0.13, d: 0.12 },   // E5
      { f: 783.99, t: 0.26, d: 0.12 },   // G5
      { f: 880.00, t: 0.39, d: 0.22 },   // A5
      { f: 1046.5, t: 0.62, d: 0.4 },   // C6 hold
    ];

    melody.forEach(({ f, t, d }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.001, now + t);
      gain.gain.exponentialRampToValueAtTime(0.2, now + t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t);
      osc.stop(now + t + d + 0.05);
    });
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Tier 3: Warm, neutral completion chime (50–69%)
 * Two soft bell-like tones — pleasant and affirming.
 */
export function playCompletionChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [{ f: 659.25, t: 0 }, { f: 523.25, t: 0.28 }].forEach(({ f, t }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.001, now + t);
      gain.gain.exponentialRampToValueAtTime(0.18, now + t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t);
      osc.stop(now + t + 0.65);
    });
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}

/**
 * Tier 4: Soft, supportive retry chime (below 50%)
 * Gentle descending pair — warm and non-punitive.
 */
export function playGentleRetryChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [{ f: 440, t: 0 }, { f: 349.23, t: 0.32 }].forEach(({ f, t }) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1200, now + t);
      gain.gain.setValueAtTime(0.001, now + t);
      gain.gain.exponentialRampToValueAtTime(0.15, now + t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.55);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t);
      osc.stop(now + t + 0.6);
    });
  } catch (err) {
    console.warn("Audio synthesis error:", err);
  }
}


/**
 * Browser Speech Synthesis for Anchor Audio Playback
 */
function pickVoiceForLang(voices, targetPrefix) {
  const norm = (v) => (v.lang || "").toLowerCase().replace("_", "-");
  const matching = (voices || []).filter((v) => norm(v).startsWith(targetPrefix));
  return (
    matching.find((v) => /Natural|Google|Tariq|Maged|Hoda|Zira|Laila|Samantha|Daniel/i.test(v.name)) ||
    matching.find((v) => norm(v) === (targetPrefix === "ar" ? "ar-sa" : "en-us")) ||
    matching[0] ||
    null
  );
}

export function speakAnchorText(text, onStart, onEnd) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    alert("Speech synthesis is not supported in this browser.");
    return null;
  }

  // Cancel any ongoing speech
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);

  // Detect the language from the text being spoken (Arabic vs. English)
  const isArabic = containsArabic(text);
  utterance.lang = isArabic ? "ar-SA" : "en-US";
  utterance.rate = isArabic ? 0.85 : 0.92;
  utterance.pitch = 1.0;

  // Select a voice that matches the text language
  const targetPrefix = isArabic ? "ar" : "en";
  const synth = window.speechSynthesis;

  const assignVoice = () => {
    const voice = pickVoiceForLang(synth.getVoices(), targetPrefix);
    if (voice) utterance.voice = voice;
    return !!voice;
  };

  if (onStart) utterance.onstart = onStart;
  if (onEnd) utterance.onend = onEnd;
  utterance.onerror = (e) => {
    console.warn("Speech synthesis error:", e);
    if (onEnd) onEnd();
  };

  const hasVoice = assignVoice();

  // Browsers load voices asynchronously; on the first call the list may still be empty.
  if (!hasVoice && synth.getVoices().length === 0 && typeof synth.addEventListener === "function") {
    let spoken = false;
    const speakNow = () => {
      if (spoken) return;
      spoken = true;
      synth.removeEventListener("voiceschanged", speakNow);
      assignVoice();
      synth.speak(utterance);
    };
    synth.addEventListener("voiceschanged", speakNow);
    setTimeout(speakNow, 400);
    return utterance;
  }

  synth.speak(utterance);
  return utterance;
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
