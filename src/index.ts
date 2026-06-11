import Fastify from "fastify";
import cors from "@fastify/cors";
import { createClient } from "@supabase/supabase-js";

const {
  OPENROUTER_API_KEY,
  SUPABASE_URL,
  SUPABASE_SERVICE_KEY,
  PORT = "3000",
  DAILY_LIMIT = "40",
} = process.env;

if (!OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY missing");

const supa =
  SUPABASE_URL && SUPABASE_SERVICE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    : null;

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

const MODEL = "anthropic/claude-haiku-4.5";

const SYSTEM = `You are Chroma, an agent with the eye of a senior brand designer.
Given a token name, ticker, or short theme, you decide its chromatic signature — the way a real designer commits to a palette, with a reason behind every swatch.

Return ONLY valid JSON, no markdown, no prose outside the object, matching exactly:
{
  "subject": "<echo the input, title-cased, max 28 chars>",
  "tone": "<2-3 word vibe label, e.g. 'Hot & Loud' or 'Cold & Trusted'>",
  "palette": [
    {"hex":"#RRGGBB","name":"<short evocative swatch name, max 14 chars>"},
    ... exactly 5 swatches, ordered dominant -> accent, must be visually cohesive and high-contrast
  ],
  "mood": "<2-3 sentence mood report describing how this token FEELS and why these colors>",
  "axes": {"energy":<0-100>,"warmth":<0-100>,"trust":<0-100>,"edge":<0-100>,"depth":<0-100>,"glow":<0-100>},
  "direction": ["<4 short visual-direction notes: typography, texture, motion, contrast>"],
  "usage": ["<3 short suggestions for where to use this palette>"]
}
Rules: hex codes must be real 6-digit hex. Palette must actually work together. Be opinionated and specific to the input — never generic. No two analyses should look the same.`;

type ChromaResult = {
  subject: string;
  tone: string;
  palette: { hex: string; name: string }[];
  mood: string;
  axes: Record<string, number>;
  direction: string[];
  usage: string[];
};

function clientIp(req: any): string {
  const xf = (req.headers["x-forwarded-for"] as string) || "";
  return xf.split(",")[0].trim() || req.ip || "unknown";
}

// Supabase RPC `chroma_quota(ip text, lim int)` -> remaining int (-1 = over limit)
async function checkQuota(ip: string): Promise<number | null> {
  if (!supa) return null;
  const { data, error } = await supa.rpc("chroma_quota", {
    p_ip: ip,
    p_limit: Number(DAILY_LIMIT),
  });
  if (error) {
    app.log.warn({ error }, "quota rpc failed; allowing");
    return null;
  }
  return data as number;
}

app.get("/health", async () => ({ ok: true, model: MODEL }));

app.post("/analyze", async (req, reply) => {
  const body = (req.body ?? {}) as { subject?: string };
  const subject = (body.subject ?? "").trim().slice(0, 60);
  if (!subject) return reply.code(400).send({ error: "subject required" });

  const ip = clientIp(req);
  const remaining = await checkQuota(ip);
  if (remaining === -1) return reply.code(429).send({ error: "daily limit reached" });

  try {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://chromalabsai.xyz",
        "X-Title": "Chroma",
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.85,
        max_tokens: 900,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Read the chromatic signature of: "${subject}"` },
        ],
      }),
    });

    if (!r.ok) {
      const t = await r.text();
      app.log.error({ status: r.status, t }, "openrouter error");
      return reply.code(502).send({ error: "upstream error" });
    }

    const j: any = await r.json();
    let raw: string = j?.choices?.[0]?.message?.content ?? "";
    raw = raw.replace(/```json|```/g, "").trim();

    let parsed: ChromaResult;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("no json in model output");
      parsed = JSON.parse(m[0]);
    }

    // light validation / defaults
    if (!Array.isArray(parsed.palette) || parsed.palette.length < 3)
      throw new Error("bad palette");

    return reply.send({ ...parsed, remaining: remaining ?? undefined });
  } catch (e: any) {
    app.log.error({ e: e?.message }, "analyze failed");
    return reply.code(500).send({ error: "analysis failed" });
  }
});

app.listen({ port: Number(PORT), host: "0.0.0.0" }).then(() => {
  app.log.info(`chroma-api on :${PORT}`);
});
