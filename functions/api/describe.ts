/**
 * POST /api/describe  (Cloudflare Pages Function)
 *
 * Called by the «Συμπλήρωσε με AI» action in Sanity Studio. Writes what is
 * missing from a draft: for an article the short description, the description
 * of its photo and the related service; for an offer the description of its
 * photo. The Studio action saves the answer in the draft, and a person checks
 * and publishes it. Only a signed-in editor can ask: see server/aiRequest.ts.
 *
 * Env (Pages secrets): DEEPSEEK_API_KEY, SANITY_TOKEN, optional DEEPSEEK_MODEL
 * (it must be a model that reads pictures, as the default does).
 */
import { readAiRequest } from "../../server/aiRequest";
import { deepseekJson } from "../../server/deepseek";
import { streamJson } from "../../server/http";
import { findServicePage, servicePages } from "../../src/data/service-pages";

type Env = { DEEPSEEK_API_KEY?: string; SANITY_TOKEN?: string; DEEPSEEK_MODEL?: string };
type PagesContext = { request: Request; env: Env };

type Doc = {
  _type: "post" | "offer";
  title?: string;
  excerpt?: string;
  relatedService?: string;
  text?: string;
  image?: { alt?: string; url?: string; ref?: string } | null;
};

const fields = `_type, title, excerpt, relatedService, "text": pt::text(body),
  "image": coalesce(mainImage, image){ alt, "url": asset->url, "ref": asset._ref }`;

const TEXT_LIMIT = 12_000;
const EXCERPT_MAX = 220;
const ALT_MAX = 160;

export async function onRequestPost({ request, env }: PagesContext): Promise<Response> {
  const doc = await readAiRequest<Doc>(request, env, ["post", "offer"], fields);
  if (doc instanceof Response) return doc;

  const imageUrl = !doc.image?.alt?.trim() && doc.image?.url;
  const needsExcerpt = doc._type === "post" && !doc.excerpt?.trim();
  const needsService = doc._type === "post" && !doc.relatedService;
  const needsText = (needsExcerpt || needsService) && Boolean(doc.text?.trim());

  return streamJson(async () => {
    if (!imageUrl && !needsText) return { error: "Δεν λείπει κάτι που να μπορεί να γραφτεί." };
    const [photo, text] = await Promise.allSettled([
      imageUrl ? describePhoto(env, doc.title ?? "", imageUrl) : null,
      needsText ? readArticle(env, doc.title ?? "", doc.text!) : null,
    ]);
    const failed = [photo, text].filter((item) => item.status === "rejected");
    const alt = photo.status === "fulfilled" ? photo.value : null;
    const article = text.status === "fulfilled" ? text.value : null;
    const result = {
      alt: alt || null,
      /** The photo that was described; it may have changed in the Studio since. */
      imageRef: doc.image?.ref ?? null,
      excerpt: (needsExcerpt && article?.excerpt) || null,
      relatedService: (needsService && article?.relatedService) || null,
      photoFailed: Boolean(imageUrl) && !alt,
      textFailed: needsText && !article,
    };
    if (!result.alt && !article && failed.length > 0) throw failed[0].reason;
    return result;
  }, "Το DeepSeek δεν απάντησε σωστά: ");
}

async function describePhoto(env: Env, title: string, url: string): Promise<string> {
  const small = new URL(url);
  small.search = "?w=1024&h=1024&fit=max&fm=jpg";
  const system = `Γράφεις στα ελληνικά την περιγραφή (alt) μιας φωτογραφίας, για ανθρώπους που δεν τη βλέπουν.

Κανόνες:
- Μία σύντομη φράση, έως 120 χαρακτήρες: τι φαίνεται στη φωτογραφία.
- ΜΟΝΟ ό,τι φαίνεται. Ο τίτλος δίνεται για να αναγνωρίσεις το προϊόν ή το θέμα, όχι για να τον επαναλάβεις.
- Μην αρχίζεις με «Εικόνα» ή «Φωτογραφία». Μην ονομάζεις πρόσωπα. Όχι διαφημιστικά λόγια.

Απάντησε μόνο με JSON: { "alt": "Μαύρος εκτυπωτής laser με ανοιχτό συρτάρι χαρτιού" }`;
  const written = await deepseekJson(
    env,
    system,
    [
      { type: "text", text: `Τίτλος: ${title}` },
      { type: "image_url", image_url: { url: small.href } },
    ],
    1000,
    60_000,
    "disabled",
  );
  return clip(written.alt, ALT_MAX);
}

async function readArticle(env: Env, title: string, text: string) {
  const services = servicePages.map((page) => `- ${page.slug}: ${page.name}. ${page.teaser ?? page.description}`).join("\n");
  const system = `Διαβάζεις ένα άρθρο του SIScomputer, ενός μικρού καταστήματος υπολογιστών στο Σιδηρόκαστρο, και γράφεις:

1. "excerpt": σύντομη περιγραφή για τη λίστα των άρθρων, 1–2 προτάσεις, έως 200 χαρακτήρες. Απλά ελληνικά, χωρίς υπερβολές, μόνο όσα λέει το άρθρο, χωρίς να επαναλαμβάνει τον τίτλο.
2. "service": η υπηρεσία που θα χρειαζόταν κάποιος που διαβάζει αυτό το άρθρο, ή null αν καμία δεν ταιριάζει πραγματικά. Μόνο από αυτές:
${services}

Απάντησε μόνο με JSON: { "excerpt": "…", "service": "${servicePages[0].slug}" }`;
  const user = `Τίτλος: ${title}\n\n${text.slice(0, TEXT_LIMIT)}`;
  const written = await deepseekJson(env, system, user, 2000, 60_000, "disabled");
  return {
    excerpt: clip(written.excerpt, EXCERPT_MAX),
    relatedService: findServicePage(written.service)?.slug ?? null,
  };
}

/** Trimmed text of at most `max` characters, cut at a word. */
function clip(value: unknown, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
