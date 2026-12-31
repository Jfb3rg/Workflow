// Tjänsteresor med en övernattning.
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

// Gränstiderna är svensk tid. Passet börjar i Sverige och är kortare än ett dygn.
function borderTimes(v, from, to) {
  if (!valid(v.outbound || "") || !valid(v.inbound || "")) return null;
  const align = (t) => tm(t) + (tm(t) < from ? 1440 : 0);
  const out = align(v.outbound),
    back = align(v.inbound);
  return from <= out && out < back && back <= to ? { out, back } : null;
}

// SKV 354 s. 6 och 12. Jämför varje resdag separat, utan tiden 00–06.
// Kolumnerna i foreign.json följer inkomståren 2025, 2026 och 2027.
function abroadCost(v, rates, year, from, to) {
  if (v.complexTrip)
    return review(
      "Kontrollera fördelningen vid färja, flyg eller flera gränspassager.",
    );
  const border = borderTimes(v, from, to);
  if (!border)
    return review("Kontrollera gränstiderna mot tjänsteresans tider.");
  const normal = foreignRates[v.country]?.[year - 2025];
  if (!Number.isFinite(normal))
    return review("Kontrollerat normalbelopp saknas för landet eller året.");
  function dayPart(start, end, full) {
    const abroad = Math.max(
      0,
      Math.min(border.back, end) - Math.max(border.out, start),
    );
    const sweden = end - start - abroad;
    if (abroad === sweden) return null;
    const foreign = abroad > sweden;
    return {
      country: foreign ? v.country : "Sverige",
      amount: foreign ? normal / (full ? 1 : 2) : full ? rates.day : rates.half,
    };
  }
  const first = dayPart(Math.max(360, from), 1440, from < 720);
  const last = dayPart(1800, to, to > 2580);
  if (!first || !last)
    return review(
      "Inget land har längst restid kl. 06–24 på en av resdagarna. Kontrollera fördelningen.",
    );
  let lodging = 0;
  if (v.lodging === "flat") {
    if (border.out <= 1440 && border.back >= 1800) lodging = normal / 2;
    else if (border.back <= 1440 || border.out >= 1800) lodging = rates.night;
    else
      return review(
        "Ange faktisk logikostnad eller kontrollera i vilket land övernattningen skedde.",
      );
  } else if (v.lodging === "actual" && positive(v.cost))
    lodging = moneyRound(+v.cost);
  else if (v.lodging && v.lodging !== "none")
    return review("Kontrollera egen logikostnad.");
  const label = (part) =>
    part.country + " " + String(part.amount).replace(".", ",") + " kr";
  return decision(
    "green",
    "Avresa " +
      label(first) +
      " + hemkomst " +
      label(last) +
      (lodging ? " + logi " + lodging + " kr" : ""),
    moneyRound(first.amount + last.amount + lodging),
  );
}

function serviceCost(v, rates, p) {
  if (v.service === "no") return skipped("Ingen tjänsteresa");
  if (!["yes", "abroad"].includes(v.service))
    return review("Kontrollera om turen är en tjänsteresa.");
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
  if (to < 1800) {
    if (from === 0 && to >= 360)
      return review(
        "Avresa vid midnatt. Kontrollera avresedag och resans längd.",
      );
    return skipped(
      v.nextDay === "1"
        ? "Resan slutar före kl. 06.00."
        : "Resan täcker inte hela natten 00–06.",
    );
  }
  if ([v.homeKm, v.baseKm].some((km) => km != null && km !== "" && +km <= 50))
    return excluded("Det krävs mer än 50 km från både hem och tjänsteställe.");
  if (v.allowance !== "none")
    return review("Kontrollera utbetalt traktamente separat.");
  if (v.meals && v.meals !== "none")
    return review("Kontrollera fria måltider och eventuell minskning.");

  // Den utgångna frågan "extra" blandade ihop vila och ökade utgifter.
  // Vanliga arbetspass bedöms utifrån resan. service=no är ett eget undantag.
  if (!["AR", "ÖT"].includes(p.code) && v.extra !== "yes")
    return review("Kontrollera tjänsteresan för den egna schemakoden.");
  if (v.service === "abroad")
    return abroadCost(v, rates, +p.d.slice(0, 4), from, to);
  const first = from < 720 ? rates.day : rates.half;
  const last = to > 1440 + 1140 ? rates.day : rates.half;
  const formula = "Avresa " + first + " kr + hemkomst " + last + " kr";
  let lodging = 0;
  if (v.lodging === "actual" && positive(v.cost)) lodging = moneyRound(+v.cost);
  else if (v.lodging === "flat") lodging = rates.night;
  else if (v.lodging && v.lodging !== "none")
    return review("Kontrollera egen logikostnad.");
  return decision(
    "green",
    formula + (lodging ? " + logi " + lodging + " kr" : ""),
    moneyRound(first + last + lodging),
  );
}

function travelResult(p, v, now, multiple = false) {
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
    service: serviceCost(v, rates, p),
  };
}
