/** The offer functions against a stubbed Sanity and DeepSeek. Run: npm test */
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

const { deepseekJson } = await import("../server/deepseek.ts");
const offerPost = await import("../functions/api/offer-post.ts");
const offerDescription = await import("../functions/api/offer-description.ts");

const env = { DEEPSEEK_API_KEY: "test-key", SANITY_TOKEN: "test-token" };
const nonce = "0123456789abcdef";
const cutOff = { content: "", finish_reason: "length" };
const answer = (value) => ({ content: JSON.stringify(value), finish_reason: "stop" });

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Serves `sanity` as the query result and `replies` in order; returns the DeepSeek request bodies. */
function stubFetch(replies, sanity) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    const { hostname } = new URL(url);
    if (hostname.endsWith(".api.sanity.io")) return Response.json({ result: sanity });
    assert.equal(hostname, "api.deepseek.com");
    sent.push(JSON.parse(init.body));
    const reply = replies[sent.length - 1];
    assert.ok(reply, "unexpected extra DeepSeek call");
    return Response.json({
      choices: [{ message: { content: reply.content }, finish_reason: reply.finish_reason }],
    });
  };
  return sent;
}

const endpoints = [
  {
    name: "offer-post",
    handler: offerPost.onRequestPost,
    maxTokens: 2000,
    sanity: () => ({
      request: { nonce, at: new Date().toISOString() },
      offer: { title: "Εκτυπωτής", slug: "ektypotis", price: 100 },
    }),
    written: { text: "Ένα post.", hashtags: ["Σιδηρόκαστρο"] },
    check: (result) => assert.match(result.post, /^Ένα post\.[\s\S]*#Σιδηρόκαστρο$/),
  },
  {
    name: "offer-description",
    handler: offerDescription.onRequestPost,
    maxTokens: 6000,
    sanity: () => [
      { _id: "drafts.offer1", title: "Εκτυπωτής", aiRequest: { nonce, at: new Date().toISOString() } },
    ],
    written: { summary: "Μια περίληψη.", paragraphs: ["Μια παράγραφος."], features: ["Wi-Fi"], idealFor: "Για όλους." },
    check: (result) => {
      assert.equal(result.summary, "Μια περίληψη.");
      assert.equal(result.body.length, 5);
    },
  },
];

async function call(handler) {
  const request = new Request("https://example.test/api", {
    method: "POST",
    body: JSON.stringify({ id: "offer1", nonce }),
  });
  return (await handler({ request, env })).json();
}

for (const { name, handler, maxTokens, sanity, written, check } of endpoints) {
  test(`${name}: thinking is off, so the token limit is all for the answer`, async () => {
    const sent = stubFetch([answer(written)], sanity());
    check(await call(handler));
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].thinking, { type: "disabled" });
    assert.equal(sent[0].max_tokens, maxTokens);
  });

  test(`${name}: an empty answer with finish_reason length is retried`, async () => {
    const sent = stubFetch([cutOff, answer(written)], sanity());
    check(await call(handler));
    assert.equal(sent.length, 2);
  });

  test(`${name}: two empty answers with finish_reason length give a clear error`, async () => {
    const sent = stubFetch([cutOff, cutOff], sanity());
    const result = await call(handler);
    assert.match(result.error, /κενή απάντηση \(finish_reason: length\)/);
    assert.equal(sent.length, 2);
  });
}

test("deepseekJson: callers that do not choose keep thinking on", async () => {
  const sent = stubFetch([answer({ ok: true })]);
  assert.deepEqual(await deepseekJson(env, "system", "user", 24_000, 300_000), { ok: true });
  assert.deepEqual(sent[0].thinking, { type: "enabled" });
  assert.equal(sent[0].max_tokens, 24_000);
});
