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

export const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  `${site.street}, ${site.locality} ${site.postalCode}`,
)}`;

export const hours = [
  { days: "Δευτέρα, Τρίτη, Παρασκευή", time: "09:00–21:00", closed: false },
  { days: "Τετάρτη, Πέμπτη, Σάββατο", time: "09:00–15:00", closed: false },
  { days: "Κυριακή", time: "Κλειστά", closed: true },
] as const;

export type Service = {
  id: string;
  title: string;
  summary: string;
  body: string;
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
    summary: "Κινητά τηλέφωνα και αξεσουάρ.",
    body: "Κινητά τηλέφωνα και αξεσουάρ. Για το τι υπάρχει στο κατάστημα, καλέστε ή περάστε.",
  },
  {
    id: "episkeves",
    title: "Επισκευές",
    summary: "Service για υπολογιστές, laptop και κινητά.",
    body: "Επισκευές και service για υπολογιστές, laptop και κινητά. Περιγράψτε το πρόβλημα τηλεφωνικά ή φέρτε τη συσκευή στο κατάστημα.",
  },
  {
    id: "epicheiriseis",
    title: "Πληροφορική επιχειρήσεων",
    summary: "Υποστήριξη πληροφορικής για επιχειρήσεις.",
    body: "Υποστήριξη πληροφορικής για επιχειρήσεις. Καλέστε το κατάστημα και περιγράψτε τι χρειάζεστε.",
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
  notFound: {
    title: "Η σελίδα δεν βρέθηκε | SIScomputer",
    description: "Η σελίδα δεν υπάρχει. Επιστροφή στην αρχική του SIScomputer στο Σιδηρόκαστρο.",
  },
} as const;

export const nav = [
  { href: "/", label: "Αρχική" },
  { href: "/ypiresies/", label: "Υπηρεσίες" },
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
  return trim(pathname) === trim(href);
}

export function businessJsonLd(): string {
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
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Friday"],
        opens: "09:00",
        closes: "21:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Wednesday", "Thursday", "Saturday"],
        opens: "09:00",
        closes: "15:00",
      },
    ],
    hasMap: mapsUrl,
    sameAs: [site.facebook],
  };

  return JSON.stringify(data).replace(/</g, "\\u003c");
}
