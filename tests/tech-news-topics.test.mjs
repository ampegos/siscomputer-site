import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { athensMonth, topicsInOrder, uniqueTopics } from "../scripts/tech-news/topics.ts";

const topic = (id, column, createdAt, months) => ({ _id: id, _createdAt: createdAt, title: id, column, ...(months ? { months } : {}) });
const topics = [
  topic("b", "symvoules", "2026-12-02"),
  topic("a", "symvoules", "2026-12-01"),
  topic("laptop", "symvoules", "2026-12-05", [8, 9]),
  topic("phone", "symvoules", "2026-12-06", [12]),
  topic("ai", "ai-stin-praxi", "2026-11-01"),
];

test("this month's topics first, then the oldest; other months wait", () => {
  assert.deepEqual(topicsInOrder(topics, "symvoules", 12).map((item) => item._id), ["phone", "a", "b"]);
  assert.deepEqual(topicsInOrder(topics, "symvoules", 9).map((item) => item._id), ["laptop", "a", "b"]);
  assert.deepEqual(topicsInOrder(topics, "ai-stin-praxi", 12).map((item) => item._id), ["ai"]);
  assert.deepEqual(topicsInOrder(topics, "ti-allazei", 12), []);
});

test("topics created together keep the order of their ids", () => {
  const same = [topic("drafts.topic-02", "symvoules", "2026-12-24"), topic("drafts.topic-01", "symvoules", "2026-12-24")];
  assert.deepEqual(topicsInOrder(same, "symvoules", 1).map((item) => item._id), ["drafts.topic-01", "drafts.topic-02"]);
});

test("a draft wins over the published copy of the same topic", () => {
  const both = uniqueTopics([topic("x", "symvoules", "2026-12-01"), topic("drafts.x", "symvoules", "2026-12-01"), topic("y", "symvoules", "2026-12-01")]);
  assert.deepEqual(both.map((item) => item._id), ["drafts.x", "y"]);
});

test("the month is the one in Greece", () => {
  assert.equal(athensMonth(new Date("2026-12-31T22:30:00Z")), 1);
  assert.equal(athensMonth(new Date("2026-12-31T21:30:00Z")), 12);
});

test("the starting topics are complete and in the two columns", () => {
  const seed = JSON.parse(readFileSync(new URL("../scripts/tech-news/topics.json", import.meta.url), "utf8"));
  assert.equal(seed.length, 20);
  for (const item of seed) {
    assert.ok(item.title.length >= 6 && item.title.length <= 120);
    assert.ok(["symvoules", "ai-stin-praxi"].includes(item.column));
    for (const month of item.months ?? []) assert.ok(month >= 1 && month <= 12);
  }
});
