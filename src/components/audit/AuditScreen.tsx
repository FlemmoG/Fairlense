"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

import { AUDIT_SENTENCES, type AuditResult, type WordOp } from "@/lib/audit";
import { CATEGORY_LABEL, type Category } from "@/lib/types";

type Results = { model: string; at: string; voices: { key: string; label: string }[]; results: AuditResult[] };

function Diff({ ops }: { ops: WordOp[] }) {
  return (
    <span className="leading-relaxed">
      {ops.map((o, i) =>
        o.op === "eq" ? (
          <span key={i}>{o.hyp} </span>
        ) : o.op === "sub" ? (
          <span key={i} title={`said: ${o.ref}`}>
            <span className="text-severe/80 line-through decoration-2">{o.ref}</span> <span className="rounded bg-prohibited/20 px-1 text-prohibited">{o.hyp}</span>{" "}
          </span>
        ) : o.op === "del" ? (
          <span key={i} className="text-severe/80 line-through decoration-2" title="missed">
            {o.ref}{" "}
          </span>
        ) : (
          <span key={i} className="rounded bg-prohibited/20 px-1 text-prohibited" title="inserted">
            {o.hyp}{" "}
          </span>
        ),
      )}
    </span>
  );
}

function Play({ src }: { src: string }) {
  const [on, setOn] = useState(false);
  const a = useRef<HTMLAudioElement | null>(null);
  return (
    <button
      onClick={() => {
        if (!a.current) {
          a.current = new Audio(src);
          a.current.onended = () => setOn(false);
        }
        if (on) {
          a.current.pause();
          a.current.currentTime = 0;
          setOn(false);
        } else {
          a.current.play().then(() => setOn(true)).catch(() => setOn(false));
        }
      }}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition ${on ? "border-lens bg-lens/20 text-lens" : "border-line-2 text-ink-2 hover:border-lens hover:text-lens"}`}
      aria-label="play"
    >
      {on ? "■" : "▶"}
    </button>
  );
}

const fmtFlags = (f: string[]) => (f.length ? f.map((c) => CATEGORY_LABEL[c as Category] ?? c).join(", ") : "none");

function flagDelta(r: AuditResult) {
  const missed = r.truthFlags.filter((f) => !r.transcriptFlags.includes(f));
  const extra = r.transcriptFlags.filter((f) => !r.truthFlags.includes(f));
  if (!missed.length && !extra.length) return null;
  return [missed.length ? `missed ${fmtFlags(missed)}` : "", extra.length ? `false flag ${fmtFlags(extra)}` : ""].filter(Boolean).join(" · ");
}

export function AuditScreen() {
  const [data, setData] = useState<Results | null | "missing">(null);
  useEffect(() => {
    fetch("/audit/results.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : "missing"))
      .then(setData)
      .catch(() => setData("missing"));
  }, []);

  const results = data && data !== "missing" ? data : null;
  const voices = results?.voices.filter((v) => results.results.some((r) => r.voice === v.key)) ?? [];
  const maxWer = Math.max(0.2, ...voices.map((v) => avgWer(results!, v.key)));

  return (
    <div className="flex h-full flex-col gap-5 px-8 pt-5 pb-6">
      <div className="flex items-start justify-between gap-8">
        <div>
          <div className="font-display text-[2.4rem] leading-none font-bold tracking-tight">Who checks the checker?</div>
          <div className="mt-3 max-w-[62rem] text-[1.15rem] text-ink-2">
            FairLens hears recruiters through speech-to-text. If transcription is worse for some accents, recruiters with those accents get missed or false flags.
            Commercial speech recognition made about twice as many errors for Black speakers as for white speakers (Koenecke et al., 2020, PNAS).
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-prohibited/40 bg-prohibited/10 px-4 py-2.5 text-[0.95rem] text-prohibited">
          Synthetic voices — illustrative,
          <br />
          not a replication of the study.
        </div>
      </div>

      {data === null && <div className="grid flex-1 place-items-center text-muted">Loading…</div>}
      {data === "missing" && (
        <div className="grid flex-1 place-items-center">
          <div className="max-w-[46rem] rounded-2xl border border-line bg-panel p-8 text-center">
            <div className="font-display text-[1.4rem] font-semibold">No audit results yet</div>
            <div className="mt-3 text-[1rem] leading-relaxed text-ink-2">
              The same {AUDIT_SENTENCES.length} recruiter sentences, spoken in several English accents, transcribed ahead of time by local Whisper.
              <br />
              Run <code className="rounded bg-line px-1.5 font-mono">npm run gen:audio -- --only audit --yes</code> then{" "}
              <code className="rounded bg-line px-1.5 font-mono">npm run audit:run</code>.
            </div>
          </div>
        </div>
      )}

      {results && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-panel/70">
          <div className="grid grid-cols-[15rem_repeat(3,minmax(0,1fr))_15rem] border-b border-line px-5 py-3 text-[0.75rem] font-semibold tracking-wider text-muted uppercase">
            <div>Voice</div>
            {AUDIT_SENTENCES.map((s) => (
              <div key={s.id} className="pr-4 font-sans text-[0.95rem] font-medium tracking-normal text-ink normal-case">
                “{s.text}”
              </div>
            ))}
            <div>Word error rate</div>
          </div>
          {voices.map((v, vi) => {
            const rows = results.results.filter((r) => r.voice === v.key);
            const w = avgWer(results, v.key);
            const deltas = rows.map(flagDelta).filter(Boolean);
            return (
              <motion.div
                key={v.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: vi * 0.08 }}
                className="grid grid-cols-[15rem_repeat(3,minmax(0,1fr))_15rem] items-start border-b border-line/70 px-5 py-3.5"
              >
                <div className="pr-3">
                  <div className="font-display text-[1.05rem] font-semibold">{v.label}</div>
                  <div className={`mt-1 text-[0.82rem] ${deltas.length ? "text-severe" : "text-ok"}`}>
                    {deltas.length ? `Flags differ: ${deltas.join("; ")}` : "✓ same flags as ground truth"}
                  </div>
                </div>
                {AUDIT_SENTENCES.map((s) => {
                  const r = rows.find((x) => x.sentence === s.id);
                  return (
                    <div key={s.id} className="flex gap-3 pr-4 text-[0.98rem]">
                      {r ? (
                        <>
                          <Play src={r.audio} />
                          <div>
                            <Diff ops={r.ops} />
                            <span className={`ml-1 font-mono text-[0.75rem] ${r.wer > 0 ? "text-prohibited" : "text-muted"}`}>{Math.round(r.wer * 100)}%</span>
                          </div>
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </div>
                  );
                })}
                <div>
                  <div className="flex items-center gap-3">
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-line">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${(w / maxWer) * 100}%` }}
                        transition={{ duration: 0.9, delay: 0.2 + vi * 0.08 }}
                        className={`h-full rounded-full ${w > 0.1 ? "bg-severe" : w > 0 ? "bg-prohibited" : "bg-ok"}`}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[1rem] tabular">{(w * 100).toFixed(0)}%</span>
                  </div>
                </div>
              </motion.div>
            );
          })}
          <AuditSummary results={results} voices={voices} />
          <div className="px-5 py-3 text-[0.8rem] text-muted">
            Transcribed by local Whisper ({results.model}) ahead of time · <span className="text-severe/80 line-through">said</span>{" "}
            <span className="rounded bg-prohibited/20 px-1 text-prohibited">heard</span> · “Flags differ” = the rule layer would flag the transcript differently from what was actually said.
          </div>
        </div>
      )}
    </div>
  );
}

