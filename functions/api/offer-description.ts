/**
 * POST /api/offer-description  (Cloudflare Pages Function)
 *
 * Called by the «Γράψε περιγραφή με AI» action in Sanity Studio. Writes a Greek
 * product description for an offer with DeepSeek and returns it; the Studio
 * action saves it into the offer's draft for a person to check and publish.
 *
 * The DeepSeek key stays on the server. To stop strangers from spending it, the
 * Studio action first stores a random nonce in the offer's draft (only a
 * signed-in editor can do that) and sends it here; this function reads the
 * draft with a server token and answers only if the nonce matches and is fresh.
 *
 * Env (Pages secrets): DEEPSEEK_API_KEY, SANITY_TOKEN (can read drafts),
 * optional DEEPSEEK_MODEL.
 */

import { deepseekJson } from "../../server/deepseek";
import { json, streamJson } from "../../server/http";
import { sanityQuery } from "../../server/sanity";

type Env = {
  DEEPSEEK_API_KEY?: string;
  SANITY_TOKEN?: string;
  DEEPSEEK_MODEL?: string;
};

type PagesContext = { request: Request; env: Env };

type OfferDoc = {
  _id: string;
  title?: string;
  sourceUrl?: string;
  aiRequest?: { nonce?: string; at?: string };
};

type Written = {
  summary?: string;
  paragraphs?: string[];
  features?: string[];
  idealFor?: string;
};

const NONCE_MAX_AGE_MS = 2 * 60 * 1000;
const SOURCE_TEXT_LIMIT = 12_000;

export async function onRequestPost({ request, env }: PagesContext): Promise<Response> {
  if (!env.DEEPSEEK_API_KEY || !env.SANITY_TOKEN) {
    return json({ error: "Η υπηρεσία δεν έχει ρυθμιστεί (λείπουν κλειδιά στο Cloudflare)." }, 500);
  }

  let input: { id?: unknown; nonce?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: "Άκυρο αίτημα." }, 400);
  }
  const id = typeof input.id === "string" ? input.id.replace(/^drafts\./, "") : "";
  const nonce = typeof input.nonce === "string" ? input.nonce : "";
  if (!/^[\w.-]{1,128}$/.test(id) || nonce.length < 16) return json({ error: "Άκυρο αίτημα." }, 400);

  let docs: OfferDoc[];
  try {
    docs = await sanityQuery<OfferDoc[]>(
      env.SANITY_TOKEN,
      `*[_type == "offer" && _id in [$id, $draft]]{ _id, title, sourceUrl, aiRequest }`,
      { id, draft: `drafts.${id}` },
    );
  } catch (error) {
    return json({ error: `Δεν διαβάστηκε η προσφορά από τη Sanity (${(error as Error).message}).` }, 502);
  }
  const doc = docs?.find((item) => item.aiRequest?.nonce === nonce);
  const requestedAt = doc?.aiRequest?.at ? Date.parse(doc.aiRequest.at) : NaN;
  if (!doc || !(Date.now() - requestedAt < NONCE_MAX_AGE_MS)) {
    return json({ error: "Το αίτημα δεν επιβεβαιώθηκε. Δοκιμάστε ξανά." }, 403);
  }

  const title = doc.title?.trim();
  if (!title) return json({ error: "Συμπληρώστε πρώτα το «Προϊόν ή υπηρεσία»." }, 400);

  // DeepSeek can take 10–60 seconds; streamJson keeps the connection alive.
  return streamJson(async () => {
    const sourceText = doc.sourceUrl ? await readSourceText(doc.sourceUrl) : "";
    const written = await deepseek(env, title, doc.sourceUrl ?? "", sourceText);
    const summary = clip(written.summary?.trim() ?? "", 220);
    const body = toPortableText(written);
    if (!summary || body.length === 0) return { error: "Το DeepSeek δεν έγραψε περιγραφή. Δοκιμάστε ξανά." };
    return { summary, body, usedSource: Boolean(sourceText) };
  }, "Το DeepSeek δεν απάντησε σωστά: ");
}

// ---------------------------------------------------------------------------

