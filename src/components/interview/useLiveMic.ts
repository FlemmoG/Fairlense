"use client";

/**
 * Live mic = the recruiter channel (our simplified speaker diarization: only this mic is analyzed).
 * Chrome's Web Speech API gives real-time interim results for free. Note: Chrome sends the audio to
 * Google's speech service, so live mode needs a network; scripted mode works fully offline.
 * A Web Audio analyser drives the waveform on the recruiter tile.
 */
import { useEffect, useRef, useState, type Dispatch } from "react";

import type { Action, MicState } from "../store";

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; 0: SpeechAlternative; length: number };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

/** Interview clock for live mode (shared by the mic and the typed fallback). */
let liveStart = 0;
export const liveAt = () => mmss(liveStart ? Date.now() - liveStart : 0);

const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export function useLiveMic(active: boolean, epoch: number, dispatch: Dispatch<Action>) {
  const [level, setLevel] = useState(0);
  const started = useRef<number>(0);

  useEffect(() => {
    if (!active) return;
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      dispatch({ type: "mic", mic: "unsupported" });
      return;
    }
    started.current = Date.now();
    liveStart = started.current;
    let stopped = false;
    let rec: Recognition | null = null;
    const setMic = (mic: MicState) => dispatch({ type: "mic", mic });

    const begin = () => {
      if (stopped) return;
      rec = new Ctor();
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const text = r[0].transcript.trim();
          if (!text) continue;
          if (r.isFinal) {
            const line = text.charAt(0).toUpperCase() + text.slice(1);
            dispatch({ type: "liveFinal", text: /[.?!]$/.test(line) ? line : `${line}${/^(do|does|did|are|is|can|could|would|will|have|has|where|what|when|how|why|who)\b/i.test(line) ? "?" : "."}`, at: mmss(Date.now() - started.current) });
          } else interim += `${text} `;
        }
        dispatch({ type: "interim", text: interim.trim() });
      };
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        setMic("error");
        if (e.error === "not-allowed" || e.error === "service-not-allowed") stopped = true;
      };
      // Chrome ends a session after a pause: restart while live mode is on.
      rec.onend = () => {
        if (!stopped) setTimeout(begin, 250);
      };
      try {
        rec.start();
        setMic("listening");
      } catch {
        setMic("error");
      }
    };
    begin();

    // level meter
    let raf = 0;
    let ctx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        ctx = new AudioContext();
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
          raf = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => setMic("error"));

    return () => {
      stopped = true;
      rec?.abort();
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close();
      setLevel(0);
      dispatch({ type: "mic", mic: "off" });
    };
  }, [active, epoch, dispatch]);

  return level;
}
