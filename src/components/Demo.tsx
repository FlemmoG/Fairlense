"use client";

import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { InterviewScreen } from "./interview/InterviewScreen";
import { DemoProvider, useDemo, type Screen } from "./store";

const CubeScreen = dynamic(() => import("./cube/CubeScreen").then((m) => m.CubeScreen), { ssr: false });
const ReviewScreen = dynamic(() => import("./review/ReviewScreen").then((m) => m.ReviewScreen), { ssr: false });
const AuditScreen = dynamic(() => import("./audit/AuditScreen").then((m) => m.AuditScreen), { ssr: false });

const SCREENS: { n: Screen; label: string }[] = [
  { n: 1, label: "Live interview" },
  { n: 2, label: "Pass-rate check" },
  { n: 3, label: "HR review" },
  { n: 4, label: "Who checks the checker?" },
];

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <circle cx="14" cy="14" r="10.5" fill="none" stroke="var(--color-lens)" strokeWidth="3" />
        <path d="M21.5 21.5 L30 30" stroke="var(--color-lens)" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M9 14 h10" stroke="var(--color-lens)" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
        <path d="M14 9 v10" stroke="var(--color-lens)" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      </svg>
      <div className="leading-none">
        <div className="font-display text-[1.45rem] font-bold tracking-tight">FairLens</div>
        <div className="mt-1 text-[0.72rem] tracking-wide text-muted">checks the recruiter, not the candidate</div>
      </div>
    </div>
  );
}

function StatusPill() {
  const { s, codex } = useDemo();
  if (s.pillHidden) return null;
  const codexState = codex.inflight > 0 ? `verifying ${codex.inflight}` : codex.offline ? "offline" : "idle";
  const codexColor = codex.inflight > 0 ? "text-lens" : codex.offline ? "text-prohibited" : "text-ink-2";
  const micColor = s.mic === "listening" ? "bg-ok" : s.mic === "error" ? "bg-severe" : "bg-muted";
  return (
    <div className="flex items-center gap-3 rounded-full border border-line bg-panel px-4 py-1.5 text-[0.78rem] text-muted">
      <span className="flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${s.mode === "live" ? micColor : "bg-depends"}`} />
        {s.mode === "live" ? `mic ${s.mic}` : "scripted"}
      </span>
      <span className="text-line-2">|</span>
      <span>{s.sound ? "sound on" : "muted"}</span>
      <span className="text-line-2">|</span>
      <span>
        Codex <span className={codexColor}>{codexState}</span>
      </span>
      {codex.lastCacheHit !== null && (
        <>
          <span className="text-line-2">|</span>
          <span>{codex.lastCacheHit ? "cache hit" : `fresh · ${((codex.lastMs ?? 0) / 1000).toFixed(1)} s`}</span>
        </>
      )}
    </div>
  );
}

function TopBar() {
  const { s, dispatch } = useDemo();
  return (
    <header className="flex h-[4.5rem] shrink-0 items-center justify-between gap-6 border-b border-line px-8">
      <Logo />
      <nav className="flex items-center gap-1 rounded-xl border border-line bg-panel p-1">
        {SCREENS.map((sc) => (
          <button
            key={sc.n}
            onClick={() => dispatch({ type: "screen", screen: sc.n })}
            className={`relative rounded-lg px-4 py-1.5 text-[0.9rem] transition ${s.screen === sc.n ? "text-ink" : "text-muted hover:text-ink-2"}`}
          >
            {s.screen === sc.n && <motion.span layoutId="tab" className="absolute inset-0 rounded-lg bg-line-2/70" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
            <span className="relative">
              <span className="mr-1.5 font-mono text-[0.75rem] text-muted">{sc.n}</span>
              {sc.label}
            </span>
          </button>
        ))}
      </nav>
      <StatusPill />
    </header>
  );
}

const KEYS: [string, string][] = [
  ["→ / Space", "next step (line, cube step, review action)"],
  ["←", "back"],
  ["1 – 4", "switch screen"],
  ["M", "scripted playback ↔ live mic"],
  ["R", "reset the demo"],
  ["S", "sound on / off"],
  ["H", "hide the status pill"],
  ["F", "fullscreen"],
  ["?", "this help"],
];

function Help({ onClose }: { onClose: () => void }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 z-50 grid place-items-center bg-bg/70 backdrop-blur-sm">
      <div className="rounded-2xl border border-line-2 bg-panel p-7 shadow-2xl">
        <div className="mb-4 font-display text-[1.3rem] font-semibold">Presenter keys</div>
        <dl className="grid grid-cols-[8rem_1fr] gap-x-6 gap-y-2 text-[1rem]">
          {KEYS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-lens">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </motion.div>
  );
}

function Keys() {
  const { s, dispatch } = useDemo();
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === "ArrowRight" || k === " ") {
        e.preventDefault();
        dispatch({ type: "next" });
      } else if (k === "ArrowLeft") {
        e.preventDefault();
        dispatch({ type: "prev" });
      } else if (k >= "1" && k <= "4") dispatch({ type: "screen", screen: Number(k) as Screen });
      else if (k === "r" || k === "R") dispatch({ type: "reset" });
      else if (k === "m" || k === "M") dispatch({ type: "toggleMode" });
      else if (k === "h" || k === "H") dispatch({ type: "togglePill" });
      else if (k === "s" || k === "S") dispatch({ type: "toggleSound" });
      else if (k === "?") setHelp((h) => !h);
      else if (k === "Escape") setHelp(false);
      else if (k === "f" || k === "F") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, s.screen]);
  return <AnimatePresence>{help && <Help onClose={() => setHelp(false)} />}</AnimatePresence>;
}

function Screens() {
  const { s } = useDemo();
  return (
    <main className="relative min-h-0 flex-1">
      <AnimatePresence mode="wait">
        <motion.div
          key={s.screen}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className="absolute inset-0"
        >
          {s.screen === 1 && <InterviewScreen />}
          {s.screen === 2 && <CubeScreen />}
          {s.screen === 3 && <ReviewScreen />}
          {s.screen === 4 && <AuditScreen />}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}

export function Demo({ lexicon }: { lexicon: string[] }) {
  return (
    <DemoProvider lexicon={lexicon}>
      <div className="grain flex h-screen flex-col">
        <Keys />
        <TopBar />
        <Screens />
      </div>
    </DemoProvider>
  );
}