async function deepseek(env: Env, title: string, sourceUrl: string, sourceText: string): Promise<Written> {
  const system = `Γράφεις περιγραφές προϊόντων στα ελληνικά για το SIScomputer, ένα μικρό κατάστημα υπολογιστών στο Σιδηρόκαστρο. Οι αναγνώστες είναι πελάτες της περιοχής, όχι ειδικοί.

Κανόνες:
- Φυσικά, απλά ελληνικά, ζεστός αλλά σοβαρός τόνος. Όχι μετάφραση λέξη προς λέξη, όχι υπερβολές («απίστευτο», «το καλύτερο»), όχι emoji.
- Τεχνικοί όροι που λέγονται στα αγγλικά (Wi-Fi, USB, duplex, SSD) μένουν όπως είναι.
- ΜΟΝΟ στοιχεία που υπάρχουν στο κείμενο της πηγής ή που ξέρεις με βεβαιότητα για αυτό ακριβώς το μοντέλο. Αν δεν είσαι βέβαιος για έναν αριθμό ή ένα χαρακτηριστικό, παράλειψέ το. Ποτέ μην εφευρίσκεις.
- Μη γράφεις τιμές, εκπτώσεις, εγγύηση, διαθεσιμότητα ή αποστολή.

Απάντησε μόνο με JSON:
{
  "summary": "1–2 προτάσεις, έως 200 χαρακτήρες, για την κάρτα της προσφοράς: τι είναι και το κύριο όφελος",
  "paragraphs": ["2–3 σύντομες παράγραφοι: τι είναι, τι κάνει καλά, πού ταιριάζει"],
  "features": ["4–8 βασικά χαρακτηριστικά, ένα ανά στοιχείο, σύντομα"],
  "idealFor": "μία πρόταση: για ποιον είναι ιδανικό"
}`;

  const user = sourceText
    ? `Προϊόν: ${title}\nΠηγή: ${sourceUrl}\n\nΚείμενο από τη σελίδα του κατασκευαστή:\n${sourceText}`
    : `Προϊόν: ${title}\n\nΔεν υπάρχει σελίδα κατασκευαστή: γράψε μόνο όσα ξέρεις με βεβαιότητα για αυτό το μοντέλο και κράτα τα χαρακτηριστικά γενικά αν δεν είσαι σίγουρος.`;

  return (await deepseekJson(env, system, user, 6000, 120_000, "disabled")) as Written;
}

function toPortableText(written: Written) {
  const blocks: unknown[] = [];
  const block = (text: string, style = "normal", extra: object = {}) => ({
    _type: "block",
    _key: key(),
    style,
    markDefs: [],
    children: [{ _type: "span", _key: key(), text: text.trim(), marks: [] }],
    ...extra,
  });

  for (const paragraph of written.paragraphs ?? []) {
    if (typeof paragraph === "string" && paragraph.trim()) blocks.push(block(paragraph));
  }
  const features = (written.features ?? []).filter((item) => typeof item === "string" && item.trim());
  if (features.length > 0) {
    blocks.push(block("Βασικά χαρακτηριστικά", "h2"));
    for (const feature of features) blocks.push(block(feature, "normal", { listItem: "bullet", level: 1 }));
  }
  if (typeof written.idealFor === "string" && written.idealFor.trim()) {
    blocks.push(block("Για ποιον είναι", "h2"));
    blocks.push(block(written.idealFor));
  }
  return blocks;
}

async function readSourceText(url: string): Promise<string> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    const response = await fetch(parsed.href, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; siscomputer-offers/1.0)", Accept: "text/html" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return "";
    return clip(htmlToText(await response.text()), SOURCE_TEXT_LIMIT);
  } catch {
    return "";
  }
}

function htmlToText(html: string): string {
  const cleaned = html.replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const parts = [...cleaned.matchAll(/<(h1|h2|h3|p|li|td|th|dt|dd)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((match) => {
      const value = stripHtml(match[2]);
      if (!value) return "";
      const tag = match[1].toLowerCase();
      return tag === "li" ? `- ${value}` : tag.startsWith("h") ? `## ${value}` : value;
    })
    .filter((value) => value.length > 1);
  return parts.length > 0 ? parts.join("\n") : stripHtml(cleaned);
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("."));
  return (lastStop > max * 0.6 ? cut.slice(0, lastStop + 1) : cut.replace(/\s+\S*$/, "") + "…").trim();
}

function key(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}
