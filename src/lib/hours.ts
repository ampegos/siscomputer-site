/**
 * Opening hours: the weekly schedule of src/data/site.ts plus the special days
 * from Sanity. Runs at build time and in the browser, so it imports nothing.
 */

export type WeekRow = { days: readonly number[]; opens: string | null; closes: string | null };

export type SpecialHours = {
  title: string;
  /** First and last day, YYYY-MM-DD in Athens, both included. */
  from: string;
  until: string;
  /** "notice" only announces something; the usual hours apply. */
  mode: "closed" | "hours" | "notice";
  opens: string | null;
  closes: string | null;
  message: string | null;
  /** First day the message shows at the top of the site. */
  showFrom: string;
};

export type ShopNow = { date: string; minutes: number };
export type ShopState = { open: boolean; detail: string };

/** Far enough to find the reopening day after summer holidays. */
const LOOK_AHEAD_DAYS = 60;

const dayAccusative = [
  "την Κυριακή",
  "τη Δευτέρα",
  "την Τρίτη",
  "την Τετάρτη",
  "την Πέμπτη",
  "την Παρασκευή",
  "το Σάββατο",
];

/** The date and minutes since midnight in Athens. */
export function athensNow(instant: Date): ShopNow {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Athens",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${read("year")}-${read("month")}-${read("day")}`,
    minutes: Number(read("hour")) * 60 + Number(read("minute")),
  };
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Minutes Athens is ahead of UTC at the given instant (120 in winter, 180 in summer). */
function athensOffsetMinutes(instant: Date): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Athens",
    timeZoneName: "shortOffset",
  })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")?.value;
  const match = name?.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 120;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
}

/** Midnight in Athens at the end of the given YYYY-MM-DD day, as an ISO instant. */
export function athensEndOfDay(date: string): string | null {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return null;
  const midnightUtc = Date.UTC(year, month - 1, day + 1);
  // Athens changes clocks at 03:00/04:00, so midnight always has one clear offset.
  const offset = athensOffsetMinutes(new Date(midnightUtc - 3 * 3600_000));
  return new Date(midnightUtc - offset * 60_000).toISOString();
}

/** 0 Sunday … 6 Saturday, as in the weekly schedule. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function toMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** The special hours that replace the usual ones on a day; the latest to start wins. */
export function specialFor(specials: readonly SpecialHours[], date: string): SpecialHours | undefined {
  return specials
    .filter((item) => item.mode !== "notice" && item.from <= date && date <= item.until)
    .sort((a, b) => b.from.localeCompare(a.from))[0];
}

function hoursOn(week: readonly WeekRow[], specials: readonly SpecialHours[], date: string) {
  const special = specialFor(specials, date);
  const source = special ?? week.find((row) => row.days.includes(weekday(date)));
  if (special?.mode === "closed" || !source?.opens || !source.closes) return null;
  return { opens: source.opens, closes: source.closes };
}

export function describeHours(
  week: readonly WeekRow[],
  specials: readonly SpecialHours[],
  now: ShopNow,
): ShopState {
  const today = hoursOn(week, specials, now.date);
  if (today) {
    if (now.minutes >= toMinutes(today.opens) && now.minutes < toMinutes(today.closes)) {
      return { open: true, detail: `μέχρι τις ${today.closes} σήμερα` };
    }
    if (now.minutes < toMinutes(today.opens)) {
      return { open: false, detail: `ανοίγει σήμερα στις ${today.opens}` };
    }
  }
  const special = specialFor(specials, now.date);
  const reason = special?.mode === "closed" ? `${special.title}, ` : "";
  for (let offset = 1; offset <= LOOK_AHEAD_DAYS; offset += 1) {
    const date = addDays(now.date, offset);
    const next = hoursOn(week, specials, date);
    if (!next) continue;
    const name = dayAccusative[weekday(date)];
    const when = offset === 1 ? "αύριο" : offset < 7 ? name : `${name} ${formatDay(date)}`;
    return { open: false, detail: `${reason}ανοίγει ${when} στις ${next.opens}` };
  }
  return { open: false, detail: special?.mode === "closed" ? special.title : "" };
}

/** «25 Δεκεμβρίου» */
function formatDay(date: string): string {
  return new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** «24 Δεκεμβρίου», «25–26 Δεκεμβρίου» or «31 Δεκεμβρίου – 2 Ιανουαρίου» */
export function formatDays(from: string, until: string): string {
  if (from === until) return formatDay(from);
  if (from.slice(0, 7) === until.slice(0, 7)) return `${Number(from.slice(8))}–${formatDay(until)}`;
  return `${formatDay(from)} – ${formatDay(until)}`;
}
