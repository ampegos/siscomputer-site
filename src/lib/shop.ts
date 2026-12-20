/**
 * The shop's phone, email, weekly hours and people: what is published in the
 * Sanity document «Στοιχεία καταστήματος», and the defaults of src/data/site.ts
 * for whatever is missing there.
 */
import { shopDefaults } from "../data/site";

export type ShopRow = { label: string; days: number[]; opens: string | null; closes: string | null };
export type ShopMember = { name: string; blurb: string; phoneDisplay: string; phoneHref: string; photo: string | null };

export type Shop = {
  phoneDisplay: string;
  /** International form, as in +302323022560. */
  phoneTel: string;
  phoneHref: string;
  email: string;
  emailHref: string;
  /** Every day of the week once, Monday first; a closed row has no times. */
  schedule: ShopRow[];
  team: ShopMember[];
};

const weekFromMonday = [1, 2, 3, 4, 5, 6, 0];
const dayNames = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"];
export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
}

/** «23230 22560» as +302323022560, or null when it is not a phone number. */
export function internationalPhone(value: string): string | null {
  const compact = value.replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (/^\d{10}$/.test(compact)) return `+30${compact}`;
  return /^\+\d{8,15}$/.test(compact) ? compact : null;
}

/** «Δευτέρα, Τρίτη, Παρασκευή», or «Δευτέρα–Παρασκευή» for three or more days in a row. */
export function dayLabel(days: readonly number[]): string {
  const places = weekFromMonday.flatMap((day, place) => (days.includes(day) ? [place] : []));
  const name = (place: number) => dayNames[weekFromMonday[place]];
  const first = places[0];
  const last = places[places.length - 1];
  if (places.length >= 3 && last - first === places.length - 1) return `${name(first)}–${name(last)}`;
  return places.map(name).join(", ");
}

export function rowTime(row: ShopRow): string {
  return row.opens && row.closes ? `${row.opens}–${row.closes}` : "Κλειστά";
}

function parseSchedule(value: unknown): ShopRow[] {
  const taken = new Set<number>();
  const rows = records(value).flatMap((item) => {
    const days = weekFromMonday.filter(
      (day) => Array.isArray(item.days) && item.days.includes(day) && !taken.has(day),
    );
    if (days.length === 0) return [];
    days.forEach((day) => taken.add(day));
    const opens = text(item.opens);
    const closes = text(item.closes);
    const open = opens && closes && timePattern.test(opens) && timePattern.test(closes);
    return [{ label: dayLabel(days), days, opens: open ? opens : null, closes: open ? closes : null }];
  });
  if (rows.length === 0) return [];
  const missing = weekFromMonday.filter((day) => !taken.has(day));
  if (missing.length > 0) rows.push({ label: dayLabel(missing), days: missing, opens: null, closes: null });
  return rows.sort((a, b) => weekFromMonday.indexOf(a.days[0]) - weekFromMonday.indexOf(b.days[0]));
}

function parseTeam(value: unknown, photoUrl: (image: unknown) => string | null): ShopMember[] {
  return records(value).flatMap((item) => {
    const name = text(item.name);
    const phone = text(item.phone);
    const tel = phone && internationalPhone(phone);
    if (!name || !phone || !tel) return [];
    return [{ name, blurb: text(item.role) ?? "", phoneDisplay: phone, phoneHref: `tel:${tel}`, photo: photoUrl(item.photo) }];
  });
}

/** `raw` is the published document, or null before there is one. */
export function parseShop(raw: unknown, photoUrl: (image: unknown) => string | null = () => null): Shop {
  const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const typed = text(record.phone);
  const phoneDisplay = typed && internationalPhone(typed) ? typed : shopDefaults.phone;
  const phoneTel = internationalPhone(phoneDisplay)!;
  const email = text(record.email) ?? shopDefaults.email;
  const schedule = parseSchedule(record.schedule);
  const team = parseTeam(record.team, photoUrl);
  return {
    phoneDisplay,
    phoneTel,
    phoneHref: `tel:${phoneTel}`,
    email,
    emailHref: `mailto:${email}`,
    schedule: schedule.length > 0 ? schedule : parseSchedule(shopDefaults.schedule),
    team: team.length > 0 ? team : parseTeam(shopDefaults.team, photoUrl),
  };
}
