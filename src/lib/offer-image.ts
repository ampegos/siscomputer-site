/**
 * Share pictures for an offer, drawn at build time with satori and resvg: the
 * product on its white shelf with the yellow price tag, the savings stub and
 * the end date, the same look as the offer on the site.
 *
 * 1200×630 is what Facebook, Viber and WhatsApp show for a shared link;
 * 1080×1080 is for posts and stories.
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { site } from "../data/site";
import { formatOfferDate, formatPrice, priceParts, type Offer } from "../sanity/offers";
import { getShop } from "../sanity/shop";

type Node = { type: string; props: Record<string, unknown> };
type Style = Record<string, string | number>;

const ink = "#16230f";
const paper = "#f7f8f3";
const yellow = "#ffd91a";
const muted = "#56614f";
const line = "#dce0d4";

function h(type: string, style: Style, ...children: (Node | string | null | false)[]): Node {
  const kids = children.filter((child): child is Node | string => Boolean(child));
  return { type, props: { style, children: kids.length === 1 ? kids[0] : kids } };
}

function img(src: string, style: Style, width: number, height: number): Node {
  // satori sizes images by style; without it they come out at their natural size.
  return { type: "img", props: { src, width, height, style: { width, height, flexShrink: 0, ...style } } };
}

const require = createRequire(import.meta.url);

async function fontFile(subset: string, weight: number): Promise<Buffer> {
  return readFile(require.resolve(`@fontsource/commissioner/files/commissioner-${subset}-${weight}-normal.woff`));
}

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 400 | 700 | 800; style: "normal" }[]> | null =
  null;

function fonts() {
  fontsPromise ??= Promise.all(
    (["greek", "latin"] as const).flatMap((subset) =>
      ([400, 700, 800] as const).map(async (weight) => ({
        // satori does not fall back between files of one name, so each subset gets its own.
        name: subset === "latin" ? "Commissioner" : "Commissioner Greek",
        data: await fontFile(subset, weight),
        weight,
        style: "normal" as const,
      })),
    ),
  );
  return fontsPromise;
}

let logoPromise: Promise<string> | null = null;

function logo(): Promise<string> {
  // The build runs from the project root; import.meta.url points into dist after bundling.
  logoPromise ??= readFile(join(process.cwd(), "public", "logo.png")).then(
    (data) => `data:image/png;base64,${data.toString("base64")}`,
  );
  return logoPromise;
}

/** The product photo as a JPEG data URL, or null when there is none or it cannot be fetched. */
async function photo(offer: Offer): Promise<string | null> {
  if (!offer.imageUrl) return null;
  const url = new URL(offer.imageUrl);
  url.searchParams.delete("auto");
  url.searchParams.set("fm", "jpg");
  url.searchParams.set("w", "1000");
  url.searchParams.set("bg", "ffffff");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not fetch the photo of offer ${offer.slug}: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  return `data:image/jpeg;base64,${data.toString("base64")}`;
}

function wholeEuros(value: number): string {
  return Number.isInteger(value) ? `${new Intl.NumberFormat("el-GR").format(value)} €` : formatPrice(value);
}

