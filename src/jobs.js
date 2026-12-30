// Första jobbets inställningar ligger kvar på toppnivån i äldre säkerhetskopior.
// Pass och turer har globala id:n. Saknat jobb-id betyder alltid första jobbet.
let jobFilter = 0;
const jobId = (item) => item?.jobId ?? 1;
const jobSettings = (id) => (id === 1 ? db : db.jobs?.find((j) => j.id === id));
const jobs = () => [
  { id: 1, profile: db.profile || "Min profil" },
  ...(db.jobs ?? []),
];
const multiJob = () => !!db.jobs?.length;
const jobName = (id) => jobSettings(id)?.profile || "Min profil";
const currentJob = () => jobFilter || 1;
const visibleJob = (item) => !jobFilter || jobId(item) === jobFilter;
const visiblePasses = () => db.passes.filter(visibleJob);
const jobTours = (id) => db.tours.filter((t) => jobId(t) === id);
const jobSuffix = (item) => (multiJob() ? " · " + jobName(jobId(item)) : "");
function jobBar() {
  if (view === 3) return "";
  const opts = jobs().map((j) => [j.id, j.profile]);
  if (multiJob() && view !== 4) opts.unshift([0, "Alla jobb"]);
  return `<div class="frame jobBar">${I("briefcase-business")}${select("jobFilter", '<span class="sr-only">Välj jobb</span>', opts, view === 4 ? currentJob() : jobFilter)}${B("newJob", "Nytt jobb", "plus", "link")}</div>`;
}
function pickJob(id) {
  if (id && !jobSettings(id)) return;
  jobFilter = id;
  try {
    sessionStorage.setItem("workflow.job", String(id));
  } catch {}
  filter = 0;
  render();
}
function addJob() {
  show(
    "Nytt jobb",
    form(
      "newJob",
      field(
        "profile",
        "Jobbnamn",
        "",
        "text",
        'required maxlength="28" placeholder="Exempelvis Åkeri A"',
      ) +
        "<small>Jobbet får egna turer och reseinställningar. Alla jobb delar kalender och årsunderlag.</small>",
    ),
    B("close", "Avbryt") + submit("Skapa jobb"),
  );
}
function uniqueJob(name, id) {
  return (
    name &&
    !jobs().some(
      (j) =>
        j.id !== id &&
        j.profile.trim().toLocaleLowerCase("sv") ===
          name.toLocaleLowerCase("sv"),
    )
  );
}
async function createJob(name, fail) {
  const profile = name.trim();
  if (!uniqueJob(profile)) return fail("Ange ett unikt jobbnamn.");
  const id = nextId(jobs());
  await update("Jobbet har skapats.", () => {
    db.jobs ??= [];
    db.jobs.push({ id, profile, company: "", allowance: "none" });
  });
  if (jobSettings(id)) pickJob(id);
}

// I den gemensamma vyn väljs mål innan något kan skrivas.
function jobTask(action, arg = "", id = view === 3 ? 0 : jobFilter) {
  if (!id && multiJob()) {
    return show(
      "Välj jobb",
      jobs()
        .map((j) =>
          B(
            "jobTask:" + j.id + ":" + action + (arg ? "|" + arg : ""),
            esc(j.profile),
            "briefcase-business",
            "btn wrap",
          ),
        )
        .join(""),
      B("close", "Avbryt"),
    );
  }
  id ||= 1;
  if (!jobSettings(id)) return;
  switch (action) {
    case "pass":
      return editPass(null, false, arg, id);
    case "tour":
      return editReg("new", false, id);
    case "import":
      return preview(id);
    case "usual":
      return showUsual(id);
    case "clear":
      return confirmMonthClear(id);
  }
}
function monthMenu() {
  show(
    cap(ms[mon(selected)]) + " " + year,
    locked(selected)
      ? "<p>Året är låst.</p>"
      : B("clearMonth", "Rensa månad", "trash-2", "btn danger"),
    B("close", "Stäng"),
  );
}
function monthEntries(id, month) {
  return db.passes.filter((p) => jobId(p) === id && ym(p.d) === month);
}
function confirmMonthClear(id) {
  const month = ym(selected);
  if (locked(selected)) return;
  const list = monthEntries(id, month);
  const title = cap(ms[mon(selected)]) + " " + year;
  const label = "<b>" + esc(jobName(id)) + " · " + title + "</b>";
  const cancel = B("close", "Avbryt");
  if (!list.length)
    return show("Rensa månad", label + "<p>Inga poster att rensa.</p>", cancel);
  show(
    "Rensa månad?",
    label +
      "<p>" +
      list.length +
      (list.length === 1 ? " schemapost" : " schemaposter") +
      ' tas bort, inklusive tillhörande reseuppgifter. Pass hör till månaden då de börjar.</p><p>Turer, inställningar och andra jobb behålls. En säkerhetskopia sparas först.</p><small id="err" role="alert" class="danger"></small>',
    cancel +
      B("doClear:" + id + ":" + month, "Rensa månad", "trash-2", "btn danger"),
  );
}
async function clearMonth(id, month) {
  if (
    locked(selected) ||
    month !== ym(selected) ||
    !jobSettings(id) ||
    !monthEntries(id, month).length
  )
    return;
  busy = true;
  const err = $("#err");
  try {
    const result = await requestBackup({
      action: "clearMonth",
      jobId: id,
      month,
      rev: revision,
    });
    undo = structuredClone(db);
    db.passes = db.passes.filter((p) => jobId(p) !== id || ym(p.d) !== month);
    revision = result.rev;
    modal.close();
    render();
    notify("Månaden har rensats. Säkerhetskopian är sparad.");
  } catch (e) {
    if (err?.isConnected) err.textContent = e.message;
    else notify(e.message);
  } finally {
    busy = false;
  }
}

// Samma markering för ett jobb oavsett vilken månad som är öppen.
function jobMark(id) {
  const hue = 262 + (id - 1) * 137.508;
  return (
    '<i class="jobMark" style="--job-color:hsl(' +
    (hue % 360).toFixed(1) +
    ' 65% 52%)" aria-hidden="true"></i>'
  );
}
function jobLegend() {
  if (jobFilter || !multiJob()) return "";
  return (
    '<div class="jobKey">' +
    jobs()
      .map((j) =>
        B(
          "filterJob:" + j.id,
          jobMark(j.id) + "<span>" + esc(j.profile) + "</span>",
          "",
          "",
        ),
      )
      .join("") +
    "</div>"
  );
}
