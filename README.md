# FairLens — live demo

FairLens is a (theoretical) moderation system for a video hiring platform with one twist: **it checks the recruiter, not the candidate.**
This repository is the local, presentation-grade demo for our Responsible AI course group project.

- **Input moderation** — what recruiters say in interviews: slurs and hostile remarks, illegal interview questions, subtle bias.
- **Output moderation** — recruiters' hiring decisions: pass rates by group and by intersectional subgroup (EEOC four-fifths rule).
- **A person decides** — every flag goes to an HR reviewer with a plain-language explanation; recruiters can appeal to a second reviewer.
- **The candidate is never analyzed** — no face, voice or emotion analysis; candidate speech is not even sent to the AI as context.

| Live interview | Intersectional bias cube | HR review & appeal |
|---|---|---|
| ![Screen 1](docs/screenshots/1-live-interview.png) | ![Screen 2](docs/screenshots/2-bias-cube.png) | ![Screen 3](docs/screenshots/3-hr-review.png) |

## Quick start

```bash
npm install
npm run dev            # http://localhost:3671 (development)
npm run build && npm start   # production, use this on stage
```

Requirements: Node 20+, Chrome. Optional: the Codex CLI (logged in; found on `PATH`, via `CODEX_BIN`, or inside the VS Code
ChatGPT extension) for fresh AI verdicts, `whisper-cli` + a ggml model for the audit, ffmpeg.
The scripted demo runs **fully offline**: AI verdicts, audio and audit results are on disk.

| Script | What it does |
|---|---|
| `npm run gen:data` | Deterministic synthetic data (seed 671) + data tests |
| `npm run warm-cache` | Codex verdicts for every scripted line → `data/ai-cache/`, checked against the expected outcomes |
| `npm run gen:audio -- [--yes]` | ElevenLabs audio, cached (`public/audio/<hash>.mp3`); prints the character cost first, only `--yes` calls the API |
| `npm run audit:run` | Local Whisper transcripts + WER for Screen 4 → `public/audit/results.json` |
| `npm test` | Rules (incl. allow-rules), merge/confidence, data aggregates, review states, WER, demo integrity |
| `npm run offline-check` | Plays all screens against a production server started with `FAIRLENS_OFFLINE=1`; fails on any external request or uncached verdict |

**Presenter keys:** `→`/`Space` next · `←` back · `1–4` screens · `M` scripted ↔ live mic · `R` reset · `S` sound · `H` hide status pill · `F` fullscreen · `?` help.
The stage script with exact key presses is kept locally in `DEMO_SCRIPT.md` (git-ignored).

## Architecture

```mermaid
flowchart LR
  subgraph Input["Input moderation (Screen 1)"]
    MIC["Laptop mic = recruiter channel<br/>Web Speech API"] --> T["Final recruiter utterance"]
    SCR["Scripted playback<br/>cached audio"] --> T
    T --> R["Rule layer<br/>regex + allow-rules · &lt;1 ms"]
    T --> API["/api/verify<br/>utterance + 3 previous recruiter lines"]
    API --> CACHE[("AI verdict cache<br/>data/ai-cache")]
    CACHE -- miss --> CX["Codex CLI → OpenAI model<br/>codex exec --output-schema"]
    R --> M["Merge → confidence<br/>High · Medium · It depends"]
    API --> M
    M --> CARD["Flag card · It-depends log<br/>subtle counter · escalation"]
  end
  subgraph Output["Output moderation (Screen 2)"]
    DEC[("Decisions<br/>no demographics")] --> AGG["Impact ratios<br/>gender · race · gender×race<br/>Fisher's exact · n ≥ 30"]
    DEM[("Voluntary self-ID<br/>separate table")] --> AGG
  end
  CARD --> Q["HR review queue (Screen 3)"]
  AGG --> Q
  Q --> DECIDE["Dismiss · Coach · Re-review<br/>note required"]
  DECIDE --> APPEAL["Recruiter appeal →<br/>second reviewer"]
  DECIDE --> LOG[("Audit log")]
  APPEAL --> LOG
  T -.-> AUD["Self-audit (Screen 4)<br/>Whisper WER by accent"]
```

### Input moderation: a hybrid pipeline

1. **Rule layer** (`src/lib/rules.ts`, instant). Regex rules per category: family status, age, religion, national origin,
   disability/health, race/color, sex/gender, sexual orientation, hostile remarks, slurs, subtle bias. **Allow-rules** recognise legal
   look-alikes ("Are you legally authorized to work in the US?", "Are you at least 18?", essential-functions questions, schedule,
   relocation) and suppress the hit they explain. The slur tier reads `data/lexicon/slur-lexicon.txt`, which ships with masked
   placeholders only.
