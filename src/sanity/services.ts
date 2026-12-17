import { sanityClient } from "sanity:client";
import { services as defaults, type Service } from "../data/site";
import { serviceIdOf } from "./serviceIds";

export type ServicePrice = { label: string; price: number; startsAt: boolean; note: string | null };
export type ServiceQuestion = { question: string; answer: string };
export type ServiceDetails = Service & { prices: ServicePrice[]; faq: ServiceQuestion[] };

const servicesQuery = `*[_type == "service"] { _id, title, summary, body, highlight, prices, faq }`;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
}

function parsePrices(value: unknown): ServicePrice[] {
  return records(value).flatMap((item) => {
    const label = text(item.label);
    if (!label || typeof item.price !== "number" || item.price <= 0) return [];
    return [{ label, price: item.price, startsAt: item.startsAt === true, note: text(item.note) }];
  });
}

function parseFaq(value: unknown): ServiceQuestion[] {
  return records(value).flatMap((item) => {
    const question = text(item.question);
    const answer = text(item.answer);
    return question && answer ? [{ question, answer }] : [];
  });
}

/** The services of src/data/site.ts, in that order, with what the shop has published in Sanity. */
export async function getServices(): Promise<ServiceDetails[]> {
  const raw = await sanityClient.fetch<unknown>(servicesQuery);
  if (!Array.isArray(raw)) throw new Error("Sanity services query did not return a list.");
  const byId = new Map(records(raw).map((item) => [serviceIdOf(String(item._id)), item]));
  return defaults.map((service) => {
    const edited = byId.get(service.id);
    if (!edited) return { ...service, prices: [], faq: [] };
    return {
      id: service.id,
      title: text(edited.title) ?? service.title,
      summary: text(edited.summary) ?? service.summary,
      body: text(edited.body) ?? service.body,
      // Optional, so an empty one was removed on purpose.
      highlight: text(edited.highlight) ?? undefined,
      prices: parsePrices(edited.prices),
      faq: parseFaq(edited.faq),
    };
  });
}
