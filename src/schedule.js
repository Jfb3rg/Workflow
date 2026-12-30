// Kalendern och inkorgen utgår från samma månad. Veckovyn får också
// visa angränsande datum, men ändrar inte urvalet för massbekräftelse.
let compactBanner = false,
  scheduleWeek = false;

function checkPass(p) {
  const t = tour(p) || tourByNumber(jobId(p), p.vakt);
  if (p.previousTravel || p.corrected) return "Ändrat pass";
  if (hasAbsence(p)) return "Pass med frånvaro";
  if (severalPasses(p)) return "Flera pass samma dag";
  if (shiftEnd(p).slice(0, 4) !== p.d.slice(0, 4))
    return "Pass över årsskiftet";
  if (t) {
    if (!runsOn(t, p.d)) return "Annan veckodag";
    if (t.start !== p.start) return "Ändrad starttid";
    if (t.end !== p.end) return "Ändrad sluttid";
    if (!t.timesOnly && t.rest !== breakMinutes(p)) return "Ändrad rast";
  }
  if (overtime(p) > 0) return "Övertid";
  return "";
}
function monthQueue() {
  const list = inYear()
    .filter(visibleJob)
    .filter((p) => ym(p.d) === ym(selected) && !off(p));
  const done = list.filter((p) => p.done),
    ready = [],
    checks = [],
    trips = [];
  for (const p of list) {
    if (pending(p)) {
      const reason = checkPass(p);
      if (reason) checks.push({ p, reason });
      else ready.push(p);
    } else if (p.done && !locked(p.d) && shiftEnd(p) <= now) {
      const { commute, service } = passTravel(p, now);
      if (commute.state === "gold" || service.state === "gold") trips.push(p);
    }
  }
  return { list, done, ready, checks, trips };
}

function topBar(queue) {
  const navItem = (action, i, title, current, badge = 0) =>
    B(
      action,
      title + (badge ? "<b>" + badge + "</b>" : ""),
      i,
      "navItem",
      current ? 'aria-current="page"' : "",
    );
  const cnt = visiblePasses().filter(pending).length;
  const count = queue ? queue.checks.length + queue.trips.length : 0;
  const alerts = icon(
    "alerts",
    "bell",
    "Aviseringar · " + cnt + " pass att bekräfta",
    "plain",
  ).replace(
    "</button>",
    (cnt ? '<span class="dot"></span>' : "") + "</button>",
  );
  return `<div class="frame">${logo}<nav aria-label="Huvudmeny">
 ${navItem("go:0", "calendar-days", "Schema", view < 2)}
 ${navItem("inbox", "inbox", "Inkorg", false, count)}
 ${navItem("go:2", "route", "Turer", view === 2, tourSuggestions().length)}
 ${navItem("go:5", "chart-no-axes-column", "Statistik", view === 5)}
 ${navItem("go:3", "file-text", "Årsunderlag", view === 3)}</nav>
 <div class="tools">${view < 2 ? B("import", "Importera", "upload", "load") : ""}
 ${icon("go:1", "list-filter", "Detaljerad kalender och filter", "plain")}
 ${alerts}${icon("go:4", "settings", "Inställningar", "plain")}</div></div>`;
}

