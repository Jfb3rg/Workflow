const rateLabels = {
  perMil: "Egen bil, kr/mil",
  threshold: "Årsgräns för arbetsresor, kr",
  day: "Hel dag, kr",
  half: "Halv dag, kr",
  night: "Nattschablon för logi, kr",
};
const builtInRules = {
  2025: {
    perMil: 25,
    threshold: 11000,
    day: 290,
    half: 145,
    night: 145,
    verified: true,
  },
  2026: {
    perMil: 25,
    threshold: 15000,
    day: 300,
    half: 150,
    night: 150,
    verified: true,
  },
  2027: {
    perMil: 25,
    threshold: 15000,
    day: 300,
    half: 150,
    night: 150,
    verified: true,
  },
};
function ruleYears() {
  return [
    ...new Set([
      ...Object.keys(builtInRules),
      ...Object.keys(db.rules ?? {}),
      ...db.locked.map(String),
    ]),
  ]
    .map(Number)
    .filter((y) => Number.isInteger(y) && y >= 2000 && y < 2100)
    .sort((a, b) => a - b);
}
function upgradeLockedReports() {
  // Bara 2026 hade inbyggda belopp innan årsunderlagen fick egna belopp och källor.
  for (const y of db.locked) {
    const saved = db.reports?.[y];
    if (!saved) continue;
    if (!("rule" in saved))
      saved.rule =
        y === 2026 && saved.net != null ? { ...builtInRules[2026] } : null;
    if (!saved.sources) saved.sources = yearSources(y, saved.rule, true);
  }
}
function yearRule(y) {
  if (db?.locked.includes(+y)) return db.reports?.[y]?.rule ?? null;
  return db?.rules?.[y] ?? builtInRules[y];
}
function usableRates(y) {
  const r = yearRule(y);
  return r?.verified &&
    Object.keys(rateLabels).every((k) => Number.isFinite(r[k]) && r[k] >= 0)
    ? r
    : null;
}
function sourceURL(url) {
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.href.length <= 2048
    )
      return u.href;
  } catch {}
  return "";
}
function yearSources(y, rule, legacy = false, foreign = false) {
  const links = [
    {
      group: "commute",
      label: "Reseavdrag och beloppsgränser",
      url: taxSources.commute,
    },
    {
      group: "commute",
      label: "Tidsvinst vid skiftarbete",
      url: taxSources.shifts,
    },
    {
      group: "service",
      label: "Traktamente och schablonbelopp",
      url: taxSources.trips,
    },
    {
      group: "general",
      label: "Så fyller du i punkt 2.1 och 2.2",
      url: taxSources.declaration,
    },
  ];
  if (!legacy)
    links.push({
      group: "service",
      label: "Nattarbete på tjänsteresa · 00–06",
      url: "https://www4.skatteverket.se/rattsligvagledning/edition/2026.12/327486.html",
    });
  // Äldre låsta år hade endast en årsspecifik broschyr för 2026.
  if (taxSources.guides[y] && (!legacy || +y === 2026))
    links.push({
      group: "service",
      label: "Utan dagtraktamente · " + y + " (PDF, s. 11)",
      url: taxSources.guides[y],
    });
  if (!legacy && taxSources.amounts[y])
    links.push({
      group: "general",
      label: "Belopp och procent för " + y,
      url: taxSources.amounts[y],
    });
  if (foreign && taxSources.foreign[y]) {
    links.push({
      group: "service",
      label: "Normalbelopp för utrikesresor · " + y,
      url: taxSources.foreign[y],
    });
    if (taxSources.guides[y])
      links.push({
        group: "service",
        label: "Tid i flera länder · " + y + " (PDF, s. 6)",
        url: taxSources.guides[y].replace("#page=11", "#page=6"),
      });
  }
  for (const entry of rule?.links ?? []) {
    const url = sourceURL(entry);
    if (url)
      links.push({
        group: "general",
        label: "Egen källa " + y + " · " + new URL(url).hostname,
        custom: true,
        url,
      });
  }
  return links;
}
function ruleStatus(y) {
  if (db.locked.includes(y)) return tag("Låst", "muted", "lock-keyhole");
  if (!usableRates(y)) return tag("Utkast", "gold");
  return db.rules?.[y]
    ? tag("Egen · kontrollerad", "green")
    : tag("Inbyggd", "green");
}
function rulesPanel() {
  return `<section id="rules" class="card pad stack"><div class="between wrap"><h2>Skatteregler</h2>
    ${B("rule:new", "Lägg till inkomstår", "plus", "btn primary")}</div>
    <p class="sub">Du kan ändra beloppen för varje år. Ändringar i själva lagstiftningen eller beräkningsmetoden kan fortfarande kräva en programuppdatering.</p>
    <div>${ruleYears()
      .map((y) =>
        B(
          "rule:" + y,
          "<b>" +
            y +
            '</b><span class="grow">' +
            ruleStatus(y) +
            "</span>" +
            I("chevron-right"),
          "",
          "row full",
        ),
      )
      .join("")}</div></section>`;
}
function editRule(y) {
  const existing = ruleYears().includes(y);
  if (!y) {
    y = +today.slice(0, 4);
    while (ruleYears().includes(y) && y < 2099) y++;
  }
  const lockedYear = db.locked.includes(y);
  const r = existing ? yearRule(y) : null;
  const inputs = Object.entries(rateLabels)
    .map(([key, title]) =>
      field(
        key,
        title,
        r?.[key],
        "number",
        'required min="0" step="0.01" inputmode="decimal"',
      ),
    )
    .join("");
  const links = esc((r?.links ?? []).join("\n"));
  const body =
    field(
      "incomeYear",
      "Inkomstår",
      y,
      "number",
      'required min="2000" max="2099" inputmode="numeric"' +
        (existing ? " readonly" : ""),
    ) +
    (!existing
      ? B("copy-rates", "Kopiera föregående års belopp", "copy")
      : "") +
    '<small id="rate-hint" role="status"></small>' +
    inputs +
    '<label class="field">Egna källor · en HTTPS-länk per rad<textarea name="links" rows="3" placeholder="https://www.skatteverket.se/">' +
    links +
    "</textarea></label>" +
    box(
      "verified",
      "Jag har kontrollerat beloppen och villkoren för det valda året.",
      !!r?.verified,
    ) +
    '<p class="sub">Utkast används inte i beräkningarna. Ändringar räknar om öppna underlag för detta år.</p>';
  const content = lockedYear
    ? '<p class="info gold">Året är låst. Öppna Deklaration för att se underlaget eller låsa upp året.</p>'
    : form("rule", body, existing ? y : "");
  show(
    existing ? "Skatteregler " + y : "Lägg till inkomstår",
    content,
    B("close", lockedYear ? "Stäng" : "Avbryt") +
      (lockedYear ? "" : submit("Spara år")),
  );
}
function copyRates() {
  const f = $("#edit").elements;
  const y = Number(f.incomeYear.value);
  const prior = yearRule(y - 1);
  if (!prior)
    return ($("#rate-hint").textContent = "Föregående års belopp saknas.");
  for (const key of Object.keys(rateLabels)) f[key].value = prior[key];
  f.verified.checked = false;
  $("#rate-hint").textContent =
    "Belopp kopierade från " + (y - 1) + ". Kontrollera dem för " + y + ".";
}
function saveRule(v, id, fail) {
  const y = Number(v.incomeYear);
  if (!Number.isInteger(y) || y < 2000 || y > 2099 || (id && +id !== y))
    return fail("Ange ett giltigt inkomstår.");
  if (db.locked.includes(y)) return fail("Året är låst.");
  if (!id && ruleYears().includes(y))
    return fail("Året finns redan. Öppna det under Skatteregler.");
  const links = v.links
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map(sourceURL);
  if (links.some((x) => !x))
    return fail("Ange fullständiga HTTPS-länkar utan inloggningsuppgifter.");
  const r = { verified: !!v.verified, links: [...new Set(links)] };
  for (const key of Object.keys(rateLabels)) {
    const n = Number(v[key]);
    if (
      !v[key] ||
      n < 0 ||
      !Number.isSafeInteger(Math.round(n * 100)) ||
      moneyRound(n) !== n
    )
      return fail("Ange belopp i kronor med högst två decimaler.");
    r[key] = n;
  }
  return update(
    r.verified ? "Årets belopp har sparats." : "Sparat som utkast.",
    () => {
      db.rules ??= {};
      db.rules[y] = r;
    },
  );
}
