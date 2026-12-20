export const postKinds = [
  { title: "AI στην πράξη", value: "ai-stin-praxi" },
  { title: "Από τον πάγκο", value: "apo-ton-pagko" },
  { title: "Τι αλλάζει", value: "ti-allazei" },
  { title: "Νέο", value: "neo" },
  { title: "Ανακοίνωση", value: "anakoinosi" },
  { title: "Προσφορά", value: "prosfora" },
  { title: "Επισκευές", value: "episkeves" },
  { title: "Προϊόντα", value: "proionta" },
  { title: "Υπηρεσίες", value: "ypiresies" },
  { title: "Ταχυδρομείο", value: "taxydromeio" },
  { title: "Τεχνολογία", value: "technologia" },
  { title: "Συμβουλές", value: "symvoules" },
] as const;

export type PostKind = (typeof postKinds)[number]["value"];

/** What each kind's page says about itself in search results. */
export const kindDescriptions: Record<PostKind, string> = {
  "ai-stin-praxi": "Πώς να χρησιμοποιήσετε το AI σε καθημερινές δουλειές, βήμα βήμα και με απλά λόγια, από το SIScomputer στο Σιδηρόκαστρο.",
  "apo-ton-pagko": "Προβλήματα που βλέπουμε στον πάγκο του SIScomputer στο Σιδηρόκαστρο, και τι μπορείτε να κάνετε εσείς.",
  "ti-allazei": "Τι αλλάζει στο AI και στην τεχνολογία, και τι σημαίνει για εσάς, από το SIScomputer στο Σιδηρόκαστρο.",
  neo: "Τα νέα του SIScomputer, στην Πλατεία Ελευθερίας 23 στο Σιδηρόκαστρο.",
  anakoinosi: "Ανακοινώσεις του SIScomputer στο Σιδηρόκαστρο για το κατάστημα και τη λειτουργία του.",
  prosfora: "Άρθρα για προσφορές του SIScomputer στο Σιδηρόκαστρο.",
  episkeves: "Άρθρα για επισκευές υπολογιστών, laptop και κινητών, από το SIScomputer στο Σιδηρόκαστρο.",
  proionta: "Άρθρα για υπολογιστές, κινητά και αξεσουάρ, από το SIScomputer στο Σιδηρόκαστρο.",
  ypiresies: "Άρθρα για τις υπηρεσίες του SIScomputer στο Σιδηρόκαστρο.",
  taxydromeio: "Νέα για το ταχυδρομείο Σιδηροκάστρου, που λειτουργεί μέσα στο SIScomputer.",
  technologia: "Ειδήσεις τεχνολογίας με απλά λόγια: υπολογιστές, κινητά, Windows και ασφάλεια, από το SIScomputer στο Σιδηρόκαστρο.",
  symvoules: "Πρακτικές συμβουλές για υπολογιστή, κινητό, Windows και ασφάλεια στο ίντερνετ, από το SIScomputer στο Σιδηρόκαστρο.",
};

/** Kinds that are shop notices rather than how-to or tech articles. */
export const noticeKinds: readonly PostKind[] = ["neo", "anakoinosi", "prosfora", "taxydromeio"];

export function isPostKind(value: unknown): value is PostKind {
  return typeof value === "string" && postKinds.some((kind) => kind.value === value);
}

export function kindLabel(kind: PostKind | null): string | null {
  if (!kind) return null;
  return postKinds.find((item) => item.value === kind)?.title ?? null;
}