function nextShift() {
  const p = sort(
    visiblePasses().filter((p) => !off(p) && !p.done && shiftEnd(p) > now),
  )[0];
  const ongoing = p && p.d + "T" + p.start <= now;
  const when =
    p &&
    (p.d === today
      ? "I dag"
      : p.d === add(today, 1)
        ? "I morgon"
        : fmt(p.d) +
          (p.d.slice(0, 4) !== today.slice(0, 4) ? " " + p.d.slice(0, 4) : ""));
  const action = compactBanner ? "Visa bild" : "Dölj bild";
  return `<section class="horizon ${compactBanner ? "compact" : ""}">
 ${compactBanner ? "" : '<canvas id="land" aria-hidden="true"></canvas>'}
 ${B(
   p ? "pass:" + p.id : "new",
   p
     ? `
 <span>${I(night(p) ? "moon" : "sun")} ${ongoing ? "Pågående pass" : "Nästa pass"} · ${when}</span>
 <strong>${name(p)}</strong><b>${esc(p.start)}–${esc(p.end)}${p.end < p.start ? " <sup>+1</sup>" : ""}</b>`
     : `<span>${I("calendar-days")} ${fmt(today)}</span><strong>${visiblePasses().length ? "Inga kommande pass" : "Ditt schema"}</strong><b>${I("plus")} Lägg till pass</b>`,
   "",
   "nextInfo" +
     ((p ? category(p).length > 15 : visiblePasses().length > 0)
       ? " longName"
       : ""),
 )}
 ${B("banner", "<span>" + action + "</span>", compactBanner ? "image" : "image-off", "toggle", 'aria-label="' + action + '" title="' + action + '" aria-pressed="' + !compactBanner + '"')}
 </section>`;
}
const dateLabel = (d) => cap(ds[dow(d)].slice(0, 3));
function agendaDay(d) {
  const ps = sort(
    visiblePasses().filter(
      (p) =>
        p.d === d ||
        (p.end < p.start && p.end !== "00:00" && add(p.d, 1) === d),
    ),
  );
  if (ps.length === 1 && ps[0].d === d && !ps[0].freeDay)
    return showPass(ps[0]);
  return show(
    fmt(d),
    ps.length ? rows(ps) : "<p>Inga pass för den här dagen.</p>",
    locked(d) ? "" : B("new:" + d, "Nytt pass", "plus", "btn primary"),
  );
}
function agenda(queue) {
  const start = ym(selected) + "-01",
    end = add(iso(new Date(year, mon(selected) + 1, 1)), -1);
  const first = weekStart(start),
    last = add(weekStart(end), 6);
  const weeks = listDates(first, last).filter((d) => dow(d) === 0);
  const dates = scheduleWeek
    ? listDates(weekStart(selected), add(weekStart(selected), 6))
    : listDates(first, last);
  const days = new Map();
  for (const p of sort(visiblePasses())) {
    if (!days.has(p.d)) days.set(p.d, []);
    days.get(p.d).push(p);
  }
  const flagged = new Set([
    ...queue.checks.map((x) => x.p.id),
    ...queue.trips.map((p) => p.id),
  ]);
  const cells = dates
    .map((d) => {
      if (ym(d) !== ym(selected) && !scheduleWeek)
        return '<span class="faint">' + day(d) + "</span>";
      const entries = days.get(d) || [],
        q = entries.find((p) => !off(p)) || entries[0];
      const cls = !q ? "free" : off(q) ? "off" : night(q) ? "night" : "light";
      const marked = entries.some((p) => flagged.has(p.id));
      const content = q
        ? `<span class="slot">${off(q) ? "<strong>" + (q.freeDay ? "Ledig" : shortCode(q)) + "</strong><span>" + name(q) + "</span>" : "<strong>" + esc(category(q)) + "</strong><span>" + esc(q.start) + "<span>–" + esc(q.end) + "</span></span>"}</span>`
        : "";
      const info = entries
        .map((p) => category(p) + jobSuffix(p) + " " + times(p))
        .join(", ");
      const marks =
        multiJob() && !jobFilter && entries.length
          ? '<span class="jobMarks">' +
            [...new Set(entries.map(jobId))].map(jobMark).join("") +
            "</span>"
          : "";
      const status =
        entries.length > 1
          ? "<small>+" + (entries.length - 1) + "</small>"
          : marked
            ? '<i class="flag"></i>'
            : q?.done && !off(q)
              ? I("check")
              : "";
      return B(
        "agenda:" + d,
        '<span class="number">' + day(d) + "</span>" + status + content + marks,
        "",
        "cell " + cls + (d === today ? " current-day" : ""),
        'aria-label="' +
          esc(fmt(d) + " " + info + (marked ? ", att granska" : "")) +
          '" title="' +
          esc(info || fmt(d)) +
          '"',
      );
    })
    .join("");
  const rowsInWeek = scheduleWeek
    ? dates.flatMap((d) => days.get(d) || [])
    : [];
  return `<section class="book">
 <div class="calTop"><div class="monthNav">${icon("period:-1", "chevron-left", "Föregående månad", "plain small")}<h1>${cap(ms[mon(selected)])} <span>${year}</span></h1>${icon("period:1", "chevron-right", "Nästa månad", "plain small")}${icon("monthMenu", "ellipsis-vertical", "Månadsmeny", "plain small")}</div>
 <div class="period">${B("agendaMode:0", "Månad", "", "", 'aria-pressed="' + !scheduleWeek + '"')}${B("agendaMode:1", "Vecka", "", "", 'aria-pressed="' + scheduleWeek + '"')}</div></div>
 ${scheduleWeek ? '<div class="weeks">' + weeks.map((d) => B("pickWeek:" + (d < start ? start : d), "v. " + weekNo(d), "", "", 'aria-pressed="' + (d === weekStart(selected)) + '"')).join("") + "</div>" : ""}
 <div class="grid">${ds.map((d) => '<span class="weekday">' + cap(d.slice(0, 3)) + "</span>").join("")}${cells}</div>
 ${jobLegend()}
 <div class="legend"><span>Dag</span><span>Natt</span><span>Frånvaro</span>${B("inbox", flagged.size ? "Granska (" + flagged.size + ")" : "Inkorg", "", "")}</div>
 ${scheduleWeek ? '<div class="weekRows">' + rows(rowsInWeek) + "</div>" : ""}
 <div class="calLinks">${B("today", "I dag", "", "link")}${B("go:1", "Filter och lista", "list-filter", "link")}${B("new", "Nytt pass", "plus", "link")}</div>
 </section>`;
}
function showMonthTime(tab) {
  const month = inYear()
    .filter(visibleJob)
    .filter((p) => ym(p.d) === ym(selected));
  const rows = tab
    ? month.filter(isLeave)
    : month.filter((p) => p.done && breakMinutes(p) > 0);
  const title = tab
    ? rows.length + (rows.length === 1 ? " ledig dag" : " lediga dagar")
    : "Rast · " + hrs(sum(rows, breakMinutes));
  const lines = rows
    .map((p) => {
      if (tab) return "<div>" + esc(fmt(p.d) + jobSuffix(p)) + "</div>";
      const detail = sourceActive(p)
        ? p.blocks
            .filter((b) => b.code === "RA")
            .map(
              (b) =>
                esc(b.start + "–" + b.end) + " (" + esc(b.minutes) + " min)",
            )
            .join("<br>")
        : "Rast angiven på passet";
      return (
        '<div><div class="between"><b>' +
        esc(fmt(p.d) + jobSuffix(p)) +
        "</b><b>" +
        hrs(breakMinutes(p)) +
        "</b></div><small>" +
        detail +
        "</small></div>"
      );
    })
    .join("");
  show(
    cap(ms[mon(selected)]) + " " + year,
    seg("timeTab", ["Rast", "Ledig"], tab) +
      "<h3>" +
      title +
      "</h3><small>" +
      (tab
        ? "Inget nytt pass. Lediga dagar ger inga timmar eller resor."
        : "Rast på bekräftade pass, sorterad efter passets startdatum.") +
      '</small><div class="timeLines">' +
      lines +
      "</div>",
  );
}
function selectedMonth(a) {
  if (!jobFilter || a.missing || !multiJob()) return a.months[mon(selected)];
  return travelTotals(
    a.items.filter((x) => visibleJob(x) && ym(x.d) === ym(selected)),
  );
}
function monthAmounts(a) {
  const m = selectedMonth(a);
  if (!m?.work) return "";
  if (a.net == null)
    return B("go:3", "Kontrollera årets belopp", "route", "lastEdit");
  return `<div class="monthAmounts">
    <div><small>2.1 · Till jobbet</small><b>${shownAmount(m, false)}</b><small>${m.missingKm ? "Km saknas för " + m.missingKm + " pass" : "Före årsgränsen"}</small></div>
    <div><small>2.2 · Nattjobb</small><b>${shownAmount(m, true)}</b><small>${m.nights == null ? "Tjänsteresor" : m.nights + " pass 00–06 · " + (m.estimatedTrips && m.scheduledTrips != null ? "schema " + cash(m.scheduledTrips) : "schablon")}</small></div>
    </div>${locked(selected) ? "" : B("usual", m.missingKm ? "Ange resväg i Mina resor" : "Mina resor", "route", "lastEdit")}`;
}
function inboxPanel({ list, checks, ready, done, trips }, report) {
  const count = checks.length + trips.length;
  const title = cap(ms[mon(selected)]) + " " + year;
  const estimates = estimateNote(selectedMonth(report) ?? {});
  const needs = checks
    .map(({ p, reason }) =>
      B(
        "pass:" + p.id,
        `
 <span class="when"><b>${day(p.d)}</b>${dateLabel(p.d)}</span>
 <span class="reason"><b>${reason}</b><small>${name(p)} · ${esc(times(p))}</small></span><i>${I("pencil")}</i>`,
        "",
        "",
      ),
    )
    .join("");
  const review = trips.length
    ? B(
        "monthTrips",
        `<span class="when">${I("route")}</span><span class="reason"><b>${trips.length} ${trips.length === 1 ? "resa" : "resor"} att granska</b><small>Arbetsresor och tjänsteresor</small></span><i>${I("pencil")}</i>`,
        "",
        "",
      )
    : "";
  const readyGroup = ready.length
    ? `<section class="readyGroup"><div><h3>Redo att bekräfta</h3>${B("ready", "Visa lista", "", "")}</div>
 <div class="mini">${ready.map((p) => B("pass:" + p.id, `<b>${day(p.d)}</b><small>${dateLabel(p.d)}</small>${night(p) ? I("moon") : ""}`, "", "", 'aria-label="' + esc(fmt(p.d) + " " + category(p) + jobSuffix(p) + " " + times(p)) + '"')).join("")}</div>
 ${B("approveReady", "Bekräfta " + ready.length + " pass" + I("check-check"), "", "batch")}
 </section>`
    : "";
  return `<section id="inkorg" tabindex="-1" aria-label="Inkorg för ${title}">
 <div class="mailTitle">${I("inbox")}<h2>Inkorg</h2><span>${count ? count + " att granska" : ready.length ? "Redo att bekräfta" : locked(selected) ? "Låst år" : estimates ? "Pass bekräftade" : "Klart"}</span></div>
 ${count ? '<div class="needs">' + needs + review + "</div>" : !ready.length && !estimates ? '<p class="caughtUp">' + I("circle-check") + " Inget att granska i " + ms[mon(selected)] + ".</p>" : ""}
 ${readyGroup}
 ${undo ? B("undo", "Ångra senaste ändring", "undo-2", "lastEdit") : ""}
 <div class="sum"><div class="sumhead"><h3>${title}</h3><div class="flex">${B("timeTab:1", "Ledig", "", "")}${B("metric:1", "Alla pass", "", "")}</div></div>
 ${B("metric:0", `<b>${done.length} av ${list.length}</b> pass bekräftade<span class="meter" aria-hidden="true"><i style="width:${(100 * done.length) / (list.length || 1)}%"></i></span>`, "", "counter")}
 <div class="totals">${B("metric:0", "Bekräftad tid<b>" + hrs(sum(done, dur)) + "</b>", "", "")}${B("metric:2", "Nattpass<b>" + list.filter(night).length + "</b>", "", "")}${B("metric:3", "Rast<b>" + hrs(sum(done, breakMinutes)) + "</b>", "", "")}</div>
 ${monthAmounts(report)}</div>
 </section>`;
}
function home(queue) {
  const report = annualReport();
  const warning = backupWarning
    ? '<div class="info gold between wrap" role="alert">' +
      esc(backupWarning) +
      B("go:4", "Säkerhetskopior", "settings") +
      "</div>"
    : "";
  return (
    warning +
    `<div class="schedule frame"><div id="schema">${nextShift()}${agenda(queue)}</div>${inboxPanel(queue, report)}</div>
 <div class="frame annual">${yearOverview(report)}</div>`
  );
}

