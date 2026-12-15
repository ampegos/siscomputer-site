/**
 * POST /api/track  (Cloudflare Pages Function)
 *
 * Counts views, «Κράτηση» calls and shares of an offer, sent by
 * src/components/OfferTracking.astro. The counts go to the private document
 * offerStats.<offer id>, which the Studio shows as «Απόδοση». It is a separate
 * type, so counting starts no site rebuild (those watch posts and offers only).
 *
 * Only numbers are kept: no IP, cookie or anything else about the visitor.
 *
 * Env (Pages secret): SANITY_TOKEN.
 */
import { json } from "../../server/http";
import { sanityMutate, sanityQuery } from "../../server/sanity";

type Env = { SANITY_TOKEN?: string };
type PagesContext = { request: Request; env: Env };

const EVENTS = { view: "views", call: "calls", share: "shares" } as const;

export async function onRequestPost({ request, env }: PagesContext): Promise<Response> {
  if (!env.SANITY_TOKEN) return json({ error: "not configured" }, 500);

  // Beacons from the site itself only; other sites cannot count for us.
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  if (!origin && request.headers.get("Sec-Fetch-Site") !== "same-origin") return json({ error: "forbidden" }, 403);

  let input: { slug?: unknown; event?: unknown; source?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const slug = typeof input.slug === "string" ? input.slug : "";
  const field = typeof input.event === "string" ? EVENTS[input.event as keyof typeof EVENTS] : undefined;
  if (!field || !/^[\p{L}\p{N}-]{1,120}$/u.test(slug)) return json({ error: "bad request" }, 400);

  const offerId = await sanityQuery<string | null>(
    env.SANITY_TOKEN,
    `*[_type == "offer" && slug.current == $slug][0]._id`,
    { slug },
    "published",
  ).catch(() => null);
  if (!offerId) return json({ error: "unknown offer" }, 404);

  const id = `offerStats.${offerId}`;
  const patch: { id: string; setIfMissing: Record<string, unknown>; inc: Record<string, number> } = {
    id,
    setIfMissing: { [field]: 0 },
    inc: { [field]: 1 },
  };
  if (field === "views") {
    const source = sourceKey(input.source);
    patch.setIfMissing[`sources.${source}`] = 0;
    patch.inc[`sources.${source}`] = 1;
  }

  try {
    await sanityMutate(env.SANITY_TOKEN, [
      {
        createIfNotExists: {
          _id: id,
          _type: "offerStats",
          offer: { _type: "reference", _ref: offerId, _weak: true },
          views: 0,
          calls: 0,
          shares: 0,
          sources: {},
        },
      },
      { patch },
    ]);
  } catch {
    return json({ error: "not counted" }, 502);
  }
  return new Response(null, { status: 204 });
}

/** A short, safe key for a source; unknown shapes are counted as «other». */
function sourceKey(value: unknown): string {
  const key = typeof value === "string" ? value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_") : "";
  return /^[a-z][a-z0-9_]{0,31}$/.test(key) ? key : "other";
}
