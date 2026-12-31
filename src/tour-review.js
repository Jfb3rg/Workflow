// Förslagen följer kalendern, även efter återställning, ångra och månadsrensning.
// Vaktnummer har företräde. Bara nummerlösa Medvindspass matchas på klockslag.
function tourKey(id, num, p) {
  return id + "/" + (num ? "v" + num : "t" + p.start + "-" + p.end);
}

function hasAbsence(p) {
  return sourceActive(p) && p.blocks.some((b) => absenceCodes.includes(b.code));
}
function importedTour(id, p) {
  if (p.num) return tourForDate(id, p.num, p.d);
  if (!p.blocks || off(p) || hasAbsence(p)) return;
  return jobTours(id).find(
    (t) => !t.num && t.start === p.start && t.end === p.end,
  );
}

function tourSuggestions() {
  const known = new Set(db.tours.map((t) => tourKey(jobId(t), t.num, t)));
  const groups = new Map();
  for (const p of db.passes) {
    if (
      !visibleJob(p) ||
      p.tourHidden ||
      locked(p.d) ||
      off(p) ||
      !timed(p) ||
      !(dur(p) > 0) ||
      (!p.vakt && !p.blocks) ||
      p.t > 0 ||
      hasAbsence(p)
    )
      continue;
    const id = jobId(p),
      num = p.vakt || "",
      key = tourKey(id, num, p);
    if (known.has(key)) continue;
    if (!groups.has(key))
      groups.set(key, { id: p.id, jobId: id, num, passes: [] });
    groups.get(key).passes.push(p);
  }
  return [...groups.values()];
}

function tourVariants(group) {
  const options = new Map();
  for (const p of group.passes) {
    const rest = breakMinutes(p);
    const key = p.start + "-" + p.end + "-" + rest;
    if (!options.has(key))
      options.set(key, { start: p.start, end: p.end, rest, count: 0 });
    options.get(key).count++;
  }
  return [...options.values()].sort((a, b) => b.count - a.count);
}
function suggestionTitle(g) {
  return (
    (g.num ? "Vakt " + g.num : "Utan vaktnummer") +
    (!jobFilter ? jobSuffix(g) : "")
  );
}
function reviewRows(q) {
  const groups = tourSuggestions().filter((g) =>
    (suggestionTitle(g) + " " + g.passes.map(times).join(" "))
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  if (!groups.length) return "";
  return `<details class="tourReview" open><summary>Att granska · ${groups.length}</summary>${groups
    .map((g) => {
      const options = tourVariants(g);
      const detail =
        times(options[0]) +
        (options.length > 1 ? " · " + options.length + " varianter" : "");
      return B(
        "reviewTour:" + g.id,
        `<span class="grow"><b>${esc(suggestionTitle(g))}</b><small>${esc(detail)} · ${g.passes.length} pass</small></span><span class="link">Granska ${I("chevron-right")}</span>`,
        "",
        "row",
      );
    })
    .join("")}</details>`;
}

function reviewTour(id) {
  const group = tourSuggestions().find((g) => g.id === id);
  if (!group) return;
  const variants = tourVariants(group);
  const observed = new Set(group.passes.map((p) => dow(p.d)));
  const days = weekdays.filter((_, i) => observed.has(i));
  editReg("new", false, group.jobId, {
    ...variants[0],
    num: group.num,
    days,
    name: "",
    variants,
    id: group.id,
  });
}
function variantPicker(variants) {
  if (variants.length < 2) return "";
  return select(
    "variant",
    "Välj vanliga tider",
    variants.map((v, i) => [
      i,
      v.start + "–" + v.end + " · " + v.rest + " min · " + v.count + "×",
    ]),
    0,
  );
}
function setVariant(form) {
  const group = tourSuggestions().find(
    (g) => g.id === Number(form.dataset.review),
  );
  const option = tourVariants(group)[form.elements.variant.value];
  for (const key of ["start", "end", "rest"])
    form.elements[key].value = option[key];
}

function hideSuggestion(id) {
  const group = tourSuggestions().find((g) => g.id === id);
  if (!group) return;
  return update("Förslaget har dolts. Passen finns kvar.", () => {
    for (const p of group.passes) p.tourHidden = true;
  });
}
function saveReviewedTour(t, group) {
  return update("Turen har sparats.", () => {
    keepConfirmedRoutes(null, t);
    t.id = nextId(db.tours);
    db.tours.push(t);
    // Behåll passens egna tider, raster, reseuppgifter och bekräftelser.
    for (const p of group.passes) {
      if (!runsOn(t, p.d)) continue;
      if (
        !p.done &&
        p.restFromTour &&
        !p.corrected &&
        dur({ ...p, rest: t.rest }) > 0
      )
        p.rest = t.rest;
      p.t = t.id;
    }
  });
}
function syncTourFields(f) {
  const hasNumber = !!f.elements.num.value.trim();
  const only = f.elements.timesOnly;
  f.elements.name.placeholder = hasNumber
    ? "Vakt " + f.elements.num.value.trim()
    : "Passets tider";
  only.closest("label").hidden = !hasNumber;
  f.querySelector(".tourDays").hidden = !hasNumber || only.checked;
}
