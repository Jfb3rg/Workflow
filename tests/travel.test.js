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
  URL,
  foreignRates: JSON.parse(fs.readFileSync("src/foreign.json", "utf8")),
};
const { run, annual, overlap, init, rates, draft, report } = vm.runInNewContext(
  fs.readFileSync("src/jobs.js", "utf8") +
    "\n" +
    fs.readFileSync("src/rules.js", "utf8") +
    "\n" +
    fs.readFileSync("src/travel.js", "utf8") +
    "\n" +
    fs.readFileSync("src/declaration.js", "utf8") +
    "\n" +
    app +
    "\n({run:travelResult, annual:passes=>{db={...seed(),passes}; year=2026; return annualReport()},overlap,init:(y,params)=>{year=y;db={...seed(),...params};upgradeLockedReports()},rates:usableRates,draft:travelDraft,report:annualReport})",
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
    calc({}, { d: "2024-01-01" }),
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

test("2025 har egen årsgräns, två halva dagar och separat logi", () => {
  const passes = Array.from({ length: 100 }, (_, i) => ({
    ...p,
    id: i + 1,
    d: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    travel: v,
  }));
  init(2025, { passes: [...passes, { ...p, id: 101, travel: v }] });
  const a = report();
  assert.equal(a.gross, 16000);
  assert.equal(a.threshold, 11000);
  assert.equal(a.net, 5000);
  assert.equal(a.trips, 29000);
  assert.equal(a.months[1].trips, 28 * 290);
  assert.equal(calc({ lodging: "flat" }, passes[0]).service.total, 435);
  assert.equal(
    calc({ depart: "11:30" }, { ...passes[0], start: "11:30" }).service.total,
    435,
  );
  assert.equal(calc().service.total, 300);
  init(2025, {
    passes: passes
      .slice(0, 55)
      .map((x) => ({ ...x, travel: { ...v, km: "40" } })),
  });
  assert.equal(report().gross, 11000);
  assert.equal(report().net, 0);
});
test("2025 behåller egna regler, utkast och tidigare låsta underlag", () => {
  init(2025, {});
  const own = { ...rates(2025), half: 140 };
  init(2025, { rules: { 2025: own } });
  assert.equal(calc({}, { d: "2025-01-01" }).service.total, 280);
  init(2025, { rules: { 2025: { ...own, verified: false } } });
  assert.equal(rates(2025), null);
  init(2025, { locked: [2025], reports: { 2025: { year: 2025, net: null } } });
  assert.equal(report().rule, null);
  assert.equal(report().sources.length, 4);
  init(2025, {});
});

test("Årsregler för 2027 och eget testår med separat schablon", () => {
  const example = {
    verified: true,
    perMil: 31.5,
    threshold: 10000,
    day: 350,
    half: 175,
    night: 175,
  };
  init(2028, { rules: { 2028: example } });
  assert.equal(rates(2027).threshold, 15000);
  assert.equal(rates(2027).perMil, 25);
  assert.equal(rates(2029), null);
  const x = run(
    { ...p, d: "2028-03-19" },
    { ...v, lodging: "flat" },
    "2029-01-03T08:00",
  );
  assert.equal(x.commute.total, 201.6);
  assert.equal(x.service.total, 525);
  assert.equal(
    run({ ...p, d: "2027-12-31" }, v, "2028-01-01T10:00").service.state,
    "gold",
  );
  init(2027, { rules: { 2027: { ...example, verified: false } } });
  assert.equal(rates(2027), null);
  assert.equal(report().net, null);
});
test("Förval fyller tomma äldre turer och lämnar bekräftade resor orörda", () => {
  const t = { id: 1, travel: { km: "", legs: "", method: "", service: "no" } };
  init(2027, { commute: { km: "22", legs: "2", method: "car" }, tours: [t] });
  assert.equal(draft({ ...p, t: 1 }).km, "22");
  assert.equal(draft({ ...p, t: 1, travel: v }).km, "32");
  assert.equal(draft({ ...p, t: 1, previousTravel: { km: "41" } }).km, "41");
  assert.equal(draft({ ...p, t: 1 }).service, "no");
});
test("Äldre årslås behåller 2026 års regler och kontrollerar saknade underlag", () => {
  init(2026, {
    locked: [2026],
    reports: { 2026: { net: 40, year: 2026, gross: 15040 } },
  });
  assert.equal(report().gross, 15040);
  assert.equal(report().sources.length, 5);
  assert.equal(report().rule.half, 150);
  init(2027, { locked: [2027], reports: { 2027: { net: null, year: 2027 } } });
  assert.equal(report().rule, null);
  assert.equal(report().sources.length, 4);
  init(2026, { locked: [2026] });
  assert.equal(report().missing, true);
  assert.equal(rates(2026), null);
});
test("Förslag på inrikesresor följer passet utan att skriva över sparade tider", () => {
  init(2026, {});
  const night = draft(p);
  assert.equal(night.service, "yes");
  assert.equal(night.depart, "17:00");
  assert.equal(night.back, "07:00");
  assert.equal(night.nextDay, "1");
  assert.equal(draft({ ...p, start: "06:00" }).nextDay, "0");
  init(2026, { timeDefault: "manual", serviceDefault: "" });
  assert.equal(draft(p).depart, undefined);
  assert.equal(draft(p).service, "");
  init(2026, {
    tours: [
      {
        id: 1,
        travel: { service: "no", depart: "17:30", back: "06:30", nextDay: "1" },
      },
    ],
  });
  const saved = draft({ ...p, t: 1 });
  assert.equal(saved.depart, "17:30");
  assert.equal(saved.back, "06:30");
  assert.equal(saved.service, "no");
  init(2026, { tours: [{ id: 1, travel: { service: "" } }] });
  assert.equal(draft({ ...p, t: 1 }).service, "");
});

test("Redan godkänd januari räknas direkt, med separata villkor för 2.1 och 2.2", () => {
  const passes = [
    p,
    { ...p, id: 2, d: "2026-01-05", end: "06:00" },
    { ...p, id: 3, d: "2026-01-06", end: "05:59" },
    { ...p, id: 4, d: "2026-01-07", start: "07:00", end: "16:00" },
    ...["KO", "TB", "SJ"].map((code, i) => ({
      ...p,
      code,
      id: i + 5,
      d: "2026-01-" + (10 + i),
      vakt: "123",
    })),
  ];
  init(2026, { passes });
  const first = report().months[0];
  assert.equal(first.pending, 0);
  assert.equal(first.missingKm, 4);
  assert.equal(first.nights, 2);
  assert.equal(first.estimatedTrips, 0);
  assert.equal(first.trips, 600);
  init(2026, { passes, commute: { km: "32" } });
  assert.equal(report().estimatedGross, 640);
  assert.equal(report().gross, 0);
  init(2026, { passes, truckNights: { 2026: true } });
  assert.equal(report().trips, 600);
  init(2026, { passes, commute: { legs: "2", km: "32", method: "missing" } });
  assert.equal(report().gross, 640);
  assert.equal(report().trips, 600);
  init(2026, {
    passes,
    truckNights: { 2026: true },
    commute: { legs: "2", km: "32", method: "missing" },
  });
  const a = report();
  assert.equal(a.pending, 0);
  assert.equal(a.gross, 640);
  assert.equal(a.net, 0);
  assert.equal(a.trips, 600);
  assert.equal(a.estimatedTrips, 0);
  assert.ok(passes.every((pass) => !pass.travel));
});

test("Egna avvikelser, ändrade pass och korta avstånd hanteras separat", () => {
  const options = {
    truckNights: { 2026: true },
    commute: { legs: "2", km: "32", method: "missing" },
  };
  init(2026, {
    ...options,
    passes: [
      { ...p, travel: { legs: "0", service: "no" } },
      { ...p, id: 2, d: "2026-01-05", previousTravel: v },
      { ...p, id: 3, d: "2026-01-06", travel: { ...v, baseKm: "50" } },
      { ...p, id: 4, d: "2026-01-07", travel: { ...v, extra: "no" } },
      { ...p, id: 5, d: "2026-01-09", travel: { ...v, meals: "free" } },
      { ...p, id: 6, d: "2026-01-10", done: false },
      { ...p, id: 7, d: "2026-01-11", travel: { ...v, allowance: "taxFree" } },
      {
        ...p,
        id: 8,
        d: "2026-01-12",
        blocks: [
          { code: "AR", minutes: 720 },
          { code: "TB", minutes: 120 },
        ],
        work: 720,
      },
    ],
  });
  const a = report();
  assert.equal(a.trips, 300);
  assert.equal(a.estimatedTrips, 0);
  assert.equal(a.items[3].service.total, 300);
  assert.equal(a.items.filter((x) => x.service.total).length, 1);
  assert.equal(a.scheduledTrips, 300);
  assert.equal(a.items[0].commute.total, 0);
  assert.equal(a.items[1].commute.total, 0);
  assert.equal(a.items[1].service.state, "gold");
  assert.equal(a.items[2].commute.total, 160);
});

test("Turens tomma uppgifter ärver resvägen. Gammalt årsval stoppar inte 2.2", () => {
  const params = {
    passes: [{ ...p, t: 1 }],
    tours: [{ id: 1, travel: { km: "", legs: "2", method: "" } }],
    commute: { method: "missing", km: "32" },
    truckNights: { 2026: false },
  };
  init(2026, params);
  assert.equal(report().gross, 160);
  assert.equal(report().trips, 300);
  assert.equal(report().estimatedTrips, 0);
  init(2026, {
    ...params,
    truckNights: { 2026: true },
    passes: [{ ...p, code: "ANNAN" }],
  });
  assert.equal(report().trips, 0);
  assert.equal(calc({ km: "4", saved: "" }).commute.state, "red");
  assert.equal(calc({ homeKm: "0" }).service.state, "red");
});

test("Gamla kombinerade svar på pass och turer hindrar inte nattarbete", () => {
  const passes = Array.from({ length: 10 }, (_, i) => ({
    ...p,
    id: i + 1,
    d: "2026-01-" + String(i + 1).padStart(2, "0"),
    t: i > 1 ? 1 : -1,
  }));
  passes[9].travel = { ...v, extra: "no" };
  const tours = [{ id: 1, travel: { extra: "no", service: "yes" } }];
  for (const truckNights of [undefined, { 2026: false }, { 2026: true }]) {
    init(2026, { passes, tours, truckNights });
    const a = report();
    assert.equal(a.months[0].nights, 10);
    assert.equal(a.months[0].scheduledTrips, 3000);
    assert.equal(a.scheduledTrips, 3000);
    assert.equal(a.trips, 3000);
    assert.equal(a.estimatedTrips, 0);
    assert.equal(a.pending, 0);
    assert.equal(a.months[1].scheduledTrips, 0);
    assert.equal(passes[9].travel.extra, "no");
  }
  assert.equal(calc({ extra: "" }).service.total, 300);
  assert.equal(
    calc({ extra: "no", service: "no" }).service.estimate,
    undefined,
  );
  assert.equal(calc({ extra: "no", baseKm: "25" }).service.estimate, undefined);
});

test("Gemensamt årsunderlag har en gräns och jobbets egna resor och turer", () => {
  const commute = { legs: "2", km: "32", method: "missing" };
  const other = {
    id: 2,
    profile: "Jobb B",
    company: "Andra",
    commute: { ...commute, km: "12" },
  };
  const settings = {
    company: "Första",
    commute,
    jobs: [other],
    tours: [
      {
        id: 1,
        num: "01",
        name: "Tur A",
        days: "Alla dagar",
        travel: { service: "no" },
      },
      { id: 2, jobId: 2, num: "01", name: "Tur B", days: "Alla dagar" },
    ],
  };
  const passes = Array.from({ length: 80 }, (_, i) =>
    new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
  ).flatMap((d, i) => [
    { ...p, d, id: i * 2 + 1, vakt: "01", start: "08:00", end: "12:00" },
    { ...p, d, id: i * 2 + 2, vakt: "01", jobId: 2 },
  ]);
  init(2026, { ...settings, passes });
  const a = report();
  assert.equal(a.gross, 17600);
  assert.equal(a.net, 2600);
  assert.equal(a.trips, 24000);
  assert.equal(a.items[0].travel.place, "Tur A");
  assert.equal(a.items[1].travel.place, "Tur B");
  assert.equal(a.items[0].commute.total, 160);
  assert.equal(a.items[1].commute.total, 60);
  assert.equal(a.pending, 0);
  init(2026, {
    ...settings,
    jobs: [{ ...other, company: "Första" }],
    passes: passes.slice(0, 2),
  });
  assert.equal(report().pending, 2);
});

test("Turens reseval följer startdagen för nattpass och äldre veckodagsval", () => {
  const t = {
    id: 1,
    num: "001",
    days: ["Fredag", "Söndag"],
    travel: { service: "no" },
  };
  init(2026, { tours: [t] });
  const service = (d) => draft({ ...p, vakt: "001", d }).service;
  assert.equal(service("2026-03-06"), "no");
  assert.equal(service("2026-03-07"), "yes");
  assert.equal(service("2026-03-08"), "no");
  t.days = "Söndag";
  assert.equal(service("2026-03-06"), "yes");
  assert.equal(service("2026-03-08"), "no");
  t.days = "Alla dagar";
  assert.equal(service("2026-03-07"), "no");
});

test("Vanliga nattpass behöver ingen dygnsvila under resan. Egna undantag och låsta år ligger kvar", () => {
  const overnight = {
    ...p,
    start: "19:30",
    end: "06:01",
    travel: { extra: "no" },
  };
  const passes = [
    overnight,
    { ...overnight, id: 2, d: "2026-02-01", end: "06:00", code: "ÖT" },
    { ...overnight, id: 3, d: "2026-03-01", end: "05:59" },
    { ...overnight, id: 4, d: "2026-03-02", start: "01:00", end: "08:00" },
    {
      ...overnight,
      id: 5,
      d: "2026-03-03",
      travel: { extra: "no", service: "no" },
    },
    {
      ...overnight,
      id: 6,
      d: "2026-03-04",
      travel: { extra: "no", homeKm: "50" },
    },
    {
      ...overnight,
      id: 7,
      d: "2026-03-05",
      travel: { ...v, extra: "no", depart: "19:30", back: "05:59" },
    },
    { ...overnight, id: 8, d: "2026-03-06", done: false },
    { ...overnight, id: 9, d: "2026-03-07", start: "00:00", end: "06:10" },
  ];
  init(2026, { passes });
  const a = report();
  assert.equal(a.trips, 600);
  assert.equal(a.months[0].trips, 300);
  assert.equal(a.months[1].trips, 300);
  assert.equal(a.months[2].trips, 0);
  assert.equal(a.items[8].service.state, "gold");
  assert.equal(a.items[4].service.state, "muted");
  assert.equal(a.items[5].service.state, "red");
  assert.ok(a.items[2].service.reason.includes("06.00"));
  assert.equal(calc({ extra: "no", service: "no" }).service.total, 0);
  const old = { ...a, trips: 0, estimatedTrips: 600 };
  init(2026, { passes, locked: [2026], reports: { 2026: old } });
  assert.equal(report(), old);
  assert.equal(report().trips, 0);
});

test("En äldre ofullständig avvikelse behåller turens resevillkor", () => {
  const item = { ...p, t: 1, travel: { extra: "no" } };
  for (const travel of [
    { service: "no" },
    { homeKm: "30" },
    { baseKm: "50" },
    { meals: "free" },
    { allowance: "taxFree" },
    { depart: "18:05", back: "05:59", nextDay: "1" },
  ]) {
    init(2026, { passes: [item], tours: [{ id: 1, travel }] });
    assert.equal(report().trips, 0);
  }
  init(2026, {
    passes: [{ ...item, travel: { ...item.travel, homeKm: "90" } }],
    tours: [{ id: 1, travel: { homeKm: "30" } }],
  });
  assert.equal(report().trips, 300);
});

const norway = {
  service: "abroad",
  country: "Norge",
  outbound: "20:00",
  inbound: "04:30",
};
test("En utresa och en hemresa, med nytt landsval för varje dag 06–24", () => {
  init(2026, {});
  const night = { start: "19:00", end: "07:00" };
  const abroad = (change = {}, pass = {}) =>
    calc(
      { ...norway, depart: "19:00", back: "07:00", ...change },
      { ...night, ...pass },
    ).service;
  const mixed = abroad();
  assert.equal(mixed.total, 527 + 150);
  assert.match(mixed.reason, /Norge 527 kr.*Sverige 150 kr/);
  assert.equal(abroad({ outbound: "23:00" }).total, 300);
  assert.equal(abroad({ inbound: "06:45" }).total, 1054);
  assert.equal(
    abroad({ outbound: "23:00", inbound: "06:45" }).total,
    150 + 527,
  );
  assert.equal(
    abroad({ outbound: "00:15", inbound: "06:45" }).total,
    150 + 527,
  );
  assert.equal(abroad({ inbound: "06:45", lodging: "flat" }).total, 1054 + 527);
  assert.equal(abroad({ lodging: "flat" }).state, "gold");
  assert.equal(abroad({ lodging: "actual", cost: "195" }).total, 677 + 195);
  assert.equal(
    abroad({ depart: "11:00", outbound: "12:00" }, { start: "11:00" }).total,
    1054 + 150,
  );
  assert.equal(
    abroad({ depart: "12:00", outbound: "12:30" }, { start: "12:00" }).total,
    527 + 150,
  );
  assert.equal(abroad({ country: "Danmark" }).total, 613 + 150);
  assert.equal(abroad({}, { d: "2025-01-03" }).total, 547.5 + 145);
  assert.equal(
    run(
      { ...p, d: "2027-01-03" },
      { ...v, ...norway, back: "07:00" },
      "2028-01-01T10:00",
    ).service.total,
    635.5 + 150,
  );
});
test("Utrikes undantag kräver granskning utan att stoppa 2.1", () => {
  init(2026, {});
  for (const override of [
    { country: "" },
    { country: "Okänt" },
    { complexTrip: true },
    { inbound: "" },
    { outbound: "12:00" },
    { outbound: "05:00" },
    { inbound: "07:10" },
    { outbound: "20:45" },
    { inbound: "06:30" },
    { back: "06:00" },
    { inbound: "20:00" },
    { meals: "lunch" },
    { allowance: "partial" },
  ]) {
    const x = calc({ ...norway, back: "07:00", ...override });
    assert.equal(x.service.state, "gold", JSON.stringify(override));
    assert.equal(x.service.total, 0);
    assert.equal(x.commute.total, 160);
  }
  for (const override of [
    { homeKm: "50" },
    { baseKm: "50" },
    { back: "05:59" },
    { service: "no" },
  ])
    assert.equal(calc({ ...norway, ...override }).service.total, 0);
  for (const code of ["TB", "KO", "SJ", "LE"])
    assert.equal(calc(norway, { code }).service.total, 0);
});
test("Egen utrikesresa, turens gränstider, avvikelse och låsta belopp", () => {
  const t = { id: 1, travel: norway };
  const item = { ...p, t: 1 };
  init(2026, { tours: [t], passes: [item] });
  const a = report();
  assert.equal(a.trips, 677);
  assert.ok(a.sources.some((x) => x.label.includes("Normalbelopp")));
  init(2026, { tours: [t], passes: [{ ...item, route: { service: "yes" } }] });
  assert.equal(report().trips, 300);
  init(2026, {
    tours: [t],
    passes: [{ ...item, route: { ...norway, country: "Danmark" } }],
  });
  assert.equal(report().trips, 763);
  init(2026, { locked: [2026], reports: { 2026: a }, passes: [p] });
  assert.equal(report().trips, 677);
  init(2028, {
    rules: {
      2028: {
        verified: true,
        day: 300,
        half: 150,
        night: 150,
        perMil: 25,
        threshold: 15000,
      },
    },
  });
  const x = run(
    { ...p, d: "2028-01-03" },
    { ...v, ...norway, back: "07:00" },
    "2029-01-02T10:00",
  );
  assert.equal(x.service.state, "gold");
  assert.match(x.service.reason, /normalbelopp/);
  init(2026, {});
});
