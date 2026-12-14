export const postKinds = [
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

export function isPostKind(value: unknown): value is PostKind {
  return typeof value === "string" && postKinds.some((kind) => kind.value === value);
}

export function kindLabel(kind: PostKind | null): string | null {
  if (!kind) return null;
  return postKinds.find((item) => item.value === kind)?.title ?? null;
}
