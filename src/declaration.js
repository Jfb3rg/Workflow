function stockholmNow() {
  return new Date()
    .toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" })
    .slice(0, 16)
    .replace(" ", "T");
}
function travelInputs(v) {
  const num = (key, title, step = "0.1") =>
    field(
      key,
      title,
      v[key],
      "number",
      'min="0" max="99999" step="' + step + '" inputmode="decimal"',
    );
  const choice = (key, title, choices) =>
    select(key, title, choices, v[key] ?? "");
  return { num, choice };
}
function commuteFields(v) {
  const { num, choice } = travelInputs(v);
  return (
    choice("legs", "Resa per pass", [
      ["", "Välj"],
      ["2", "Tur och retur"],
      ["1", "Enkel resa"],
      ["0", "Ingen resa"],
    ]) +
    choice("method", "Färdsätt", [
      ["", "Välj"],
      ["estimate", "Egen bil – beräknad resekostnad"],
      ["car", "Egen bil · tidsvinst"],
      ["missing", "Egen bil · kollektivtrafik saknas minst 2 km"],
      ["transit", "Kollektivtrafik"],
      ["other", "Annat · manuell kontroll"],
    ]) +
    num("km", "Km hemifrån till jobbet · enkel väg") +
    num("saved", "Regelbunden tidsvinst per arbetsdag, minuter", "1") +
    num(
      "fare",
      "Biljetter för passet, kr (räkna varje kostnad en gång)",
      "0.01",
    )
  );
}
function usualCommute(job) {
  const c = job.commute ?? {};
  return { ...c, legs: c.legs || "2", method: c.method || "estimate" };
}
function usualFields(job) {
  return `<div class="stack travel-fields">
    <h3>2.1 · Till och från jobbet</h3>
    ${commuteFields(usualCommute(job))}
    <small class="carHint">Välj vilket bilvillkor du uppfyller för att ta med beloppet i årsunderlaget.</small>
    </div>
    <hr><h3>2.2 · Nattjobb med lastbil</h3>
    <small>Godkända pass som täcker hela 00–06 räknas automatiskt. Inrikes, passets tider och inget traktamente är förvalda.</small>
    <details class="tour-travel" ${job.serviceDefault === "no" || job.serviceDefault === "" || job.timeDefault === "manual" || job.allowance !== "none" ? "open" : ""}><summary>Andra resevillkor</summary><div class="stack">
    ${select(
      "serviceDefault",
      "Tjänsteresa",
      [
        ["yes", "Inrikes"],
        ["no", "Ingen tjänsteresa"],
        ["", "Välj per resa"],
      ],
      job.serviceDefault ?? "yes",
    )}
    ${select(
      "timeDefault",
      "Avresa och återkomst",
      [
        ["shift", "Använd passets tider"],
        ["manual", "Ange separat"],
      ],
      job.timeDefault ?? "shift",
    )}
    ${select("allowance", "Traktamente från arbetsgivaren", allowanceOptions, job.allowance)}
    </div></details>
    <small>Resvägen gäller jobbets alla öppna år. Egna uppgifter på turer och pass har företräde.</small>`;
}
function showUsual(id) {
  show(
    "Mina resor" + (multiJob() ? " · " + esc(jobName(id)) : ""),
    form("usual", usualFields(jobSettings(id))),
    B("close", "Avbryt") + submit("Spara och räkna om"),
  );
  $("#edit").dataset.job = id;
  filterTravelFields($("#edit"));
}
function travelFields(v, actual) {
  const { num, choice } = travelInputs(v);
  const pair = (a, b) => '<div class="pair">' + a + b + "</div>";
  const maybe = [
    ["", "Kontrollera"],
    ["yes", "Ja"],
    ["no", "Nej"],
  ];
  return (
    '<div class="stack travel-fields"><h3>2.1 · Till och från arbetet</h3>' +
    commuteFields(v) +
    "<hr><h3>2.2 · Tjänsteresa i Sverige</h3>" +
    choice("service", "Inrikes tjänsteresa", maybe) +
    (actual
      ? '<details class="tour-travel special-trip"><summary>Andra tider, avstånd eller kostnader</summary><div class="stack">'
      : "<small>Lämna tiderna tomma för att följa passet enligt din profil.</small>") +
    (actual
      ? field("place", "Resmål", v.place, "text", 'maxlength="60"')
      : "") +
    field("purpose", "Syfte med resan", v.purpose, "text", 'maxlength="80"') +
    pair(
      field("depart", "Avresa", v.depart, "time"),
      field("back", "Återkomst", v.back, "time"),
    ) +
    choice("nextDay", "Återkomst", [
      ["1", "Nästa dag"],
      ["0", "Samma dag"],
    ]) +
    "<small>Avresa på passets startdatum. Ange turens verkliga tider och avstånd till resmålet.</small>" +
    pair(
      num("homeKm", "Från hemmet, km"),
      num("baseKm", "Från tjänstestället, km"),
    ) +
    choice("allowance", "Traktamente", allowanceOptions) +
    choice("meals", "Fria måltider", [
      ["", "Kontrollera"],
      ["none", "Inga"],
      ["free", "Ja · manuell kontroll"],
    ]) +
    choice("lodging", "Logi", [
      ["", "Kontrollera"],
      ["none", "Ingen egen kostnad"],
      ["actual", "Egen kostnad med underlag"],
      ["flat", "Egen kostnad, belopp kan inte styrkas"],
    ]) +
    num("cost", "Egen logikostnad med underlag, kr", "0.01") +
    (actual ? "</div></details>" : "") +
    "</div>"
  );
}
function filterTravelFields(f) {
  const c = f.elements;
  const hide = (keys, hidden) => {
    for (const key of keys) {
      const el = c[key];
      if (el) el.closest("label").style.display = hidden ? "none" : "";
    }
  };

  hide(["method", "km"], c.legs.value === "0");
  hide(["saved"], c.legs.value === "0" || c.method.value !== "car");
  hide(["fare"], c.legs.value === "0" || c.method.value !== "transit");
  const hint = f.querySelector(".carHint");
  if (hint) hint.hidden = c.method.value !== "estimate" || c.legs.value === "0";
  if (!c.service) return;
  const noTrip = c.service.value !== "yes";
  const special = f.querySelector(".special-trip");
  if (special) special.hidden = noTrip;
  hide(
    ["place", "purpose", "nextDay", "allowance", "meals", "lodging"],
    noTrip,
  );
  hide(["cost"], noTrip || c.lodging.value !== "actual");
  for (const el of f.querySelectorAll(
    ".travel-fields .pair,.travel-fields small",
  ))
    el.style.display = noTrip ? "none" : "";
}
function matchedTour(p) {
  return tour(p) || tourForDate(jobId(p), p.vakt, p.d);
}
const commuteKeys = ["legs", "method", "km", "saved", "fare"];
function withCommute(values, defaults) {
  const result = { ...values };
  if (!result.km && result.method === "estimate") delete result.method;
  for (const key of commuteKeys) {
    if (!result[key]) result[key] = defaults[key];
  }
  return result;
}
function tourDefaults(t, id = jobId(t)) {
  const job = jobSettings(id);
  return withCommute(
    {
      service: job.serviceDefault ?? "yes",
      allowance: job.allowance ?? "none",
      ...t?.travel,
    },
    usualCommute(job),
  );
}
function travelDraft(p) {
  const t = matchedTour(p);
  if (p.previousTravel && !p.travel) return p.previousTravel;
  const defaults = tourDefaults(t, jobId(p));
  // Äldre sparade avvikelser kan sakna fält. Behåll uttryckliga val och tider.
  const draft = p.travel
    ? withCommute({ ...defaults, ...p.travel }, defaults)
    : { place: t?.name, ...defaults };
  if (
    jobSettings(jobId(p)).timeDefault !== "manual" &&
    (!p.travel || (p.travel.depart == null && p.travel.back == null)) &&
    !draft.depart &&
    !draft.back
  ) {
    draft.depart = p.start;
    draft.back = p.end;
    draft.nextDay = p.end < p.start ? "1" : "0";
  }
  return draft;
}
function severalPasses(p, sameEmployer = false) {
  // Resan hemifrån är knuten till jobbet. Två jobb kan ha samma arbetsgivare.
  const company = (x) =>
    jobSettings(jobId(x)).company?.trim().toLocaleLowerCase("sv");
  return db.passes.some(
    (q) =>
      q.id !== p.id &&
      q.d === p.d &&
      !off(q) &&
      (!sameEmployer ||
        (q.done &&
          (jobId(q) === jobId(p) ||
            (company(p) && company(p) === company(q))))),
  );
}
// En bekräftelse gäller även äldre pass. Härled resorna utan att skriva i schemat.
function passTravel(p, now) {
  const travel =
    p.done && !p.previousTravel && !off(p) ? travelDraft(p) : undefined;
  const result = travelResult(p, travel, now, severalPasses(p, true));
  return { travel, ...result };
}
function resultLine(title, r) {
  return `<div><div class="between wrap"><b>${title}</b>${taxTag(r)}</div><small>${esc(r.reason)}</small></div>`;
}
function taxTag(r) {
  if (r.state === "estimate")
    return tag(
      r.estimate ? cash(r.estimate) + " · uppskattat" : "Ange km",
      "blue",
    );
  return tag(
    r.state === "green"
      ? cash(r.total)
      : {
          gold: "Granska",
          red: "Ej avdrag",
          muted: "Ingen resa",
          future: "Kommande",
        }[r.state],
    r.state === "future" ? "blue" : r.state,
  );
}
function showTravel(p) {
  if (!p || off(p) || locked(p.d)) return;
  const mixed =
    sourceActive(p) && p.blocks.some((b) => absenceCodes.includes(b.code));
  show(
    "Resor · " + esc(p.d + jobSuffix(p)),
    "<b>" +
      name(p) +
      " · " +
      times(p) +
      "</b>" +
      (p.previousTravel
        ? '<div class="info gold">Passet har ändrats. Kontrollera dina tidigare reseuppgifter innan du bekräftar dem igen.</div>'
        : "") +
      (mixed
        ? '<div class="info gold">Passet innehåller frånvaro. Kontrollera de verkliga restiderna.</div>' +
          sourceLines(p)
        : "") +
      form(
        "travel",
        '<div class="stack account" id="trip-math" aria-live="polite"></div>' +
          travelFields(travelDraft(p), true) +
          "<small>Spara bara avvikelser från dina vanliga resor.</small>" +
          (mixed
            ? box(
                "checkedAbsence",
                "Jag har kontrollerat resorna mot frånvaron.",
              )
            : ""),
        p.id,
      ),
    B("close", "Avbryt") + submit("Spara avvikelse"),
  );
  filterTravelFields($("#edit"));
  previewTravel();
}
function previewTravel() {
  const f = $("#edit"),
    p = find(f.dataset.id);
  const x = travelResult(
    p,
    Object.fromEntries(new FormData(f)),
    stockholmNow(),
    severalPasses(p, true),
  );
  $("#trip-math").innerHTML =
    resultLine("2.1 Arbetsresor", x.commute) +
    resultLine("2.2 Tjänsteresor", x.service);
}
const travelTotals = (list) => ({
  work: sum(list, (x) => x.work),
  gross: moneyRound(sum(list, (x) => x.commute.total)),
  trips: moneyRound(sum(list, (x) => x.service.total)),
  estimatedGross: moneyRound(sum(list, (x) => x.commute.estimate || 0)),
  estimatedTrips: moneyRound(sum(list, (x) => x.service.estimate || 0)),
  scheduledTrips: moneyRound(
    sum(list, (x) => x.service.total + (x.service.estimate || 0)),
  ),
  missingKm: list.filter(
    (x) => x.commute.state === "estimate" && !positive(x.travel.km),
  ).length,
  nights: list.filter(
    (x) => x.service.state === "green" || x.service.state === "estimate",
  ).length,
  pending: list.filter(
    (x) => x.commute.state === "gold" || x.service.state === "gold",
  ).length,
});
function annualReport() {
  if (db.locked.includes(year)) {
    const saved = db.reports?.[year];
    if (saved) return saved;
    return {
      year,
      items: [],
      months: [],
      net: null,
      rule: null,
      sources: [],
      missing: true,
    };
  }
  const now = stockholmNow(),
    rates = usableRates(year);
  const items = inYear()
    .filter((p) => !isLeave(p))
    .map((p) => ({
      id: p.id,
      jobId: jobId(p),
      d: p.d,
      title: category(p) + jobSuffix(p),
      times: times(p),
      nightShift: night(p),
      work: p.done ? dur(p) : 0,
      off: off(p),
      done: p.done,
      ...passTravel(p, now),
    }));
  const a = travelTotals(items);
  return {
    year,
    rule: yearRule(year) ?? null,
    sources: yearSources(year, yearRule(year)),
    items,
    ...a,
    threshold: rates?.threshold,
    net: rates ? moneyRound(Math.max(0, a.gross - rates.threshold)) : null,
    months: ms.map((n, i) => ({
      name: cap(n),
      ...travelTotals(items.filter((x) => mon(x.d) === i)),
    })),
  };
}
function shownAmount(m, service) {
  if (service && m.scheduledTrips != null) return cash(m.trips);
  const amount = service ? m.trips : m.gross;
  const estimated = service ? m.estimatedTrips : m.estimatedGross;
  if (!service && m.missingKm && !amount && !estimated) return "Ange km";
  if (!estimated) return cash(amount);
  return (amount ? cash(amount) + " + " : "") + cash(estimated) + " uppskattat";
}
function estimateNote(a) {
  const notes = [];
  if (a.missingKm)
    notes.push("Km till jobbet saknas för " + a.missingKm + " pass.");
  if (a.estimatedGross)
    notes.push("2.1 · " + cash(a.estimatedGross) + " i uppskattad bilkostnad.");
  if (a.estimatedTrips && a.scheduledTrips == null)
    notes.push(
      "2.2 · " + cash(a.estimatedTrips) + " i uppskattad nattschablon.",
    );
  if (a.estimatedGross || (a.estimatedTrips && a.scheduledTrips == null))
    notes.push("Uppskattningar ingår inte i avdraget.");
  return notes.join(" ");
}
function nightDetails(a) {
  // Låsta underlag läses direkt ur den sparade årsrapporten.
  if (a.scheduledTrips != null && a.estimatedTrips)
    return (
      "<small>Låst schemabelopp " +
      cash(a.scheduledTrips) +
      ". Utanför underlaget " +
      cash(a.estimatedTrips) +
      ".</small>"
    );
  const included = a.items.filter((x) => x.service.state === "green");
  const outside = a.items.filter(
    (x) =>
      x.nightShift && !x.off && !["green", "future"].includes(x.service.state),
  );
  if (!included.length && !outside.length) return "";
  const rates = new Map();
  for (const x of included)
    rates.set(x.service.total, (rates.get(x.service.total) || 0) + 1);
  const formula = [...rates]
    .map(([rate, n]) => n + " × " + cash(rate))
    .join(" + ");
  const breakdown = a.months
    .map((m, i) => {
      const rows = outside.filter((x) => mon(x.d) === i);
      const count = included.filter((x) => mon(x.d) === i).length;
      if (!rows.length && !count) return "";
      return `<div><div class="between wrap"><b>${esc(m.name)} · ${count} pass</b><b>${cash(m.trips)}</b></div>
      ${rows
        .map((x) => {
          const text = esc(x.d + " · " + x.title + " · " + x.times);
          const label = db.locked.includes(a.year)
            ? text
            : B(
                (x.done ? "trip:" : "pass:") + x.id,
                text,
                "chevron-right",
                "link",
              );
          return (
            '<div class="nightReason">' +
            label +
            "<small>" +
            esc(x.service.reason) +
            "</small></div>"
          );
        })
        .join("")}</div>`;
    })
    .join("");
  return `<div class="nightDetails">
    <b>${formula || "0 medräknade pass"}</b>
    <details><summary>${outside.length ? outside.length + " nattpass utanför beloppet" : "Visa per månad"}</summary>
    ${outside.length && !db.locked.includes(a.year) ? "<small>Välj ett pass för att se uppgifterna. Även kortare nattpass visas här.</small>" : ""}
    ${breakdown}</details></div>`;
}
function taxDashboard(a) {
  const frozen = db.locked.includes(year);

  const cards = a.missing
    ? '<div class="info gold">Låst årsunderlag saknas. Kontrollera säkerhetskopian innan du låser upp.</div>'
    : a.net === null
      ? '<div class="info gold">Inga kontrollerade belopp för detta år.</div>'
      : `<div class="tax-groups">
      <section><h3>2.1 Arbetsresor</h3><strong>${cash(a.gross)}</strong>
      <small>Före årsgränsen på ${cash(a.threshold)}. Möjligt avdrag efter gränsen är ${cash(a.net)}.</small></section>
      <section><h3>2.2 Tjänsteresor</h3><strong>${cash(a.trips)}</strong>
      ${nightDetails(a)}
      <small>${frozen ? "Enligt låst årsunderlag." : "Preliminär beräkning. Nattarbete kan räknas som övernattning. Kontrollera ökade utgifter och att du var mer än 50 km från både hem och tjänsteställe hela 00–06."}</small></section>
    </div>`;
  return `<section class="card pad stack tax-summary">
    <div class="between wrap"><h2>Preliminärt underlag${multiJob() ? " · Alla jobb" : ""}</h2>${B("year", year + I("chevron-down"))}</div>
    ${cards}
    ${a.net === null && !frozen ? B("rule:" + year, "Ange eller kontrollera årets belopp", "pencil") : ""}
    ${estimateNote(a) ? '<p class="sub">' + estimateNote(a) + "</p>" : ""}
    ${!frozen ? B("usual", "Mina resor", "route") : ""}
    <div class="between wrap"><p class="sub">${a.pending ? a.pending + " pass att granska. Gula belopp saknas i summan." : "Beräknat från godkända pass."}</p>
    <div class="flex wrap">${a.missing ? "" : B("pdf", "Hämta PDF", "download", "btn primary")}${frozen ? B("unlock", "Lås upp", "lock-keyhole-open") : year < +today.slice(0, 4) && a.items.length ? B("lock", "Lås året", "lock-keyhole") : ""}</div></div>
    </section>`;
}
function monthSection(a, m, i) {
  const entries = a.items.filter((x) => mon(x.d) === i);
  if (!entries.length) return "";
  return `<details id="tax-month-${i}" class="tax-month"><summary>${m.name} · ${hrs(m.work)}${m.pending ? " · " + m.pending + " att granska" : ""}
  <small>2.1 · ${shownAmount(m, false)} &nbsp; 2.2 · ${shownAmount(m, true)}${m.scheduledTrips != null && m.estimatedTrips ? " · Schemat visar " + cash(m.scheduledTrips) : ""}</small></summary>
  ${entries
    .map((x) => {
      const action = x.off || !x.done ? "pass:" : "trip:";
      const title = esc(x.d + " · " + x.title + " · " + x.times);
      return `<div class="tax-row">
      ${db.locked.includes(year) ? "<b>" + title + "</b>" : B(action + x.id, title, "chevron-right", "link")}
      ${x.off ? tag("Frånvaro eller ledighet", "muted") : resultLine("2.1", x.commute) + resultLine("2.2", x.service)}
      </div>`;
    })
    .join("")}</details>`;
}
function declaration() {
  const a = annualReport();
  return (
    '<div class="stack">' +
    taxDashboard(a) +
    '<section class="card pad stack"><h2>Resor per månad</h2>' +
    (a.items.length
      ? "<small>Välj ett pass för att se uträkningen eller ändra en avvikelse.</small>" +
        a.months.map((m, i) => monthSection(a, m, i)).join("")
      : '<p class="sub">Lägg till ett arbetspass eller importera ett schema för att börja.</p>') +
    "</section>" +
    taxReferences(a) +
    "</div>"
  );
}
async function downloadReport() {
  try {
    const a = annualReport();
    if (a.missing) return;
    const sources = a.sources ?? yearSources(year, yearRule(year));
    const r = await fetch("/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...a, sources }),
    });
    if (r.status === 401) return location.replace("/login");
    if (!r.ok) throw Error();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await r.blob());
    link.download = "WorkFlow-" + a.year + ".pdf";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch {
    notify("Kunde inte skapa PDF. Kontrollera anslutningen.");
  }
}
