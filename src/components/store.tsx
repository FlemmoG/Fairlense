"use client";

/**
 * Global demo state. One reducer so every key press (→ ← 1–4 R M) is a single, undoable step and
 * screens keep their state while you switch between them.
 */
import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, type Dispatch } from "react";

import type { LogEntry, ReviewAction } from "@/lib/review";
import { FIRST_FLAG_NO, INTERVIEW_ID, SCRIPT, SUBTLE_THRESHOLD, recruiterContext } from "@/lib/script";
import { deriveTimeline, type TimelineSummary, type Utterance } from "@/lib/timeline";
import type { AiState, AiVerdict } from "@/lib/types";

export type Screen = 1 | 2 | 3 | 4;
export type Mode = "scripted" | "live";
export const CUBE_STEPS = 6;

export type MicState = "off" | "listening" | "error" | "unsupported";

export type { ReviewAction } from "@/lib/review";
export type AuditEntry = LogEntry;

export type State = {
  screen: Screen;
  mode: Mode;
  pillHidden: boolean;
  /** scripted playback audio (ElevenLabs clips, if generated) and flag sound cue */
  sound: boolean;
  /** scripted: number of finished script lines; typing = index of the line currently being spoken */
  step: number;
  typing: number | null;
  /** live: finished recruiter/candidate utterances */
  live: Utterance[];
  interim: string;
  mic: MicState;
  ai: Record<string, AiState>;
  cubeStep: number;
  recruiterId: number;
  /** the review log; case states are derived from it (so ← can undo the last action) */
  audit: AuditEntry[];
  /** → on Screen 3 bumps this; the review screen plays the next scripted action */
  reviewTick: number;
  /** highest cube step reached (the pass-rate flag reaches HR once it has been shown) */
  cubeMax: number;
  epoch: number;
};

const initial: State = {
  screen: 1, mode: "scripted", pillHidden: false, sound: true, step: 0, typing: null, live: [], interim: "", mic: "off",
  ai: {}, cubeStep: 0, recruiterId: 7, audit: [], reviewTick: 0, cubeMax: 0, epoch: 0,
};

export type Action =
  | { type: "screen"; screen: Screen }
  | { type: "next" }
  | { type: "prev" }
  | { type: "typed" }
  | { type: "reset" }
  | { type: "toggleMode" }
  | { type: "togglePill" }
  | { type: "toggleSound" }
  | { type: "ai"; id: string; state: AiState }
  | { type: "liveFinal"; text: string; at: string }
  | { type: "interim"; text: string }
  | { type: "mic"; mic: MicState }
  | { type: "cubeStep"; step: number }
  | { type: "recruiter"; id: number }
  | { type: "review"; caseId: string; action: ReviewAction; note: string; who: string };

const withCube = (s: State, cubeStep: number): State => ({ ...s, cubeStep, cubeMax: s.recruiterId === 7 ? Math.max(s.cubeMax, cubeStep) : s.cubeMax });

const scriptedLen = SCRIPT.length;

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "screen":
      return { ...s, screen: a.screen };
    case "next":
      if (s.screen === 1) {
        if (s.mode !== "scripted") return s;
        if (s.typing !== null) return { ...s, step: s.typing + 1, typing: null }; // skip the typing animation
        return s.step < scriptedLen ? { ...s, typing: s.step } : s;
      }
      if (s.screen === 2) return withCube(s, Math.min(CUBE_STEPS - 1, s.cubeStep + 1));
      if (s.screen === 3) return { ...s, reviewTick: s.reviewTick + 1 };
      return s;
    case "prev":
      if (s.screen === 1) {
        if (s.mode !== "scripted") return s;
        if (s.typing !== null) return { ...s, typing: null };
        // back over a recruiter line together with its candidate reply
        let step = Math.max(0, s.step - 1);
        if (step > 0 && SCRIPT[step]?.speaker === "candidate") step--;
        return { ...s, step };
      }
      if (s.screen === 2) return { ...s, cubeStep: Math.max(0, s.cubeStep - 1) };
      if (s.screen === 3) return { ...s, audit: s.audit.slice(0, -1) };
      return s;
    case "typed": {
      if (s.typing === null) return s;
      const step = s.typing + 1;
      // a recruiter line is followed by the candidate's reply automatically
      const chain = SCRIPT[step]?.speaker === "candidate";
      return { ...s, step, typing: chain ? step : null };
    }
    case "reset":
      return { ...initial, mode: s.mode, screen: s.screen, pillHidden: s.pillHidden, sound: s.sound, epoch: s.epoch + 1 };
    case "toggleMode":
      return { ...s, mode: s.mode === "scripted" ? "live" : "scripted", typing: null, interim: "" };
    case "togglePill":
      return { ...s, pillHidden: !s.pillHidden };
    case "toggleSound":
      return { ...s, sound: !s.sound };
    case "ai":
      return { ...s, ai: { ...s.ai, [a.id]: a.state } };
    case "liveFinal": {
      const id = `live-${s.epoch}-${s.live.length + 1}`;
      const all = [...s.live, { id, speaker: "recruiter" as const, text: a.text, at: a.at, context: [] }];
      all[all.length - 1].context = recruiterContext(all, all.length - 1);
      return { ...s, live: all, interim: "" };
    }
    case "interim":
      return { ...s, interim: a.text };
    case "mic":
      return { ...s, mic: a.mic };
    case "cubeStep":
      return withCube(s, Math.max(0, Math.min(CUBE_STEPS - 1, a.step)));
    case "recruiter":
      return { ...s, recruiterId: a.id };
    case "review":
      return { ...s, audit: [...s.audit, { at: Date.now(), caseId: a.caseId, who: a.who, action: a.action, note: a.note }] };
  }
}

