const greek: Record<string, string> = {
  ά: "a",
  α: "a",
  έ: "e",
  ε: "e",
  ή: "i",
  η: "i",
  ί: "i",
  ϊ: "i",
  ΐ: "i",
  ι: "i",
  ό: "o",
  ο: "o",
  ύ: "y",
  υ: "y",
  ΰ: "y",
  ϋ: "y",
  ώ: "o",
  ω: "o",
  β: "v",
  γ: "g",
  δ: "d",
  ζ: "z",
  θ: "th",
  κ: "k",
  λ: "l",
  μ: "m",
  ν: "n",
  ξ: "x",
  π: "p",
  ρ: "r",
  σ: "s",
  ς: "s",
  τ: "t",
  φ: "f",
  χ: "ch",
  ψ: "ps",
};

/** Latin slug from a Greek or mixed title, for /nea/<slug>/. */
export function greekSlug(input: string): string {
  let latin = "";
  for (const char of input.toLowerCase().normalize("NFC")) {
    latin += greek[char] ?? char;
  }
  return latin
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}
