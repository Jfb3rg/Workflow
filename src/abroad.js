// Samma reseval på ett enskilt pass, en återkommande tur och i årsunderlaget.
const tripKeys = [
  "service",
  "country",
  "outbound",
  "inbound",
  "complexTrip",
  "meals",
  "allowance",
];
const tripModes = [
  ["yes", "Inrikes"],
  ["abroad", "Utrikes"],
  ["no", "Ingen resa"],
];
const foodOptions = [
  ["none", "Inga"],
  ["breakfast", "Frukost"],
  ["lunch", "Lunch"],
  ["dinner", "Middag"],
  ["several", "Flera måltider"],
  ["free", "Ja · kontrollera"],
  ["", "Kontrollera"],
];
function countryList() {
  const common = ["Norge", "Danmark", "Finland", "Tyskland", "Polen"];
  return [
    ["", "Välj land"],
    ...[
      ...common,
      ...Object.keys(foreignRates).filter((n) => !common.includes(n)),
    ].map((n) => [n, n]),
  ];
}
function tripPicker(v) {
  const service = v.service ?? "yes";
  const crossing = (key, label) =>
    field(
      key,
      label,
      v[key],
      "text",
      'inputmode="numeric" placeholder="hh:mm" maxlength="5"',
    );
  return `<section class="tripPicker stack">
 <fieldset><legend>Tjänsteresa <span>2.2</span></legend>
 <input type="hidden" name="service" value="${esc(service)}">
 <div class="tripModes">${tripModes.map(([key, title]) => B("takeTrip:" + key, title, "", "", 'aria-pressed="' + (service === key) + '"')).join("")}</div></fieldset>
 <div class="foreignFields stack" hidden>
 <div class="country">${select("country", "Land", countryList(), v.country ?? "")}<span aria-hidden="true"></span></div>
 <div class="pair">${crossing("outbound", "Ut ur Sverige")}${crossing("inbound", "Tillbaka i Sverige")}</div>
 <small class="crossHint">Ange svensk tid för båda gränspassagerna.</small>
 <div class="countryBar" hidden><div><i></i><b></b><i></i></div><small class="between"><span>Sverige</span><strong></strong><span>Sverige</span></small></div>
 ${box("complexTrip", "Färja, flyg eller fler gränspassager", !!v.complexTrip)}
 </div>
 <details class="tripExtras"><summary></summary><div class="pair">
 ${select("meals", "Fria måltider", foodOptions, v.meals || "none")}
 ${select("allowance", "Traktamente", [...allowanceOptions, ["full", "Helt"], ["partial", "Delvis"]], v.allowance ?? "none")}
 </div><small>Fria måltider och utbetalt traktamente behöver kontrolleras separat.</small></details>
 <small class="tripTip"></small>
 </section>`;
}
function getTrip(f) {
  const c = f.elements;
  const v = { service: c.service.value };
  if (v.service === "abroad") {
    v.country = c.country.value;
    v.outbound = norm(c.outbound.value);
    v.inbound = norm(c.inbound.value);
    v.complexTrip = c.complexTrip.checked;
  }
  if (
    v.service === "abroad" ||
    f.dataset.form !== "pass" ||
    c.meals.value !== "none" ||
    c.allowance.value !== "none"
  ) {
    v.meals = c.meals.value;
    v.allowance = c.allowance.value;
  }
  return v;
}
function resetTrip(f, v) {
  const c = f.elements;
  for (const k of tripKeys) {
    if (k === "complexTrip") c[k].checked = !!v[k];
    else
      c[k].value = v[k] ?? (k === "meals" || k === "allowance" ? "none" : "");
  }
  f.querySelector(".tripExtras").open = false;
  delete f.dataset.routeChanged;
  delete f.dataset.copyRoute;
}
function tripError(v, start, end) {
  if (v.service !== "abroad") return "";
  if (!Object.hasOwn(foreignRates, v.country))
    return "Välj land för utrikesresan.";
  if (v.complexTrip) return "";
  if (!valid(v.outbound || "") || !valid(v.inbound || ""))
    return "Ange båda gränstiderna i formatet 21:00.";
  if (
    valid(start) &&
    valid(end) &&
    !borderTimes(v, tm(start), tm(end) + (end < start ? 1440 : 0))
  )
    return "Kontrollera gränstiderna. Båda ska ligga inom resan, med utresan först.";
  return "";
}
function tripBanner() {
  return (
    '<aside class="tripSide"><div class="horizon">' +
    (compactBanner ? "" : '<canvas aria-hidden="true"></canvas>') +
    '<div class="tripCaption"></div></div><div class="tripLine"></div></aside>'
  );
}
function initTrip(f) {
  if (!f.querySelector(".tripPicker")) return;
  if (f.elements.start) {
    f.insertAdjacentHTML("beforebegin", tripBanner());
    const canvas = f.previousElementSibling.querySelector("canvas");
    if (canvas) requestAnimationFrame(() => landscape(canvas));
  }
  updateTrip(f);
}
function updateTrip(f) {
  const picker = f.querySelector(".tripPicker");
  if (!picker) return;
  const c = f.elements,
    isPass = f.dataset.form === "pass",
    isTour = f.dataset.form === "reg";
  const inactive = isPass && off({ code: c.code.value });
  picker.hidden = inactive;
  const v = getTrip(f),
    foreign = v.service === "abroad",
    complex = foreign && v.complexTrip;
  const out = picker.querySelector(".foreignFields"),
    extra = picker.querySelector(".tripExtras");
  const active = v.service === "yes" || foreign;
  for (const b of picker.querySelectorAll(".tripModes button"))
    b.setAttribute("aria-pressed", b.dataset.a === "takeTrip:" + v.service);
  out.hidden = !foreign;
  out.querySelector(".pair").hidden = complex;
  out.querySelector(".crossHint").textContent = complex
    ? "Passet visas för manuell kontroll i 2.2."
    : "Ange svensk tid för båda gränspassagerna.";
  extra.hidden =
    !active ||
    (!foreign &&
      isPass &&
      c.meals.value === "none" &&
      c.allowance.value === "none" &&
      !extra.open);
  const food =
    c.meals.value === "none"
      ? "Inga fria måltider"
      : c.meals.selectedOptions[0]?.textContent;
  extra.querySelector("summary").textContent =
    food + " · " + c.allowance.selectedOptions[0]?.textContent;
  const tip = picker.querySelector(".tripTip");
  tip.textContent = !v.service
    ? "Välj hur tjänsteresan ska hanteras."
    : isTour
      ? "Valet följer med till nya pass på turen."
      : !active
        ? "Passet räknas inte som en tjänsteresa."
        : "";
  tip.hidden = !tip.textContent;
  const start = norm((c.start || c.depart).value),
    end = norm((c.end || c.back).value);
  const timesOk = valid(start) && valid(end) && start !== end;
  const from = tm(start),
    to = tm(end) + (end < start ? 1440 : 0);
  const border = foreign && !complex && timesOk && borderTimes(v, from, to);
  out.querySelector(".country span").innerHTML = countryIcon(v.country);
  const bar = out.querySelector(".countryBar");
  bar.hidden = !border;
  if (border) {
    const parts = bar.querySelector("div").children;
    const minutes = border.back - border.out;
    parts[0].style.flex = border.out - from;
    parts[1].style.flex = minutes;
    parts[2].style.flex = to - border.back;
    bar.querySelector("strong").textContent =
      (v.country || "Utomlands") + " · " + hrs(minutes);
  }
  if (!c.start) return;
  const side = f.previousElementSibling;
  const caption = side.querySelector(".tripCaption");
  const work = isPass
    ? $("#math").textContent
    : timesOk && to - from > Number(c.rest.value)
      ? hrs(to - from - Number(c.rest.value)) + " arbete"
      : "Kontrollera tider och rast.";
  caption.innerHTML = inactive
    ? "Ledig eller frånvaro"
    : `<span>${I(end < start ? "moon" : "sun")}${end < start ? "Nattpass" : "Dagpass"}</span><strong>${timesOk ? start + "–" + end : "Ange tider"}</strong><small>${esc(work)}</small>`;
  const stops = [[start, "Passets start"]];
  if (border)
    stops.push(
      [v.outbound, "In i " + (v.country || "utlandet")],
      [v.inbound, "Tillbaka i Sverige"],
    );
  stops.push([end, "Passets slut"]);
  const line = side.querySelector(".tripLine");
  line.hidden = inactive || !timesOk;
  const title = foreign
    ? "Sverige – " + (v.country || "utlandet")
    : tripModes.find((m) => m[0] === v.service)?.[1] || "Tjänsteresa";
  line.innerHTML =
    '<h3 class="flex">' +
    I("route") +
    esc(title) +
    "</h3>" +
    stops
      .map(
        ([t, label]) =>
          "<div><b>" +
          esc(t) +
          "</b>" +
          esc(label) +
          (t < start ? " · nästa dag" : "") +
          "</div>",
      )
      .join("");
}
function countryIcon(country) {
  const flags = {
    Norge:
      '<path fill="#ba0c2f" d="M0 0h22v15H0z"/><path stroke="white" stroke-width="4" d="M0 7.5h22M8 0v15"/><path stroke="#00205b" stroke-width="2" d="M0 7.5h22M8 0v15"/>',
    Danmark:
      '<path fill="#c8102e" d="M0 0h22v15H0z"/><path stroke="white" stroke-width="2" d="M0 7.5h22M8 0v15"/>',
    Finland:
      '<path fill="white" d="M0 0h22v15H0z"/><path stroke="#003580" stroke-width="4" d="M0 7.5h22M8 0v15"/>',
    Tyskland:
      '<path d="M0 0h22v5H0z"/><path fill="#e52a28" d="M0 5h22v5H0z"/><path fill="#ffce00" d="M0 10h22v5H0z"/>',
    Polen:
      '<path fill="white" d="M0 0h22v15H0z"/><path fill="#dc143c" d="M0 7.5h22V15H0z"/>',
  };
  return Object.hasOwn(flags, country)
    ? '<svg viewBox="0 0 22 15">' + flags[country] + "</svg>"
    : I("globe");
}

// En ändring mellan inrikes och utrikes får inte flytta redan bekräftade
// resor mellan länder. Behåll 2.2, låt jobbets resväg för 2.1 fortsätta gälla.
function keepConfirmedRoutes(old, next) {
  if (old?.travel?.service !== "abroad" && next?.travel?.service !== "abroad")
    return;
  for (const p of db.passes) {
    if (
      !p.done ||
      locked(p.d) ||
      off(p) ||
      p.previousTravel ||
      p.route ||
      p.travel?.service != null
    )
      continue;
    const before = matchedTour(p);
    const added =
      !before &&
      next?.num &&
      p.vakt === next.num &&
      jobId(p) === jobId(next) &&
      runsOn(next, p.d);
    if (!(old && before === old) && !added) continue;
    const v = travelDraft(p);
    p.route = Object.fromEntries(
      tripKeys.filter((k) => k in v).map((k) => [k, v[k]]),
    );
  }
}