/** Utterances currently on screen (scripted: finished lines; live: what the mic produced). */
export function scriptedUtterances(step: number): Utterance[] {
  return SCRIPT.slice(0, step).map((l, i, arr) => ({ id: l.id, speaker: l.speaker, text: l.text, at: l.at, context: recruiterContext(arr, i) }));
}

type Ctx = {
  s: State;
  dispatch: Dispatch<Action>;
  lexicon: string[];
  timeline: TimelineSummary;
  codex: { inflight: number; offline: boolean; lastCacheHit: boolean | null; lastMs: number | null };
  /** line id → generated clip */
  clips: Record<string, { file: string; duration?: number }>;
};
const DemoCtx = createContext<Ctx | null>(null);
export const useDemo = () => {
  const c = useContext(DemoCtx);
  if (!c) throw new Error("useDemo outside provider");
  return c;
};

export const interviewLabel = (mode: Mode) => (mode === "scripted" ? `Interview ${INTERVIEW_ID}` : `Interview ${INTERVIEW_ID + 1} (live)`);

/** Minimum time the "AI verifying…" state stays visible, even on a cache hit (it is the point of the demo). */
const MIN_VERIFY_MS = 1300;
const CLIENT_TIMEOUT_MS = 150_000;

export function DemoProvider({ lexicon, children }: { lexicon: string[]; children: React.ReactNode }) {
  const [s, dispatch] = useReducer(reducer, initial);
  const inflight = useRef(new Set<string>());
  const codexRef = useRef({ inflight: 0, offline: false, lastCacheHit: null as boolean | null, lastMs: null as number | null });
  const [, force] = useReducer((x: number) => x + 1, 0);
  const epochRef = useRef(s.epoch);
  useEffect(() => {
    epochRef.current = s.epoch;
  }, [s.epoch]);

  const utts = useMemo(() => (s.mode === "scripted" ? scriptedUtterances(s.step) : s.live), [s.mode, s.step, s.live]);
  const timeline = useMemo(
    () => deriveTimeline(utts, s.ai, lexicon, { firstFlagNo: FIRST_FLAG_NO, threshold: SUBTLE_THRESHOLD }),
    [utts, s.ai, lexicon],
  );

  // AI layer: verify every finished recruiter utterance once (results persist across ← / →).
  useEffect(() => {
    for (const u of utts) {
      const key = `${s.epoch}:${u.id}`;
      if (u.speaker !== "recruiter" || s.ai[u.id] || inflight.current.has(key)) continue;
      inflight.current.add(key);
      const epoch = s.epoch;
      const started = Date.now();
      const c = codexRef.current;
      c.inflight++;
      force();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
      fetch("/api/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: u.text, context: u.context }),
        signal: ctl.signal,
      })
        .then(async (r) => {
          const body = await r.json().catch(() => ({}));
          if (!r.ok || !body.verdict) throw new Error(body.error ?? `HTTP ${r.status}`);
          return body as { verdict: AiVerdict; cached: boolean; ms: number };
        })
        .then(
          async (b) => {
            const wait = MIN_VERIFY_MS - (Date.now() - started);
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            c.offline = false;
            c.lastCacheHit = b.cached;
            c.lastMs = b.ms;
            return { status: "done", verdict: b.verdict, cached: b.cached, ms: b.ms } as AiState;
          },
          async (e: unknown) => {
            const wait = MIN_VERIFY_MS - (Date.now() - started);
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            const msg = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e);
            c.offline = true;
            return { status: "unavailable", error: msg } as AiState;
          },
        )
        .then((state) => {
          clearTimeout(timer);
          inflight.current.delete(key);
          c.inflight--;
          if (epoch === epochRef.current) dispatch({ type: "ai", id: u.id, state });
          force();
        });
    }
  }, [utts, s.ai, s.epoch]);

  // ElevenLabs clips for scripted playback (public/audio/manifest.json, optional)
  const [clips, setClips] = useState<Ctx["clips"]>({});
  useEffect(() => {
    fetch("/audio/manifest.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => m && setClips(m.clips ?? {}))
      .catch(() => {});
  }, []);

  // Sound cue when a new flag lands (synthesized: no file, works offline).
  const flagCount = useRef(0);
  useEffect(() => {
    const n = timeline.flags.length;
    if (n > flagCount.current && s.sound) chime(timeline.flags[n - 1]?.decision?.escalate ?? false);
    flagCount.current = n;
  }, [timeline.flags, s.sound]);

  const value: Ctx = { s, dispatch, lexicon, timeline, codex: { ...codexRef.current }, clips };
  return <DemoCtx.Provider value={value}>{children}</DemoCtx.Provider>;
}

let audioCtx: AudioContext | null = null;
/** Two soft sine tones; lower and longer for an escalation. */
function chime(severe: boolean) {
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    const notes = severe ? [392, 311] : [660, 880];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.13;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(severe ? 0.16 : 0.1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (severe ? 0.7 : 0.45));
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.8);
    });
  } catch {
    /* no audio: silent */
  }
}
