// Effektpaletterna följer SubSynqs teman. Namnet sparas så att ordningen kan ändras.
const themeChoices = [
  {
    id: "light",
    name: "Ljust",
    bg: "#f4f6f9",
    paper: "#ffffff",
    colors: ["#255bd4", "#60a5fa", "#c5f65f"],
  },
  {
    id: "dark",
    name: "Mörkt",
    bg: "#101a20",
    paper: "#18272d",
    colors: ["#365778", "#a1c7ff", "#adefba"],
  },
  {
    id: "y2k",
    name: "Y2K Cyber",
    bg: "#05060f",
    paper: "#10142a",
    colors: ["#4f6df5", "#a855f7", "#ec4899"],
    accent: "#cf93ff",
    pop: "#00e5c4",
  },
  {
    id: "neon",
    name: "Neon Tokyo",
    bg: "#07030f",
    paper: "#140a26",
    colors: ["#00b4d8", "#7a5cff", "#ff2e9a"],
    accent: "#ff7ec2",
    pop: "#00f0db",
  },
  {
    id: "aurora",
    name: "Aurora",
    bg: "#03120f",
    paper: "#0a2420",
    colors: ["#00e5a0", "#18a8f0", "#8f6bff"],
    accent: "#35f0b8",
    pop: "#80f9ff",
  },
  {
    id: "vapor",
    name: "Vaporwave",
    bg: "#1a0b2e",
    paper: "#2d1b4e",
    colors: ["#38bdf8", "#cba2ff", "#ff71ce"],
    accent: "#ff9ddf",
    pop: "#61ffd1",
  },
  {
    id: "synth",
    name: "Synthwave",
    bg: "#180a12",
    paper: "#2a1024",
    colors: ["#ffe066", "#ff9e44", "#d6249f"],
    accent: "#ffad60",
    pop: "#ffe066",
  },
  {
    id: "glaciar",
    name: "Glaciär",
    bg: "#040f1a",
    paper: "#0a2236",
    colors: ["#6fd6ff", "#5b9bff", "#a98bff"],
    accent: "#7bdcff",
    pop: "#6af0e5",
  },
  {
    id: "lava",
    name: "Lava",
    bg: "#150404",
    paper: "#2a0b08",
    colors: ["#e6005c", "#f0501a", "#f2a900"],
    accent: "#ff9867",
    pop: "#ffe080",
  },
  {
    id: "arkad",
    name: "Arkad",
    bg: "#0a0720",
    paper: "#181040",
    colors: ["#8a3dff", "#ff3df0", "#00b8ff"],
    accent: "#ffe600",
    pop: "#4effce",
  },
  {
    id: "matrix",
    name: "Matrix",
    bg: "#010a03",
    paper: "#06180b",
    colors: ["#00ff6a", "#00b84a", "#b1ff45"],
    accent: "#52ff94",
    pop: "#c5ff76",
  },
];
function currentTheme() {
  return (
    themeChoices.find((t) => t.id === db.theme) || themeChoices[db.dark ? 1 : 0]
  );
}
function applyTheme() {
  const root = document.documentElement;
  const t = currentTheme();
  root.classList.toggle("dark", t.id !== "light");
  root.classList.toggle("neonTheme", !!t.accent);
  root.classList.toggle("fx", !!t.accent && db.effects !== false);
  root.dataset.theme = t.id;
  if (t.accent) {
    for (const [key, value] of Object.entries({
      bg: t.bg,
      paper: t.paper,
      accent: t.accent,
      pop: t.pop,
      a: t.colors[0],
      b: t.colors[1],
      c: t.colors[2],
    }))
      root.style.setProperty("--fx-" + key, value);
  }
}
function appearance() {
  const selected = currentTheme();
  const tile = (t, i) =>
    B(
      "theme:" + i,
      `<span class="themeSwatch" style="--swatch:${t.colors.join(",")};--swatchBg:${t.bg};--swatchPaper:${t.paper}"></span><span>${t.name}</span>${selected === t ? I("circle-check") : ""}`,
      "",
      "themeTile",
      'aria-pressed="' + (selected === t) + '"',
    );
  return `<h3>Utseende</h3><div class="themeGrid basic">${themeChoices.map(tile).slice(0, 2).join("")}</div>
 <div class="between wrap"><b>⚡ Effekter</b>${B("effects", db.effects === false ? "Effekter av" : "Effekter på", "", "btn effectSwitch", 'aria-pressed="' + (db.effects !== false) + '"')}</div>
 <div class="themeGrid">${themeChoices.map(tile).slice(2).join("")}</div>
 <small>Glöd, rörliga färger och skärmlinjer gäller de nio färgtemana. Du kan stänga av effekterna och behålla färgerna.</small>`;
}
async function persistTheme(n) {
  const t = themeChoices[n];
  if (t)
    await update("Tema · " + t.name, () => {
      db.theme = t.id;
      db.dark = t.id !== "light";
    });
  else
    await update("Effekterna har ändrats.", () => {
      db.effects = db.effects === false;
    });
  const key = t ? "theme:" + n : "effects";
  document
    .querySelector('[data-a="' + key + '"]')
    ?.focus({ preventScroll: true });
}

