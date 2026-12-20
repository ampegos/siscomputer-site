/** «Συμπλήρωσε με AI» (functions/api/describe.ts) against a stubbed Sanity and DeepSeek. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, test } from "node:test";

// Cloudflare's bundler resolves "../../server/http"; Node needs the extension.
registerHooks({
  resolve(specifier, context, next) {
    const bare = /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier);
    return next(bare ? `${specifier}.ts` : specifier, context);
  },
});

const { onRequestPost } = await import("../functions/api/describe.ts");
const { athensEndOfDay } = await import("../src/lib/hours.ts");

const env = { DEEPSEEK_API_KEY: "test-key", SANITY_TOKEN: "test-token" };
const nonce = "0123456789abcdef";
const image = { url: "https://cdn.sanity.io/images/p/d/a-10x10.png", ref: "image-a-10x10-png" };
const post = { _type: "post", title: "Αργός υπολογιστής", text: "Ένα άρθρο.", image };

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** `photo` and `text` are the DeepSeek answers; an Error makes that call fail. */
function stub(doc, { photo, text }, at = Date.now()) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (new URL(url).hostname.endsWith(".api.sanity.io")) {
      return Response.json({ result: [{ ...doc, aiRequest: { nonce, at: new Date(at).toISOString() } }] });
    }
    const body = JSON.parse(init.body);
    sent.push(body);
    const reply = Array.isArray(body.messages[1].content) ? photo : text;
    if (reply instanceof Error) return new Response(reply.message, { status: 400 });
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: "stop" }] });
  };
  return sent;
}

async function call(code = nonce) {
  const request = new Request("https://example.test/api", { method: "POST", body: JSON.stringify({ id: "doc1", nonce: code }) });
  const response = await onRequestPost({ request, env });
  return { status: response.status, body: await response.json() };
}

const good = { photo: { alt: "Ένα laptop" }, text: { excerpt: "Τι φταίει.", service: "episkevi-ypologiston" } };

test("an article gets everything that is missing", async () => {
  const sent = stub(post, good);
  const { body } = await call();
  assert.equal(body.alt, "Ένα laptop");
  assert.equal(body.imageRef, image.ref);
  assert.equal(body.excerpt, "Τι φταίει.");
  assert.equal(body.relatedService, "episkevi-ypologiston");
  const picture = sent.map((item) => item.messages[1].content).find(Array.isArray)[1].image_url.url;
  assert.match(picture, /^https:\/\/cdn\.sanity\.io\/.*w=1024/);
});

test("a wrong or an old code is refused without asking DeepSeek", async () => {
  let sent = stub(post, good);
  assert.equal((await call("fedcba9876543210")).status, 403);
  assert.equal(sent.length, 0);
  sent = stub(post, good, Date.now() - 3 * 60_000);
  assert.equal((await call()).status, 403);
  assert.equal(sent.length, 0);
});

test("a photo that cannot be read does not lose the text", async () => {
  stub(post, { ...good, photo: new Error("bad image") });
  const { body } = await call();
  assert.equal(body.alt, null);
  assert.equal(body.photoFailed, true);
  assert.equal(body.excerpt, "Τι φταίει.");
});

test("a service that does not exist is dropped", async () => {
  stub(post, { ...good, text: { excerpt: "Τι φταίει.", service: "kati-allo" } });
  assert.equal((await call()).body.relatedService, null);
});

test("what is already written is not asked again", async () => {
  const sent = stub({ ...post, excerpt: "Υπάρχει", relatedService: "taxydromeio" }, good);
  const { body } = await call();
  assert.equal(sent.length, 1);
  assert.equal(body.excerpt, null);
  assert.equal(body.relatedService, null);
});

test("an offer gets only the description of its photo", async () => {
  const sent = stub({ ...post, _type: "offer" }, good);
  const { body } = await call();
  assert.equal(sent.length, 1);
  assert.equal(body.alt, "Ένα laptop");
  assert.equal(body.excerpt, null);
});

test("when everything fails, the error is shown", async () => {
  stub(post, { photo: new Error("x"), text: new Error("y") });
  assert.match((await call()).body.error, /Το DeepSeek δεν απάντησε σωστά/);
});

test("an article dated ahead appears on its day in Athens", () => {
  assert.equal(athensEndOfDay("2026-12-20"), "2026-12-20T22:00:00.000Z");
  assert.equal(athensEndOfDay("2026-07-01"), "2026-07-01T21:00:00.000Z");
});