function syncNav() {
  const panel = $("#inkorg");
  if (!panel) return;
  const focus =
    innerWidth < 930 &&
    panel.getBoundingClientRect().top < innerHeight * 0.42 &&
    panel.getBoundingClientRect().bottom > 0;
  for (const el of rail.querySelectorAll(".navItem")) {
    if (el.dataset.a === (focus ? "inbox" : "go:0"))
      el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  }
}
function dashboardAction(action, s, n) {
  switch (action) {
    case "filterJob":
      pickJob(n);
      break;
    case "banner":
      compactBanner = !compactBanner;
      try {
        localStorage.setItem("workflow.compactBanner", String(compactBanner));
      } catch {}
      $(".horizon").outerHTML = nextShift();
      landscape();
      $(".toggle").focus({ preventScroll: true });
      break;
    case "inbox":
      if (view !== 0) go(0);
      $("#inkorg").scrollIntoView({
        block: innerWidth >= 930 ? "nearest" : "start",
      });
      $("#inkorg").focus({ preventScroll: true });
      syncNav();
      break;
    case "agenda":
      agendaDay(s);
      break;
    case "agendaMode":
      scheduleWeek = !!n;
      render();
      break;
    case "pickWeek":
      selected = s;
      render();
      break;
    case "approveReady": {
      const { ready } = monthQueue();
      if (ready.length) approve(ready);
      break;
    }
    case "ready": {
      const { ready } = monthQueue();
      show(
        "Pass att bekräfta",
        '<p class="sub">Bekräfta endast pass som stämmer med schemat. Vanliga resor räknas automatiskt.</p><div>' +
          rows(ready, true) +
          "</div>",
        B(
          "approveReady",
          "Bekräfta " + ready.length + " pass",
          "check-check",
          "btn primary",
        ),
      );
      break;
    }
    case "monthTrips": {
      const { trips } = monthQueue();
      show(
        "Granska resor · " + ms[mon(selected)],
        trips
          .map((p) =>
            B(
              "trip:" + p.id,
              esc(fmt(p.d)) + " · " + name(p) + " · " + esc(times(p)),
              "route",
              "btn wrap",
            ),
          )
          .join(""),
      );
      break;
    }
    default:
      return false;
  }
  return true;
}
function landscape() {
  const el = $("#land");
  if (!el) return;
  const w = el.clientWidth,
    h = el.clientHeight;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  el.width = w * scale;
  el.height = h * scale;
  const c = el.getContext("2d");
  c.scale(scale, scale);
  let seed = 2757;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const theme = currentTheme();
  if (theme.accent) return neonLandscape(c, w, h, rand, theme);
  const x = w * (w < 520 ? 0.718 : 0.74),
    y = h * (w < 520 ? 0.415 : 0.36);
  const sky = c.createLinearGradient(0, 0, 0, h);
  ["#485370", "#9b7280", "#fd926a", "#ffc78d", "#f69a72", "#bc5960"].forEach(
    (col, i) => sky.addColorStop(i * 0.2, col),
  );
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const light = c.createRadialGradient(x, y, 0, x, y, h * 0.64);
  light.addColorStop(0, "#ffecbb");
  light.addColorStop(0.4, "#ffa06280");
  light.addColorStop(1, "#ff785000");
  c.fillStyle = light;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    let xx = rand() * w,
      yy = rand() * h * 0.43,
      r = rand() * w * 0.18;
    c.fillStyle = "rgba(255,209,176," + rand() * 0.16 + ")";
    c.beginPath();
    c.ellipse(xx, yy, r, 0.35 + rand() * 1.7, -0.018, 0, 7);
    c.fill();
  }
  c.fillStyle = "#ffefbf";
  c.beginPath();
  c.arc(x, y, Math.min(w * 0.085, h * 0.139), 0, 7);
  c.fill();
  function pine(a, b, size) {
    c.fillRect(a - size * 0.014, b - size, size * 0.028, size);
    for (let i = 1; i <= 9; i++) {
      let k = i / 10,
        cy = b - size * (1 - k);
      c.beginPath();
      c.moveTo(a, cy - size * (0.12 + k * 0.16));
      c.lineTo(a + k * size * (0.15 + 0.09 * rand()), cy);
      c.lineTo(a, cy - size * 0.035);
      c.lineTo(a - k * size * (0.15 + 0.09 * rand()), cy + 0.8);
      c.fill();
    }
  }
  ["#c37866", "#9b5b59", "#704457", "#47384c", "#24273b", "#121e2c"].forEach(
    (col, j) => {
      let a = 0;
      c.fillStyle = col;
      for (let i = 0; i < w + 2; i++) {
        a = 0.91 * a + (rand() - 0.5) * 1.75;
        let d = (i - x) / Math.max(w * 0.36, h);
        let base =
          y +
          h *
            (0.098 +
              j * 0.064 -
              0.11 * Math.abs(d) +
              0.036 * Math.sin(i / (w * 0.084) + j * 7) +
              0.018 * Math.sin(i / (w * 0.037) + j)) +
          a;
        if (j > 2) base = Math.max(base, y + h * (0.28 - Math.abs(d) * 0.24));
        c.fillRect(i, base, 1.3, h - base);
        if (j >= 2 && rand() < 0.63)
          pine(
            i,
            base + 3,
            h *
              (0.003 +
                (1 + Math.min(1.7, Math.abs(d))) *
                  rand() *
                  [0, 0, 0.017, 0.024, 0.044, 0.085][j]),
          );
      }
    },
  );
  const van = h * 0.723,
    center = (t) => x + Math.sin(7 * t) * h * 0.036 - h * 0.2 * t * t;
  function line(left, right, color) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i <= 200; i++) {
      let t = i / 200;
      c.lineTo(center(t) + left * t * h, van + (h - van) * t);
    }
    for (let i = 200; i >= 0; i--) {
      let t = i / 200;
      c.lineTo(center(t) + right * t * h, van + (h - van) * t);
    }
    c.closePath();
    c.fill();
  }
  line(-0.49, 0.49, "#383342");
  line(-0.435, 0.435, "#65505a");
  line(-0.415, 0.415, "#413949");
  line(-0.409, -0.397, "#f8c195");
  line(0.397, 0.409, "#f8c195");
  for (let i = 1; i < 13; i++) {
    let t = 0.84 / i;
    c.fillStyle = "#ffdcac";
    c.beginPath();
    for (let n of [-1, 1]) {
      for (let v of n === -1 ? [t, t + t * t * 0.27] : [t + t * t * 0.27, t])
        c.lineTo(center(v) + n * v * h * 0.009, van + (h - van) * v);
    }
    c.fill();
  }
  const shade = c.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, "#12182afc");
  shade.addColorStop(0.31, "#151931bd");
  if (w < 500) shade.addColorStop(0.6, "#24183150");
  shade.addColorStop(0.7, "#24203300");
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
}