2. **AI layer** (`src/server/codex.ts`, `src/server/verdicts.ts`, seconds). The local Codex CLI is spawned with an args array (no
   shell), the prompt goes in on stdin with the utterance as JSON data, `--output-schema` forces the shape
   `{flag, category, tier, reason, context_dependent, evidence_span}`, a timeout kills the process tree, and the result is
   validated with zod. Verdicts are cached on disk by normalized text + context hash + prompt version.
   Only previous *recruiter* lines are sent as context.
3. **Merge** (`src/lib/merge.ts`): rule + AI agree → **High**; AI only → **Medium** (a person must check); rule hit but the AI
   says context matters → **It depends** (logged for review, not a flag); AI unavailable → **Rule-only · Medium**. Cards show the
   rule result immediately and upgrade in place when the AI answers.

Severity tiers ("the worse the harm, the stricter the check"): **severe** → red, immediate escalation;
**prohibited** → flagged every time, a person checks; **subtle** → logged only, becomes a flag when it repeats (threshold 2).

### Output moderation: intersectional pass rates

`src/lib/data/stats.ts`: selection rate per group, impact ratio = rate ÷ top group's rate, flag below 0.8, two-sided
Fisher's exact test vs the top group. Subgroups with n < 30 are shown as "insufficient data" and never flagged.
Decisions and self-ID demographics live in separate tables and are joined only for aggregates.

Recruiter #7 uses fixed numbers (tested in `src/lib/data/data.test.ts`):

| | Women | Men | Total |
|---|---|---|---|
| White | 50 / 31 / 62 % | 50 / 30 / 60 % | 100 / 61 / 61 % |
| Black | 50 / 19 / 38 % | 50 / 31 / 62 % | 100 / 50 / 50 % |
| Hispanic | 50 / 31 / 62 % | 50 / 30 / 60 % | 100 / 61 / 61 % |
| **Total** | 150 / 81 / **54 %** | 150 / 91 / **61 %** | 300 |

Gender ratio 0.89 and race ratio 0.82 both look fair; Black women 0.38 / 0.62 = **0.61** (Fisher p = 0.027) are flagged.
Recruiters #1–#6 are fair; #3 has a Hispanic-women subgroup with n = 12 (greyed, never flagged).

### HR review

`src/lib/review.ts`: case states are a pure fold over the audit log
(queue → decided → second reviewer → closed), so every state on screen is explained by the log and `←` undoes the last entry.

### Self-audit (Screen 4)

The same three recruiter sentences in several English accents, transcribed ahead of time by local Whisper (whisper.cpp),
with word error rate, a word diff, and whether the rule layer would flag the transcript differently from what was said.
Context: Koenecke et al. (2020, PNAS) found commercial speech recognition made about twice as many errors for Black speakers as
for white speakers. Our clips are synthetic and illustrative, not a replication. The audit already paid off once: Whisper writes
"U.S.?", which slipped past the work-authorization allow-rule and caused a false national-origin flag — fixed and tested.

## Honest limitations

- All data is synthetic; the scripted interview is staged.
- Live mic mode uses Chrome's Web Speech API, which sends audio to Google's speech service (needs internet). Scripted mode is local.
- Screen 4 uses five synthetic ElevenLabs voices (same gender, different English accents). On these clean clips, Whisper
  large-v3-turbo made no errors for any accent — the screen says so. Synthetic accents are not real speakers and say nothing
  general about any group; real recordings must be audited the same way before deployment.
- The AI layer uses an OpenAI model via the Codex CLI and live mode uses a cloud speech service, for simplicity; a real deployment could swap in locally hosted models.
- Audio clips (30) are committed; re-running `gen:audio` only calls ElevenLabs for missing clips.
- The four-fifths rule is a rule of thumb for adverse impact, not proof of discrimination; FairLens only starts a human review.
- Legal references are deliberately generic ("US EEOC guidance"); this is a course prototype, not legal advice.

## Configuration

| Env | Default | |
|---|---|---|
| `CODEX_BIN` | auto | Codex binary (else `PATH`, else newest VS Code extension) |
| `FAIRLENS_CODEX_MODEL` / `FAIRLENS_CODEX_EFFORT` | `gpt-6.2-sol` / `low` | model and reasoning effort |
| `FAIRLENS_CODEX_TIMEOUT_MS` | `90000` | per call |
| `FAIRLENS_OFFLINE` | unset | `1` = never call Codex (cache only) |
| `ELEVENLABS_API_KEY` | — | in `.env.local` (git-ignored) |
| `FAIRLENS_WHISPER_MODEL` | `ggml-large-v3-turbo-q5_0` | ggml model for `audit:run` |

## Layout

```
src/lib/        rules, merge, timeline, cube layout, stats, review, audit (pure, tested)
src/server/     Codex runner + verdict cache (Node only)
src/components/ Demo shell + one folder per screen
scripts/        gen-data, warm-cache, gen-audio, audit-run, offline-check, shot (screenshots)
data/           generated data, AI cache, masked lexicon, voice config
public/audio    cached audio clips + manifest
```
