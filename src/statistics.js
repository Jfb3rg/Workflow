// Passet hör till startdagen, även över en vecko-, månads- eller årsgräns.
let statMode = 1,
  statConfirmed = true;
function statPeriod(anchor, mode = statMode) {
  const y = Number(anchor.slice(0, 4)),
    m = mon(anchor);
  const from =
    mode === 0
      ? weekStart(anchor)
      : mode === 1
        ? ym(anchor) + "-01"
        : y + "-01-01";
  const until =
    mode === 0
      ? add(from, 7)
      : mode === 1
        ? iso(new Date(y, m + 1, 1))
        : y + 1 + "-01-01";
  const short = (d) => day(d) + " " + ms[mon(d)].slice(0, 3);
  const title =
    mode === 0
      ? "V. " +
        weekNo(from) +
        " · " +
        short(from) +
        " – " +
        short(add(until, -1)) +
        " " +
        add(until, -1).slice(0, 4)
      : mode === 1
        ? cap(ms[m]) + " " + y
        : String(y);
  return { from, until, title };
}
function moveStats(step) {
  const period = statPeriod(selected);
  selected =
    step === 0 ? today : step < 0 ? add(period.from, -1) : period.until;
  render();
}
function statSummary(ps) {
  const work = ps.filter((p) => !off(p) && (!statConfirmed || p.done));
  const x = ledger(work);
  return { ...x, total: x.work + x.rest, night: work.filter(night).length };
}
function statBuckets(period, list) {
  const result = [];
  let from = period.from;
  while (from < period.until) {
    let until =
      statMode === 0
        ? add(from, 1)
        : statMode === 1
          ? add(weekStart(from), 7)
          : statPeriod(from, 1).until;
    if (until > period.until) until = period.until;
    const label =
      statMode === 0
        ? cap(ds[dow(from)].slice(0, 3)) + " " + day(from)
        : statMode === 1
          ? "V. " +
            weekNo(from) +
            " · " +
            day(from) +
            (add(from, 1) === until ? "" : "–" + day(add(until, -1)))
          : cap(ms[mon(from)]);
    const passes = list.filter((p) => p.d >= from && p.d < until);
    result.push({ label, from, ...statSummary(passes) });
    from = until;
  }
  return result;
}
function statistics() {
  const period = statPeriod(selected);
  const list = visiblePasses().filter(
    (p) => p.d >= period.from && p.d < period.until,
  );
  const x = statSummary(list);
  const uniqueDates = (ps) => new Set(ps.map((p) => p.d)).size;
  const absenceTime = (code) => {
    const minutes = sum(list, (p) => codeMinutes(p, code));
    const days = uniqueDates(list.filter((p) => p.code === code && !timed(p)));
    const full = days + (days === 1 ? " heldag" : " heldagar");
    return days ? (minutes ? hrs(minutes) + " + " + full : full) : hrs(minutes);
  };
  const items = statBuckets(period, list);
  const peak = Math.max(1, ...items.map((b) => b.total));
  const pendingCount = list.filter((p) => !off(p) && !p.done).length;
  const stat = (label, value) =>
    "<div><small>" + label + "</small><b>" + value + "</b></div>";
  const chart = items
    .map(
      (b) =>
        `<div class="statRow"><span>${b.label}</span><div class="statTrack"><i style="width:${(100 * b.work) / peak}%"></i><i style="width:${(100 * b.rest) / peak}%"></i></div><b>${hrs(b.total)}</b><b>${hrs(b.work)}</b></div>`,
    )
    .join("");
  return `<div class="stack stats">
 <section class="card pad stack">
 <div class="between wrap">${seg("statMode", ["Vecka", "Månad", "År"], statMode)}${seg("statConfirmed", ["Hela schemat", "Bekräftade"], Number(statConfirmed))}</div>
 <div class="statPeriod">${icon("statMove:-1", "chevron-left", "Föregående period", "small")}<h2 aria-live="polite">${period.title}</h2>${icon("statMove:1", "chevron-right", "Nästa period", "small")}</div>
 <div class="statMain">${stat("Total passtid", hrs(x.total))}${stat("Betald tid · beräknad", hrs(x.work))}</div>
 <div class="statNumbers">${stat("Arbetspass", x.days)}${stat("Nattpass", x.night)}${stat("Rast", hrs(x.rest))}${stat("Varav övertid", hrs(x.ot))}</div>
 <small>Passtid inkluderar rast. Betald tid är arbetad tid med övertid, utan rast och frånvaro. Uppskattning från schemat.</small>
 ${!list.length ? '<div class="info">Inga pass under perioden.</div>' : statConfirmed && pendingCount ? "<small>" + pendingCount + " obekräftade pass ingår bara i hela schemat.</small>" : ""}
 </section>
 <section class="card pad stack">
 <div class="between wrap"><h2>${["Per dag", "Per vecka", "Per månad"][statMode]}</h2><small class="statKey">Betald tid <span>Rast</span></small></div>
 <div><div class="statRow statHead"><span>Period</span><span></span><b>Totalt</b><b>Betald tid</b></div>${chart}</div>
 <small>Nattpass hör till startdagen.${statMode === 1 ? " Veckorna visar bara dagar i vald månad." : ""}</small>
 </section>
 <section class="card pad stack"><h2>Frånvaro och ledigt</h2><div class="statNumbers">${stat("Timbank", absenceTime("TB"))}${stat("Komp", absenceTime("KO"))}${stat("Sjuk", absenceTime("SJ"))}${stat("Semester", absenceTime("SE"))}${stat("Lediga dagar", uniqueDates(list.filter(isLeave)))}</div><small>Visas separat från hela schemat för perioden.</small></section>
 </div>`;
}
