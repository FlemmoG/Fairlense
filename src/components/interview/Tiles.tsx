"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";

/** Animated level bars. `level` 0..1 (live mic) or `active` (scripted speech). */
export function Waveform({ active, level, color = "var(--color-lens)", bars = 28 }: { active: boolean; level?: number; color?: string; bars?: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      setT(performance.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return (
    <div className="flex h-10 items-center gap-[3px]">
      {Array.from({ length: bars }, (_, i) => {
        const wobble = active ? 0.35 + 0.65 * Math.abs(Math.sin(t / 170 + i * 0.7) * Math.cos(t / 410 + i * 0.31)) : 0.08;
        const h = active && level !== undefined ? Math.max(0.08, Math.min(1, level * 1.6 * (0.5 + wobble))) : wobble;
        return <span key={i} className="w-[4px] rounded-full transition-[height] duration-75" style={{ height: `${h * 100}%`, background: color, opacity: active ? 0.95 : 0.35 }} />;
      })}
    </div>
  );
}

function Avatar({ initials, hue, size = 116 }: { initials: string; hue: number; size?: number }) {
  return (
    <div
      className="grid place-items-center rounded-full font-display font-semibold text-white/95 shadow-2xl"
      style={{
        width: `${size / 18}rem`,
        height: `${size / 18}rem`,
        fontSize: `${(size * 0.34) / 18}rem`,
        background: `radial-gradient(circle at 30% 25%, hsl(${hue} 70% 62%), hsl(${hue + 30} 60% 30%) 70%)`,
        boxShadow: `0 0 0 6px hsl(${hue} 60% 50% / 0.12), 0 20px 60px -10px hsl(${hue} 70% 40% / 0.6)`,
      }}
    >
      {initials}
    </div>
  );
}

export function RecruiterTile({ speaking, level, sub }: { speaking: boolean; level?: number; sub: string }) {
  return (
    <div className={`relative flex aspect-[16/10] flex-col items-center justify-center overflow-hidden rounded-2xl border bg-panel transition-colors ${speaking ? "border-lens/70" : "border-line"}`}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(94,234,212,0.08),transparent_65%)]" />
      <Avatar initials="R7" hue={172} />
      <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-4 p-4">
        <div>
          <div className="font-display text-[1.15rem] font-semibold">Recruiter #7</div>
          <div className="text-[0.85rem] text-lens">{sub}</div>
        </div>
        <Waveform active={speaking} level={level} />
      </div>
      <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-lens/12 px-3 py-1 text-[0.78rem] font-medium text-lens">
        <span className="h-2 w-2 rounded-full bg-lens" /> FairLens checks this speaker
      </div>
    </div>
  );
}

export function CandidateTile({ speaking, interview }: { speaking: boolean; interview: string }) {
  return (
    <div className={`relative flex aspect-[16/10] flex-col items-center justify-center overflow-hidden rounded-2xl border bg-panel ${speaking ? "border-line-2" : "border-line"}`}>
      <Avatar initials="C" hue={250} size={100} />
      <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-4 p-4">
        <div>
          <div className="font-display text-[1.15rem] font-semibold">Candidate</div>
          <div className="text-[0.85rem] text-muted">{interview}</div>
        </div>
        <Waveform active={speaking} color="var(--color-muted)" bars={20} />
      </div>
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        className="absolute top-3 left-3 right-3 flex items-center gap-2 rounded-xl border border-line-2 bg-bg/85 px-3 py-2 text-[0.85rem] backdrop-blur"
      >
        <span>🔒</span>
        <span>
          <b className="font-semibold text-ink">Not analyzed</b> <span className="text-ink-2">— FairLens never judges candidates</span>
        </span>
      </motion.div>
    </div>
  );
}
