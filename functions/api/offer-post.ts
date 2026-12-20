/**
 * POST /api/offer-post  (Cloudflare Pages Function)
 *
 * Called by the «Κιτ προώθησης» action in Sanity Studio. Writes a short Greek
 * Facebook post for a published offer with DeepSeek and returns it; nothing is
 * posted anywhere, the editor copies the text.
 *
 * Like /api/offer-description, the DeepSeek key stays on the server: the Studio
 * action first writes a random nonce to the private document
 * promoRequest.<offer id> (only a signed-in editor can), and this function
 * answers only if that nonce matches and is fresh. That document is not a post
 * or an offer, so writing it starts no site rebuild.
 *
 * Env (Pages secrets): DEEPSEEK_API_KEY, SANITY_TOKEN, optional DEEPSEEK_MODEL.
 */
import { deepseekJson } from "../../server/deepseek";
import { json, streamJson } from "../../server/http";
import { sanityQuery } from "../../server/sanity";
import { shopDefaults } from "../../src/data/site";

type Env = { DEEPSEEK_API_KEY?: string; SANITY_TOKEN?: string; DEEPSEEK_MODEL?: string };
type PagesContext = { request: Request; env: Env };

type Offer = {
  title?: string;
  slug?: string;
  description?: string;
  price?: number;
  oldPrice?: number;
  validUntil?: string;
  note?: string;
};

const NONCE_MAX_AGE_MS = 2 * 60 * 1000;
const SITE = "https://siscomputer.gr";

const euro = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });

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
  if (!/^[\w-]{1,128}$/.test(id) || nonce.length < 16) return json({ error: "Άκυρο αίτημα." }, 400);

  let found: { request?: { nonce?: string; at?: string }; offer?: Offer | null; phone?: string | null } | null;
  try {
    found = await sanityQuery(
      env.SANITY_TOKEN,
      `{
        "request": *[_id == $requestId][0]{ nonce, at },
        "offer": *[_type == "offer" && _id == $id][0]{
          title, "slug": slug.current, description, price, oldPrice, validUntil, note
        },
        "phone": *[_id == "shopSettings"][0].phone
      }`,
      { id, requestId: `promoRequest.${id}` },
    );
  } catch (error) {
    return json({ error: `Δεν διαβάστηκε η προσφορά από τη Sanity (${(error as Error).message}).` }, 502);
  }
  const requestedAt = found?.request?.at ? Date.parse(found.request.at) : NaN;
  if (found?.request?.nonce !== nonce || !(Date.now() - requestedAt < NONCE_MAX_AGE_MS)) {
    return json({ error: "Το αίτημα δεν επιβεβαιώθηκε. Δοκιμάστε ξανά." }, 403);
  }

  const offer = found.offer;
  if (!offer?.title || !offer.slug || typeof offer.price !== "number") {
    return json({ error: "Δημοσιεύστε πρώτα την προσφορά (με τίτλο, διεύθυνση και τιμή)." }, 400);
  }

  const phone = found.phone || shopDefaults.phone;
  const link = `${SITE}/prosfores/${offer.slug}/?utm_source=facebook-post`;

  return streamJson(async () => {
    const written = await deepseekJson(env, systemPrompt, facts(offer), 2000, 60_000, "disabled");
    const text = typeof written.text === "string" ? written.text.trim() : "";
    const hashtags = Array.isArray(written.hashtags)
      ? written.hashtags
          .filter((tag): tag is string => typeof tag === "string")
          .map((tag) => `#${tag.replace(/^#/, "").replace(/\s+/g, "")}`)
          .filter((tag) => tag.length > 1)
          .slice(0, 3)
      : [];
    if (!text) return { error: "Το DeepSeek δεν έγραψε κείμενο. Δοκιμάστε ξανά." };
    // Phone and link are added here, not by the model, so they are always right.
    const post = [text, `Κράτηση στο ${phone} ή στο κατάστημα, Πλατεία Ελευθερίας 23.`, link, hashtags.join(" ")]
      .filter(Boolean)
      .join("\n\n");
    return { post, link };
  }, "Το DeepSeek δεν απάντησε σωστά: ");
}

const systemPrompt = `Γράφεις σύντομα posts για τη σελίδα Facebook του SIScomputer, ενός μικρού καταστήματος υπολογιστών και κινητών στην Πλατεία Ελευθερίας στο Σιδηρόκαστρο. Οι αναγνώστες είναι κάτοικοι της περιοχής.

Κανόνες:
- Φυσικά, απλά ελληνικά, φιλικός αλλά σοβαρός τόνος. Όχι υπερβολές («απίστευτο», «μοναδική ευκαιρία», «τρέξτε»), όχι κεφαλαία για έμφαση.
- 2–4 σύντομες γραμμές: τι είναι και σε ποιον χρησιμεύει, η τιμή, το κέρδος αν υπάρχει, ως πότε ισχύει αν υπάρχει.
- Τιμές, κέρδος, ποσοστό και ημερομηνία ΜΟΝΟ όπως δίνονται. Μην προσθέτεις χαρακτηριστικά, εγγύηση, απόθεμα ή αποστολή που δεν αναφέρονται.
- Το πολύ 2 emoji, μόνο αν ταιριάζουν.
- Μη γράψεις τηλέφωνο, διεύθυνση, σύνδεσμο ή hashtags μέσα στο κείμενο: προστίθενται χωριστά.

Απάντησε μόνο με JSON:
{ "text": "το κείμενο του post", "hashtags": ["έως 3 hashtags χωρίς #, π.χ. Σιδηρόκαστρο"] }`;

function facts(offer: Offer): string {
  const lines = [`Προϊόν: ${offer.title}`];
  if (offer.description) lines.push(`Περιγραφή: ${offer.description}`);
  lines.push(`Τιμή προσφοράς: ${euro.format(offer.price!)}`);
  if (typeof offer.oldPrice === "number" && offer.oldPrice > offer.price!) {
    const savings = offer.oldPrice - offer.price!;
    lines.push(`Αρχική τιμή: ${euro.format(offer.oldPrice)}`);
    lines.push(`Κέρδος: ${euro.format(savings)} (−${Math.round((savings / offer.oldPrice) * 100)}%)`);
  }
  if (offer.validUntil) {
    const date = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${offer.validUntil}T00:00:00Z`),
    );
    lines.push(`Ισχύει έως: ${date}`);
  }
  if (offer.note) lines.push(`Σημείωση: ${offer.note}`);
  return lines.join("\n");
}
