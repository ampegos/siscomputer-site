import type { SpecialHours } from "../lib/hours";

export const site = {
  name: "SIScomputer",
  alternateName: "SIS COMPUTER",
  legalName: "Begos Alexandros A.",
  url: "https://siscomputer.gr",
  locale: "el_GR",
  email: "info@siscomputer.gr",
  phoneDisplay: "23230 22560",
  phoneTel: "+302323022560",
  facebook: "https://www.facebook.com/siscomputergr/",
  street: "Πλατεία Ελευθερίας 23",
  locality: "Σιδηρόκαστρο",
  postalCode: "623 00",
  country: "GR",
} as const;

export const phoneHref = `tel:${site.phoneTel}`;
export const emailHref = `mailto:${site.email}`;

export const mapsQuery = `${site.street}, ${site.locality} ${site.postalCode}`;

export const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

export const mapsEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery)}&z=17&output=embed`;

/** day: JS getDay() — 0 Κυριακή … 6 Σάββατο */
export const schedule = [
  {
    label: "Δευτέρα, Τρίτη, Παρασκευή",
    days: [1, 2, 5],
    opens: "09:00",
    closes: "21:00",
  },
  {
    label: "Τετάρτη, Πέμπτη, Σάββατο",
    days: [3, 4, 6],
    opens: "09:00",
    closes: "15:00",
  },
  {
    label: "Κυριακή",
    days: [0],
    opens: null,
    closes: null,
  },
] as const;

export const hours = schedule.map((row) => ({
  days: row.label,
  time: row.opens && row.closes ? `${row.opens}–${row.closes}` : "Κλειστά",
  closed: row.opens === null,
}));

export const schemaDayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export type Service = {
  id: string;
  title: string;
  summary: string;
  body: string;
  /** Short badge for featured services (e.g. post office inside the shop). */
  highlight?: string;
};

export type TeamMember = {
  id: string;
  name: string;
  initials: string;
  blurb: string;
  phoneDisplay: string;
  phoneTel: string;
  photo?: string;
};

export const team: TeamMember[] = [
  {
    id: "giorgos-mavroudis",
    name: "Γιώργος Μαυρουδής",
    initials: "ΓΜ",
    blurb: "Εξυπηρέτηση πελατών στο κατάστημα",
    phoneDisplay: "694 793 9711",
    phoneTel: "+306947939711",
  },
  {
    id: "begos-alexandros",
    name: "Μπέγος Αλέξανδρος",
    initials: "ΜΑ",
    blurb: "Υπεύθυνος καταστήματος",
    phoneDisplay: "693 944 1381",
    phoneTel: "+306939441381",
  },
];

export const services: Service[] = [
  {
    id: "ypologistes",
    title: "Υπολογιστές και laptop",
    summary: "Σταθεροί και φορητοί υπολογιστές για το σπίτι και τη δουλειά.",
    body: "Στο κατάστημα υπάρχουν υπολογιστές και laptop. Για το τι είναι διαθέσιμο, περάστε από την Πλατεία Ελευθερίας ή καλέστε.",
  },
  {
    id: "kinita",
    title: "Κινητά και αξεσουάρ",
    summary: "Κινητά, αξεσουάρ και μεμβράνες στα μέτρα της οθόνης.",
    body: "Κινητά τηλέφωνα, αξεσουάρ και μεμβράνες προστασίας που κόβουμε στο κατάστημα. Για το τι υπάρχει στο κατάστημα, καλέστε ή περάστε.",
  },
  {
    id: "episkeves",
    title: "Επισκευές",
    summary: "Service για υπολογιστές, laptop και κινητά.",
    body: "Επισκευές και service για υπολογιστές, laptop και κινητά. Περιγράψτε το πρόβλημα τηλεφωνικά ή φέρτε τη συσκευή στο κατάστημα.",
    highlight: "Service στο κατάστημα",
  },
  {
    id: "epicheiriseis",
    title: "Πληροφορική επιχειρήσεων",
    summary: "Υπολογιστές, δίκτυα και ταμειακές για επιχειρήσεις.",
    body: "Υπολογιστές, εκτυπωτές, δίκτυα και ταμειακές μηχανές για επιχειρήσεις. Καλέστε το κατάστημα και περιγράψτε τι χρειάζεστε.",
  },
  {
    id: "ektyposeis",
    title: "Εκτυπώσεις",
    summary: "Εκτυπώσεις από το κατάστημα.",
    body: "Εκτυπώσεις από το κατάστημα στο Σιδηρόκαστρο. Για λεπτομέρειες, καλέστε ή περάστε από την Πλατεία Ελευθερίας.",
  },
  {
    id: "diktyosi",
    title: "Δικτύωση",
    summary: "Δίκτυα για σπίτι και επιχείρηση.",
    body: "Δικτύωση για σπίτι και επιχείρηση. Καλέστε για να συζητήσετε τι χρειάζεται ο χώρος.",
  },
  {
    id: "taxydromeio",
    title: "Ταχυδρομείο Σιδηροκάστρου",
    summary: "Το ταχυδρομείο του Σιδηροκάστρου, μέσα στο κατάστημα.",
    body: "Στο SIScomputer λειτουργεί το ταχυδρομείο του Σιδηροκάστρου, ως κατάστημα μέσα στο κατάστημα.",
    highlight: "Μέσα στο κατάστημα",
  },
];

export const pages = {
  home: {
    title: "SIScomputer | Υπολογιστές, κινητά και επισκευές στο Σιδηρόκαστρο",
    description:
      "SIScomputer στο Σιδηρόκαστρο: υπολογιστές, laptop, κινητά, αξεσουάρ, επισκευές, πληροφορική επιχειρήσεων, εκτυπώσεις, δικτύωση και ταχυδρομείο. Πλατεία Ελευθερίας 23.",
  },
  services: {
    title: "Υπηρεσίες | SIScomputer",
    description:
      "Υπηρεσίες SIScomputer στο Σιδηρόκαστρο: υπολογιστές, laptop, κινητά, αξεσουάρ, επισκευές, πληροφορική, εκτυπώσεις, δικτύωση και ταχυδρομείο.",
  },
  contact: {
    title: "Επικοινωνία | SIScomputer",
    description:
      "SIScomputer, Πλατεία Ελευθερίας 23, Σιδηρόκαστρο 623 00. Τηλέφωνο 23230 22560, info@siscomputer.gr. Δευτέρα, Τρίτη, Παρασκευή 09:00–21:00.",
  },
  offers: {
    title: "Προσφορές | SIScomputer",
    description:
      "Τρέχουσες προσφορές του SIScomputer στο Σιδηρόκαστρο: υπολογιστές, laptop, κινητά, αξεσουάρ και υπηρεσίες.",
  },
  news: {
    title: "Νέα και ανακοινώσεις | SIScomputer",
    description: 
      "Το AI με απλά λόγια, για όσους δεν είναι τεχνικοί, και τα νέα του SIScomputer στο Σιδηρόκαστρο.",
  },
  notFound: {
    title: "Η σελίδα δεν βρέθηκε | SIScomputer",
    description: "Η σελίδα δεν υπάρχει. Επιστροφή στην αρχική του SIScomputer στο Σιδηρόκαστρο.",
  },
} as const;

export const nav = [
  { href: "/", label: "Αρχική" },
  { href: "/ypiresies/", label: "Υπηρεσίες" },
  { href: "/prosfores/", label: "Προσφορές" },
  { href: "/nea/", label: "Νέα" },
  { href: "/epikoinonia/", label: "Επικοινωνία" },
] as const;

export function canonicalUrl(path: string): string {
  const base = site.url.replace(/\/$/, "");
  if (path === "/" || path === "") return `${base}/`;
  if (path.endsWith(".html")) {
    return `${base}${path.startsWith("/") ? path : `/${path}`}`;
  }
  const withLeading = path.startsWith("/") ? path : `/${path}`;
  const withSlash = withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
  return `${base}${withSlash}`;
}

export function isCurrent(pathname: string, href: string): boolean {
  const trim = (value: string) =>
    value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value;
  const current = trim(pathname);
  const target = trim(href);
  if (target === "/") return current === "/";
  return current === target || current.startsWith(`${target}/`);
}

export function businessJsonLd(specialHours: readonly SpecialHours[] = []): string {
  const specials = specialHours.filter((item) => item.mode !== "notice");
  const data = {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "ComputerStore"],
    "@id": `${site.url}/#business`,
    name: site.name,
    alternateName: [site.alternateName, site.legalName],
    url: site.url,
    telephone: site.phoneTel,
    email: site.email,
    image: `${site.url}/logo.png`,
    logo: `${site.url}/logo.png`,
    description: pages.home.description,
    address: {
      "@type": "PostalAddress",
      streetAddress: site.street,
      addressLocality: site.locality,
      postalCode: site.postalCode,
      addressCountry: site.country,
    },
    openingHoursSpecification: schedule
      .filter((row) => row.opens && row.closes)
      .map((row) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: row.days.map((day) => schemaDayNames[day]),
        opens: row.opens,
        closes: row.closes,
      })),
    // Closed all day is written as 00:00–00:00.
    specialOpeningHoursSpecification:
      specials.length > 0
        ? specials.map((item) => ({
            "@type": "OpeningHoursSpecification",
            validFrom: item.from,
            validThrough: item.until,
            opens: item.opens ?? "00:00",
            closes: item.closes ?? "00:00",
          }))
        : undefined,
    hasMap: mapsUrl,
    sameAs: [site.facebook],
  };

  return JSON.stringify(data).replace(/</g, "\\u003c");
}
