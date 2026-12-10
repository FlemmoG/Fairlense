/**
 * npm run gen:audio -- [--yes] [--only interview|audit] [--over-budget]
 *
 * All ElevenLabs calls go through this script:
 *  - cached on disk: public/audio/<hash>.mp3, hash = voice + model + text; an existing file is never regenerated
 *  - prints the cost estimate (characters) first; only --yes calls the API
 *  - character budget of 3,000 in total (manifest + new); more needs --over-budget
 *  - API: POST /v1/text-to-speech/{voice} with the xi-api-key header
 */
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { AUDIT_SENTENCES } from "../src/lib/audit.ts";
import { SCRIPT } from "../src/lib/script.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public", "audio");
const MANIFEST = path.join(OUT, "manifest.json");
const BUDGET = 3000;

/** engine "say" = macOS system voice (free, offline, 0 ElevenLabs characters) */
type Voice = { voiceId: string; voiceName: string; engine?: "elevenlabs" | "say" };
const cfg = JSON.parse(fs.readFileSync(process.env.FAIRLENS_VOICES ?? path.join(ROOT, "data", "voices.json"), "utf8")) as {
  model: string;
  interview: { recruiter: Voice; candidate: Voice };
  audit: (Voice & { key: string; label: string })[];
};
const model = process.env.ELEVENLABS_MODEL ?? cfg.model;
const args = process.argv.slice(2);
const yes = args.includes("--yes");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;

export type Clip = { id: string; group: "interview" | "audit"; engine: "elevenlabs" | "say"; voiceId: string; voiceName: string; text: string; file: string; chars: number; duration?: number };
type Manifest = { model: string; clips: Record<string, Clip> };

const manifest: Manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { model, clips: {} };
const hash = (voice: string, text: string) => crypto.createHash("sha256").update(`${voice}\n${model}\n${text}`).digest("hex").slice(0, 16);

const wanted: Clip[] = [];
const add = (id: string, group: Clip["group"], v: Voice, text: string) => {
  if (!v.voiceId) return;
  const engine = v.engine ?? "elevenlabs";
  const file = `${hash(`${engine}:${v.voiceId}`, text)}.mp3`;
  wanted.push({ id, group, engine, voiceId: v.voiceId, voiceName: v.voiceName, text, file, chars: engine === "say" ? 0 : text.length });
};
if (!only || only === "interview") for (const l of SCRIPT) add(l.id, "interview", cfg.interview[l.speaker], l.text);
if (!only || only === "audit") for (const v of cfg.audit) for (const s of AUDIT_SENTENCES) add(`audit-${v.key}-${s.id}`, "audit", v, s.text);

const missingVoices = cfg.audit.filter((v) => !v.voiceId).map((v) => v.label);
const todo = wanted.filter((c) => !fs.existsSync(path.join(OUT, c.file)));
const spent = Object.values(manifest.clips).reduce((n, c) => n + c.chars, 0);
const newChars = todo.reduce((n, c) => n + c.chars, 0);

console.log(`model ${model} · ${wanted.length} clips wanted, ${wanted.length - todo.length} cached (no cost), ${todo.length} to generate`);
for (const c of todo) console.log(`  ${c.id.padEnd(22)} ${c.engine === "say" ? "  free (macOS say)" : `${String(c.chars).padStart(3)} chars`}  ${c.voiceName.padEnd(28)} “${c.text}”`);
if (missingVoices.length && (!only || only === "audit")) console.log(`  (skipped: no voice id yet for ${missingVoices.join(", ")} — see data/voices.json)`);
console.log(`\nCOST ESTIMATE: ${newChars} characters now · ${spent} already spent in this project · ${spent + newChars} / ${BUDGET} budget`);

if (spent + newChars > BUDGET && !args.includes("--over-budget")) {
  console.error(`Over the ${BUDGET}-character budget. Re-run with --over-budget to continue.`);
  process.exit(1);
}
if (!yes) {
  console.log("Dry run. Re-run with --yes to call ElevenLabs.");
  process.exit(0);
}
const key = process.env.ELEVENLABS_API_KEY;
if (!key && todo.some((c) => c.engine === "elevenlabs")) throw new Error("ELEVENLABS_API_KEY is not set (.env.local)");
fs.mkdirSync(OUT, { recursive: true });

const duration = (file: string) => {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number.parseFloat(r.stdout.trim()) || undefined;
};

for (const c of todo) {
  if (c.engine === "say") {
    const aiff = path.join(OUT, `${c.file}.aiff`);
    const say = spawnSync("say", ["-v", c.voiceId, "-o", aiff, c.text]);
    const ff = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-codec:a", "libmp3lame", "-b:a", "128k", path.join(OUT, c.file)]);
    fs.rmSync(aiff, { force: true });
    if (say.status !== 0 || ff.status !== 0) throw new Error(`say/ffmpeg failed for ${c.id}`);
    manifest.clips[c.id] = { ...c, duration: duration(path.join(OUT, c.file)) };
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
    console.log(`✓ ${c.id} (macOS ${c.voiceId}, free) → public/audio/${c.file}`);
    continue;
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(c.voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key!, "content-type": "application/json" },
    body: JSON.stringify({ text: c.text, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  });
  if (!res.ok) {
    console.error(`✗ ${c.id}: ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const file = path.join(OUT, c.file);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  manifest.clips[c.id] = { ...c, duration: duration(file) };
  manifest.model = model;
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  console.log(`✓ ${c.id} (${c.chars} chars) → public/audio/${c.file}`);
}
// cached clips that are wanted but not in the manifest yet (e.g. manifest deleted)
for (const c of wanted) if (!manifest.clips[c.id] && fs.existsSync(path.join(OUT, c.file))) manifest.clips[c.id] = { ...c, duration: duration(path.join(OUT, c.file)) };
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
console.log("done.");
