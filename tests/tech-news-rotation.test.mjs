import test from "node:test";
import assert from "node:assert/strict";
import { kinds, planDay, writtenToday } from "../scripts/tech-news/rotation.ts";

const entry = (kind, date, url = `https://example.com/${date}`) => ({ url, date, ...(kind ? { kind } : {}) });

test("starts with the fixed order when nothing is written", () => {
  assert.deepEqual(planDay([], false), { note: false, types: ["tips", "advice", "news", "tech"] });
});

test("takes the column that waited longest and never the latest one", () => {
  const log = [
    entry("technologia", "2026-12-24T06:00:00Z"),
    entry("ai-stin-praxi", "2026-12-21T06:00:00Z"),
    entry("ti-allazei", "2026-12-23T06:00:00Z"),
    entry("symvoules", "2026-12-22T06:00:00Z"),
  ];
  assert.deepEqual(planDay(log, false).types, ["tips", "advice", "news"]);
});

test("every column gets its turn over many days, notes included", () => {
  const log = [];
  const written = [];
  for (let day = 1; day <= 20; day++) {
    const plan = planDay(log, day <= 3);
    const kind = plan.note ? "apo-ton-pagko" : kinds[plan.types[0]];
    assert.notEqual(kind, written.at(-1));
    written.push(kind);
    log.unshift(entry(kind, `2027-01-${String(day).padStart(2, "0")}T06:00:00Z`));
  }
  assert.equal(written.filter((kind) => kind === "apo-ton-pagko").length, 2);
  for (const kind of Object.values(kinds)) assert.ok(written.filter((item) => item === kind).length >= 4);
});

test("a note waits when the latest article also came from a note", () => {
  assert.equal(planDay([entry("ti-allazei", "2026-12-21T06:00:00Z")], true).note, true);
  assert.equal(planDay([entry(undefined, "2026-12-21T06:00:00Z", "note:abc")], true).note, false);
});

test("old entries get their kind from the article, and do not count without one", () => {
  const log = [entry(undefined, "2026-12-17T01:41:00Z", "https://a.com/x")];
  assert.deepEqual(planDay(log, false, new Map([["https://a.com/x", "ai-stin-praxi"]])).types, ["advice", "news", "tech"]);
  assert.equal(planDay(log, false).types.length, 4);
});

test("the day changes at midnight in Greece, winter and summer", () => {
  const at = (written, now) => writtenToday([entry("symvoules", written)], new Date(now));
  assert.equal(at("2026-12-21T06:00:00Z", "2026-12-21T21:59:00Z"), true);
  assert.equal(at("2026-12-21T06:00:00Z", "2026-12-21T22:00:00Z"), false);
  assert.equal(at("2026-07-21T06:00:00Z", "2026-07-21T21:00:00Z"), false);
  assert.equal(writtenToday([], new Date()), false);
});
