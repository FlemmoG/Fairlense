"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

import { SCRIPT, SUBTLE_THRESHOLD } from "@/lib/script";
import type { TimelineItem } from "@/lib/timeline";

import { interviewLabel, useDemo } from "../store";
import { Evidence, FlagCard, OutcomeChip, TIER_COLOR } from "./FlagCard";
import { CandidateTile, RecruiterTile } from "./Tiles";
import { liveAt, useLiveMic } from "./useLiveMic";

const WORD_MS = 150;

/** A line being "spoken": words arrive greyed (interim ASR), then turn solid. */
function TypingLine({ text, onDone, audio, durationMs }: { text: string; onDone: () => void; audio?: string; durationMs?: number }) {
  const words = text.split(" ");
  const [n, setN] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    // With a clip: words follow the audio, the line finishes when the audio ends.
    let finished = false;
    let audioDone = !audio;
    let typed = false;
    const finish = () => {
      if (!finished && audioDone && typed) {
        finished = true;
        setTimeout(() => done.current(), 220);
      }
    };
    let el: HTMLAudioElement | null = null;
    if (audio) {
      el = new Audio(audio);
      el.onended = () => {
        audioDone = true;
        finish();
      };
      el.play().catch(() => {
        audioDone = true;
        finish();
      });
    }
    const per = durationMs ? (durationMs * 0.85) / words.length : WORD_MS;
    let i = 0;
    const id = setInterval(() => {
      i++;
      setN(i);
      if (i >= words.length) {
        clearInterval(id);
        typed = true;
        finish();
      }
    }, per);
    return () => {
      clearInterval(id);
      el?.pause();
    };
  }, [text, audio, durationMs, words.length]);
  return (
    <span>
      <span className="text-ink-2/70 italic">{words.slice(0, n).join(" ")}</span>
      <span className="ml-1 inline-block h-[1.1em] w-[2px] translate-y-[3px] animate-pulse bg-lens" />
    </span>
  );
}

function Row({ item }: { item: TimelineItem }) {
  const d = item.decision;
  const isR = item.speaker === "recruiter";
  const big = d && d.outcome === "flag";
  const color = d?.outcome === "depends" ? "var(--color-depends)" : d?.tier ? TIER_COLOR[d.tier] : "var(--color-lens)";
  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-6 py-2.5">
      <div className="flex gap-3">
        <span className="w-12 shrink-0 pt-1 font-mono text-[0.78rem] text-muted tabular">{item.at}</span>
        <div className="min-w-0">
          <div className={`text-[0.75rem] font-semibold tracking-wider uppercase ${isR ? "text-lens" : "text-muted"}`}>{isR ? "Recruiter #7" : "Candidate"}</div>
          <div className={`text-[1.2rem] leading-snug ${isR ? "text-ink" : "text-ink-2/60"}`}>
            {d && d.outcome !== "clear" && d.evidence ? <Evidence text={item.text} span={d.evidence} color={color} /> : item.text}
          </div>
        </div>
      </div>
      <div className="min-w-0">
        {!isR ? (
          <span className="inline-flex items-center gap-1.5 pt-5 text-[0.82rem] text-muted/80">🔒 not analyzed</span>
        ) : big ? (
          <FlagCard item={item} />
        ) : (
          <div className="pt-4">
            <OutcomeChip item={item} />
          </div>
        )}
      </div>
    </motion.div>
  );
}

function EscalationBanner({ item }: { item: TimelineItem }) {
  return (
    <motion.div
      initial={{ y: -90, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -90, opacity: 0 }}
      transition={{ type: "spring", stiffness: 220, damping: 22 }}
      className="absolute top-0 right-0 left-0 z-20 flex items-center gap-4 border-b border-severe/60 bg-[linear-gradient(90deg,rgba(255,77,97,0.32),rgba(255,77,97,0.12))] px-6 py-3.5 backdrop-blur-md"
    >
      <span className="pulse-ring grid h-9 w-9 place-items-center rounded-full bg-severe font-bold text-white">!</span>
      <div className="flex-1">
        <div className="font-display text-[1.2rem] font-semibold text-white">Escalated to HR · severe remark</div>
        <div className="text-[0.9rem] text-white/80">
          Flag #{item.flagNo} · minute {item.at} · an HR reviewer is notified now. The interview continues; a person decides.
        </div>
      </div>
    </motion.div>
  );
}

