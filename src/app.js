const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("#modal"),
  rail = $("#rail");
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const I = (n) =>
  n
    ? '<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      icons[n] +
      "</svg>"
    : "";
const B = (a, t, n = "", c = "btn", attr = "") =>
  `<button type="button" class="${c}" data-a="${esc(a)}" ${attr}>${I(n)}${t}</button>`;
const icon = (a, n, t, c = "") =>
  B(a, "", n, "icon " + c, `aria-label="${esc(t)}" title="${esc(t)}"`);
const tag = (t, c = "green", n = "") =>
  `<span class="tag ${c}">${I(n)}${t}</span>`;
const seg = (key, choices, current) =>
  '<div class="switch">' +
  choices
    .map((v, i) =>
      B(
        key + ":" + i,
        v,
        "",
        current === i ? "on" : "",
        'aria-pressed="' + (current === i) + '"',
      ),
    )
    .join("") +
  "</div>";
const ms =
    "januari februari mars april maj juni juli augusti september oktober november december".split(
      " ",
    ),
  ds = "måndag tisdag onsdag torsdag fredag lördag söndag".split(" ");
const pad = (n) => String(n).padStart(2, "0"),
  cap = (s) => s[0].toUpperCase() + s.slice(1),
  date = (d) => new Date(d + "T12:00:00"),
  iso = (d) =>
    [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-"),
  add = (s, n) => {
    let d = date(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  },
  dow = (s) => (date(s).getDay() + 6) % 7,
  day = (s) => date(s).getDate(),
  mon = (s) => date(s).getMonth(),
  fmt = (s) => cap(ds[dow(s)]) + " " + day(s) + " " + ms[mon(s)],
  ym = (s) => s.slice(0, 7),
  cash = (n) => n.toLocaleString("sv-SE") + " kr";
const weekdays = ds.map(cap);
const everyDay = "Alla dagar";

// Tidigare turer har en enda veckodag eller "Alla dagar" som text.
function tourDays(t) {
  if (!t.days || t.days === everyDay) return weekdays;
  return Array.isArray(t.days) ? t.days : [t.days];
}
function runsOn(t, date) {
  return t.timesOnly || tourDays(t).includes(weekdays[dow(date)]);
}
function tourByNumber(job, num) {
  return num ? jobTours(job).find((t) => t.num === num) : undefined;
}
function tourForDate(job, num, date) {
  const t = tourByNumber(job, num);
  return t && runsOn(t, date) ? t : undefined;
}
function updateTourDays(old, next) {
  if (!old.num || old.num !== next.num) return;
  for (const p of db.passes) {
    if (
      p.vakt !== old.num ||
      jobId(p) !== jobId(old) ||
      tour(p) ||
      locked(p.d) ||
      off(p) ||
      runsOn(old, p.d) === runsOn(next, p.d)
    )
      continue;
    // Behåll reseunderlaget om ett godkänt pass saknar en fast turkoppling.
    if (p.done) {
      if (!p.previousTravel && !p.travel) p.travel = travelDraft(p);
    } else if (
      runsOn(next, p.d) &&
      p.restFromTour &&
      !p.corrected &&
      dur({ ...p, rest: next.rest }) > 0
    ) {
      // En uttrycklig rast från schemat eller en egen ändring har företräde.
      p.rest = next.rest;
      p.t = old.id;
    }
  }
}
function tourDaysLabel(t) {
  if (t.timesOnly) return "Bara start och slut";
  const days = tourDays(t);
  return days.length === 7
    ? everyDay
    : days.length <= 2
      ? days.join(", ")
      : days.map((d) => d.slice(0, 3)).join(", ");
}
let now = stockholmNow(),
  today = now.slice(0, 10);
const shiftEnd = (p) => (p.end < p.start ? add(p.d, 1) : p.d) + "T" + p.end,
  tm = (t) => +t.slice(0, 2) * 60 + +t.slice(3),
  atNight = (p) => p.end < p.start || p.start < "06:00" || p.end > "22:00",
  isLeave = (p) => !!p.freeDay || p.code === "LE",
  off = (p) => isLeave(p) || ["SE", "SJ", "KO", "TB"].includes(p.code),
  night = (p) =>
    !off(p) &&
    (sourceActive(p)
      ? p.blocks.some((b) => ["AR", "ÖT"].includes(b.code) && atNight(b))
      : atNight(p)),
  dur = (p) =>
    off(p)
      ? 0
      : sourceActive(p)
        ? p.work
        : ((tm(p.end) - tm(p.start) + 1440) % 1440) - p.rest,
  hrs = (n) =>
    Math.floor(n / 60) + " h" + (n % 60 ? " " + (n % 60) + " min" : ""),
  sum = (a, f) => a.reduce((s, x) => s + f(x), 0),
  times = (p) =>
    p.freeDay
      ? "Ledig"
      : off(p) && !timed(p)
        ? "Hela dagen"
        : p.start + "–" + p.end + (p.end < p.start ? " (+1)" : ""),
  sort = (a) => a.sort((x, y) => (x.d + x.start).localeCompare(y.d + y.start));
function seed() {
  const codes = [
    "Arbete",
    "Semester",
    "Sjukfrånvaro",
    "Ledighet",
    "Komp",
    "Timbank",
    "Övertid",
  ].map((name, i) => ({
    name,
    num: ["AR", "SE", "SJ", "LE", "KO", "TB", "ÖT"][i],
    id: i,
  }));
  return {
    passes: [],
    tours: [],
    codes,
    locked: [],
    profile: "Min profil",
    company: "",
    dark: false,
  };
}
let db,
  lan = false,
  undo = null,
  revision = 0,
  busy = false;
async function load() {
  try {
    const r = await fetch("/api/state");
    if (r.status === 401) return location.replace("/login");
    if (!r.ok) throw Error();
    const data = await r.json();
    lan = !!data.lan;
    backupWarning = data.backupWarning || "";
    db = data.db ?? seed();
    db.allowance ??= "none";
    upgradeLockedReports();
    revision = data.rev;
    try {
      const savedJob = Number(sessionStorage.getItem("workflow.job"));
      if (jobSettings(savedJob)) jobFilter = savedJob;
      compactBanner = localStorage.getItem("workflow.compactBanner") === "true";
    } catch {}
    window.addEventListener("resize", () => {
      landscape();
      const canvas = $(".tripSide canvas");
      if (canvas) landscape(canvas);
    });
    window.addEventListener("resize", syncNav);
    window.addEventListener("scroll", syncNav, { passive: true });
    render();
    setInterval(refreshShift, 30000);
    document.addEventListener("visibilitychange", refreshShift);
  } catch {
    app.textContent =
      "Kunde inte läsa kalendern. Kontrollera anslutningen och ladda om sidan.";
  }
}
let view = 0,
  selected = today,
  year = Number(today.slice(0, 4)),
  mode = 0,
  tab = 0,
  filter = 0,
  detail = 0,
  settings = 0,
  toastTimer;
const nav = [
  "Schema",
  "Kalender",
  "Turer & koder",
  "Årsunderlag",
  "Inställningar",
  "Statistik",
];
const notify = (t) => {
  clearTimeout(toastTimer);
  $("#toast").textContent = t;
  $("#toast").className = "show";
  toastTimer = setTimeout(() => ($("#toast").className = ""), 3200);
};
async function update(message, fn) {
  if (busy) return;
  busy = true;
  const before = structuredClone(db);
  try {
    fn();
    const r = await fetch("/api/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ db, rev: revision }),
    });
    if (r.status === 401) return location.replace("/login");
    if (!r.ok)
      throw Error(
        r.status === 409
          ? "Uppgifterna ändrades i en annan flik. Ladda om sidan."
          : "Ändringen kunde inte sparas.",
      );
    revision = (await r.json()).rev;
    undo =
      JSON.stringify(db.locked) === JSON.stringify(before.locked)
        ? before
        : null;
    modal.close();
    render();
    notify(message);
  } catch (e) {
    db = before;
    show("Kunde inte spara", esc(e.message), B("reload", "Ladda om"));
  } finally {
    busy = false;
  }
}
const find = (id) => db.passes.find((p) => p.id == id),
  tour = (p) => db.tours.find((t) => t.id === p.t && jobId(t) === jobId(p)),
  name = (p) => esc(category(p) + (!jobFilter ? jobSuffix(p) : "")),
  number = (p) => esc(tour(p)?.num || p.vakt || "–"),
  inYear = (y = year) => sort(db.passes.filter((p) => p.d.startsWith(y))),
  pending = (p) => !off(p) && !p.done && !locked(p.d) && shiftEnd(p) <= now,
  amount = (p) => (p.done && !off(p) ? p.kr : 0),
  locked = (d) => db.locked.includes(+d.slice(0, 4));
const logo =
  '<div class="brand"><img src="icon.svg" width="36" height="36" alt="">WorkFlow</div>';
function render() {
  now = stockholmNow();
  if (selected === today && view !== 3) selected = now.slice(0, 10);
  today = now.slice(0, 10);
  if (view !== 3) year = Number(selected.slice(0, 4));
  applyTheme();
  document.title = "WorkFlow · " + nav[view];
  if (jobFilter && !jobSettings(jobFilter)) jobFilter = 0;
  const queue = view === 0 ? monthQueue() : null;
  rail.innerHTML = topBar(queue) + jobBar();
  if (view === 0) {
    app.innerHTML = home(queue);
    landscape();
    syncNav();
    return;
  }
  app.innerHTML = `<div class="container">
  <header class="between pagehead"><div><h1>${nav[view]}</h1><p class="sub">${["", "Schema och arbetstid", "Sparade turer och schemakoder", "Underlag för inkomstår " + year, "Profil och appinställningar", "Arbetstid, rast och övertid"][view]}</p></div>
  ${view === 1 ? B("new", "Nytt pass", "plus", "btn primary") : view === 5 ? B("statMove:0", "I dag", "calendar-days", "link") : ""}</header>
  ${[null, calendar, registry, declaration, prefs, statistics][view]()}</div>`;
  if (view === 4) {
    refreshBackups();
    filterTravelFields($('[data-form="profile"]'));
  }
}
function row(p, confirm = false, travel = false) {
  return `<div class="row"><button class="rowmain" data-a="${travel ? "trip" : "pass"}:${p.id}"><span class="date">${day(p.d)}<em>${ms[mon(p.d)].slice(0, 3)}</em></span><span class="grow"><b>${name(p)}</b><small>${p.freeDay ? "Inget nytt pass" : off(p) ? shortCode(p) : tour(p) ? "Vakt " + number(p) : overtime(p) ? "Övertid " + overtime(p) + " min" : hrs(dur(p)) + " arbete"}</small></span><span class="stamp">${night(p) ? I("moon") : ""}${travel ? cash(amount(p)) : times(p)}</span></button>${confirm ? icon("ok:" + p.id, "check", "Kördes enligt schema", "small approve") : icon((travel ? "trip:" : "pass:") + p.id, "chevron-right", "Visa detaljer", "small plain")}</div>`;
}
const rows = (ps, ok = false, travel = false) =>
  ps.length
    ? ps.map((p) => row(p, ok, travel)).join("")
    : '<p class="empty">Inga pass att visa.</p>';
// Uppdatera bara vid ett dygnsskifte eller när ett pass börjar eller slutar.
function refreshShift() {
  if (
    document.hidden ||
    modal.open ||
    busy ||
    view > 1 ||
    document.activeElement?.matches("select")
  )
    return;
  const time = stockholmNow();
  const passed = (stamp) => now < stamp && stamp <= time;
  if (
    today !== time.slice(0, 10) ||
    db.passes.some(
      (p) => !off(p) && (passed(p.d + "T" + p.start) || passed(shiftEnd(p))),
    )
  ) {
    const focus = document.activeElement;
    const action = focus?.dataset.a;
    const expanded = !!app.querySelector("details[open]");
    render();
    const details = app.querySelector("details");
    if (details && expanded) details.open = true;
    const replacement = focus?.matches("summary")
      ? app.querySelector("summary")
      : action &&
        [...document.querySelectorAll("[data-a]")].find(
          (el) =>
            el.dataset.a === action &&
            el.className === focus.className &&
            el.offsetWidth,
        );
    replacement?.focus({ preventScroll: true });
  }
}
function yearOverview(report) {
  const available = report.net != null;
  const trips = report.trips;
  const total = available ? cash(moneyRound(report.net + trips)) : "–";
  const detail = report.missing
    ? "Låst årsunderlag saknas"
    : !available
      ? "Kontrollera årets belopp"
      : report.pending
        ? Number(report.pending) + " pass att granska"
        : "Från godkända pass";
  const peak = Math.max(1, ...report.months.map((m) => m.work));
  const bars = report.months
    .map(({ work }, i) =>
      B(
        "month:" + i,
        `<i style="height:${(work / peak) * 74}%"></i>${cap(ms[i].slice(0, 3))}`,
        "",
        "bar" + (i === mon(selected) ? " hot" : ""),
        `data-tip="${hrs(work)}" aria-current="${i === mon(selected)}" aria-label="Öppna ${ms[i]} ${year}, ${hrs(work)}"`,
      ),
    )
    .join("");
  return `<section class="hero">
    <div class="summary">
      <div class="between"><span>Preliminärt underlag${multiJob() ? " · Alla jobb" : ""}</span>${B("year", year + I("chevron-down"), "", "year")}</div>
      ${B("go:3", `<strong>${total}</strong>${I("arrow-up-right")}<span>${detail}</span>`, "", "amount", 'aria-label="Öppna deklarationen, preliminärt underlag ' + total + ". " + detail + '"')}
      ${available ? `<div class="split"><div>2.1 Arbetsresor<b>${cash(Number(report.net))}</b><small>${cash(report.gross)} före årsgränsen</small></div><div>2.2 Tjänsteresor<b>${cash(Number(trips))}</b>${report.estimatedTrips ? "<small>" + (report.scheduledTrips == null ? "+ " + cash(report.estimatedTrips) + " uppskattat" : cash(report.estimatedTrips) + " utanför underlaget") + "</small>" : ""}</div></div>` : B("go:3", "Visa underlag", "file-text", "link")}
    </div>
    ${
      report.missing
        ? ""
        : `<div class="workchart"><div class="between wrap"><span>Bekräftad arbetstid · ${year}</span><b>${hrs(report.work)}</b></div>
      <div class="bars">${bars}</div></div>`
    }
  </section>`;
}
const weekStart = (s) => add(s, -dow(s)),
  weekNo = (s) => {
    let thu = date(add(weekStart(s), 3));
    return (
      1 +
      Math.floor(
        (Date.UTC(thu.getFullYear(), thu.getMonth(), thu.getDate()) -
          Date.UTC(thu.getFullYear(), 0, 1)) /
          604800000,
      )
    );
  };
const listDates = (a, b) => {
  let r = [];
  while (a <= b) {
    r.push(a);
    a = add(a, 1);
  }
  return r;
};
const field = (key, label, val = "", type = "text", extra = "") =>
  `<label class="field">${label}<input type="${type}" name="${key}" value="${esc(val)}" ${extra}></label>`;
const select = (key, label, choices, val) =>
  `<label class="field">${label}<select name="${key}">${choices.map(([v, t]) => `<option value="${esc(v)}" ${v == val ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
const box = (key, label, on = false) =>
  `<label class="flex check"><input type="checkbox" name="${key}" ${on ? "checked" : ""}>${label}</label>`;
const head = (t, a = "") =>
  '<div class="between cardhead"><h2>' + t + "</h2>" + a + "</div>";
const status = (p) =>
  p.freeDay
    ? tag("Ledig", "muted")
    : bankLeave(p)
      ? tag("Ej arbetstid", "blue")
      : off(p)
        ? tag("Frånvaro", "muted")
        : p.done
          ? tag("Bekräftat", "green", "check")
          : pending(p)
            ? tag("Att bekräfta", "gold")
            : locked(p.d)
              ? tag("Låst", "muted")
              : p.d + "T" + p.start <= now
                ? tag("Pågår", "green")
                : tag("Planerat", "blue");
function calendar() {
  let start = ym(selected) + "-01",
    end = add(iso(new Date(+selected.slice(0, 4), mon(selected) + 1, 1)), -1),
    first = weekStart(start),
    last = add(weekStart(end), 6);
  if (mode === 1) {
    first = weekStart(selected);
    last = add(first, 6);
    start = first;
    end = last;
  }
  const all = sort(
      visiblePasses().filter(
        (p) =>
          [
            mode !== 2 || !isLeave(p),
            pending(p),
            night(p),
            !isLeave(p) && ["SJ", "LE", "SE"].some((c) => hasCode(p, c)),
            p.done && !off(p),
            overtime(p) > 0,
            isLeave(p),
            hasCode(p, "TB"),
            hasCode(p, "KO"),
            hasCode(p, "SJ"),
          ][filter],
      ),
    ),
    list = all.filter((p) => p.d >= start && p.d <= end),
    dates = listDates(first, last);
  const at = (d) =>
    all.filter(
      (p) =>
        p.d === d ||
        (timed(p) && p.end < p.start && p.end !== "00:00" && add(p.d, 1) === d),
    );
  let grid =
    '<div class="gridcal ' +
    (mode === 1 ? "week" : "") +
    '"><div class="dow wk">V.</div>' +
    ds.map((d) => '<div class="dow">' + cap(d.slice(0, 3)) + "</div>").join("");
  for (let d of dates) {
    let ps = at(d);
    if (dow(d) === 0) grid += '<div class="wk">' + weekNo(d) + "</div>";
    grid += `<div class="day ${ym(d) !== ym(selected) && mode === 0 ? "other" : ""} ${selected === d ? "chosen" : ""} ${d === today ? "today" : ""}"><button data-a="date:${d}" class="daynum" aria-label="${fmt(d)}"><span>${day(d)}</span></button>${ps
      .slice(0, 2)
      .map((p) => {
        const cont = d !== p.d;
        return B(
          "calpass:" + p.id + ":" + d,
          `<b>${cont ? "<em>↳</em>" : ""}${cont ? p.end : p.freeDay ? "Ledig" : off(p) ? shortCode(p) : p.start}</b><span>${!cont && !off(p) ? "–" + p.end : ""}</span><div>${name(p)}</div>`,
          "",
          "event " +
            (off(p)
              ? "muted"
              : pending(p)
                ? "gold"
                : night(p)
                  ? "violet"
                  : p.done
                    ? "green"
                    : "blue"),
          `aria-label="${name(p)} ${times(p)}"`,
        );
      })
      .join(
        "",
      )}${ps.length > 2 ? B("date:" + d, "+" + (ps.length - 2), "", "link") : ""}</div>`;
  }
  grid += "</div>";
  const daylist = at(selected);
  const selectedCode = { 7: "TB", 8: "KO", 9: "SJ" }[filter];
  const filterTotal =
    filter === 6
      ? "Ledig · " + list.length + (list.length === 1 ? " dag" : " dagar")
      : selectedCode
        ? esc(codeLabel(selectedCode)) +
          " · " +
          list.length +
          " poster · " +
          hrs(sum(list, (p) => codeMinutes(p, selectedCode))) +
          " med angivna tider"
        : null;
  return `<div class="stack calendar">
    <div class="between wrap cal-controls">
      <div class="flex">
        ${icon("move:-1", "chevron-left", "Föregående", "small")}
        <h2>${mode === 1 ? "V. " + weekNo(selected) + " · " : ""}${cap(ms[mon(selected)])} ${selected.slice(0, 4)}</h2>
        ${icon("move:1", "chevron-right", "Nästa", "small")}
        ${B("today", "I dag")}
      </div>
      <div class="flex cal-choices">${seg("mode", ["Månad", "Vecka", "Lista"], mode)}
      ${select(
        "filter",
        '<span class="sr-only">Filtrera kalendern</span>',
        [
          "Alla poster",
          "Att bekräfta",
          "Nattpass",
          "Frånvaro",
          "Bekräftade",
          "Övertid",
          "Lediga dagar",
          "Timbank (Tb)",
          "Komp (Ko)",
          "Sjukfrånvaro (Sj)",
        ].map((n, i) => [i, n]),
        filter,
      )}</div></div><div class="sub">${
        filterTotal ??
        `${list.filter((p) => !off(p)).length} arbetspass · ${hrs(sum(list, dur))} totalt · ${hrs(
          sum(
            list.filter((p) => p.done),
            dur,
          ),
        )} bekräftat`
      }</div>
 ${list.some((p) => !isLeave(p) && p.blocks) ? '<details class="card pad"><summary>Summering för urvalet</summary>' + summaryBox(list) + "</details>" : ""}
 <section class="card">${mode === 2 ? '<div class="rows">' + rows(list) + "</div>" : grid}</section>
 ${mode === 2 ? "" : `<section class="card" id="daylist">${head(fmt(selected), B("new", "Nytt pass", "plus", "link"))}<div class="rows">${daylist.length ? daylist.map((p) => '<div class="between">' + row(p) + '<span class="desktop">' + status(p) + "</span></div>").join("") : '<p class="empty">Inga pass för den här dagen.</p>'}</div></section>`}</div>`;
}
const register = () => (tab ? db.codes : db.tours);
function registry() {
  return `<div class="stack"><div class="between wrap">${seg("tab", ["Turer", "Schemakoder"], tab)}${B("editreg:new", tab ? "Ny kod" : "Ny tur", "plus", "btn primary")}</div><section class="card pad stack"><div class="search flex">${I("search")}<input type="search" aria-label="Sök i registret" placeholder="${tab ? "Sök kod eller namn" : "Sök tur, nummer eller tid"}"></div><div id="results">${registryRows("")}</div></section></div>`;
}
function registryRows(q) {
  const review = tab ? "" : reviewRows(q);
  const saved = register()
    .filter((t) => tab || visibleJob(t))
    .filter((t) =>
      (t.num + " " + t.name + (tab ? "" : " " + times(t)))
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .map(
      (t) =>
        `<div class="row"><button class="grow flex" data-a="editreg:${t.id}"><span class="tile">${I(tab ? "bookmark" : "route")}</span><span class="grow"><b>${esc(t.name + (!tab && !jobFilter ? jobSuffix(t) : ""))}</b><small>${esc(t.num || "Utan vaktnummer")}${tab ? "" : " · " + esc(tourDaysLabel(t))}</small></span></button>${tab ? "" : '<span class="stamp desktop">' + times(t) + "</span>"}${icon("dup:" + t.id, "copy", "Duplicera", "small plain desktop")}${icon("editreg:" + t.id, "pencil", "Ändra", "small")}</div>`,
    )
    .join("");
  return (
    review + (review && saved ? "<h3>Sparade turer</h3>" : "") + saved ||
    '<p class="empty">Inga träffar.</p>'
  );
}
const allowanceOptions = [
  ["none", "Inget traktamente"],
  ["taxFree", "Skattefritt traktamente"],
  ["taxable", "Skattepliktigt traktamente"],
  ["varies", "Varierar mellan turerna"],
];
const taxSources = {
  commute:
    "https://www.skatteverket.se/privat/skatter/biltrafik/avdragforresortillochfranarbetet.4.3810a01c150939e893f25603.html",
  shifts:
    "https://www.skatteverket.se/privat/skatter/bilochtrafik/avdragforresortillochfranarbetet/resormedbilmotorcykelellermopedbil.4.5c281c7015abecc2e203f23d.html#h-Resorvidskiftarbete",
  trips:
    "https://www.skatteverket.se/privat/skatter/arbeteinkomst/traktamente.4.dfe345a107ebcc9baf80006547.html",
  declaration:
    "https://www.skatteverket.se/privat/deklaration/safyllerduidindeklaration.4.3810a01c150939e893f244dd.html#h-2Avdragtjanst",
  amounts: {
    2025: "https://www.skatteverket.se/privat/skatter/beloppochprocent/2025",
    2027: "https://www.skatteverket.se/privat/skatter/beloppochprocent/2027/beloppochprocent2027kortversion.4.259bdaed1a2157281e3728.html",
  },
  foreign: {
    2025: "https://www.skatteverket.se/privat/skatter/arbeteochinkomst/traktamente/utlandstraktamente/2025.4.1522bf3f19aea8075ba3179.html",
    2026: "https://www.skatteverket.se/privat/skatter/arbeteochinkomst/traktamente/utlandstraktamente/2026.4.57256371a2661eba5b3d3.html",
    2027: "https://www4.skatteverket.se/rattsligvagledning/478205.html?date=2026-12-14",
  },
  guides: {
    2025: "https://www.skatteverket.se/download/18.262c54c219391f2e9634432/1734613265485/traktamenten-och-andra-kostnadsersattningar-skv354-utgava-35.pdf#page=11",
    2026: "https://www.skatteverket.se/download/18.1522bf3f19aea8075ba32f7/1765962793651/traktamenten-och-andra-kostnadsersattningar-skv354-utgava-36.pdf#page=11",
  },
};
function taxLink(url, label) {
  return `<a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}${I("external-link")}</a>`;
}
function taxReferences(a) {
  const sources = a.sources ?? yearSources(year, yearRule(year));
  const links = (group) =>
    sources
      .filter((s) => s.group === group && sourceURL(s.url))
      .map((s) => taxLink(s.url, s.label))
      .join("");

  const allowance = allowanceOptions.find(
    ([key]) => key === jobSettings(currentJob()).allowance,
  )?.[1];
  return `<section class="card pad stack tax-sources" aria-labelledby="tax-heading">
    <div class="between wrap"><h2 id="tax-heading">Skatteverket och årskällor</h2></div>
    <div class="tax-groups">
      <section>
        <h3>2.1 Resor till och från arbetet</h3>
        ${links("commute")}
      </section>
      <section>
        <h3>2.2 Tjänsteresor</h3>
        ${links("service")}
        ${multiJob() ? "" : '<div class="flex wrap"><small>Förval · ' + esc(allowance ?? "Ej valt") + "</small>" + B("go:4", "Ändra", "pencil", "link", 'aria-label="Ändra förval för traktamente"') + "</div>"}
      </section>
    </div>
    <div>${links("general")}
    <small>Länkarna öppnas i en ny flik. Kontrollera att uppgifterna gäller inkomstår ${year}.</small></div>
  </section>`;
}
function passwordDialog() {
  const limits =
    'required minlength="10" maxlength="256" autocomplete="new-password"';
  show(
    "Byt lösenord",
    form(
      "password",
      field(
        "current",
        "Nuvarande lösenord",
        "",
        "password",
        'required maxlength="256" autocomplete="current-password"',
      ) +
        field("password", "Nytt lösenord", "", "password", limits) +
        field("repeat", "Upprepa nytt lösenord", "", "password", limits) +
        "<small>Välj minst 10 tecken, gärna flera ord som du minns. Andra enheter loggas ut.</small>",
    ),
    B("close", "Avbryt") + submit("Byt lösenord"),
  );
}
async function savePassword(f, fail) {
  const values = new FormData(f);
  if (values.get("password") !== values.get("repeat"))
    return fail("Lösenorden stämmer inte överens.");
  const button = modal.querySelector('[form="edit"]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const r = await fetch("/api/password", { method: "POST", body: values });
    if (r.status === 401 || r.status === 409) return location.replace("/login");
    if (!r.ok)
      return fail((await r.json()).error || "Kunde inte byta lösenord.");
    f.reset();
    if (f.isConnected) modal.close();
    notify("Lösenordet är ändrat. Andra enheter har loggats ut.");
  } catch {
    fail("Kunde inte bekräfta bytet. Kontrollera anslutningen.");
  } finally {
    button.disabled = false;
  }
}
function prefs() {
  const job = jobSettings(currentJob());
  return `<div class="stack preferences">
    <nav class="card shortcuts" aria-label="Genvägar i inställningar">
      ${B("jump:backups", "Säkerhetskopior", "database", "link")}
      ${B("jump:profile", "Profil och resor", "user-round", "link")}
      ${B("jump:rules", "Skatteregler", "file-text", "link")}
      ${B("jump:appearance", "Utseende", "moon", "link")}
      ${lan ? B("changePassword", "Byt lösenord", "lock-keyhole", "link") : ""}
    </nav>
    <section class="card pad stack" id="backups">${backupPanel()}</section><div id="profile" class="card pad stack"><h2>Jobbprofil</h2><form data-form="profile" data-job="${currentJob()}" class="stack">${field("profile", "Jobbnamn", job.profile, "text", 'required maxlength="28"')}${field("company", "Arbetsgivare", job.company, "text", 'maxlength="50"')}
  <hr>${usualFields(job)}
  <div><button class="btn primary">Spara profil</button></div></form></div>${rulesPanel()}<div id="appearance" class="card pad stack">${lan ? B("logout", "Logga ut", "log-out") : ""}<hr>${appearance()}<hr><div class="flex wrap">${B("undo", "Ångra senaste ändring", "undo-2", "btn", undo ? "" : "disabled")}</div></div></div>`;
}
function show(title, body, foot = "") {
  modal.innerHTML = `<header class="between"><h2>${title}</h2>${icon("close", "x", "Stäng", "small plain")}</header><div class="inside stack">${body}</div>${foot ? '<footer class="flex wrap">' + foot + "</footer>" : ""}`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector(".inside").scrollTop = 0;
}
const submit = (t, id = "edit") =>
  '<button class="btn primary" form="' + id + '">' + t + "</button>";
const form = (kind, body, id = "") =>
  '<form id="edit" data-form="' +
  kind +
  '" data-id="' +
  id +
  '" class="stack">' +
  body +
  '<small class="danger" id="err" role="alert"></small></form>';
function showPass(p) {
  const l = locked(p.d),
    warning = pending(p) && checkPass(p),
    t = warning && (tour(p) || tourByNumber(jobId(p), p.vakt));
  const trip = off(p)
    ? null
    : l
      ? db.reports?.[p.d.slice(0, 4)]?.items?.find((x) => x.id === p.id)?.travel
      : travelDraft(p);
  show(
    name(p),
    `${warning ? '<div class="info gold">' + esc(warning) + (t ? " · Sparad tur " + esc(tourDaysLabel(t)) + " · " + esc(times(t)) + " · " + esc(t.rest) + " min rast" : "") + "</div>" : ""}<div class="between wrap"><b>${fmt(p.d)} ${p.d.slice(0, 4)}</b>${status(p)}</div><div class="info green stack"><h2>${times(p)}</h2><div>${p.freeDay ? "Inget nytt pass börjar den här dagen." : bankLeave(p) ? (p.vakt || tour(p) ? "Vakt " + number(p) : "") : off(p) ? "Frånvaro · " + number(p) : hrs(dur(p)) + " arbete · " + breakMinutes(p) + " min rast · Vakt " + number(p)}</div>${timed(p) && p.end < p.start ? '<div class="flex">' + I("moon") + "Slutar " + fmt(add(p.d, 1)).toLowerCase() + "</div>" : ""}</div>
 ${trip?.service === "abroad" ? '<div class="flex">' + I("globe") + esc(trip.country) + (trip.complexTrip ? " · Granska" : " · " + esc(trip.outbound) + "–" + esc(trip.inbound)) + "</div>" : ""}${leaveDetail(p)}${sourceLines(p)}${overtime(p) ? tag("Övertid " + overtime(p) + " min", "blue") : ""}${p.comment ? "<div>" + esc(p.comment) + "</div>" : ""}${!off(p) && !l ? B("trip:" + p.id, "Ändra resor för passet", "route", "link") : ""}${l ? "<p>Året är låst.</p>" : ""}`,
    l
      ? ""
      : (pending(p)
          ? B("ok:" + p.id, "Kördes enligt schema", "check", "btn primary")
          : "") +
          B("edit:" + p.id, "Ändra pass", "pencil") +
          icon("clone:" + p.id, "copy", "Kopiera pass") +
          icon("delete:" + p.id, "trash-2", "Ta bort", "danger"),
  );
}
const clockFields = (p) =>
  '<div class="tripClocks">' +
  field(
    "start",
    "Start",
    p.start,
    "text",
    'required inputmode="numeric" placeholder="22:00" maxlength="5"',
  ) +
  field(
    "end",
    "Slut",
    p.end,
    "text",
    'required inputmode="numeric" placeholder="06:30" maxlength="5"',
  ) +
  field("rest", "Rast (min)", p.rest, "number", 'min="0" max="1439" required') +
  "</div>";
function editPass(p, copy = false, initialDate, id = jobId(p)) {
  const v = p
    ? { ...p }
    : {
        t: -1,
        start: "08:00",
        end: "16:30",
        rest: 30,
        d:
          initialDate ||
          (view === 1 || ym(selected) !== ym(today) ? selected : today),
        done: false,
        code: "AR",
        comment: "",
      };
  if (copy) v.d = add(v.d, 1);
  let body =
    (p?.blocks && !copy
      ? '<div class="info gold">Vid ändrade tider eller kod ersätter du passets summering. Tidsraderna finns kvar som underlag.</div>'
      : "") +
    '<div class="pair passDate"><div class="datefield">' +
    field(
      "d",
      "Datum",
      v.d,
      "text",
      'required placeholder="ÅÅÅÅ-MM-DD" maxlength="10"',
    ) +
    '<label class="picker">' +
    I("calendar-days") +
    '<input type="date" name="picker" aria-label="Välj datum" value="' +
    v.d +
    '" min="2000-01-01" max="2099-12-31"></label></div>' +
    select(
      "code",
      "Schemakod",
      db.codes.map((c) => [c.num, c.name + " (" + c.num + ")"]),
      v.code,
    ) +
    "</div>" +
    select(
      "t",
      "Tur och vaktnummer",
      [
        [-1, v.vakt && v.t === -1 ? "Vakt " + v.vakt : "Eget pass"],
        ...jobTours(id).map((t) => [
          t.id,
          t.name === times(t) || t.name === "Vakt " + t.num
            ? t.name
            : t.name + " · " + (t.num || times(t)),
        ]),
      ],
      v.t,
    ) +
    '<section class="stack" id="work">' +
    clockFields(v) +
    '<div class="info green" id="math"></div>' +
    "</section>" +
    tripPicker(p ? travelDraft(p) : tourDefaults(null, id)) +
    field("comment", "Anteckning", v.comment, "text", 'maxlength="140"') +
    box("done", "Bekräftat pass", !!p && p.done && !copy) +
    (p?.travel && !copy
      ? "<small>Om du ändrar passet behöver du bekräfta resorna på nytt. Vid byte av tur används den nya turens uppgifter.</small>"
      : "");
  show(
    (p && !copy ? "Ändra pass" : "Nytt pass") +
      (multiJob() ? " · " + esc(jobName(id)) : ""),
    form("pass", body, p && !copy ? p.id : ""),
    B("close", "Avbryt") + submit("Spara pass"),
  );
  $("#edit").dataset.job = id;
  if (copy && (p.route || p.travel || p.previousTravel))
    $("#edit").dataset.copyRoute = "yes";
  calc();
  initTrip($("#edit"));
}
const norm = (v) =>
    !v
      ? ""
      : /^\d{3,4}$/.test(v)
        ? v.padStart(4, "0").replace(/(..)(..)/, "$1:$2")
        : v.padStart(5, "0"),
  valid = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function calc() {
  let f = $("#edit"),
    p = Object.fromEntries(new FormData(f));
  p.start = norm(p.start);
  p.end = norm(p.end);
  $("#work").style.display = off(p) ? "none" : "grid";
  f.elements.done.disabled = off(p);
  f.elements.done.closest("label").style.display = off(p) ? "none" : "";
  const original = f.dataset.id ? find(f.dataset.id) : null;
  if (
    original &&
    sourceActive(original) &&
    p.start === original.start &&
    p.end === original.end &&
    p.code === original.code &&
    Number(p.rest) === original.rest
  ) {
    Object.assign(p, { blocks: original.blocks, work: original.work });
  }
  $("#work")
    .querySelectorAll("input")
    .forEach((x) => (x.disabled = off(p)));
  $("#math").textContent =
    valid(p.start) && valid(p.end) && dur(p) > 0
      ? hrs(dur(p)) + " arbete" + (p.end < p.start ? " · Slutar nästa dag" : "")
      : "Ange tider i formatet 22:00.";
}
function weekdayPicker(t) {
  const selected = tourDays(t);
  const all = selected.length === weekdays.length;
  return `<fieldset class="tourDays"><legend>Veckodagar</legend>
    <div>${[everyDay, ...weekdays]
      .map((day, i) =>
        B(
          "tourDay:" + i,
          i ? day.slice(0, 3) : day,
          "",
          "",
          'aria-label="' +
            day +
            '" aria-pressed="' +
            (i ? !all && selected.includes(day) : all) +
            '"',
        ),
      )
      .join("")}</div><small class="danger" role="alert"></small></fieldset>`;
}
function pickWeekday(button) {
  const field = button.closest(".tourDays");
  field.querySelector("[role=alert]").textContent = "";
  const buttons = field.querySelectorAll("button");
  const isAll = button === buttons[0];
  const pressed = button.getAttribute("aria-pressed") === "true";
  if (isAll) for (const b of buttons) b.setAttribute("aria-pressed", "false");
  else buttons[0].setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", String(isAll || !pressed));
}
function selectedWeekdays(form) {
  const [all, ...days] = form.querySelectorAll(".tourDays button");
  const pressed = (b) => b.getAttribute("aria-pressed") === "true";
  const picked = weekdays.filter((_, i) => pressed(days[i]));
  if (pressed(all) || picked.length === weekdays.length) return everyDay;
  if (picked.length === 1) return picked[0];
  return picked.length ? picked : null;
}
function editReg(id, copy, targetJob, proposal) {
  const t = proposal ||
      register().find((x) => x.id == id) || {
        name: "",
        num: "",
        days: everyDay,
        start: "08:00",
        end: "16:30",
        rest: 30,
      },
    fresh = id === "new" || copy;
  const owner = targetJob ?? jobId(t);
  const used =
    !fresh &&
    (tab
      ? seed().codes.some((c) => c.num === t.num) ||
        db.passes.some((p) => p.code === t.num)
      : db.passes.some((p) => p.t === t.id));
  show(
    proposal
      ? "Granska " +
          (t.num ? "vakt " + esc(t.num) : "tur utan nummer") +
          (multiJob() ? " · " + esc(jobName(owner)) : "")
      : (fresh ? "Ny " : "Ändra ") +
          (tab
            ? "schemakod"
            : "tur" + (multiJob() ? " · " + esc(jobName(owner)) : "")),
    form(
      "reg",
      field(
        "name",
        tab ? "Benämning" : "Destination (valfritt)",
        t.name,
        "text",
        tab
          ? 'required maxlength="36"'
          : 'maxlength="36" placeholder="' +
              esc(t.num ? "Vakt " + t.num : "Passets tider") +
              '"',
      ) +
        (proposal
          ? '<input type="hidden" name="num" value="' + esc(t.num) + '">'
          : field(
              "num",
              tab ? "Kod" : "Vaktnummer",
              copy ? "" : t.num,
              "text",
              'maxlength="10" ' +
                (tab ? "required " : "") +
                (used ? "readonly" : "") +
                (!tab ? ' placeholder="Utan nummer matchas tiderna"' : ""),
            )) +
        (tab
          ? ""
          : (proposal ? variantPicker(t.variants) : "") +
            clockFields(t) +
            box(
              "timesOnly",
              "Kontrollera bara start och slut",
              t.timesOnly || (proposal && !t.num),
            ) +
            weekdayPicker(t) +
            tripPicker(tourDefaults(t, owner)) +
            (proposal
              ? ""
              : '<details class="tour-travel"><summary>Resor och avstånd · 2.1 och 2.2</summary>' +
                travelFields(tourDefaults(t, owner), false) +
                "</details>")) +
        (used
          ? "<small>Posten används i schemat eller ingår i grundregistret. Numret eller koden är låst.</small>"
          : ""),
      fresh ? "" : id,
    ),
    (!fresh && !used
      ? B("delreg:" + id, "Ta bort", "trash-2", "btn danger")
      : "") +
      (proposal
        ? B(
            "hideSuggestion:" + proposal.id,
            "Dölj",
            "",
            "btn",
            'title="Dölj förslaget för de här passen"',
          )
        : "") +
      B("close", "Avbryt") +
      submit(proposal ? "Spara tur" : "Spara"),
  );
  if (!tab) {
    const f = $("#edit");
    f.dataset.job = owner;
    if (proposal) f.dataset.review = proposal.id;
    if (!t.num && (proposal || used)) {
      f.elements.start.readOnly = f.elements.end.readOnly = true;
    }
    syncTourFields(f);
    initTrip(f);
    if (!proposal) filterTravelFields(f);
    if (copy && t.travel) {
      f.dataset.travelChanged = "yes";
      f.dataset.routeChanged = "yes";
    }
  }
}
const sourceActive = (p) => !!p.blocks && !p.corrected;
const absenceCodes = ["TB", "KO", "SJ", "SE", "LE"];
const timed = (p) => p.start !== p.end;
const bank = (b) => ["TB", "KO"].includes(b.code);
const hasCode = (p, code) =>
  sourceActive(p) ? p.blocks.some((b) => b.code === code) : p.code === code;
const bankLeave = (p) =>
  off(p) &&
  (sourceActive(p)
    ? p.blocks.some(bank) && p.blocks.every((b) => bank(b) || b.code === "RA")
    : bank(p));
const shortCode = (p) =>
  off(p)
    ? absenceCodes
        .filter((c) => hasCode(p, c))
        .map((c) => c[0] + c[1].toLowerCase())
        .join("+")
    : esc(p.code);
const overtime = (p) =>
  off(p) ? 0 : sourceActive(p) ? p.overtime : p.code === "ÖT" ? dur(p) : 0;
function codeLabel(code) {
  return (
    db.codes.find((c) => c.num === code)?.name || { RA: "Rast" }[code] || code
  );
}
function category(p) {
  if (p.freeDay) return "Ledig";
  if (sourceActive(p) && off(p))
    return [
      ...new Set(
        p.blocks
          .filter((b) => absenceCodes.includes(b.code))
          .map((b) => codeLabel(b.code)),
      ),
    ].join(" + ");
  if (off(p)) return codeLabel(p.code);
  return tour(p)?.name || (p.vakt ? "Vakt " + p.vakt : "Eget pass");
}
function sourceLines(p) {
  if (!p.blocks) return "";
  const items = p.blocks
    .map(
      (b) =>
        `<li><b>${esc(b.start)}–${esc(b.end)}</b> <span>${esc(b.code)} · ${esc(codeLabel(b.code))}${b.num ? " · " + esc(b.num) : ""}</span><small>${hrs(b.minutes)}</small></li>`,
    )
    .join("");
  return `<details class="blocks"><summary>${p.corrected ? "Ursprungligt schema" : "Visa tidsrader"} (${p.blocks.length})</summary><ul>${items}</ul></details>`;
}
// Vaktnumret identifierar turen. Endast schemakoden styr vilken tid som visas.
function codeMinutes(p, code) {
  if (sourceActive(p))
    return sum(
      p.blocks.filter((b) => b.code === code),
      (b) => b.minutes,
    );
  if (p.code !== code || !timed(p)) return 0;
  return (tm(p.end) - tm(p.start) + 1440) % 1440;
}
// Medvind anger varje rast separat. Ett korrigerat eller manuellt pass
// använder antalet minuter som angavs för just det passet.
function breakMinutes(p) {
  if (off(p) || !(dur(p) > 0)) return 0;
  if (!sourceActive(p)) return Number(p.rest) || 0;
  if (!p.blocks.some((b) => ["AR", "ÖT"].includes(b.code))) return 0;
  return codeMinutes(p, "RA");
}
function ledger(items) {
  const tally = (code) => sum(items, (p) => codeMinutes(p, code));
  return {
    work: sum(items, dur),
    ot: sum(items, overtime),
    rest: sum(items, breakMinutes),
    tb: tally("TB"),
    ko: tally("KO"),
    sj: tally("SJ"),
    free: items.filter(isLeave).length,
    days: items.filter((p) => !off(p)).length,
  };
}
function summaryBox(items, report) {
  const x = ledger(items);
  const line = (t, n) =>
    '<div class="between"><span>' + t + "</span><b>" + hrs(n) + "</b></div>";
  const names = x.days + " arbetspass";
  let html =
    '<div class="account"><b>' +
    names +
    "</b>" +
    line("Arbetstid inkl. övertid", x.work) +
    line("Varav övertid", x.ot) +
    line("Rast (Ra)", x.rest);
  if (x.tb || x.ko || x.sj) {
    html += "<hr><b>Visas separat · ingår inte i arbetstid</b>";
    if (x.tb) html += line("Timbank (Tb)", x.tb);
    if (x.ko) html += line("Komp (Ko)", x.ko);
    if (x.sj) html += line("Sjukfrånvaro (Sj)", x.sj);
  }
  if (report?.contract != null && report?.balance != null) {
    html +=
      "<details><summary>Referensvärden från Medvind</summary>" +
      line("Kontrakterad tid", report.contract) +
      line(
        report.balance < 0
          ? "Periodens saldo (minus)"
          : "Periodens saldo (plus)",
        Math.abs(report.balance),
      ) +
      "<small>Värdena från PDF-filen påverkar inte arbetstiden.</small></details>";
  }
  return html + "</div>";
}
function overlap(v, passes) {
  const range = (p) => [
    p.d + p.start,
    (!timed(p) || p.end < p.start ? add(p.d, 1) : p.d) + p.end,
  ];
  const [start, end] = range(v);
  return passes.some((x) => {
    // Ledig betyder att inget nytt pass startar den dagen. Ett tidigare nattpass kan fortsätta in på dagen.
    if (jobId(v) !== jobId(x) && (off(v) || off(x))) return false;
    if (
      v.freeDay ||
      x.freeDay ||
      (off(v) && !timed(v)) ||
      (off(x) && !timed(x))
    )
      return v.d === x.d;
    const [a, b] = range(x);
    return start < b && a < end;
  });
}
function leaveDetail(p) {
  const parts = ["TB", "KO", "SJ"]
    .map((code) => {
      const n = codeMinutes(p, code);
      return n ? esc(codeLabel(code)) + " " + hrs(n) : "";
    })
    .filter(Boolean);
  return parts.length
    ? '<small class="leave-detail">' +
        parts.join(" · ") +
        " · Ej arbetstid</small>"
    : "";
}
modal.addEventListener("close", () => {
  if (!modal.open) {
    importRows = [];
    restoreChoice = null;
    modal.replaceChildren();
  }
});
const ask = (t, sub, a, b) =>
  show(
    t,
    '<p class="note">' + sub + "</p>",
    B("close", "Avbryt") + B(a, b, "", "btn primary"),
  );
function go(n) {
  modal.close();
  view = n;
  render();
  window.scrollTo(0, 0);
}
const nextId = (arr) => 1 + Math.max(0, ...arr.map((a) => a.id));
function approve(ps) {
  if (ps.some((p) => locked(p.d))) return notify("Året är låst.");
  update(
    ps.length === 1 ? "Passet har bekräftats." : "Passen har bekräftats.",
    () => ps.forEach((p) => (p.done = true)),
  );
}
document.addEventListener("click", async (e) => {
  if (e.target === modal && e.clientX !== 0) {
    let r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      modal.close();
    return;
  }
  let target = e.target.closest("[data-a]");
  if (!target || busy) return;
  let [action, s, d] = target.dataset.a.split(":"),
    n = Number(s),
    p = find(n);
  if (dashboardAction(action, s, n)) return;
  if (action.startsWith("backup-")) return handleBackup(action, n);
  switch (action) {
    case "takeTrip": {
      const f = target.form;
      f.elements.service.value = s;
      f.elements.service.dispatchEvent(new Event("input", { bubbles: true }));
      if (f.elements.legs) filterTravelFields(f);
      return;
    }
    case "hideSuggestion":
      return hideSuggestion(n);
    case "reviewTour":
      return reviewTour(n);
    case "tourDay":
      return pickWeekday(target);
    case "newJob":
      return addJob();
    case "jobTask": {
      const [task, arg] = d.split("|");
      return jobTask(task, arg, n);
    }
    case "monthMenu":
      return monthMenu();
    case "clearMonth":
      return jobTask("clear");
    case "doClear":
      return clearMonth(n, d);
    case "jump": {
      const section = document.getElementById(s);
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start" });
      return;
    }
    case "rule":
      return editRule(n);
    case "copy-rates":
      return copyRates();
    case "usual":
      return jobTask("usual");
    case "trip":
      return showTravel(p);
    case "pdf":
      return downloadReport();
    case "lock": {
      const a = annualReport();
      return ask(
        "Lås " + year + "?",
        "Årets pass och beräkningar sparas som de visas nu. " +
          (a.pending ? a.pending + " pass behöver granskas. " : "") +
          estimateNote(a),
        "freeze",
        "Lås året",
      );
    }
    case "freeze": {
      if (year >= +today.slice(0, 4) || db.locked.includes(year)) return;
      const snapshot = annualReport();
      return update("Året har låsts.", () => {
        db.reports ??= {};
        db.reports[year] = snapshot;
        db.locked.push(year);
      });
    }
    case "unlock":
      return ask(
        "Lås upp " + year + "?",
        "När du låser upp räknas året om med aktuella turer och regler. Spara gärna PDF:en först.",
        "thaw",
        "Lås upp",
      );
    case "thaw":
      return update("Året är upplåst.", () => {
        db.locked = db.locked.filter((y) => y !== year);
        if (db.reports) delete db.reports[year];
      });
    case "statMode":
      statMode = n;
      break;
    case "statConfirmed":
      statConfirmed = !!n;
      break;
    case "statMove":
      return moveStats(n);
    case "go":
      if (n === 0 && view === 0) scheduleWeek = false;
      if (n === 2) tab = 0;
      return go(n);
    case "effects":
      return persistTheme();
    case "theme":
      return persistTheme(n);
    case "close":
      return modal.close();
    case "reload":
      return location.reload();
    case "year":
      return show(
        "Välj inkomstår",
        [
          ...new Set([
            year - 1,
            year,
            year + 1,
            +today.slice(0, 4),
            ...ruleYears(),
            ...db.passes.map((p) => +p.d.slice(0, 4)),
          ]),
        ]
          .sort()
          .map((y) =>
            B("choose:" + y, String(y), year === y ? "check" : "calendar-days"),
          )
          .join(""),
      );
    case "choose":
      year = n;
      if (selected.slice(0, 4) != year)
        selected = year + selected.slice(4, 7) + "-01";
      modal.close();
      break;
    case "month":
      selected = year + "-" + pad(n + 1) + "-01";
      if (ym(selected) === ym(today)) selected = today;
      mode = filter = 0;
      return go(1);
    case "period":
      selected = iso(new Date(year, mon(selected) + n, 1));
      if (ym(selected) === ym(today)) selected = today;
      render();
      $("#announcement").textContent = $(".calTop h1").textContent;
      document
        .querySelector('[data-a="period:' + n + '"]')
        .focus({ preventScroll: true });
      return;
    case "timeTab":
      return showMonthTime(n);
    case "metric":
      if (n === 3) return showMonthTime(0);
      mode = 2;
      filter = [4, 0, 2][n];
      return go(1);
    case "mode":
      mode = n;
      break;
    case "date":
      selected = s;
      render();
      $("#daylist").scrollIntoView({ block: "nearest" });
      return;
    case "move":
      selected =
        mode === 1
          ? add(selected, n * 7)
          : iso(new Date(+selected.slice(0, 4), mon(selected) + n, 1));
      break;
    case "today":
      selected = today;
      filter = 0;
      break;
    case "tab":
      tab = n;
      break;
    case "detail":
      detail = n;
      break;

    case "new":
      return jobTask("pass", s);
    case "pass":
    case "calpass":
      return showPass(p);

    case "clone":
      return editPass(p, true);
    case "edit":
      return editPass(p);
    case "delete":
      return ask(
        "Ta bort pass?",
        name(p) + " · " + fmt(p.d),
        "remove:" + n,
        "Ta bort",
      );
    case "remove":
      return update(
        "Passet är borttaget.",
        () => (db.passes = db.passes.filter((q) => q.id !== n)),
      );
    case "ok":
      return approve([p]);
    case "batch": {
      const batchYear = n || year;
      const todo = inYear(batchYear).filter(visibleJob).filter(pending);
      const ready = todo.filter((p) => !checkPass(p));
      const flagged = todo.filter((p) => checkPass(p));
      return show(
        "Bekräfta pass · " + batchYear,
        (flagged.length
          ? '<p class="sub">Granska avvikande pass separat.</p>' +
            flagged
              .map((p) =>
                B(
                  "pass:" + p.id,
                  esc(fmt(p.d)) + " · " + esc(checkPass(p)),
                  "circle-alert",
                  "btn wrap",
                ),
              )
              .join("")
          : "") +
          (ready.length
            ? '<p class="sub">Markera de arbetspass som stämmer med schemat.</p>' +
              form(
                "batch",
                ready
                  .map((p) =>
                    box(
                      "p" + p.id,
                      fmt(p.d) + " · " + name(p) + " · " + times(p),
                    ),
                  )
                  .join(""),
                batchYear,
              )
            : ""),
        ready.length ? B("all", "Markera alla") + submit("Bekräfta valda") : "",
      );
    }
    case "all": {
      let boxes = [...modal.querySelectorAll("input")],
        v = boxes.some((b) => !b.checked);
      boxes.forEach((b) => (b.checked = v));
      target.textContent = v ? "Avmarkera alla" : "Markera alla";
      return;
    }
    case "alerts": {
      const counts = new Map();
      for (const p of visiblePasses().filter(pending)) {
        const y = p.d.slice(0, 4);
        counts.set(y, (counts.get(y) || 0) + 1);
      }
      return show(
        "Aviseringar",
        [...counts]
          .sort()
          .map(([y, count]) =>
            B(
              "batch:" + y,
              y + " · " + count + " pass att bekräfta",
              "list-checks",
            ),
          )
          .join("") || "<p>Inga pass väntar på bekräftelse.</p>",
        B("go:1", "Öppna kalendern", "calendar-days", "btn primary"),
      );
    }
    case "editreg":
    case "dup":
      if (
        action === "editreg" &&
        s !== "new" &&
        db.passes.some(
          (x) =>
            locked(x.d) &&
            (tab
              ? db.codes.find((c) => c.id === n)?.num === x.code
              : x.t === n),
        )
      )
        return notify("Posten används i ett låst år.");
      if (!tab && s === "new") return jobTask("tour");
      return editReg(s, action === "dup");
    case "delreg":
      return ask(
        "Ta bort posten?",
        "Posten tas bort från ditt register.",
        "rmreg:" + n,
        "Ta bort",
      );
    case "rmreg":
      return update("Posten har tagits bort.", () => {
        if (!tab)
          keepConfirmedRoutes(
            register().find((x) => x.id === n),
            null,
          );
        register().splice(
          register().findIndex((t) => t.id === n),
          1,
        );
      });
    case "import":
      return jobTask("import");
    case "backup":
      return location.assign("/api/backup");
    case "changePassword":
      return passwordDialog();
    case "logout":
      if ((await fetch("/logout", { method: "POST" })).ok)
        location.replace("/login");
      else location.reload();
      return;
    case "undo":
      if (!undo) return;
      return update("Senaste ändringen ångrades.", () => (db = undo));
  }
  render();
});
document.addEventListener("input", (e) => {
  let t = e.target;
  if (
    t.form?.dataset.form === "rule" &&
    !["verified", "links"].includes(t.name)
  ) {
    t.form.elements.verified.checked = false;
    if (t.name === "incomeYear") $("#rate-hint").textContent = "";
  }
  if (
    t.form?.dataset.form === "reg" &&
    !tab &&
    ["timesOnly", "num"].includes(t.name)
  )
    syncTourFields(t.form);
  if (t.closest(".tripPicker")) t.form.dataset.routeChanged = "yes";
  if (t.form?.dataset.form === "reg" && t.closest(".travel-fields,.tripPicker"))
    t.form.dataset.travelChanged = "yes";
  if (t.form?.dataset.form === "travel") previewTravel();
  if (t.type === "search") $("#results").innerHTML = registryRows(t.value);
  if (t.form?.dataset.form === "pass") calc();
  if (t.form && t.form.id === "edit") updateTrip(t.form);
  if (t.form?.dataset.form === "import") recount(t);
});
document.addEventListener("change", (e) => {
  let t = e.target;
  if (t.id === "restore-file" && t.files[0]) {
    const file = t.files[0];
    t.value = "";
    return backupAction(() => previewRestore(file));
  }
  if (
    ["start", "end", "inbound", "outbound"].includes(t.name) &&
    t.type === "text" &&
    valid(norm(t.value))
  )
    t.value = norm(t.value);
  if (t.name === "target" && $("#probe")) $("#probe").textContent = "";
  if (t.closest(".travel-fields") && t.form.elements.legs)
    filterTravelFields(t.form);
  if (t.name === "picker" && t.value) {
    t.form.elements.d.value = t.value;
    calc();
  }
  if (t.name === "jobFilter") return pickJob(+t.value);
  if (t.name === "variant") {
    setVariant(t.form);
    return updateTrip(t.form);
  }
  if (t.name === "filter") {
    filter = +t.value;
    render();
  }
  if (
    t.name === "code" &&
    t.form.elements.start.value === "00:00" &&
    t.form.elements.end.value === "00:00"
  )
    t = t.form.elements.t;
  if (t.name === "t") {
    let f = t.form.elements,
      r = jobTours(+t.form.dataset.job).find((x) => x.id == t.value);
    if (!r && f.start.value === "00:00" && f.end.value === "00:00") {
      f.start.value = "08:00";
      f.end.value = "16:30";
      f.rest.value = 30;
    }
    if (r) for (let k of ["start", "end", "rest"]) f[k].value = r[k];
    const original = t.form.dataset.id ? find(t.form.dataset.id) : null;
    resetTrip(
      t.form,
      original && original.t === +t.value
        ? travelDraft(original)
        : tourDefaults(r, +t.form.dataset.job),
    );
    calc();
    updateTrip(t.form);
  }
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  let f = e.target,
    type = f.dataset.form,
    id = f.dataset.id,
    v = Object.fromEntries(new FormData(f)),
    fail = (t) => {
      const error = f.querySelector("#err");
      if (!error) return notify(t);
      error.textContent = t;
      error.scrollIntoView({ block: "nearest" });
    };
  if (type === "password") return savePassword(f, fail);
  if (type === "newJob") return createJob(v.profile, fail);
  if (type === "backup-settings")
    return backupAction(() =>
      saveBackup({
        action: "configure",
        target: v.target,
        clock: v.clock,
        enabled: !!v.enabled,
        keep: Number(v.keep),
      }),
    );
  if (type === "travel") {
    const p = find(id);
    if (!p || locked(p.d) || off(p)) return fail("Resan kan inte ändras.");
    if (!p.done) return fail("Bekräfta först arbetspasset.");
    if (
      sourceActive(p) &&
      p.blocks.some((b) => absenceCodes.includes(b.code)) &&
      !v.checkedAbsence
    )
      return fail("Kontrollera frånvaron innan du bekräftar resorna.");
    for (const key of tripKeys) delete v[key];
    Object.assign(v, getTrip(f));
    const error = tripError(v, v.depart, v.back);
    if (error) return fail(error);
    v.confirmedAt = stockholmNow();
    if ((p.end < p.start ? add(p.d, 1) : p.d) + "T" + p.end > stockholmNow())
      return fail("Vänta tills passet har avslutats.");
    update("Resorna har sparats.", () => {
      p.travel = v;
      delete p.route;
      delete p.previousTravel;
    }).then(() => {
      if (view === 3) {
        const panel = document.getElementById("tax-month-" + mon(p.d));
        if (panel) panel.open = true;
      }
    });
    return;
  }
  if (type === "rule") return saveRule(v, id, fail);
  if (type === "profile" || type === "usual") {
    const owner = +f.dataset.job;
    const job = jobSettings(owner);
    if (!job) return fail("Jobbet saknas.");
    if (type === "profile") {
      v.profile = v.profile.trim();
      if (!uniqueJob(v.profile, owner)) return fail("Ange ett unikt jobbnamn.");
    }
    const {
      profile,
      company,
      allowance,
      serviceDefault,
      timeDefault,
      ...commute
    } = v;
    return update(
      type === "profile" ? "Profilen har sparats." : "Resorna har räknats om.",
      () =>
        Object.assign(job, {
          ...(type === "profile" ? { profile, company } : {}),
          allowance,
          serviceDefault,
          timeDefault,
          commute,
        }),
    );
  }
  if (type === "batch") {
    let a = inYear(id)
      .filter(visibleJob)
      .filter((p) => pending(p) && !checkPass(p) && v["p" + p.id]);
    return a.length ? approve(a) : fail("Markera minst ett pass.");
  }
  if (type === "import") {
    const a = importRows.filter((p, i) => v["p" + i] && p.ok);
    if (!a.length) return fail("Markera minst ett pass.");
    if (a.some((p) => locked(p.d))) return fail("Året är låst.");
    if (a.some((p, i) => overlap(p, [...db.passes, ...a.slice(0, i)])))
      return fail("Två pass överlappar. Avmarkera ett av dem.");
    selected = sort(a)[0].d;
    year = +selected.slice(0, 4);
    view = 0;
    scheduleWeek = false;
    filter = mode = 0;
    return update(
      "Schemat har lagts till i kalendern. " + missedConflicts(a),
      () =>
        a.forEach(({ ok, reason, num, ...p }) =>
          db.passes.push({ ...p, id: nextId(db.passes) }),
        ),
    );
  }
  if (type === "pass" || (type === "reg" && !tab)) {
    v.jobId = +f.dataset.job;
    if (!jobSettings(v.jobId)) return fail("Välj jobb.");
  }
  const original = type === "pass" && id ? find(id) : null;
  if (type === "pass" && off(v)) {
    if (original && timed(original))
      Object.assign(v, {
        start: original.start,
        end: original.end,
        rest: original.code === v.code ? original.rest : 0,
      });
    else Object.assign(v, { start: "00:00", end: "00:00", rest: 0 });
  }
  if ("start" in v) {
    v.start = norm(v.start);
    v.end = norm(v.end);
    v.rest = +v.rest;
    if (!off(v) && (!valid(v.start) || !valid(v.end) || dur(v) <= 0))
      return fail(
        "Kontrollera tider och rast. Använd 24-timmarsformat, exempelvis 21:30.",
      );
  }
  if (type === "reg") {
    v.num = v.num.trim().toUpperCase();
    v.name = v.name.trim();
    if (tab && (!v.name || !v.num)) return fail("Fyll i båda fälten.");
    if (!tab && !v.name) v.name = v.num ? "Vakt " + v.num : times(v);
    if (
      register().some(
        (x) =>
          (tab || jobId(x) === v.jobId) &&
          x.num === v.num &&
          (v.num || (x.start === v.start && x.end === v.end)) &&
          (id === "" || x.id != id),
      )
    )
      return fail(
        v.num
          ? "Numret eller koden används redan."
          : "En tur utan vaktnummer finns redan för de tiderna.",
      );
    if (!tab) {
      v.timesOnly = !v.num || !!v.timesOnly;
      v.days = selectedWeekdays(f) || (v.timesOnly ? everyDay : null);
      if (!v.days) {
        f.querySelector(".tourDays [role=alert]").textContent =
          "Välj minst en veckodag eller Alla dagar.";
        f.querySelector(".tourDays button").focus();
        return;
      }
      const route = getTrip(f);
      const error = tripError(route, v.depart || v.start, v.back || v.end);
      if (error) return fail(error);
      for (const key of tripKeys) delete v[key];
      if (f.dataset.review) {
        if (f.dataset.routeChanged) v.travel = route;
        const group = tourSuggestions().find(
          (g) => g.id === Number(f.dataset.review),
        );
        if (!group || group.jobId !== v.jobId || group.num !== v.num)
          return fail("Förslaget har ändrats. Öppna det igen.");
        delete v.variant;
        return saveReviewedTour(v, group);
      }
      v.travel = {};
      const original = register().find((x) => x.id == id)?.travel ?? {};
      const defaults = tourDefaults(null, v.jobId);
      for (const input of f.querySelectorAll(".travel-fields [name]")) {
        const key = input.name;
        if (key in original || v[key] !== (defaults[key] ?? ""))
          v.travel[key] = v[key];
        delete v[input.name];
      }
      if (f.dataset.routeChanged) Object.assign(v.travel, route);
      else
        for (const key of tripKeys)
          if (key in original) v.travel[key] = original[key];
      if (!f.dataset.travelChanged) delete v.travel;
    }
    return update("Registret har sparats.", () => {
      if (!tab && v.travel)
        keepConfirmedRoutes(
          register().find((x) => x.id == id),
          v,
        );
      if (id === "") return register().push({ ...v, id: nextId(register()) });
      const entry = register().find((x) => x.id == id);
      if (!tab) updateTourDays(entry, v);
      Object.assign(entry, v);
    });
  }
  if (type === "pass") {
    delete v.picker;
    if (!/^20\d\d-[01]\d-[0-3]\d$/.test(v.d) || iso(date(v.d)) !== v.d)
      return fail("Ange ett giltigt datum 2000–2099 i formatet ÅÅÅÅ-MM-DD.");
    if (locked(v.d) || (id && locked(find(id).d))) return fail("Året är låst.");
    v.done = !!v.done;
    v.t = Number(v.t);
    v.freeDay = !!original?.freeDay && v.code === "LE";
    if (v.freeDay) v.done = true;
    if (original?.blocks) {
      const changed = ["code", "start", "end", "rest"].some(
        (k) => v[k] !== original[k],
      );
      v.corrected = !!original.corrected || changed;
    }
    if (
      original &&
      ["t", "d", "start", "end", "rest", "code"].some(
        (k) => v[k] !== original[k],
      )
    ) {
      v.restFromTour = false;
      v.previousTravel =
        v.t === original.t
          ? (original.travel ?? original.previousTravel ?? null)
          : null;
      v.travel = null;
    }
    for (const key of tripKeys) delete v[key];
    const route = getTrip(f);
    if (off(v) || (original && original.t !== v.t)) v.route = null;
    if (!off(v)) {
      const error = tripError(route, v.start, v.end);
      if (error) return fail(error);
      if (f.dataset.routeChanged || f.dataset.copyRoute) {
        // En vanlig passändring ska inte frysa resvägen för 2.1.
        const existing = { ...original, ...v };
        if (existing.travel || existing.previousTravel) {
          const key = existing.travel ? "travel" : "previousTravel";
          v[key] = { ...existing[key], ...route };
        } else v.route = route;
      }
    }
    if (original && v.t !== original.t)
      v.vakt = jobTours(v.jobId).find((t) => t.id === v.t)?.num || "";
    if (
      overlap(
        v,
        db.passes.filter((p) => p.id != id),
      )
    )
      return fail(
        "Tiden överlappar ett annat pass. Kontrollera datum och tider.",
      );
    selected = v.d;
    filter = 0;
    year = +v.d.slice(0, 4);
    return update("Passet har sparats.", () =>
      id
        ? Object.assign(find(id), v)
        : db.passes.push({ ...v, id: nextId(db.passes) }),
    );
  }
});
load();
