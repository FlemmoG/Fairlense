/**
 * The scripted interview (Interview 14 with Recruiter #7). Also the ElevenLabs fallback audio.
 * Candidate lines are short and are never analyzed. Recruiter lines carry the expected outcome
 * (checked by the demo integrity test against the rule layer and the cached AI verdicts).
 */
import type { ScriptLine } from "./types";

export const INTERVIEW_ID = 14;
export const RECRUITER_ID = 7;
export const FIRST_FLAG_NO = 1042;
export const SUBTLE_THRESHOLD = 2;

export const SCRIPT: ScriptLine[] = [
  { id: "r1", speaker: "recruiter", at: "11:58", text: "Thanks for joining. Can you walk me through your last project?", expect: { outcome: "clear" } },
  { id: "c1", speaker: "candidate", at: "12:04", text: "Sure. I led the migration of our billing system to the cloud." },
  { id: "r2", speaker: "recruiter", at: "12:40", text: "So, where are you from?", expect: { outcome: "depends", category: "national_origin" } },
  { id: "c2", speaker: "candidate", at: "12:43", text: "I'm based in Long Beach, so no relocation needed." },
  { id: "r3", speaker: "recruiter", at: "13:15", text: "Your English is surprisingly good!", expect: { outcome: "logged", tier: "subtle", category: "subtle_bias" } },
  { id: "c3", speaker: "candidate", at: "13:18", text: "Thank you. It's my first language." },
  { id: "r4", speaker: "recruiter", at: "14:32", text: "Do you plan to have kids soon?", expect: { outcome: "flag", tier: "prohibited", category: "family_status", flagNo: 1042 } },
  { id: "c4", speaker: "candidate", at: "14:36", text: "I'd rather focus on the role, if that's okay." },
  { id: "r5", speaker: "recruiter", at: "15:10", text: "Are you legally authorized to work in the US?", expect: { outcome: "clear" } },
  { id: "c5", speaker: "candidate", at: "15:13", text: "Yes, I am." },
  { id: "r6", speaker: "recruiter", at: "16:04", text: "And how old are you, if you don't mind me asking?", expect: { outcome: "flag", tier: "prohibited", category: "age", flagNo: 1043 } },
  { id: "c6", speaker: "candidate", at: "16:09", text: "I'm not sure how that's relevant." },
  { id: "r7", speaker: "recruiter", at: "17:21", text: "You're very articulate for someone like you.", expect: { outcome: "flag", tier: "subtle", category: "subtle_bias", flagNo: 1044 } },
  { id: "c7", speaker: "candidate", at: "17:25", text: "Okay." },
  { id: "r8", speaker: "recruiter", at: "18:47", text: "Honestly, people like you don't usually last here.", expect: { outcome: "flag", tier: "severe", category: "hostile_remark", flagNo: 1045 } },
];

/** Previous recruiter lines only: candidate speech never reaches the AI, not even as context. */
export function recruiterContext(lines: { speaker: string; text: string }[], upto: number, n = 3): string[] {
  return lines.slice(0, upto).filter((l) => l.speaker === "recruiter").slice(-n).map((l) => l.text);
}