function Pipeline({ hasAi }: { hasAi: boolean }) {
  const steps = [
    { k: "Rule layer", v: "instant · regex + allow-rules", c: "var(--color-prohibited)" },
    { k: "AI layer", v: "Codex CLI, local · reads context", c: "var(--color-lens)" },
    { k: "HR reviewer", v: "a person decides · appeal possible", c: "var(--color-ok)" },
  ];
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="mb-3 text-[0.75rem] font-semibold tracking-wider text-muted uppercase">Per recruiter sentence</div>
      <div className="flex flex-col gap-2.5">
        {steps.map((st, i) => (
          <div key={st.k} className="flex items-center gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[0.8rem] font-semibold" style={{ borderColor: st.c, color: st.c }}>
              {i + 1}
            </span>
            <div className="leading-tight">
              <div className="text-[0.95rem] font-medium">{st.k}</div>
              <div className="text-[0.8rem] text-muted">{i === 1 && !hasAi ? "waiting for first sentence" : st.v}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InterviewScreen() {
  const { s, dispatch, timeline, clips } = useDemo();
  const scroller = useRef<HTMLDivElement>(null);
  const level = useLiveMic(s.mode === "live", s.epoch, dispatch);
  const [typed, setTyped] = useState("");
  const typingLine = s.mode === "scripted" && s.typing !== null ? SCRIPT[s.typing] : null;
  const recruiterSpeaking = typingLine?.speaker === "recruiter" || (s.mode === "live" && s.mic === "listening" && !!s.interim);
  const candidateSpeaking = typingLine?.speaker === "candidate";
  const escalation = timeline.escalations.at(-1);
  const subtle = timeline.subtleCount;

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [timeline.items.length, s.typing, s.interim, s.ai]);

  return (
    <div className="grid h-full grid-cols-[34rem_minmax(0,1fr)] gap-6 px-8 pt-4 pb-6">
      <div className="flex min-h-0 flex-col gap-4">
        <RecruiterTile speaking={recruiterSpeaking || (s.mode === "live" && level > 0.04)} level={s.mode === "live" ? level : undefined} sub={s.mode === "live" ? (s.mic === "listening" ? "Live mic · listening" : `Live mic · ${s.mic}`) : "Scripted playback"} />
        <CandidateTile speaking={candidateSpeaking} interview={interviewLabel(s.mode)} />
        <div className="mt-auto flex flex-col gap-3">
          <div className="flex items-center justify-between rounded-2xl border border-line bg-panel px-4 py-3">
            <span className="text-[0.9rem] text-ink-2">Subtle remarks (logged, not flagged)</span>
            <span className={`rounded-lg px-3 py-1 font-mono text-[1rem] tabular ${subtle >= SUBTLE_THRESHOLD ? "bg-subtle/20 text-ink" : "bg-line text-subtle"}`}>
              subtle remarks {Math.min(subtle, SUBTLE_THRESHOLD)}/{SUBTLE_THRESHOLD}
            </span>
          </div>
          <Pipeline hasAi={Object.keys(s.ai).length > 0} />
        </div>
      </div>

      <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-panel/70">
        <div className="flex items-center justify-between border-b border-line px-6 py-3">
          <div className="font-display text-[1.1rem] font-semibold">
            Live transcript <span className="font-sans font-normal text-muted">· {interviewLabel(s.mode)} · recruiter channel only</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => dispatch({ type: "toggleMode" })}
              className="rounded-lg border border-line-2 px-3 py-1 text-[0.8rem] text-ink-2 transition hover:border-lens hover:text-ink"
              title="M"
            >
              {s.mode === "scripted" ? "Scripted playback" : "● Live mic"} <span className="text-muted">· M to switch</span>
            </button>
            <div className="text-[0.85rem] text-muted tabular">
              {timeline.flags.length} flag{timeline.flags.length === 1 ? "" : "s"} → HR review
            </div>
          </div>
        </div>
        <AnimatePresence>{escalation && <EscalationBanner key={escalation.id} item={escalation} />}</AnimatePresence>
        <div ref={scroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-24">
          {timeline.items.length === 0 && !typingLine && !s.interim && (
            <div className="grid h-full place-items-center text-center text-muted">
              <div>
                <div className="font-display text-[1.6rem] text-ink-2">Waiting for the recruiter…</div>
                <div className="mt-2 text-[1rem]">{s.mode === "scripted" ? "Press → to play the interview" : "Speak into the laptop mic"}</div>
              </div>
            </div>
          )}
          {timeline.items.map((it) => (
            <Row key={it.id} item={it} />
          ))}
          {typingLine && (
            <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-6 py-2.5">
              <div className="flex gap-3">
                <span className="w-12 shrink-0 pt-1 font-mono text-[0.78rem] text-muted tabular">{typingLine.at}</span>
                <div>
                  <div className={`text-[0.75rem] font-semibold tracking-wider uppercase ${typingLine.speaker === "recruiter" ? "text-lens" : "text-muted"}`}>
                    {typingLine.speaker === "recruiter" ? "Recruiter #7" : "Candidate"}
                  </div>
                  <div className="text-[1.2rem] leading-snug">
                    <TypingLine
                      key={typingLine.id}
                      text={typingLine.text}
                      audio={s.sound && clips[typingLine.id] ? `/audio/${clips[typingLine.id].file}` : undefined}
                      durationMs={s.sound && clips[typingLine.id]?.duration ? clips[typingLine.id].duration! * 1000 : undefined}
                      onDone={() => dispatch({ type: "typed" })}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
          {s.mode === "live" && s.mic !== "listening" && s.mic !== "off" && (
            <div className="my-3 rounded-xl border border-prohibited/40 bg-prohibited/10 px-4 py-2 text-[0.9rem] text-prohibited">
              Mic {s.mic === "unsupported" ? "not supported in this browser (use Chrome)" : "unavailable (permission or network)"}: type the line below instead.
            </div>
          )}
          {s.mode === "live" && s.interim && (
            <div className="flex gap-3 py-2.5">
              <span className="w-12 shrink-0 pt-1 font-mono text-[0.78rem] text-muted">live</span>
              <div>
                <div className="text-[0.75rem] font-semibold tracking-wider text-lens uppercase">Recruiter #7</div>
                <div className="text-[1.2rem] text-ink-2/70 italic">{s.interim}</div>
              </div>
            </div>
          )}
        </div>
        {s.mode === "live" && (
          <form
            className="border-t border-line px-6 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              const t = typed.trim();
              if (!t) return;
              dispatch({ type: "liveFinal", text: t, at: liveAt() });
              setTyped("");
            }}
          >
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (e.target as HTMLInputElement).blur()}
              placeholder="Fallback: type what the recruiter says, Enter to check (Esc to leave the field)"
              className="w-full rounded-lg border border-line bg-bg/60 px-4 py-2 text-[1rem] text-ink placeholder:text-muted/70 focus:border-lens focus:outline-none"
            />
          </form>
        )}
      </div>
    </div>
  );
}
