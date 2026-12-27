const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const app = fs.readFileSync("src/app.js", "utf8").replace(/load\(\);\s*$/, "");
const context = {
  document: {
    querySelector: () => ({ addEventListener() {} }),
    addEventListener() {},
  },
  Date,
};
const { run, annual, overlap } = vm.runInNewContext(
  fs.readFileSync("src/travel.js", "utf8") +
    "\n" +
    fs.readFileSync("src/declaration.js", "utf8") +
    "\n" +
    app +
    "\n({run:travelResult, annual:passes=>{db={...seed(),passes}; year=2026; return annualReport()},overlap})",
  context,
);
const p = {
  id: 1,
  d: "2026-01-03",
  code: "AR",
  start: "17:00",
  end: "07:00",
  rest: 30,
  done: true,
};
const v = {
  legs: "2",
  km: "32",
  method: "car",
  saved: "120",
  service: "yes",
  depart: "17:30",
  back: "06:00",
  nextDay: "1",
  homeKm: "51",
  baseKm: "51",
  allowance: "none",
  extra: "yes",
  meals: "none",
  lodging: "none",
  place: "Ort",
  purpose: "Leverans",
};
const now = "2027-01-01T10:00";
const calc = (trip = {}, pass = {}) =>
  run({ ...p, ...pass }, { ...v, ...trip }, now);
test("Midnatt ger två enkelresor och två halva dagar utan automatiskt logi", () => {
  assert.equal(calc().commute.total, 160);
  assert.equal(calc().service.total, 300);
  assert.equal(calc({ lodging: "flat" }).service.total, 450);
  assert.equal(calc({ lodging: "actual", cost: "255" }).service.total, 555);
  assert.equal(calc({ legs: "1" }).commute.total, 80);
  assert.equal(calc({ legs: "0" }).commute.total, 0);
});
test("Kontroller vid gränsvärden och saknade uppgifter", () => {
  for (const o of [
    { baseKm: "50" },
    { homeKm: "50" },
    { back: "05:59" },
    { back: "07:10" },
    { meals: "free" },
    { allowance: "taxFree" },
    { extra: "" },
  ])
    assert.equal(calc(o).service.total, 0);
  assert.equal(calc({ saved: "119" }).commute.total, 0);
  assert.equal(calc({ km: "4.9" }).commute.total, 0);
  assert.equal(calc({ km: "2", method: "missing" }).commute.total, 10);
  assert.equal(
    calc({ km: "2", method: "transit", fare: "62.5" }).commute.total,
    62.5,
  );
  assert.equal(run(p, v, now, true).commute.total, 0);
});
test("Pågående, saknade, obekräftade och årsskiftesresor räknas inte", () => {
  for (const r of [
    run(p, v, "2026-01-04T06:59"),
    run(p, null, now),
    calc({}, { done: false }),
    calc({}, { d: "2026-12-31" }),
    calc({}, { d: "2025-01-01" }),
  ])
    assert.equal(r.service.total + r.commute.total, 0);
});
test("Frånvaro med eller utan vaktnummer, även vid blandade pass", () => {
  for (const code of ["TB", "KO", "SJ", "LE", "SE"]) {
    for (const vakt of ["", "000123"]) {
      const r = calc({}, { vakt, code });
      assert.equal(r.service.total + r.commute.total, 0);
    }
    const mixed = {
      blocks: [
        { code: "AR", minutes: 720 },
        { code, minutes: 120 },
      ],
      work: 720,
    };
    assert.equal(calc({}, mixed).service.total, 0);
    assert.equal(calc({}, mixed).commute.total, 160);
    assert.equal(
      overlap({ ...p, d: "2026-01-04", code, start: "00:00", end: "00:00" }, [
        p,
      ]),
      false,
    );
  }
});
test("Årsgränsen dras en gång från 2.1, aldrig från 2.2", () => {
  const a = annual(
    Array.from({ length: 100 }, (_, i) => ({
      ...p,
      id: i + 1,
      d: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
      travel: v,
    })),
  );
  assert.equal(a.gross, 16000);
  assert.equal(a.net, 1000);
  assert.equal(a.trips, 30000);
});
