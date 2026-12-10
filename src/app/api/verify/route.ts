/** AI layer endpoint: { text, context[] } → { verdict, cached, ms } (or 503 → card shows "AI unavailable"). */
import { z } from "zod";

import { verify } from "@/server/verdicts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  text: z.string().trim().min(1).max(500),
  context: z.array(z.string().max(500)).max(3).default([]),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  try {
    const r = await verify(parsed.data.text, parsed.data.context);
    return Response.json(r);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[verify]", msg);
    return Response.json({ error: msg.slice(0, 300) }, { status: 503 });
  }
}
