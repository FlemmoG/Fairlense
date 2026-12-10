import fs from "node:fs";
import path from "node:path";

import { Demo } from "@/components/Demo";
import { parseLexicon } from "@/lib/rules";

/** The slur lexicon ships with masked placeholders only; it is read from disk at request time. */
export default function Page() {
  const lexicon = parseLexicon(fs.readFileSync(path.join(process.cwd(), "data", "lexicon", "slur-lexicon.txt"), "utf8"));
  return <Demo lexicon={lexicon} />;
}
