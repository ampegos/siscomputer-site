import { sanityClient } from "sanity:client";
import { parseShop, type Shop } from "../lib/shop";
import { urlForImage } from "./lib/url-for-image";

const shopQuery = `*[_type == "shopSettings" && _id == "shopSettings"][0]{ phone, email, schedule, team }`;

function photoUrl(image: unknown): string | null {
  if (!(image as { asset?: { _ref?: string } } | null)?.asset?._ref) return null;
  return urlForImage(image as Parameters<typeof urlForImage>[0]).width(240).height(240).fit("crop").auto("format").url();
}

async function load(): Promise<Shop> {
  return parseShop(await sanityClient.fetch<unknown>(shopQuery), photoUrl);
}

let cached: Promise<Shop> | undefined;

/** Phone, email, usual hours and team. Every page needs them, so a build asks once. */
export function getShop(): Promise<Shop> {
  if (import.meta.env.DEV) return load();
  cached ??= load();
  return cached;
}
