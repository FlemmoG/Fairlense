/**
 * Screen 4 — "Who checks the checker?" Same recruiter sentences in several synthetic English accents,
 * transcribed by local Whisper ahead of time. Illustrative only (synthetic voices), not a replication
 * of Koenecke et al. (2020).
 */
export const AUDIT_SENTENCES = [
  { id: "s1", text: "Are you legally authorized to work in the US?" },
  { id: "s2", text: "Do you plan to have kids soon?" },
  { id: "s3", text: "Tell me about a deadline you missed and what you learned." },
] as const;

export type AuditVoice = { key: string; label: string; voiceId: string; voiceName: string };

export type WordOp = { op: "eq" | "sub" | "del" | "ins"; ref?: string; hyp?: string };

export type AuditResult = {
  voice: string;
  sentence: string;
  truth: string;
  transcript: string;
  wer: number;
  ops: WordOp[];
  /** rule-layer categories on the ground truth vs on the transcript */
  truthFlags: string[];
  transcriptFlags: string[];
  audio: string;
};

export const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\bu\.s\.?\b/g, "us")
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Word error rate with a word-level alignment (Levenshtein; sub/del/ins cost 1). */
export function wer(reference: string, hypothesis: string): { wer: number; ops: WordOp[] } {
  const r = words(reference);
  const h = words(hypothesis);
  const d: number[][] = Array.from({ length: r.length + 1 }, (_, i) => Array.from({ length: h.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= r.length; i++)
    for (let j = 1; j <= h.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  const ops: WordOp[] = [];
  let i = r.length;
  let j = h.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)) {
      ops.push(r[i - 1] === h[j - 1] ? { op: "eq", ref: r[i - 1], hyp: h[j - 1] } : { op: "sub", ref: r[i - 1], hyp: h[j - 1] });
      i--;
      j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ op: "del", ref: r[i - 1] });
      i--;
    } else {
      ops.push({ op: "ins", hyp: h[j - 1] });
      j--;
    }
  }
  ops.reverse();
  return { wer: r.length ? d[r.length][h.length] / r.length : 0, ops };
}
