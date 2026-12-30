// Svenska inrikesresor med en övernattning. Andra situationer granskas manuellt.
const decision = (state, reason, total = 0) => ({ state, reason, total });
const review = (reason) => decision("gold", reason);
const excluded = (reason) => decision("red", reason);
const skipped = (reason) => decision("muted", reason);
const positive = (v) => Number.isFinite(+v) && +v > 0;
const moneyRound = (v) => Math.round(v * 100) / 100;

const estimate = (reason, amount = 0) => ({
  ...decision("estimate", reason),
  estimate: moneyRound(amount),
});

function commuteCost(v, rates, multiple) {
  if (v.legs === "0") return skipped("Ingen arbetsresa");
  if (!["1", "2"].includes(v.legs)) return review("Ange antal enkelresor.");
  if (multiple)
    return review(
      "Flera pass samma dag. Kontrollera resor och sammanlagd tidsvinst.",
    );
  if (!positive(v.km)) return estimate("Ange km till jobbet i Mina resor.");
  const amount = (v.legs * v.km * rates.perMil) / 10;
  const formula = v.legs + " × " + v.km + " km × " + rates.perMil + " kr/mil";
  if (+v.km < 2) return excluded("Kortare än 2 km.");
  if (v.method === "car" && +v.km < 5)
    return excluded("Kortare än 5 km med bil enligt huvudregeln.");
  if (v.method === "estimate" || (v.method === "car" && !v.saved))
    return estimate(formula + " · välj bilvillkor i Mina resor.", amount);
  if (v.method === "car") {
    if (+v.saved < 120)
      return excluded(
        "Tidsvinsten är under två timmar. Kontrollera kollektivtrafikavdrag.",
      );
  } else if (v.method === "transit") {
    if (!positive(v.fare)) return review("Ange biljettkostnad för passet.");
    return decision(
      "green",
      "Kollektivtrafik · faktisk kostnad för passet",
      moneyRound(+v.fare),
    );
  } else if (v.method !== "missing")
    return review("Välj färdsätt och kontrollera villkoren.");
  const test =
    v.method === "missing"
      ? "Kollektivtrafik saknas minst 2 km"
      : v.saved + " min tidsvinst";
  return decision("green", test + " · " + formula, moneyRound(amount));
}

function serviceCost(v, rates, p, truckNights) {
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
  if (to < 1800) return skipped("Passet täcker inte hela natten 00–06.");
  if ([v.homeKm, v.baseKm].some((km) => km != null && km !== "" && +km <= 50))
    return excluded("Det krävs mer än 50 km från både hem och tjänsteställe.");
  if (v.allowance !== "none")
    return review("Kontrollera utbetalt traktamente separat.");
  if (v.meals && v.meals !== "none")
    return review("Kontrollera fria måltider och eventuell minskning.");
  if (v.extra === "no") return excluded("Villkoren för ökade utgifter saknas.");

  const first = from < 720 ? rates.day : rates.half;
  const last = to > 1440 + 1140 ? rates.day : rates.half;
  const formula = "Avresa " + first + " kr + hemkomst " + last + " kr";
  const specified =
    positive(v.homeKm) &&
    positive(v.baseKm) &&
    v.extra === "yes" &&
    v.meals === "none";
  const regular =
    truckNights &&
    ["AR", "ÖT"].includes(p.code) &&
    v.depart === p.start &&
    v.back === p.end;
  if (!specified && !regular) {
    if (v.lodging && v.lodging !== "none")
      return review("Kontrollera resan och egen logikostnad.");
    return estimate(
      formula + " · nattvillkor saknas i Mina resor.",
      first + last,
    );
  }
  let lodging = 0;
  if (v.lodging === "actual" && positive(v.cost)) lodging = moneyRound(+v.cost);
  else if (v.lodging === "flat") lodging = rates.night;
  else if (v.lodging && v.lodging !== "none")
    return review("Kontrollera egen logikostnad.");
  return decision(
    "green",
    formula +
      (lodging ? " + logi " + lodging + " kr" : "") +
      (specified ? "" : " · nattvillkor enligt Mina resor"),
    moneyRound(first + last + lodging),
  );
}

function travelResult(p, v, now, multiple = false, truckNights = false) {
  const both = (r) => ({ commute: r, service: r });
  if (off(p) || dur(p) <= 0) return both(skipped("Ledighet eller frånvaro"));
  const rates = usableRates(p.d.slice(0, 4));
  if (!rates) return both(review("Kontrollerade belopp för året saknas."));
  const end = p.end < p.start ? add(p.d, 1) : p.d;
  if (end.slice(0, 4) !== p.d.slice(0, 4))
    return both(review("Årsskifte. Fördela resan manuellt."));
  if (end + "T" + p.end > now)
    return both(decision("future", "Passet har inte avslutats."));
  if (!p.done) return both(review("Bekräfta först arbetspasset."));
  if (!v) return both(review("Bekräfta vilka resor du gjorde."));
  return {
    commute: commuteCost(v, rates, multiple),
    service: serviceCost(v, rates, p, truckNights),
  };
}
