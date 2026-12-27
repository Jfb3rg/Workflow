"""Lokal PDF för beräkningarna som visas i deklarationsvyn."""

from io import BytesIO

from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas


def money(n):
    return f"{n:,.2f} kr".replace(",", " ").replace(".", ",")


def create_report(a):
    stream = BytesIO()
    c = Canvas(stream, pagesize=A4)
    year = int(a["year"])
    c.setTitle(f"WorkFlow · Preliminärt underlag {year}")
    ink, muted, accent = "#132c28", "#45655e", "#09604b"
    y = 0

    def write(x, text, size=10, color=ink, bold=False, align=False):
        c.setFillColor(color)
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        (c.drawRightString if align else c.drawString)(x, y, str(text))

    def page():
        nonlocal y
        if y:
            c.showPage()
        y = 794
        write(40, "WorkFlow", 19, accent, True)
        write(554, f"Preliminärt underlag  /  {year}", 13, ink, True, True)
        y = 30
        write(
            40,
            "Kontrollera underlaget före deklarationen. Poster för granskning ingår inte i beloppen.",
            9,
            muted,
        )
        write(554, c.getPageNumber(), 9, muted, align=True)
        y = 754

    def line(text, size=10, color=ink, bold=False):
        nonlocal y
        for part in simpleSplit(
            text, "Helvetica-Bold" if bold else "Helvetica", size, 510
        ):
            if y < 62:
                page()
            write(40, part, size, color, bold)
            y -= size + 5

    page()
    if a["net"] is None:
        line(
            "Årets regler är inte inlagda. Underlaget kräver manuell kontroll.",
            12,
            accent,
            True,
        )
    else:
        line(
            "2.1   Arbetsresor före årsgränsen     " + money(a["gross"]),
            14,
            accent,
            True,
        )
        line(
            f"Årsgräns {money(a['threshold'])}. Möjligt avdrag efter gränsen {money(a['net'])}."
        )
        y -= 8
        line("2.2   Tjänsteresor     " + money(a["trips"]), 14, accent, True)
        line("Ökade levnadskostnader och egen logi vid inrikesresor.")
    line(f"Pass att granska: {a['pending']}", 10, muted)
    y -= 22
    for m in [None, *a["months"]]:
        if y < 70:
            page()
        if m is None:
            cols = ["Månad", "Bekräftad tid", "2.1 före gräns", "2.2", "Granska"]
        else:
            h, mins = divmod(int(m["work"]), 60)
            cols = [
                m["name"],
                f"{h} h {mins:02} min",
                money(m["gross"]),
                money(m["trips"]),
                m["pending"],
            ]
        for x, val in zip([40, 235, 355, 470, 554], cols):
            write(x, val, 10, accent if m is None else ink, m is None, x > 40)
        y -= 20
    y -= 16
    line("Källor hos Skatteverket", 13, ink, True)
    labels = [
        "Resor till och från arbetet",
        "Tidsvinst vid skiftarbete",
        "Traktamente",
        "Deklaration, punkt 2.1 och 2.2",
        f"SKV 354, {year}, sidan 11",
    ]
    for title, url in zip(labels, a["sources"]):
        if url.startswith("https://www.skatteverket.se/"):
            write(40, title, 10, accent)
            c.linkURL(url, (40, y - 3, 295, y + 11))
            y -= 19
    rows = [r for r in a["items"] if not r["off"]]
    if rows:
        page()
        line("Resor per arbetspass", 15, accent, True)
    statuses = {
        "gold": "Granska",
        "muted": "Ingen resa",
        "red": "Ej avdrag",
        "green": "Beräknat",
        "future": "Kommande",
    }
    for row in rows:
        if y < 190:
            page()
        line(f"{row['d']}   {row['times']}   {row['title']}", 11, ink, True)
        v = row.get("travel") or {}
        if v.get("service") == "yes":
            line(
                f"{v.get('place', '')} · {v.get('purpose', '')} · {v.get('depart', '')}–{v.get('back', '')}"
                + (" (+1)" if v.get("nextDay") == "1" else ""),
                10,
                muted,
            )
            line(
                f"Från bostad {v.get('homeKm', '')} km, från tjänsteställe {v.get('baseKm', '')} km.",
                10,
                muted,
            )
        for label, item in [("2.1", row["commute"]), ("2.2", row["service"])]:
            line(
                f"{label}   {statuses[item['state']]} · {money(item['total'])} · {item['reason']}",
                10,
            )
        y -= 12
    c.save()
    stream.seek(0)
    return stream