// En nattväg i perspektiv med skiktade berg och en randig sol.
function neonLandscape(c, w, h, rand, t) {
  const [a, b, d] = t.colors;
  const x = w * (w < 520 ? 0.72 : 0.75),
    y = h * 0.43,
    horizon = 0.74 * h;
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  [t.bg, t.paper, a, b, d].forEach((col, i) =>
    sky.addColorStop([0, 0.31, 0.66, 0.83, 1][i], col),
  );
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < Math.floor((w * h) / 780); i++) {
    c.fillStyle = "rgba(255,255,255," + (0.2 + rand() * 0.65) + ")";
    const size = rand() * 1.25 + 0.35;
    c.fillRect(rand() * w, rand() * h * 0.56, size, size);
  }
  const r = Math.min(w * 0.108, h * 0.255);
  const glow = c.createRadialGradient(x, y, 0, x, y, 2.1 * r);
  glow.addColorStop(0, d);
  glow.addColorStop(1, d + "00");
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.clip();
  const disc = c.createLinearGradient(0, y - r, 0, y + r);
  disc.addColorStop(0, "#fff8df");
  disc.addColorStop(0.4, t.pop);
  disc.addColorStop(1, d);
  c.fillStyle = disc;
  c.fillRect(x - r, y - r, 2 * r, r);
  for (let i = 0; i < 7; i++)
    c.fillRect(x - r, y + (i * r) / 7, 2 * r, r * (0.13 - i * 0.012));
  c.restore();
  for (let j = 0; j < 4; j++) {
    c.beginPath();
    c.moveTo(-2, h);
    for (let xx = 0; xx <= w + 14; xx += 12) {
      const dist = Math.min(1, Math.abs(xx - x) / (h * 1.1));
      const ridge =
        (0.11 +
          0.095 * Math.sin(xx / 49 + j * 2) +
          0.052 * Math.cos(xx / 18 + j) +
          rand() * 0.05) *
        dist;
      c.lineTo(xx, (0.59 + j * 0.05 - ridge) * h);
    }
    c.lineTo(w + 14, h);
    c.fillStyle = [b + "aa", a + "b8", t.paper + "e0", t.bg][j];
    c.fill();
  }
  c.fillStyle = t.bg;
  c.fillRect(0, horizon, w, h - horizon);
  const line = (x1, y1, x2, y2, color, width = 1) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  };
  for (let i = -22; i <= 22; i++)
    line(x, horizon, x + i * h * 0.32, h, b + "75");
  for (let i = 1; i < 12; i++) {
    const v = horizon + (h - horizon) / (1 + i * 0.52);
    line(0, v, w, v, b + "5a");
  }
  const span = h * 0.63;
  c.beginPath();
  c.moveTo(x - 3, horizon);
  c.lineTo(x - span, h);
  c.lineTo(x + span, h);
  c.lineTo(x + 3, horizon);
  c.fillStyle = t.paper;
  c.fill();
  if (db.effects !== false) c.shadowBlur = 8;
  for (const side of [-1, 1]) {
    c.shadowColor = side < 0 ? t.pop : d;
    line(x + 3 * side, horizon, x + span * side, h, c.shadowColor, 2);
  }
  c.shadowBlur = 0;
  for (let i = 1; i <= 8; i++) {
    const u = 1 / i;
    line(
      x,
      horizon + (h - horizon) * u * 0.76,
      x,
      horizon + (h - horizon) * u,
      "#fff8e6",
      Math.max(1, 3 * u),
    );
  }
  const shade = c.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, t.bg + "fa");
  shade.addColorStop(0.34, t.bg + "cf");
  shade.addColorStop(0.71, t.bg + "00");
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
}
