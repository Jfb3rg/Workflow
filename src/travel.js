// Svenska inrikesresor med en övernattning. Andra situationer granskas manuellt.
const ratesByYear = {
  2026: { perMil: 25, threshold: 15000, day: 300, half: 150, night: 150 },
};
const decision = (state, reason, total = 0) => ({ state, reason, total });
const review = (reason) => decision("gold", reason);
const excluded = (reason) => decision("red", reason);
const skipped = (reason) => decision("muted", reason);
const positive = (v) => Number.isFinite(+v) && +v > 0;
const moneyRound = (v) => Math.round(v * 100) / 100;

function commuteCost(v, rates, multiple) {
  if (v.legs === "0") return skipped("Ingen arbetsresa");
  if (!["1", "2"].includes(v.legs)) return review("Ange antal enkelresor.");
  if (multiple)
    return review(
      "Flera pass samma dag. Kontrollera resor och sammanlagd tidsvinst.",
    );
  if (!positive(v.km)) return review("Ange avståndet till arbetet.");
  if (v.method === "car") {
    if (+v.km < 5)
      return excluded("Kortare än 5 km med bil enligt huvudregeln.");
    if (!v.saved) return review("Ange tidsvinsten för skiftet.");
    if (+v.saved < 120)
      return excluded(
        "Tidsvinsten är under två timmar. Kontrollera kollektivtrafikavdrag.",
      );
  } else if (v.method === "missing") {
    if (+v.km < 2) return excluded("Kortare än 2 km.");
  } else if (v.method === "transit") {
    if (+v.km < 2) return excluded("Kortare än 2 km.");
    if (!positive(v.fare)) return review("Ange biljettkostnad för passet.");
    return decision(
      "green",
      "Kollektivtrafik · faktisk kostnad för passet",
      moneyRound(+v.fare),
    );
  } else return review("Välj färdsätt och kontrollera villkoren.");
  const test =
    v.method === "missing"
      ? "Kollektivtrafik saknas minst 2 km"
      : v.saved + " min tidsvinst";
  return decision(
    "green",
    test + " · " + v.legs + " × " + v.km + " km × " + rates.perMil + " kr/mil",
    moneyRound((v.legs * v.km * rates.perMil) / 10),
  );
}

function serviceCost(v, rates, p) {
  if (v.service === "no") return skipped("Ingen tjänsteresa");
  if (v.service !== "yes")
    return review("Kontrollera om turen är en inrikes tjänsteresa.");
  if (!valid(v.depart || "") || !valid(v.back || ""))
    return review("Ange avresa och återkomst.");
  const from = tm(v.depart),
    to = tm(v.back) + (v.nextDay === "1" ? 1440 : 0);
  if (to <= from) return review("Kontrollera återkomstdagen.");
  if (from < tm(p.start) || to > tm(p.end) + (p.end < p.start ? 1440 : 0))
    return review("Restiden ligger utanför passet. Kontrollera tiderna.");
  if (sourceActive(p)) {
    let cursor = tm(p.start);
    for (const b of p.blocks) {
      const end = cursor + b.minutes;
      if (absenceCodes.includes(b.code) && cursor < to && end > from)
        return review(
          "Resan överlappar frånvaro. Kontrollera avresa och återkomst.",
        );
      cursor = end;
    }
  }
  if (to < 1800) return excluded("Resan täcker inte hela natten 00.00–06.00.");
  if (!positive(v.homeKm) || !positive(v.baseKm))
    return review("Ange båda avstånden till resmålet.");
  if (+v.homeKm <= 50 || +v.baseKm <= 50)
    return excluded("Det krävs mer än 50 km från både hem och tjänsteställe.");
  if (!v.place?.trim() || !v.purpose?.trim())
    return review("Ange destination och syfte.");
  if (v.allowance !== "none")
    return review("Kontrollera utbetalt traktamente separat.");
  if (v.meals !== "none")
    return review("Kontrollera fria måltider och eventuell minskning.");
  if (v.extra !== "yes")
    return review(
      "Kontrollera ökade utgifter och övernattning utanför verksamhetsorten.",
    );
  let lodging = 0;
  if (v.lodging === "actual" && positive(v.cost)) lodging = moneyRound(+v.cost);
  else if (v.lodging === "flat") lodging = rates.night;
  else if (v.lodging !== "none") return review("Kontrollera egen logikostnad.");
  const first = from < 720 ? rates.day : rates.half;
  const last = to > 1440 + 1140 ? rates.day : rates.half;
  return decision(
    "green",
    "Avresa " +
      first +
      " kr + hemkomst " +
      last +
      " kr + logi " +
      lodging +
      " kr",
    moneyRound(first + last + lodging),
  );
}

function travelResult(p, v, now, multiple = false) {
  const both = (r) => ({ commute: r, service: r });
  if (off(p) || dur(p) <= 0) return both(skipped("Ledighet eller frånvaro"));
  const rates = ratesByYear[p.d.slice(0, 4)];
  if (!rates) return both(review("Årets regler är inte inlagda."));
  const end = p.end < p.start ? add(p.d, 1) : p.d;
  if (end.slice(0, 4) !== p.d.slice(0, 4))
    return both(review("Årsskifte. Fördela resan manuellt."));
  if (end + "T" + p.end > now)
    return both(decision("future", "Passet har inte avslutats."));
  if (!p.done) return both(review("Bekräfta först arbetspasset."));
  if (!v) return both(review("Bekräfta vilka resor du gjorde."));
  return {
    commute: commuteCost(v, rates, multiple),
    service: serviceCost(v, rates, p),
  };
}
