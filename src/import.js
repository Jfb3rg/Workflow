function importCard(p, i) {
  const extra = leaveDetail(p);
  const sub = p.freeDay
    ? ""
    : `<small>${times(p)}${off(p) ? "" : " · " + hrs(dur(p)) + " arbete · " + breakMinutes(p) + " min rast"}${overtime(p) ? " · " + overtime(p) + " min övertid" : ""}</small>`;
  return `<article class="import-card"><label class="flex check"><input type="checkbox" name="p${i}" ${!p.ok ? "disabled" : p.reason ? "" : "checked"}><span class="grow">${esc(p.d)} · ${name(p)}${sub}${p.reason ? '<small class="review">' + esc(p.reason) + "</small>" : ""}${extra}</span></label>${sourceLines(p)}</article>`;
}
let importRows = [];
function importRow(id, p) {
  const tour = importedTour(id, p);
  const v = {
    ...p,
    jobId: id,
    vakt: p.num,
    t: tour?.id ?? -1,
    code: p.code || "AR",
    done: !!p.freeDay,
    rest: p.rest ?? tour?.rest ?? 0,
    ...(p.rest == null ? { restFromTour: true } : {}),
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
        : sameRow(old, v)
          ? "Finns redan"
          : "Överlappar en sparad post. Granska i kalendern.";
  v.ok = !v.reason;
  return v;
}

function sameRow(x, p) {
  return (
    x.d === p.d &&
    x.start === p.start &&
    x.end === p.end &&
    x.code === p.code &&
    (x.rest === p.rest || (x.restFromTour && p.restFromTour)) &&
    number(x) === number(p) &&
    JSON.stringify(x.blocks) === JSON.stringify(p.blocks)
  );
}

// Identiska rader behöver bara väljas en gång. Vid olika versioner väljer användaren.
function resolveImports(rows) {
  const available = [];
  for (const p of rows) {
    if (!p.ok) continue;
    const conflicts = available.filter((x) => overlap(p, [x]));
    if (conflicts.some((x) => sameRow(p, x))) {
      p.ok = false;
      p.reason = "Dubblett i urvalet";
      continue;
    }
    if (conflicts.length) {
      p.reason = "Överlappande tider. Markera rätt rad.";
      for (const x of conflicts) x.reason = p.reason;
    }
    available.push(p);
  }
}

function fileReview({ name, report, rows, error, offset }, multiple) {
  const title = multiple
    ? '<h3 class="importTitle">' + esc(name) + "</h3>"
    : "";
  if (error) return title + '<div class="info gold">' + esc(error) + "</div>";
  const calendar = report.format === "Medvind";
  const warnings = report.ignored
    ? `<details class="info gold" ${calendar ? "open" : ""}><summary>${report.ignored} ${calendar ? "dagar att granska" : "andra textrader"}</summary>${report.skipped.map((x) => '<p class="sub">' + esc(x) + "</p>").join("")}</details>`
    : "";
  const intro = calendar
    ? "<b>Medvind · " +
      esc(report.period.join(" – ")) +
      "</b>" +
      summaryBox(rows, report)
    : "<small>" +
      rows.length +
      " tolkade rader. Om rast saknas används turens rast eller 0 min.</small>";
  const content =
    intro +
    warnings +
    (rows.length
      ? rows.map((p, i) => importCard(p, offset + i)).join("")
      : "<p>Inga pass kunde läsas. Kontrollera PDF-formatet.</p>");
  if (!multiple) return content;
  const count = rows.filter((p) => p.ok && !p.reason).length;
  return `<details class="importFile" ${report.ignored || rows.some((p) => p.ok && p.reason) ? "open" : ""}><summary>${esc(name)}<small data-count>${count} av ${rows.length} valda</small></summary><div class="stack">${content}</div></details>`;
}

function preview(id) {
  const suffix = multiJob() ? " · " + esc(jobName(id)) : "";
  importRows = [];
  show(
    "Importera schema" + suffix,
    `<p>Välj en eller flera PDF-filer för samma jobb, till exempel flera månader från Medvind.</p><div class="info green">Granska alla filer innan du sparar. Originalfilerna sparas inte.</div><input type="file" id="file" accept="application/pdf,.pdf" multiple><div id="progress" role="status"></div>`,
  );
  $("#file").onchange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    const status = $("#progress"),
      before = revision;
    const active = () =>
      status.isConnected && modal.open && revision === before;
    e.target.disabled = true;
    const batch = [],
      rows = [];
    for (const file of files) {
      if (!active()) return;
      status.textContent =
        "Läser fil " + (batch.length + 1) + " av " + files.length + " …";
      try {
        const r = await fetch("/api/pdf", { method: "POST", body: file });
        const report = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(report.rows))
          throw Error(
            r.status === 413
              ? "Filen är större än 10 MB."
              : report.error || "Kunde inte läsa PDF-filen.",
          );
        const part = report.rows.map((p) => importRow(id, p));
        batch.push({
          name: file.name,
          report,
          rows: part,
          offset: rows.length,
        });
        rows.push(...part);
      } catch (err) {
        batch.push({ name: file.name, error: err.message });
      }
    }
    if (!active()) return;
    if (files.length === 1 && batch[0].error) {
      status.textContent = batch[0].error;
      e.target.disabled = false;
      e.target.value = "";
      return;
    }
    resolveImports(rows);
    importRows = rows;
    const multiple = files.length > 1;
    const failed = batch.filter((x) => x.error).length;
    const skipped = rows.filter((p) => !p.ok).length;
    const intro =
      (multiple
        ? "<b>" +
          files.length +
          " filer · " +
          rows.length +
          " poster" +
          (failed ? " · " + failed + " filer med fel" : "") +
          "</b>"
        : "") +
      (skipped
        ? '<div class="info gold">' +
          skipped +
          " poster hoppas över. Befintliga pass skrivs inte över.</div>"
        : "") +
      (rows.some((p) => p.ok && p.reason)
        ? '<div class="info gold">Pass med överlappande tider är avmarkerade. Välj rätt version för att ta med dem.</div>'
        : "");
    show(
      "Granska tolkningen" + suffix,
      intro +
        form("import", batch.map((f) => fileReview(f, multiple)).join("")),
      '<small id="unresolved" role="status" hidden></small>' +
        B("import", "Välj filer") +
        submit("Importera"),
    );
    recount();
  };
}