/** The notched, punched price tag with the savings stub under it. */
function tag(offer: Offer, scale: number): Node {
  const s = (value: number) => Math.round(value * scale);
  const price = priceParts(offer.price);
  const notch = s(30);
  const tagHeight = offer.oldPrice ? s(150) : s(118);
  const notchSvg = `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${notch}" height="${tagHeight}"><polygon points="${notch},0 ${notch},${tagHeight} 0,${tagHeight / 2}" fill="${yellow}"/></svg>`,
  ).toString("base64")}`;

  return h(
    "div",
    { display: "flex", flexDirection: "column", alignItems: "flex-end", transform: "rotate(-2.5deg)" },
    h(
      "div",
      { display: "flex", alignItems: "stretch", height: tagHeight },
      img(notchSvg, {}, notch, tagHeight),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          justifyContent: "center",
          position: "relative",
          background: yellow,
          color: ink,
          padding: `0 ${s(28)}px 0 ${s(40)}px`,
          borderRadius: `0 ${s(12)}px ${s(12)}px 0`,
        },
        // The punched hole shows the paper behind the tag.
        h("div", {
          position: "absolute",
          left: s(4),
          top: tagHeight / 2 - s(8),
          width: s(16),
          height: s(16),
          borderRadius: 999,
          background: paper,
        }),
        offer.oldPrice &&
          h(
            "div",
            { display: "flex", alignItems: "center", gap: s(10), fontSize: s(24), fontWeight: 700 },
            h("div", { textDecoration: "line-through" }, formatPrice(offer.oldPrice)),
            offer.discountPercent &&
              h(
                "div",
                {
                  background: ink,
                  color: yellow,
                  padding: `${s(2)}px ${s(9)}px`,
                  borderRadius: s(6),
                  fontWeight: 800,
                },
                `−${offer.discountPercent}%`,
              ),
          ),
        h(
          "div",
          { display: "flex", alignItems: "flex-start", fontWeight: 800, lineHeight: 0.95, letterSpacing: -2 },
          h("div", { fontSize: s(96) }, price.whole),
          h(
            "div",
            { display: "flex", fontSize: s(38), marginTop: s(10), letterSpacing: 0 },
            `${price.decimal}${price.cents} €`,
          ),
        ),
      ),
    ),
    offer.savings &&
      h(
        "div",
        {
          display: "flex",
          marginRight: s(14),
          padding: `${s(10)}px ${s(20)}px`,
          background: ink,
          color: yellow,
          borderTop: `${s(3)}px dashed ${yellow}`,
          borderRadius: `0 0 ${s(10)}px ${s(10)}px`,
          fontSize: s(28),
          fontWeight: 800,
        },
        `Κερδίζετε ${wholeEuros(offer.savings)}`,
      ),
  );
}

/** The white shelf, `width`×`height` from border to border. */
function shelf(photoSrc: string | null, logoSrc: string, width: number, height: number): Node {
  // satori adds borders outside the given size, so the box is sized without them.
  const inner = { width: width - 4, height: height - 4 };
  const photo = { width: width - 60, height: height - 60 };
  const logoWidth = Math.round(width * 0.6);
  return h(
    "div",
    {
      display: "flex",
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      ...inner,
      background: "#ffffff",
      border: `2px solid ${line}`,
      borderRadius: 24,
    },
    photoSrc
      ? img(photoSrc, { objectFit: "contain", ...photo }, photo.width, photo.height)
      : img(logoSrc, {}, logoWidth, Math.round((logoWidth * 313) / 1503)),
  );
}

function deadline(offer: Offer): string {
  if (offer.validUntil) return `Ισχύει έως ${formatOfferDate(offer.validUntil)}`;
  return offer.note ?? "Έως εξαντλήσεως αποθέματος";
}

function footer(logoSrc: string, phone: string, fontSize: number): Node {
  return h(
    "div",
    { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" },
    img(logoSrc, {}, Math.round(fontSize * 8.2), Math.round((fontSize * 8.2 * 313) / 1503)),
    h(
      "div",
      { display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize, color: muted },
      h("div", { fontWeight: 700, color: ink }, `Κράτηση: ${phone}`),
      h("div", {}, `${site.street}, ${site.locality}`),
    ),
  );
}

async function render(node: Node, width: number, height: number): Promise<Buffer> {
  const svg = await satori(node as unknown as Parameters<typeof satori>[0], { width, height, fonts: await fonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
}

/** 1200×630, for links shared on Facebook, Viber and WhatsApp. */
export async function shareImage(offer: Offer): Promise<Buffer> {
  const [photoSrc, logoSrc, shop] = await Promise.all([photo(offer), logo(), getShop()]);
  const node = h(
    "div",
    {
      display: "flex",
      // satori puts padding outside width and height, like content-box.
      width: 1200 - 88,
      height: 630 - 88,
      padding: 44,
      gap: 44,
      background: paper,
      fontFamily: "Commissioner, Commissioner Greek",
      color: ink,
    },
    shelf(photoSrc, logoSrc, 520, 542),
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, minWidth: 0, justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 14 },
        h("div", { fontSize: 46, fontWeight: 800, lineHeight: 1.1, letterSpacing: -1 }, offer.title),
        h("div", { fontSize: 26, fontWeight: 700, color: muted }, deadline(offer)),
      ),
      h("div", { display: "flex", justifyContent: "flex-end" }, tag(offer, 1)),
      footer(logoSrc, shop.phoneDisplay, 20),
    ),
  );
  return render(node, 1200, 630);
}

/** 1080×1080, for Facebook and Instagram posts and stories. */
export async function squareImage(offer: Offer): Promise<Buffer> {
  const [photoSrc, logoSrc, shop] = await Promise.all([photo(offer), logo(), getShop()]);
  const node = h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: 1080 - 112,
      height: 1080 - 112,
      padding: 56,
      gap: 30,
      background: paper,
      fontFamily: "Commissioner, Commissioner Greek",
      color: ink,
    },
    h(
      "div",
      { display: "flex", position: "relative" },
      shelf(photoSrc, logoSrc, 968, 540),
      h("div", { display: "flex", position: "absolute", right: 28, bottom: -70 }, tag(offer, 1.05)),
    ),
    h(
      "div",
      { display: "flex", flexDirection: "column", gap: 12, marginTop: 40, paddingRight: 360 },
      h("div", { fontSize: 50, fontWeight: 800, lineHeight: 1.1, letterSpacing: -1 }, offer.title),
      h("div", { fontSize: 28, fontWeight: 700, color: muted }, deadline(offer)),
    ),
    h("div", { display: "flex", marginTop: "auto" }, footer(logoSrc, shop.phoneDisplay, 26)),
  );
  return render(node, 1080, 1080);
}