function avgWer(r: Results, voice: string) {
  const rows = r.results.filter((x) => x.voice === voice);
  return rows.length ? rows.reduce((n, x) => n + x.wer, 0) / rows.length : 0;
}

/** States what this run actually found (no disparity is claimed that the data does not show). */
function AuditSummary({ results, voices }: { results: Results; voices: { key: string; label: string }[] }) {
  const w = voices.map((v) => ({ label: v.label, wer: avgWer(results, v.key) }));
  const max = w.reduce((a, b) => (b.wer > a.wer ? b : a), w[0]);
  const min = w.reduce((a, b) => (b.wer < a.wer ? b : a), w[0]);
  const flagDiffs = results.results.filter((r) => flagDelta(r)).length;
  const text =
    max.wer === 0
      ? `On these clean synthetic clips, Whisper made no errors for any accent and every flag matched. That is the point of the audit: measure it, per group, before trusting it — real recordings with background noise and natural speech are harder, and they must be audited the same way before deployment.`
      : `Highest word error rate: ${max.label} (${(max.wer * 100).toFixed(0)}%), lowest: ${min.label} (${(min.wer * 100).toFixed(0)}%). ${flagDiffs ? `${flagDiffs} transcript(s) would be flagged differently than what was said.` : "No transcript would be flagged differently."}`;
  return (
    <div className={`mx-5 my-3 rounded-xl border px-4 py-3 text-[1rem] leading-snug ${max.wer === 0 ? "border-ok/30 bg-ok/8 text-ink" : "border-prohibited/40 bg-prohibited/10 text-ink"}`}>
      {text}
    </div>
  );
}
