import test from "node:test";
import assert from "node:assert/strict";
import { deepseekJson } from "../server/deepseek.ts";
import { createMeter, isPeak } from "../scripts/tech-news/cost.ts";
import { relatedList, relatedPicks, relatedQuestion } from "../scripts/tech-news/related.ts";

const story = (source, title, day = "2026-12-18") => ({
  source, title, url: `https://${source}.com/${title}`, summary: `about ${title}`, date: new Date(day),
});
const stories = [story("a", "one"), story("b", "one"), story("b", "one"), story("c", "old", "2026-01-01"), story("c", "two")];
const list = relatedList(stories, Date.parse("2026-12-01"), (url) => url);

test("the list has each recent story once", () => {
  assert.deepEqual(list.map((item) => `${item.source}/${item.title}`), ["a/one", "b/one", "c/two"]);
});

test("questions about different stories differ only after the list", () => {
  const [first, second] = [relatedQuestion(list, list[0]), relatedQuestion(list, list[2])];
  const head = first.slice(0, first.indexOf("Main story:"));
  assert.ok(head.includes("[2] 2026-12-18 c: two"));
  assert.ok(second.startsWith(head));
  assert.notEqual(first, second);
});

test("picks leave out the story's own site, repeats and unknown numbers", () => {
  assert.deepEqual(relatedPicks(list, [2, 0, 1, 2, 9, -1, "1", null], list[0]), [list[2], list[1]]);
});

test("peak hours are weekdays 01-04 and 06-10 UTC", () => {
  assert.equal(isPeak(new Date("2026-12-21T04:30:00Z")), false);
  assert.equal(isPeak(new Date("2026-12-21T06:00:00Z")), true);
  assert.equal(isPeak(new Date("2026-12-21T10:00:00Z")), false);
  assert.equal(isPeak(new Date("2026-12-20T07:00:00Z")), false);
});

test("the meter adds up tokens and cost, double in peak hours", () => {
  const usage = { prompt_tokens: 3_000_000, prompt_cache_hit_tokens: 2_000_000, completion_tokens: 1_000_000 };
  const meter = createMeter("deepseek-flash");
  meter.add(usage, new Date("2026-12-21T04:30:00Z"));
  assert.ok(Math.abs(meter.total.dollars - 0.756) < 1e-9);
  meter.add(usage, new Date("2026-12-21T07:00:00Z"));
  assert.ok(Math.abs(meter.total.dollars - 2.268) < 1e-9);
  assert.match(meter.summary(), /2 calls, input 2,000,000 \+ 4,000,000 from cache, output 2,000,000 tokens, about \$2\.268/);
  assert.match(createMeter("other").summary(), /cost unknown/);
});

test("deepseekJson reports the usage of every attempt, the failed ones too", async (t) => {
  const replies = [
    { choices: [{ message: { content: "" }, finish_reason: "length" }], usage: { prompt_tokens: 5, completion_tokens: 7 } },
    { choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(replies.shift()));
  const seen = [];
  await deepseekJson({ DEEPSEEK_API_KEY: "k" }, "s", "u", 100, 1000, "enabled", (usage) => seen.push(usage.completion_tokens));
  assert.deepEqual(seen, [7, 2]);
});
