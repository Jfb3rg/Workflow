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
let now = stockholmNow(),
  today = now.slice(0, 10);
const shiftEnd = (p) => (p.end < p.start ? add(p.d, 1) : p.d) + "T" + p.end,
  tm = (t) => +t.slice(0, 2) * 60 + +t.slice(3),
  atNight = (p) => p.end < p.start || p.start < "06:00" || p.end > "22:00",
  night = (p) =>
    sourceActive(p)
      ? p.blocks.some((b) => ["AR", "ÖT"].includes(b.code) && atNight(b))
      : !off(p) && atNight(p),
  off = (p) => ["SE", "SJ", "LE", "KO", "TB"].includes(p.code),
  dur = (p) =>
    sourceActive(p)
      ? p.work
      : off(p)
        ? 0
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
    "Översikt",
    "Kalender",
    "Turer & koder",
    "Deklaration",
    "Inställningar",
  ],
  navicons = [
    "layout-dashboard",
    "calendar-days",
    "route",
    "file-text",
    "settings",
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
  tour = (p) => db.tours.find((t) => t.id === p.t),
  name = (p) => esc(category(p)),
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
  document.documentElement.classList.toggle("dark", db.dark);
  document.title = "WorkFlow · " + nav[view];
  rail.style.display = "";
  rail.hidden = false;
  rail.innerHTML =
    logo +
    '<nav class="navs">' +
    nav
      .map((v, i) =>
        B(
          "go:" + i,
          v,
          navicons[i],
          "nav " + (view === i ? "active" : ""),
          'aria-label="' +
            v +
            '" title="' +
            v +
            '" ' +
            (view === i ? 'aria-current="page"' : ""),
        ),
      )
      .join("") +
    '</nav><div class="railfoot">' +
    seg("theme", [I("sun") + "Ljust", I("moon") + "Mörkt"], +db.dark) +
    B(
      "go:4",
      '<span class="avatar">W</span><span class="grow"><b>' +
        esc(db.profile) +
        "</b><small>" +
        (lan ? "Nätverksversion" : "Lokal version") +
        "</small></span>" +
        I("chevron-right"),
      "",
      "profile",
    ) +
    "</div>";
  const tools =
    view === 1 || (view === 0 && (db.passes.length || db.locked.length))
      ? scheduleTools()
      : "";
  const count = db.passes.filter(pending).length;
  const alerts = icon(
    "alerts",
    "bell",
    "Aviseringar · " + count + " pass att bekräfta",
  ).replace(
    "</button>",
    (count ? '<span class="dot"></span>' : "") + "</button>",
  );
  app.innerHTML = `<div class="container">
  <div class="mobile between mobilebar">${logo}<div class="flex">${icon("theme:" + Number(!db.dark), db.dark ? "sun" : "moon", "Byt tema", "plain")}${alerts}</div></div>
  <header class="between pagehead"><div><h1>${nav[view]}</h1><p class="sub">${[fmt(today) + " " + today.slice(0, 4), "Schema och arbetstid", "Sparade turer och schemakoder", "Underlag för inkomstår " + year, "Profil och appinställningar"][view]}</p></div>
  <div class="flex tools">${tools}<span class="desktop">${alerts}</span></div></header>
  ${[home, calendar, registry, declaration, prefs][view]()}</div>`;
  if (view === 4) refreshBackups();
  if (view === 4) filterTravelFields($('[data-form="profile"]'));
}
function shiftTimeline(p) {
  return `<div class="shift-line">
    <div><small>Start</small><b>${esc(p.start)}</b></div>
    <div class="shift-span">${night(p) ? I("moon") : I("sun")} ${hrs(dur(p))}</div>
    <div><small>${p.end < p.start ? "Nästa dag" : "Slut"}</small><b>${esc(p.end)}</b></div>
  </div>`;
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
function scheduleTools() {
  return (
    B(
      "import",
      '<span class="wide">Importera schema</span><span class="short">Importera</span>',
      "upload",
      "btn primary",
    ) + B("new", "Nytt pass", "plus")
  );
}

function yearOverview(report) {
  const available = report.net != null;
  const total = available ? cash(moneyRound(report.net + report.trips)) : "–";
  const detail = report.missing
    ? "Låst årsunderlag saknas"
    : !available
      ? "Kontrollera årets belopp"
      : report.pending
        ? Number(report.pending) + " pass att granska"
        : "Endast bekräftade resor";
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
      <div class="between"><span>Preliminärt avdrag</span>${B("year", year + I("chevron-down"), "", "year")}</div>
      ${B("go:3", `<strong>${total}</strong>${I("arrow-up-right")}<span>${detail}</span>`, "", "amount", 'aria-label="Öppna deklarationen, preliminärt avdrag ' + total + ". " + detail + '"')}
      ${available ? `<div class="split"><div>2.1 Arbetsresor<b>${cash(Number(report.net))}</b><small>Efter årsgränsen</small></div><div>2.2 Tjänsteresor<b>${cash(Number(report.trips))}</b></div></div>` : B("go:3", "Visa underlag", "file-text", "link")}
    </div>
    ${
      report.missing
        ? ""
        : `<div class="workchart"><div class="between wrap"><span>Bekräftad arbetstid · ${year}</span><b>${hrs(report.work)}</b></div>
      <div class="bars">${bars}</div></div>`
    }
  </section>`;
}
function monthOverview(list) {
  const month = list.filter((p) => !off(p) && mon(p.d) === mon(selected));
  const done = month.filter((p) => p.done);
  const metric = (index, label, value, iconName) =>
    B(
      "metric:" + index,
      `<span class="flex">${I(iconName)}${label}</span><b>${value}</b>`,
      "",
      "metric",
    );
  return `<section class="card month-stats">
    <div class="between period">
      <div class="flex">${icon("period:-1", "chevron-left", "Föregående månad", "plain small")}<h2>${cap(ms[mon(selected)])} ${year}</h2>${icon("period:1", "chevron-right", "Nästa månad", "plain small")}</div>
      ${B("month:" + mon(selected), "Kalender" + I("chevron-right"), "", "link")}
    </div>
    <div class="metrics">
      ${metric(0, "Bekräftad tid", hrs(sum(done, dur)), "clock-3")}
      ${metric(1, "Arbetspass", month.length, "calendar-days")}
      ${metric(2, "Nattpass", month.filter(night).length, "moon")}
      ${metric(3, "Bekräftad rast", hrs(sum(done, (p) => p.rest)), "coffee")}
    </div>
  </section>`;
}
function home() {
  const warning = backupWarning
    ? '<div class="info gold between wrap" role="alert">' +
      esc(backupWarning) +
      B("go:4", "Säkerhetskopior", "settings") +
      "</div>"
    : "";
  if (!db.passes.length && !db.locked.length)
    return (
      warning +
      `
    <section class="hero welcome">
      ${I("calendar-plus-2")}<h2>Lägg till ditt första schema</h2>
      <p>Importera en PDF eller registrera ett pass. Här ser du sedan arbetstid, kommande pass och preliminära avdrag.</p>
      <div class="flex wrap">${scheduleTools()}</div>
    </section>
    <div class="cols setup">
      ${B("go:2", '<span class="grow"><b>Turer och koder</b><small>Spara tider för turer du ofta kör.</small></span>' + I("chevron-right"), "route", "card pad flex")}
      ${B("go:4", '<span class="grow"><b>Inställningar</b><small>Välj resväg och plats för säkerhetskopior.</small></span>' + I("chevron-right"), "settings", "card pad flex")}
    </div>`
    );
  const list = inYear(),
    todo = list.filter(pending);
  const next = sort(
    db.passes.filter((p) => !off(p) && !p.done && shiftEnd(p) > now),
  )[0];
  const ongoing = next && next.d + "T" + next.start <= now;
  return (
    warning +
    yearOverview(annualReport()) +
    monthOverview(list) +
    `
  <div class="cols">
    <section class="card">
      <div class="between cardhead"><div class="flex"><h2>Att bekräfta · ${year}</h2><span class="count">${todo.length}</span></div>
        ${todo.length > 1 ? B("batch", "Bekräfta flera", "", "link") : ""}</div>
      <div class="rows">${todo.length ? rows(todo.slice(0, 3), true) : '<p class="empty">Inga pass väntar på bekräftelse.</p>'}
        ${todo.length > 3 ? B("batch", "Visa alla (" + todo.length + ")", "", "link more") : ""}</div>
    </section>
    <section class="card nextcard">
      <div class="between cardhead"><h2>${ongoing ? "Pågående pass" : "Nästa pass"}</h2>
        ${next ? tag(next.d === today ? "I dag" : fmt(next.d)) : ""}</div>
      ${
        next
          ? shiftTimeline(next) +
            B(
              "pass:" + next.id,
              `<span class="grow"><b>${name(next)}</b><span class="sub">${next.rest} min rast${tour(next) || next.vakt ? " · Vakt " + number(next) : ""}</span></span>${I("chevron-right")}`,
              "",
              "next between full",
            )
          : '<p class="empty">Inga kommande pass.</p>'
      }
    </section>
  </div>`
  );
}
const weekStart = (s) => add(s, -dow(s)),
  weekNo = (s) => {
    let thu = date(add(weekStart(s), 3));
    return (
      1 + Math.floor((thu - Date.UTC(thu.getFullYear(), 0, 1)) / 604800000)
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
      db.passes.filter(
        (p) =>
          [
            true,
            pending(p),
            night(p),
            !p.freeDay && ["SJ", "LE", "SE"].some((c) => hasCode(p, c)),
            p.done && !off(p),
            overtime(p) > 0,
            !!p.freeDay,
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
  const filterTotal = selectedCode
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
 ${list.some((p) => p.blocks || p.freeDay) ? '<details class="card pad"><summary>Summering för urvalet</summary>' + summaryBox(list) + "</details>" : ""}
 <section class="card">${mode === 2 ? '<div class="rows">' + rows(list) + "</div>" : grid}</section>
 ${mode === 2 ? "" : `<section class="card" id="daylist">${head(fmt(selected), B("new", "Nytt pass", "plus", "link"))}<div class="rows">${daylist.length ? daylist.map((p) => '<div class="between">' + row(p) + '<span class="desktop">' + status(p) + "</span></div>").join("") : '<p class="empty">Inga pass för den här dagen.</p>'}</div></section>`}</div>`;
}
const register = () => (tab ? db.codes : db.tours);
function registry() {
  return `<div class="stack"><div class="between wrap">${seg("tab", ["Turer", "Schemakoder"], tab)}${B("editreg:new", tab ? "Ny kod" : "Ny tur", "plus", "btn primary")}</div><section class="card pad stack"><div class="search flex">${I("search")}<input type="search" aria-label="Sök i registret" placeholder="${tab ? "Sök kod eller namn" : "Sök destination eller vaktnummer"}"></div><div id="results">${registryRows("")}</div></section></div>`;
}
function registryRows(q) {
  return (
    register()
      .filter((t) =>
        (t.num + " " + t.name).toLowerCase().includes(q.toLowerCase()),
      )
      .map(
        (t) =>
          `<div class="row"><button class="grow flex" data-a="editreg:${t.id}"><span class="tile">${I(tab ? "bookmark" : "route")}</span><span class="grow"><b>${esc(t.name)}</b><small>${esc(t.num)}${tab ? "" : " · " + esc(t.days)}</small></span></button>${tab ? "" : '<span class="stamp desktop">' + times(t) + "</span>"}${icon("dup:" + t.id, "copy", "Duplicera", "small plain desktop")}${icon("editreg:" + t.id, "pencil", "Ändra", "small")}</div>`,
      )
      .join("") || '<p class="empty">Inga träffar.</p>'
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
  guides: {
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

  const allowance = allowanceOptions.find(([key]) => key === db.allowance)?.[1];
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
        <div class="flex wrap"><small>Förval · ${esc(allowance ?? "Ej valt")}</small>${B("go:4", "Ändra", "pencil", "link", 'aria-label="Ändra förval för traktamente"')}</div>
      </section>
    </div>
    <div>${links("general")}
    <small>Länkarna öppnas i en ny flik. Kontrollera att uppgifterna gäller inkomstår ${year}.</small></div>
  </section>`;
}
function prefs() {
  return `<div class="stack preferences">
    <nav class="card shortcuts" aria-label="Genvägar i inställningar">
      ${B("jump:backups", "Säkerhetskopior", "database", "link")}
      ${B("jump:profile", "Profil och resor", "user-round", "link")}
      ${B("jump:rules", "Skatteregler", "file-text", "link")}
      ${B("jump:appearance", "Utseende", "moon", "link")}
    </nav>
    <section class="card pad stack" id="backups">${backupPanel()}</section><div id="profile" class="card pad stack"><h2>Profil</h2><form data-form="profile" class="stack">${field("profile", "Profilnamn", db.profile, "text", 'required maxlength="28"')}${field("company", "Arbetsgivare", db.company, "text", 'maxlength="50"')}
  <hr><h3>Mina arbetsresor</h3><p class="sub">Förval för nya turer och egna pass. Du kan ändra dem för varje resa. Sparade turer och bekräftade resor behåller sina uppgifter.</p>
  <div class="stack travel-fields">${commuteFields(db.commute ?? {})}</div>
  ${select("allowance", "Traktamente från arbetsgivaren", allowanceOptions, db.allowance)}
  <div><button class="btn primary">Spara profil</button></div></form></div>${rulesPanel()}<div id="appearance" class="card pad stack">${lan ? B("logout", "Logga ut", "log-out") : ""}<hr><h3>Utseende</h3>${seg("theme", [I("sun") + "Ljust", I("moon") + "Mörkt"], +db.dark)}<hr><div class="flex wrap">${B("undo", "Ångra senaste ändring", "undo-2", "btn", undo ? "" : "disabled")}</div></div></div>`;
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
  const l = locked(p.d);
  show(
    name(p),
    `<div class="between wrap"><b>${fmt(p.d)} ${p.d.slice(0, 4)}</b>${status(p)}</div><div class="info green stack"><h2>${times(p)}</h2><div>${p.freeDay ? "Inget nytt pass börjar den här dagen." : bankLeave(p) ? (p.vakt || tour(p) ? "Vakt " + number(p) : "") : off(p) ? "Frånvaro · " + number(p) : hrs(dur(p)) + " arbete · " + p.rest + " min rast · Vakt " + number(p)}</div>${timed(p) && p.end < p.start ? '<div class="flex">' + I("moon") + "Slutar " + fmt(add(p.d, 1)).toLowerCase() + "</div>" : ""}</div>
 ${leaveDetail(p)}${sourceLines(p)}${overtime(p) ? tag("Övertid " + overtime(p) + " min", "blue") : ""}${p.comment ? "<div>" + esc(p.comment) + "</div>" : ""}${!off(p) && !l ? B("trip:" + p.id, "Granska resor · 2.1 och 2.2", "route", "link") : ""}${l ? "<p>Året är låst.</p>" : ""}`,
    l
      ? ""
      : (pending(p)
          ? B("ok:" + p.id, "Kördes enligt schema", "check", "btn primary")
          : "") +
          B("edit:" + p.id, "Ändra tider", "pencil") +
          icon("clone:" + p.id, "copy", "Kopiera pass") +
          icon("delete:" + p.id, "trash-2", "Ta bort", "danger"),
  );
}
const clockFields = (p) =>
  '<div class="pair">' +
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
  "</div>" +
  field(
    "rest",
    "Rast i minuter",
    p.rest,
    "number",
    'min="0" max="1439" required',
  );
function editPass(p, copy = false) {
  const v = p
    ? { ...p }
    : {
        t: -1,
        start: "08:00",
        end: "16:30",
        rest: 30,
        d: view === 1 || ym(selected) !== ym(today) ? selected : today,
        done: false,
        code: "AR",
        comment: "",
      };
  if (copy) v.d = add(v.d, 1);
  let body =
    (p?.blocks && !copy
      ? '<div class="info gold">Vid ändrade tider eller kod ersätter du passets summering. Tidsraderna finns kvar som underlag.</div>'
      : "") +
    '<div class="datefield">' +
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
      "t",
      "Tur och vaktnummer",
      [
        [-1, v.vakt && v.t === -1 ? "Vakt " + v.vakt : "Eget pass"],
        ...db.tours.map((t) => [t.id, t.name + " · " + t.num]),
      ],
      v.t,
    ) +
    select(
      "code",
      "Schemakod",
      db.codes.map((c) => [c.num, c.name + " (" + c.num + ")"]),
      v.code,
    ) +
    '<section class="stack" id="work">' +
    clockFields(v) +
    '<div class="info green" id="math"></div>' +
    "</section>" +
    field("comment", "Anteckning", v.comment, "text", 'maxlength="140"') +
    box("done", "Bekräftat pass", !!p && p.done && !copy) +
    (p?.travel && !copy
      ? "<small>Om du ändrar passet behöver du bekräfta resorna på nytt. Vid byte av tur används den nya turens uppgifter.</small>"
      : "");
  show(
    p && !copy ? "Ändra pass" : "Nytt pass",
    form("pass", body, p && !copy ? p.id : ""),
    B("close", "Avbryt") + submit("Spara pass"),
  );
  calc();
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
function editReg(id, copy) {
  const t = register().find((x) => x.id == id) || {
      name: "",
      num: "",
      days: "Alla dagar",
      start: "08:00",
      end: "16:30",
      rest: 30,
    },
    fresh = id === "new" || copy;
  const used =
    !fresh &&
    (tab
      ? seed().codes.some((c) => c.num === t.num) ||
        db.passes.some((p) => p.code === t.num)
      : db.passes.some((p) => p.t === t.id));
  show(
    (fresh ? "Ny " : "Ändra ") + (tab ? "schemakod" : "tur"),
    form(
      "reg",
      field(
        "name",
        tab ? "Benämning" : "Destination",
        t.name,
        "text",
        'required maxlength="36"',
      ) +
        field(
          "num",
          tab ? "Kod" : "Vaktnummer",
          copy ? "" : t.num,
          "text",
          'required maxlength="10" ' + (used ? "readonly" : ""),
        ) +
        (tab
          ? ""
          : select(
              "days",
              "Veckodag",
              ["Alla dagar", ...ds.map(cap)].map((x) => [x, x]),
              t.days,
            ) +
            clockFields(t) +
            '<details class="tour-travel"><summary>Resor och avstånd · 2.1 och 2.2</summary>' +
            travelFields(tourDefaults(t), false) +
            "</details>") +
        (used
          ? "<small>Posten används i schemat eller ingår i grundregistret. Numret eller koden är låst.</small>"
          : ""),
      fresh ? "" : id,
    ),
    (!fresh && !used
      ? B("delreg:" + id, "Ta bort", "trash-2", "btn danger")
      : "") +
      B("close", "Avbryt") +
      submit("Spara"),
  );
  if (!tab) filterTravelFields($("#edit"));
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
  sourceActive(p) ? p.overtime : p.code === "ÖT" ? dur(p) : 0;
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
function ledger(items) {
  const tally = (code) => sum(items, (p) => codeMinutes(p, code));
  return {
    work: sum(items, dur),
    ot: sum(items, overtime),
    rest: sum(
      items.filter((p) => !off(p)),
      (p) => p.rest,
    ),
    tb: tally("TB"),
    ko: tally("KO"),
    sj: tally("SJ"),
    free: items.filter((p) => p.freeDay).length,
    days: items.filter((p) => !off(p)).length,
  };
}
function summaryBox(items, report) {
  const x = ledger(items);
  const line = (t, n) =>
    '<div class="between"><span>' + t + "</span><b>" + hrs(n) + "</b></div>";
  const names = [x.days + " arbetspass", x.free ? x.free + " lediga dagar" : ""]
    .filter(Boolean)
    .join(" · ");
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
function importCard(p, i) {
  const extra = leaveDetail(p);
  const sub = p.freeDay
    ? ""
    : `<small>${times(p)}${off(p) ? "" : " · " + hrs(dur(p)) + " arbete · " + p.rest + " min rast"}${overtime(p) ? " · " + overtime(p) + " min övertid" : ""}</small>`;
  return `<article class="import-card"><label class="flex check"><input type="checkbox" name="p${i}" ${p.ok ? "checked" : "disabled"}><span class="grow">${esc(p.d)} · ${name(p)}${sub}${p.reason ? '<small class="review">' + esc(p.reason) + "</small>" : ""}${extra}</span></label>${sourceLines(p)}</article>`;
}
let importRows = [];
modal.addEventListener("close", () => {
  if (!modal.open) {
    importRows = [];
    restoreChoice = null;
    modal.replaceChildren();
  }
});
function preview() {
  importRows = [];
  show(
    "Importera schema",
    `<p>Välj ett månadsschema från Medvind eller en PDF med en rad per pass.</p><div class="info green">Du granskar schemat innan något läggs till. Originalfilen sparas inte.</div><input type="file" id="file" accept="application/pdf"><div id="progress" role="status"></div>`,
  );
  $("#file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const status = $("#progress");
    status.textContent = "Läser schema …";
    const revisionAtStart = revision;
    e.target.disabled = true;
    try {
      const r = await fetch("/api/pdf", { method: "POST", body: file });
      const report = await r.json().catch(() => ({}));
      if (!status.isConnected || !modal.open || revisionAtStart !== revision)
        return;
      if (!r.ok)
        throw Error(
          r.status === 413
            ? "Välj en PDF under 10 MB."
            : report.error || "Kunde inte läsa PDF-filen.",
        );
      const { rows, skipped, ignored } = report;
      const calendar = report.format === "Medvind";
      importRows = rows.map((p) => {
        const tour = db.tours.find(
          (x) =>
            x.num === p.num &&
            (x.days === "Alla dagar" || x.days === cap(ds[dow(p.d)])),
        );
        const v = {
          ...p,
          vakt: p.num,
          t: tour?.id ?? -1,
          code: p.code || "AR",
          done: !!p.freeDay,
          rest: p.rest ?? tour?.rest ?? 0,
          comment: "",
        };
        const validRow =
          iso(date(v.d)) === v.d &&
          valid(v.start) &&
          valid(v.end) &&
          (off(v) || dur(v) > 0);
        const old = db.passes.find((x) => overlap(v, [x]));
        v.reason = !validRow
          ? "Ogiltig tidsrad"
          : locked(v.d)
            ? "Låst år"
            : !old
              ? ""
              : old.d === v.d &&
                  old.start === v.start &&
                  old.end === v.end &&
                  old.code === v.code &&
                  old.rest === v.rest &&
                  number(old) === number(v) &&
                  JSON.stringify(old.blocks) === JSON.stringify(v.blocks)
                ? "Finns redan"
                : "Överlappar en sparad post. Granska i kalendern.";
        v.ok = !v.reason;
        return v;
      });
      const warnings = ignored
        ? `<details class="info gold" ${calendar ? "open" : ""}><summary>${ignored} ${calendar ? "dagar att granska" : "andra textrader"}</summary>${skipped.map((x) => '<p class="sub">' + esc(x) + "</p>").join("")}</details>`
        : "";
      const intro = calendar
        ? `<b>Medvind · ${esc(report.period.join(" – "))}</b>${summaryBox(importRows, report)}`
        : '<div class="info green">' +
          rows.length +
          " tolkade rader. Om rast saknas används turens rast eller 0 min.</div>";
      const existing = importRows.filter((p) => !p.ok).length;
      show(
        "Granska tolkningen",
        intro +
          warnings +
          (existing
            ? '<div class="info gold">' +
              existing +
              " poster kan inte läggas till. Befintliga pass skrivs inte över.</div>"
            : "") +
          (!rows.length
            ? "<p>Inga pass kunde läsas. Kontrollera PDF-formatet.</p>"
            : "") +
          form("import", importRows.map(importCard).join("")),
        B("import", "Välj annan fil") + submit("Importera"),
      );
      recount();
    } catch (err) {
      status.textContent = err.message;
      e.target.disabled = false;
      e.target.value = "";
    }
  };
}
function recount() {
  const a = importRows.filter(
    (p, i) => modal.querySelector("[name=p" + i + "]")?.checked,
  );
  const b = modal.querySelector('[form="edit"]');
  b.disabled = !a.length;
  b.textContent = a.length
    ? "Importera " +
      a.length +
      " " +
      (a.some((p) => off(p)) ? "poster" : "pass") +
      " · " +
      hrs(sum(a, dur))
    : "Inga valda poster";
}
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
const persistTheme = (n) =>
  update("Utseendet har sparats.", () => (db.dark = !!n));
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
  if (action.startsWith("backup-")) return handleBackup(action, n);
  switch (action) {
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
    case "recurring":
      return showRecurring();
    case "trip":
      return showTravel(p);
    case "pdf":
      return downloadReport();
    case "lock":
      return ask(
        "Lås " + year + "?",
        "Årets pass och beräkningar sparas som de visas nu. Antal pass att granska: " +
          annualReport().pending +
          ". Gula poster ingår inte i beloppen.",
        "freeze",
        "Lås året",
      );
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
        "Den låsta sammanställningen ersätts av en ny beräkning.",
        "thaw",
        "Lås upp",
      );
    case "thaw":
      return update("Året är upplåst.", () => {
        db.locked = db.locked.filter((y) => y !== year);
        if (db.reports) delete db.reports[year];
      });
    case "go":
      return go(n);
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
      $("#announcement").textContent = $(".period h2").textContent;
      document
        .querySelector('[data-a="period:' + n + '"]')
        .focus({ preventScroll: true });
      return;
    case "metric":
      mode = 2;
      filter = [4, 0, 2, 4][n];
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
      return editPass();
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
      const todo = inYear(batchYear).filter(pending);
      return show(
        "Bekräfta pass · " + batchYear,
        '<p class="sub">Markera de arbetspass som stämmer med schemat.</p>' +
          form(
            "batch",
            todo
              .map((p) =>
                box("p" + p.id, fmt(p.d) + " · " + name(p) + " · " + times(p)),
              )
              .join(""),
            batchYear,
          ),
        B("all", "Markera alla") + submit("Bekräfta valda"),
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
      for (const p of db.passes.filter(pending)) {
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
      return editReg(s, action === "dup");
    case "delreg":
      return ask(
        "Ta bort posten?",
        "Posten tas bort från ditt register.",
        "rmreg:" + n,
        "Ta bort",
      );
    case "rmreg":
      return update("Posten har tagits bort.", () =>
        register().splice(
          register().findIndex((t) => t.id === n),
          1,
        ),
      );
    case "import":
      return preview();
    case "backup":
      return location.assign("/api/backup");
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
  if (t.form?.dataset.form === "reg" && t.closest(".travel-fields"))
    t.form.dataset.travelChanged = "yes";
  if (t.form?.dataset.form === "travel") previewTravel();
  if (t.type === "search") $("#results").innerHTML = registryRows(t.value);
  if (t.form?.dataset.form === "pass") calc();
  if (t.form?.dataset.form === "import") recount();
});
document.addEventListener("change", (e) => {
  let t = e.target;
  if (t.id === "restore-file" && t.files[0]) {
    const file = t.files[0];
    t.value = "";
    return backupAction(() => previewRestore(file));
  }
  if (t.name === "target" && $("#probe")) $("#probe").textContent = "";
  if (t.closest(".travel-fields")) filterTravelFields(t.form);
  if (t.name === "picker" && t.value) {
    t.form.elements.d.value = t.value;
    calc();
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
      r = db.tours.find((x) => x.id == t.value);
    if (!r && f.start.value === "00:00" && f.end.value === "00:00") {
      f.start.value = "08:00";
      f.end.value = "16:30";
      f.rest.value = 30;
    }
    if (r) for (let k of ["start", "end", "rest"]) f[k].value = r[k];
    calc();
  }
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  let f = e.target,
    type = f.dataset.form,
    id = f.dataset.id,
    v = Object.fromEntries(new FormData(f)),
    fail = (t) => ($("#err").textContent = t);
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
  if (type === "recurring") {
    const choices = recurringTrips().filter(({ p }) => v["p" + p.id]);
    if (!choices.length) return fail("Markera minst ett pass.");
    return update("Valda resor har bekräftats.", () => {
      for (const { p, v: travel } of choices)
        p.travel = { ...travel, confirmedAt: stockholmNow() };
    });
  }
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
    v.confirmedAt = stockholmNow();
    if ((p.end < p.start ? add(p.d, 1) : p.d) + "T" + p.end > stockholmNow())
      return fail("Vänta tills passet har avslutats.");
    update("Resorna har sparats.", () => {
      p.travel = v;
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
  if (type === "profile") {
    const { profile, company, allowance, ...commute } = v;
    return update("Profilen har sparats.", () =>
      Object.assign(db, { profile, company, allowance, commute }),
    );
  }
  if (type === "batch") {
    let a = inYear(id).filter((p) => pending(p) && v["p" + p.id]);
    return a.length ? approve(a) : fail("Markera minst ett pass.");
  }
  if (type === "import") {
    const a = importRows.filter((p, i) => v["p" + i] && p.ok);
    if (!a.length) return fail("Markera minst ett pass.");
    if (a.some((p) => locked(p.d))) return fail("Året är låst.");
    if (a.some((p, i) => overlap(p, [...db.passes, ...a.slice(0, i)])))
      return fail("Två pass överlappar. Avmarkera ett av dem.");
    selected = a[0].d;
    year = +selected.slice(0, 4);
    view = 1;
    filter = mode = 0;
    return update("Schemat har lagts till i kalendern.", () =>
      a.forEach(({ ok, reason, num, ...p }) =>
        db.passes.push({ ...p, id: nextId(db.passes) }),
      ),
    );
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
    if (!v.name || !v.num) return fail("Fyll i båda fälten.");
    if (register().some((x) => x.num === v.num && (id === "" || x.id != id)))
      return fail("Numret eller koden används redan.");
    if (!tab) {
      v.travel = {};
      for (const input of f.querySelectorAll(".travel-fields [name]")) {
        v.travel[input.name] = v[input.name];
        delete v[input.name];
      }
      if (id && !f.dataset.travelChanged) delete v.travel;
    }
    return update("Registret har sparats.", () =>
      id === ""
        ? register().push({ ...v, id: nextId(register()) })
        : Object.assign(
            register().find((x) => x.id == id),
            v,
          ),
    );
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
      v.previousTravel =
        v.t === original.t
          ? (original.travel ?? original.previousTravel ?? null)
          : null;
      v.travel = null;
    }
    if (original && v.t !== original.t)
      v.vakt = db.tours.find((t) => t.id === v.t)?.num || "";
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
