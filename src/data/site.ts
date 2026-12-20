import type { SpecialHours } from "../lib/hours";
import type { Shop } from "../lib/shop";

export const site = {
  name: "SIScomputer",
  alternateName: "SIS COMPUTER",
  legalName: "Begos Alexandros A.",
  url: "https://siscomputer.gr",
  locale: "el_GR",
  facebook: "https://www.facebook.com/siscomputergr/",
  street: "Πλατεία Ελευθερίας 23",
  locality: "Σιδηρόκαστρο",
  postalCode: "623 00",
  country: "GR",
} as const;

/** Where the shop's customers are: the town and the villages of its municipality. */
export const areaServed = [
  { "@type": "City", name: site.locality },
  { "@type": "AdministrativeArea", name: "Δήμος Σιντικής" },
];

export const mapsQuery = `${site.street}, ${site.locality} ${site.postalCode}`;

export const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

export const mapsEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery)}&z=17&output=embed`;

/**
 * Used until «Στοιχεία καταστήματος» is published in the Studio, and its first
 * text there. Pages read getShop() of src/sanity/shop.ts, never this.
 */
export const shopDefaults = {
  phone: "23230 22560",
  email: "info@siscomputer.gr",
  /** days: JS getDay(), 0 Κυριακή … 6 Σάββατο. A day that is missing is closed. */
  schedule: [
    { days: [1, 2, 5], opens: "09:00", closes: "21:00" },
    { days: [3, 4, 6], opens: "09:00", closes: "15:00" },
  ],
  team: [
    { name: "Γιώργος Μαυρουδής", role: "Εξυπηρέτηση πελατών στο κατάστημα", phone: "694 793 9711" },
    { name: "Μπέγος Αλέξανδρος", role: "Υπεύθυνος καταστήματος", phone: "693 944 1381" },
  ],
};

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
    title: "Επισκευές, υπολογιστές, εκτυπώσεις στο Σιδηρόκαστρο | SIScomputer",
    description:
      "Υπηρεσίες SIScomputer στο Σιδηρόκαστρο: υπολογιστές, laptop, κινητά, αξεσουάρ, επισκευές, πληροφορική, εκτυπώσεις, δικτύωση και ταχυδρομείο.",
  },
  contact: {
    title: "Επικοινωνία, ώρες και χάρτης | SIScomputer Σιδηρόκαστρο",
  },
  offers: {
    title: "Προσφορές σε υπολογιστές και κινητά | SIScomputer Σιδηρόκαστρο",
    description:
      "Τρέχουσες προσφορές του SIScomputer στο Σιδηρόκαστρο: υπολογιστές, laptop, κινητά, αξεσουάρ και υπηρεσίες.",
  },
  news: {
    title: "Νέα και συμβουλές για υπολογιστές και κινητά | SIScomputer",
    description: 
      "Συμβουλές για υπολογιστές, κινητά και ασφάλεια, το AI με απλά λόγια και τα νέα του SIScomputer στο Σιδηρόκαστρο.",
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

/** The path from the home page to this one, for search results. */
export function breadcrumbJsonLd(trail: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Αρχική", path: "/" }, ...trail].map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: canonicalUrl(step.path),
    })),
  };
}

export function businessJsonLd(shop: Shop, specialHours: readonly SpecialHours[] = []): string {
  const specials = specialHours.filter((item) => item.mode !== "notice");
  const data = {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "ComputerStore"],
    "@id": `${site.url}/#business`,
    name: site.name,
    alternateName: [site.alternateName, site.legalName],
    url: site.url,
    telephone: shop.phoneTel,
    email: shop.email,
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
    openingHoursSpecification: shop.schedule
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
    areaServed,
    sameAs: [site.facebook],
  };

  return JSON.stringify(data).replace(/</g, "\\u003c");
}
