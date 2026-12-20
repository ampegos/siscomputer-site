/**
 * Checks that a call to an AI function comes from a signed-in editor. The Studio
 * action first stores a random nonce in the document's draft (src/sanity/actions/
 * requestAi.ts), which only an editor can do, and sends it here; the draft is
 * read with a server token, and the nonce must match and be fresh.
 */
import { json } from "./http";
import { sanityQuery } from "./sanity";

const NONCE_MAX_AGE_MS = 2 * 60 * 1000;

type AiEnv = { DEEPSEEK_API_KEY?: string; SANITY_TOKEN?: string };

/** The draft that asked, with the `fields` of a GROQ projection, or the error to answer with. */
export async function readAiRequest<T>(
  request: Request,
  env: AiEnv,
  types: readonly string[],
  fields: string,
): Promise<T | Response> {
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

  let docs: (T & { aiRequest?: { nonce?: string; at?: string } })[];
  try {
    docs = await sanityQuery(
      env.SANITY_TOKEN,
      `*[_type in ${JSON.stringify(types)} && _id in [$id, $draft]]{ aiRequest, ${fields} }`,
      { id, draft: `drafts.${id}` },
    );
  } catch (error) {
    return json({ error: `Δεν διαβάστηκε το έγγραφο από τη Sanity (${(error as Error).message}).` }, 502);
  }
  const doc = docs?.find((item) => item.aiRequest?.nonce === nonce);
  const requestedAt = doc?.aiRequest?.at ? Date.parse(doc.aiRequest.at) : NaN;
  if (!doc || !(Date.now() - requestedAt < NONCE_MAX_AGE_MS)) {
    return json({ error: "Το αίτημα δεν επιβεβαιώθηκε. Δοκιμάστε ξανά." }, 403);
  }
  return doc;
}
