/**
 * POST /api/subscribe  (Cloudflare Pages Function)
 *
 * Signs an email up for new-offer emails through Brevo, with double opt-in:
 * Brevo sends a confirmation email, and the address joins the list only after
 * the visitor clicks its link, which brings them back to /prosfores/?egrafi=ok.
 * Sent by src/components/OfferSignup.astro.
 *
 * Env (Pages secrets): BREVO_API_KEY, BREVO_LIST_ID, BREVO_DOI_TEMPLATE_ID.
 */
import { json } from "../../server/http";

type Env = { BREVO_API_KEY?: string; BREVO_LIST_ID?: string; BREVO_DOI_TEMPLATE_ID?: string };
type PagesContext = { request: Request; env: Env };

const REDIRECT = "https://siscomputer.gr/prosfores/?egrafi=ok";

export async function onRequestPost({ request, env }: PagesContext): Promise<Response> {
  const listId = Number(env.BREVO_LIST_ID);
  const templateId = Number(env.BREVO_DOI_TEMPLATE_ID);
  if (!env.BREVO_API_KEY || !listId || !templateId) {
    return json({ error: "Η εγγραφή δεν είναι διαθέσιμη αυτή τη στιγμή. Καλέστε μας στο 23230 22560." }, 503);
  }

  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Άκυρο αίτημα." }, 403);

  let input: { email?: unknown; consent?: unknown; website?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: "Άκυρο αίτημα." }, 400);
  }
  // Hidden field that people never see: bots fill it in. Answer as if it worked.
  if (typeof input.website === "string" && input.website.trim()) return json({ ok: true });

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return json({ error: "Γράψτε ένα έγκυρο email, π.χ. onoma@gmail.com." }, 400);
  }
  if (input.consent !== true) {
    return json({ error: "Τσεκάρετε ότι συμφωνείτε να λαμβάνετε email με τις προσφορές." }, 400);
  }

  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/contacts/doubleOptinConfirmation", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, includeListIds: [listId], templateId, redirectionUrl: REDIRECT }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return json({ error: "Η εγγραφή δεν ολοκληρώθηκε. Δοκιμάστε ξανά σε λίγο." }, 502);
  }
  if (response.ok) return json({ ok: true });

  const detail = (await response.json().catch(() => null)) as { code?: string } | null;
  if (detail?.code === "invalid_parameter") return json({ error: "Γράψτε ένα έγκυρο email, π.χ. onoma@gmail.com." }, 400);
  if (detail?.code === "duplicate_parameter") return json({ ok: true });
  return json({ error: "Η εγγραφή δεν ολοκληρώθηκε. Δοκιμάστε ξανά σε λίγο." }, 502);
}
