let backupWarning = "",
  backupInfo = null,
  restoreChoice = null,
  backupBusy = false;
const backupKinds = {
  auto: "Automatisk",
  manual: "Manuell",
  before: "Före återställning",
  clear: "Före månadsrensning",
};
const locationLabel = (t) =>
  t === "external" ? "Unraid · /backup" : "Datamappen · backups";
function copyTime(name) {
  const m = name?.match(/-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-\d+\.sqlite$/);
  return m
    ? m[1] + "-" + m[2] + "-" + m[3] + " kl. " + m[4] + "." + m[5] + "." + m[6]
    : "";
}
async function requestBackup(payload = null) {
  const restoring = payload instanceof FormData;
  const r = await fetch(
    "/api/backups" + (restoring ? "/restore" : ""),
    payload
      ? {
          method: "POST",
          headers: restoring ? {} : { "Content-Type": "application/json" },
          body: restoring ? payload : JSON.stringify(payload),
        }
      : {},
  );
  if (r.status === 401) location.replace("/login");
  const out = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      out.error ||
        (r.status === 413
          ? "Kopian får vara högst 32 MB."
          : "Kunde inte nå säkerhetskopiorna."),
    );
  return out;
}
function backupPanel() {
  const info = backupInfo;
  const latest = info?.files.find((x) => x.target === info.target);
  return `<div class="between wrap"><h2>Säkerhetskopior</h2>
   ${info ? tag(info.enabled ? "Dagligen kl. " + info.clock : "Automatik av", info.enabled ? "green" : "muted", "clock-3") : ""}</div>
   ${
     info
       ? `<div class="backup-path"><div><div class="between"><div>${I("hard-drive")} <b>${locationLabel(info.target)}</b></div>${icon("backup-refresh", "refresh-cw", "Uppdatera kopior", "small plain")}</div></div>
     <small>${latest ? "Senaste kopian " + copyTime(latest.name) : "Inga kopior i den valda mappen."}</small></div>
     ${info.error ? '<div role="alert" class="info gold">' + esc(info.error) + "</div>" : ""}
     <div class="flex wrap">${B("backup-config", "Mapp och schema", "settings")}${B("backup-now", "Skapa kopia nu", "database", "btn primary")}</div>
     <div class="flex wrap">${B("backup-list", "Återställ", "history")}${B("backup", "Hämta säkerhetskopia", "download")}</div>`
       : '<p class="sub">Hämtar inställningar …</p>'
   }
     <small role="status" id="backup-status"></small>`;
}
function refreshBackups() {
  const panel = $("#backups");
  if (!panel) return;
  requestBackup()
    .then((info) => {
      if (panel.isConnected && !backupBusy) {
        backupWarning = info.error;
        backupInfo = info;
        panel.innerHTML = backupPanel();
      }
    })
    .catch(() => {
      if (panel.isConnected)
        panel.innerHTML =
          "<h2>Säkerhetskopior</h2><p>Kunde inte läsa kopiorna.</p>" +
          B("backup-refresh", "Försök igen") +
          B("backup", "Hämta säkerhetskopia", "download");
    });
}
function backupConfig() {
  const v = backupInfo;
  const external = v.connected
    ? "Unraid · /backup"
    : "Unraid · /backup (ej ansluten)";
  show(
    "Mapp och schema",
    form(
      "backup-settings",
      select(
        "target",
        "Spara på servern",
        [
          ["local", locationLabel("local")],
          ["external", external],
        ],
        v.target,
      ) +
        "<small>Datamappen använder undermappen backups. Välj gärna en annan disk för dina kopior. Kopior innehåller privata uppgifter och lösenordshash. De är inte krypterade.</small>" +
        '<details class="backup-help" ' +
        (!v.connected ? "open" : "") +
        "><summary>Välj egen mapp i Unraid</summary><p>Öppna Docker → workflow → Edit. Välj en privat, skrivbar mapp under Säkerhetskopior.</p><p>Saknas fältet? Lägg till en Path med Container Path <b>/backup</b>. Välj mappen under Host Path och använd Read/Write. Välj Apply och öppna WorkFlow igen.</p></details>" +
        B("backup-check", "Kontrollera mapp", "circle-check") +
        '<small id="probe" role="status"></small>' +
        box("enabled", "Säkerhetskopiera varje dag", v.enabled) +
        '<div class="pair">' +
        field("clock", "Tid i Sverige", v.clock, "time", "required") +
        field(
          "keep",
          "Antal kopior",
          v.keep,
          "number",
          'min="1" max="365" required',
        ) +
        "</div>" +
        "<small>Behåll 1–365 automatiska kopior. Vid nästa automatiska kopiering rensas äldre automatiska kopior från denna installation i vald mapp. Manuella kopior och skyddskopior sparas.</small>",
    ),
    B("close", "Avbryt") + submit("Spara inställningar"),
  );
}
function restoreList() {
  const items = backupInfo.files;
  restoreChoice = null;
  show(
    "Återställ",
    '<p class="sub">Välj en kopia på servern eller en tidigare hämtad SQLite-fil från WorkFlow. Använd bara betrodda kopior.</p>' +
      '<label class="field">Från din enhet<input id="restore-file" type="file" accept=".sqlite,.sqlite3,.db"></label>' +
      '<small id="err" role="alert" class="danger"></small><h3>På servern</h3>' +
      (items.length
        ? items
            .map((x, i) =>
              B(
                "backup-select:" + i,
                '<span class="grow"><b>' +
                  copyTime(x.name) +
                  "</b><small>" +
                  backupKinds[x.kind] +
                  " · " +
                  locationLabel(x.target) +
                  " · " +
                  Math.ceil(x.size / 1024) +
                  " kB</small></span>" +
                  I("chevron-right"),
                "",
                "row full backup-item",
              ),
            )
            .join("")
        : '<p class="sub">Inga kopior sparade på servern ännu.</p>'),
    B("close", "Stäng"),
  );
}
async function backupAction(fn) {
  if (backupBusy || busy) return;
  backupBusy = true;
  const message = modal.open ? $("#err") : $("#backup-status");
  if (message) message.textContent = "Arbetar …";
  try {
    await fn();
    if (message?.isConnected) message.textContent = "";
  } catch (err) {
    if (message?.isConnected) message.textContent = err.message;
    else notify(err.message);
  } finally {
    backupBusy = false;
  }
}
async function saveBackup(payload) {
  const info = await requestBackup(payload);
  backupWarning = info.error;
  backupInfo = info;
  modal.close();
  if ($("#backups")) $("#backups").innerHTML = backupPanel();
  notify(
    payload.action === "create"
      ? "Säkerhetskopian är sparad."
      : "Inställningarna har sparats.",
  );
}
async function previewRestore(choice) {
  const data = new FormData();
  if (choice instanceof File) data.append("file", choice);
  else {
    data.append("name", choice.name);
    data.append("target", choice.target);
  }
  data.append("rev", revision);
  const a = await requestBackup(data);
  if (!modal.open || !$("#restore-file")) return;
  data.append("digest", a.digest);
  restoreChoice = data;
  show(
    "Återställ säkerhetskopia?",
    '<small class="backup-filename">' +
      esc(choice.name) +
      "</small>" +
      '<div class="info green">' +
      a.passes +
      " kalenderposter · " +
      a.tours +
      " turer · " +
      a.locked +
      " låsta år</div>" +
      "<p>Kalender, turer, profil och årsunderlag ersätts. Lösenord och inställningar för säkerhetskopiering behålls.</p>" +
      '<div class="info gold">Först sparas en skyddskopia i ' +
      locationLabel(backupInfo.target) +
      '. Om det misslyckas avbryts återställningen.</div><small id="err" role="alert" class="danger"></small>',
    B("close", "Avbryt") +
      B("backup-restore", "Återställ nu", "history", "btn primary"),
  );
}
function handleBackup(action, index) {
  if (action === "backup-config") return backupConfig();
  if (action === "backup-refresh") return refreshBackups();
  return backupAction(async () => {
    if (action === "backup-check") {
      const target = $("#edit").elements.target.value;
      $("#probe").textContent = "";
      await requestBackup({ action: "check", target });
      if ($("#probe"))
        $("#probe").textContent =
          locationLabel(target) + " kan läsas och skrivas.";
    }
    if (action === "backup-now") await saveBackup({ action: "create" });
    if (action === "backup-list") {
      backupInfo = await requestBackup();
      restoreList();
    }
    if (action === "backup-select")
      await previewRestore(backupInfo.files[index]);
    if (action === "backup-restore" && restoreChoice) {
      await requestBackup(restoreChoice);
      location.reload();
    }
  });
}
