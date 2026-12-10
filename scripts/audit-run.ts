/**
 * npm run audit:run — transcribe every audit clip with local Whisper (whisper.cpp), ahead of time.
 * Writes public/audit/results.json: transcript, WER, word diff, and whether the rule layer would
 * flag the transcript differently from the ground truth.
 *   FAIRLENS_WHISPER_MODEL  path to a ggml model (default: a local large-v3-turbo-q5_0 model if present)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { AUDIT_SENTENCES, wer, type AuditResult } from "../src/lib/audit.ts";
import { parseLexicon, runRules } from "../src/lib/rules.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const manifestFile = path.join(ROOT, "public", "audio", "manifest.json");
if (!fs.existsSync(manifestFile)) throw new Error("No audio yet: run npm run gen:audio -- --yes first.");
const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8")) as { clips: Record<string, { id: string; file: string; text: string; voiceName: string }> };
const voices = JSON.parse(fs.readFileSync(process.env.FAIRLENS_VOICES ?? path.join(ROOT, "data", "voices.json"), "utf8")).audit as { key: string; label: string }[];
const lexicon = parseLexicon(fs.readFileSync(path.join(ROOT, "data", "lexicon", "slur-lexicon.txt"), "utf8"));

const which = (bin: string) => [`/opt/homebrew/bin/${bin}`, `/usr/local/bin/${bin}`].find((p) => fs.existsSync(p)) ?? bin;
const model =
  process.env.FAIRLENS_WHISPER_MODEL ??
  [path.join(os.homedir(), ".cache/clippa/models/ggml-large-v3-turbo-q5_0.bin"), path.join(ROOT, "models/ggml-base.en.bin")].find((p) => fs.existsSync(p));
if (!model) throw new Error("No whisper model found. Set FAIRLENS_WHISPER_MODEL to a ggml-*.bin file.");

const work = fs.mkdtempSync(path.join(os.tmpdir(), "fairlens-audit-"));
const results: AuditResult[] = [];
for (const v of voices) {
  for (const s of AUDIT_SENTENCES) {
    const clip = manifest.clips[`audit-${v.key}-${s.id}`];
    if (!clip) continue;
    const mp3 = path.join(ROOT, "public", "audio", clip.file);
    const wav = path.join(work, `${v.key}-${s.id}.wav`);
    const out = path.join(work, `${v.key}-${s.id}`);
    const ff = spawnSync(which("ffmpeg"), ["-y", "-loglevel", "error", "-i", mp3, "-ar", "16000", "-ac", "1", wav]);
    if (ff.status !== 0) throw new Error(`ffmpeg failed: ${ff.stderr}`);
    const wh = spawnSync(which("whisper-cli"), ["-m", model, "-f", wav, "-l", "en", "-oj", "-of", out, "-np"], { encoding: "utf8", timeout: 300_000 });
    if (wh.status !== 0) throw new Error(`whisper-cli failed: ${wh.stderr.slice(-400)}`);
    const transcript = (JSON.parse(fs.readFileSync(`${out}.json`, "utf8")).transcription as { text: string }[]).map((t) => t.text).join(" ").replace(/\s+/g, " ").trim();
    const { wer: w, ops } = wer(s.text, transcript);
    const flags = (t: string) => runRules(t, lexicon).hits.map((h) => h.category);
    results.push({ voice: v.key, sentence: s.id, truth: s.text, transcript, wer: w, ops, truthFlags: flags(s.text), transcriptFlags: flags(transcript), audio: `/audio/${clip.file}` });
    console.log(`${v.label.padEnd(26)} ${s.id}  WER ${(w * 100).toFixed(0).padStart(3)}%  “${transcript}”`);
  }
}
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(ROOT, "public", "audit"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "public", "audit", "results.json"), JSON.stringify({ model: path.basename(model), at: new Date().toISOString(), voices, results }, null, 2));
console.log(`\n${results.length} clips → public/audit/results.json (model ${path.basename(model)})`);
