import type { APIRoute, GetStaticPaths } from "astro";
import { squareImage } from "../../../lib/offer-image";
import { getActiveOffers, type Offer } from "../../../sanity/offers";

export const getStaticPaths: GetStaticPaths = async () => {
  const offers = await getActiveOffers();
  return offers.filter((offer) => offer.slug).map((offer) => ({ params: { slug: offer.slug! }, props: { offer } }));
};

export const GET: APIRoute = async ({ props }) => {
  const png = await squareImage((props as { offer: Offer }).offer);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