function missedConflicts(selectedRows) {
  const count = importRows.filter(
    (p) => p.ok && p.reason && !overlap(p, selectedRows),
  ).length;
  return count ? count + " överlappande rader utan val hoppas över." : "";
}
function recount(changed) {
  const inputs = [...modal.querySelectorAll(".import-card input")];
  const chosen = changed?.checked && importRows[Number(changed.name.slice(1))];
  const a = importRows.filter((p, i) => {
    const el = inputs[i];
    if (!el.checked || !p.ok) return false;
    if (chosen && p !== chosen && overlap(p, [chosen])) {
      el.checked = false;
      return false;
    }
    return true;
  });
  for (const file of modal.querySelectorAll(".importFile")) {
    file.querySelector("[data-count]").textContent =
      file.querySelectorAll("input:checked").length +
      " av " +
      file.querySelectorAll("input").length +
      " valda";
  }
  const warning = $("#unresolved");
  warning.textContent = missedConflicts(a);
  warning.hidden = !warning.textContent;
  const b = modal.querySelector('[form="edit"]');
  b.disabled = !a.length;
  const active = a.filter((p) => !isLeave(p));
  b.textContent = a.length
    ? !active.length
      ? "Importera lediga dagar"
      : "Importera " +
        active.length +
        " " +
        (active.some((p) => off(p)) ? "poster" : "pass") +
        " · " +
        hrs(sum(a, dur))
    : "Inga valda poster";
}
