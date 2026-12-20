/** «Στοιχεία καταστήματος» as the site reads them (src/lib/shop.ts). */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const bare = /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier);
    return next(bare ? `${specifier}.ts` : specifier, context);
  },
});

const { dayLabel, internationalPhone, parseShop, rowTime } = await import("../src/lib/shop.ts");

test("before anything is published, the site shows its usual details", () => {
  const shop = parseShop(null);
  assert.equal(shop.phoneDisplay, "23230 22560");
  assert.equal(shop.phoneHref, "tel:+302323022560");
  assert.equal(shop.emailHref, "mailto:info@siscomputer.gr");
  assert.deepEqual(
    shop.schedule.map((row) => `${row.label} ${rowTime(row)}`),
    ["Δευτέρα, Τρίτη, Παρασκευή 09:00–21:00", "Τετάρτη, Πέμπτη, Σάββατο 09:00–15:00", "Κυριακή Κλειστά"],
  );
  assert.equal(shop.team.length, 2);
  assert.equal(shop.team[0].phoneHref, "tel:+306947939711");
});

test("published details replace them, and a missing day is closed", () => {
  const shop = parseShop({
    phone: "23230 11111",
    schedule: [
      { days: [6], opens: "10:00", closes: "14:00" },
      { days: [5, 1, 2, 3], opens: "09:00", closes: "17:00" },
    ],
    team: [{ name: "Μαρία", role: "Ταμείο", phone: "6900000000" }],
  });
  assert.equal(shop.phoneTel, "+302323011111");
  assert.equal(shop.email, "info@siscomputer.gr");
  assert.deepEqual(
    shop.schedule.map((row) => `${row.label} ${rowTime(row)}`),
    ["Δευτέρα, Τρίτη, Τετάρτη, Παρασκευή 09:00–17:00", "Πέμπτη, Κυριακή Κλειστά", "Σάββατο 10:00–14:00"],
  );
  assert.deepEqual(shop.team.map((member) => member.name), ["Μαρία"]);
});

test("a day in two rows counts once, and a half-filled row is closed", () => {
  const shop = parseShop({ schedule: [{ days: [1], opens: "09:00", closes: "17:00" }, { days: [1, 2], opens: "09:00" }] });
  assert.deepEqual(shop.schedule.map((row) => row.days), [[1], [2], [3, 4, 5, 6, 0]]);
  assert.equal(rowTime(shop.schedule[1]), "Κλειστά");
  assert.equal(shop.schedule.flatMap((row) => row.days).length, 7);
});

test("phones and day names", () => {
  assert.equal(internationalPhone("0030 23230-22560"), "+302323022560");
  assert.equal(internationalPhone("2323"), null);
  assert.equal(dayLabel([5, 1, 2, 3, 4]), "Δευτέρα–Παρασκευή");
  assert.equal(dayLabel([6, 0]), "Σάββατο, Κυριακή");
});
