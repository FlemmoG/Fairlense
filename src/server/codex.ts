/**
 * Codex CLI runner:
 *  - binary: CODEX_BIN → PATH → newest VS Code extension (openai.chatgpt-*)
 *  - spawned with an args array (never a shell), prompt on stdin, final message via -o <file>
 *  - --output-schema forces the JSON shape; the result is still parsed defensively (zod)
 *  - hard timeout kills the process tree; read-only sandbox in an empty scratch folder
 *
 * Env: CODEX_BIN, FAIRLENS_CODEX_MODEL (gpt-6.2-sol), FAIRLENS_CODEX_EFFORT (low),
 *      FAIRLENS_CODEX_TIMEOUT_MS (90000), FAIRLENS_CODEX_CONCURRENCY (2), FAIRLENS_OFFLINE=1 (cache only)
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function which(name: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const candidate = path.join(dir, name);
    if (dir && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function findCodex(): string {
  if (process.env.CODEX_BIN && fs.existsSync(process.env.CODEX_BIN)) return process.env.CODEX_BIN;
  const onPath = which("codex");
  if (onPath) return onPath;
  const ext = path.join(os.homedir(), ".vscode", "extensions");
  if (fs.existsSync(ext)) {
    // newest extension first (names sort by version: openai.chatgpt-26.1204…)
    const dirs = fs.readdirSync(ext).filter((x) => x.startsWith("openai.chatgpt-")).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const d of dirs) {
      const bin = path.join(ext, d, "bin");
      if (!fs.existsSync(bin)) continue;
      for (const platform of fs.readdirSync(bin)) {
        const candidate = path.join(bin, platform, "codex");
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error("Codex CLI not found (set CODEX_BIN).");
}

type RunResult = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

/** Runs a binary without a shell; stdin = input; kills the whole tree on timeout. */
export function run(bin: string, args: string[], opts: { input: string; cwd: string; timeoutMs: number }): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: opts.cwd, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let done = false;
    child.stdout.on("data", (c: Buffer) => (stdout += c));
    child.stderr.on("data", (c: Buffer) => (stderr += c));
    child.on("error", reject);
    const kill = (sig: "TERM" | "KILL") => {
      if (child.pid) spawnSync("pkill", [`-${sig}`, "-P", String(child.pid)]);
      child.kill(sig === "KILL" ? "SIGKILL" : "SIGTERM");
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill("TERM");
      setTimeout(() => !done && kill("KILL"), 3000).unref();
    }, opts.timeoutMs);
    const finish = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    };
    // A grandchild may keep the pipes open after exit: don't wait for it forever.
    child.on("exit", (code) => setTimeout(() => finish(code), 1500).unref());
    child.on("close", (code) => finish(code));
    child.stdin.end(opts.input);
  });
}

/** At most `max` Codex processes at once. */
function limiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T,>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((r) => waiting.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}
const limited = limiter(Number(process.env.FAIRLENS_CODEX_CONCURRENCY ?? 2));

/** First balanced {...} block in a string (the model may wrap JSON in prose or fences). */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    /* fall through */
  }
  const start = t.indexOf("{");
  if (start < 0) throw new Error("no JSON object in Codex output");
  let depth = 0;
  let inStr = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error("unterminated JSON object in Codex output");
}

export type CodexCall = { prompt: string; schema: object; timeoutMs?: number };

/** One non-interactive Codex run that returns the parsed JSON of its final message. */
export async function codexJson({ prompt, schema, timeoutMs }: CodexCall): Promise<{ json: unknown; ms: number; model: string }> {
  // Rehearse the Wi-Fi-off case: no Codex at all, only the on-disk cache answers.
  if (process.env.FAIRLENS_OFFLINE === "1") throw new Error("offline mode (FAIRLENS_OFFLINE=1): Codex disabled");
  return limited(async () => {
    const started = Date.now();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fairlens-codex-"));
    try {
      const schemaFile = path.join(dir, "schema.json");
      const last = path.join(dir, "last-message.json");
      fs.writeFileSync(schemaFile, JSON.stringify(schema));
      const model = process.env.FAIRLENS_CODEX_MODEL ?? "gpt-6.2-sol";
      const effort = process.env.FAIRLENS_CODEX_EFFORT ?? "low";
      const args = [
        "exec",
        "--skip-git-repo-check",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--disable", "apps",
        "--disable", "plugins",
        "-s", "read-only",
        "-C", dir,
        "-m", model,
        "-c", `model_reasoning_effort=${effort}`,
        "-c", "approval_policy=never",
        "--output-schema", schemaFile,
        "-o", last,
        "-", // prompt from stdin: the transcript line travels as data, never as an argument
      ];
      const r = await run(findCodex(), args, { input: prompt, cwd: dir, timeoutMs: timeoutMs ?? Number(process.env.FAIRLENS_CODEX_TIMEOUT_MS ?? 90_000) });
      if (r.timedOut) throw new Error(`codex timed out after ${Date.now() - started} ms`);
      const out = fs.existsSync(last) ? fs.readFileSync(last, "utf8") : "";
      if (r.code !== 0 || !out.trim()) {
        const tail = (r.stderr || r.stdout).trim().split("\n").filter((l) => !/codex_models_manager/.test(l)).slice(-4).join(" | ");
        throw new Error(`codex failed (${r.code}): ${tail.slice(-400)}`);
      }
      return { json: extractJson(out), ms: Date.now() - started, model };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
