"""Lokal PDF för beräkningarna som visas i deklarationsvyn."""

from io import BytesIO
from urllib.parse import urlsplit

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
            (
                "Beloppen är ett utkast. Underlaget kräver manuell kontroll."
                if a.get("rule")
                else "Årets regler är inte inlagda. Underlaget kräver manuell kontroll."
            ),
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
        line(
            "2.2   Tjänsteresor     " + money(a["trips"]),
            14,
            accent,
            True,
        )
        if "scheduledTrips" in a:
            amounts = {}
            for entry in a["items"]:
                if entry["service"]["state"] == "green":
                    amount = entry["service"]["total"]
                    amounts[amount] = amounts.get(amount, 0) + 1
            if amounts:
                line(" + ".join(f"{n} × {money(rate)}" for rate, n in amounts.items()), 11, ink, True)
            line(
                "Preliminärt underlag. Nattarbete under hela 00–06 kan uppfylla kravet på övernattning. "
                "Kontrollera ökade utgifter och avstånd före deklaration."
            )
            if a.get("estimatedTrips"):
                line(
                    f"Schemabelopp {money(a['scheduledTrips'])}. Utanför underlaget ligger "
                    f"{money(a['estimatedTrips'])} med tidigare Nej till ökade utgifter och övernattning.",
                    10,
                    muted,
                )
        else:
            line("Ökade levnadskostnader och egen logi vid inrikesresor.")
        if a.get("estimatedGross"):
            line(
                f"2.1 uppskattat utöver underlaget {money(a['estimatedGross'])}. Villkor saknas.",
                10,
                muted,
            )
        if "scheduledTrips" not in a and a.get("estimatedTrips"):
            line(
                f"2.2 uppskattat utöver underlaget {money(a['estimatedTrips'])}. Villkor saknas.",
                10,
                muted,
            )
        if a.get("missingKm"):
            line(f"Avstånd till jobbet saknas för {a['missingKm']} pass.", 10, muted)
    rule = a.get("rule")
    if rule and a["net"] is not None:
        line(
            f"Egen bil {money(rule['perMil'])}/mil · Hel dag {money(rule['day'])} · "
            f"Halv dag {money(rule['half'])} · Nattschablon {money(rule['night'])}",
            9,
            muted,
        )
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
        if m and "scheduledTrips" in m:
            if m.get("estimatedGross"):
                line(
                    f"Uppskattat utöver underlaget    2.1  {money(m['estimatedGross'])}",
                    9,
                    muted,
                )
            if m.get("estimatedTrips"):
                line(
                    f"2.2    Utanför underlaget {money(m['estimatedTrips'])} med tidigare Nej.",
                    9,
                    muted,
                )
        elif m and (m.get("estimatedGross") or m.get("estimatedTrips")):
            line(
                f"Uppskattat utöver underlaget    2.1  {money(m['estimatedGross'])}    2.2  {money(m['estimatedTrips'])}",
                9,
                muted,
            )
    y -= 16
    line("Skatteverket och årskällor", 13, ink, True)
    for source in a["sources"]:
        url = source["url"]
        parsed = urlsplit(url)
        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.username
            or parsed.password
        ):
            continue
        for title in simpleSplit(source["label"], "Helvetica", 10, 510):
            if y < 62:
                page()
            write(40, title, 10, accent)
            c.linkURL(url, (40, y - 3, 554, y + 11))
            y -= 18
        if source.get("custom"):
            for start in range(0, len(url), 90):
                line(url[start : start + 90], 8, muted)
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
        "estimate": "Uppskattat utanför underlaget",
    }
    for row in rows:
        if y < 190:
            page()
        line(f"{row['d']}   {row['times']}   {row['title']}", 11, ink, True)
        v = row.get("travel") or {}
        if v.get("service") == "abroad":
            route = "Flera passager eller färja/flyg" if v.get("complexTrip") else (
                f"Ut ur Sverige {v.get('outbound', '')} · tillbaka {v.get('inbound', '')} (svensk tid)"
            )
            line(f"Utrikes · {v.get('country', '')} · {route}", 10, muted)
        if v.get("service") in ("yes", "abroad") and row["service"]["state"] in (
            "green",
            "estimate",
        ):
            details = [
                v.get("place"),
                v.get("purpose"),
                f"{v.get('depart', '')}–{v.get('back', '')}"
                + (" (+1)" if v.get("nextDay") == "1" else ""),
            ]
            line(" · ".join(filter(None, details)), 10, muted)
            if v.get("homeKm") and v.get("baseKm"):
                line(
                    f"Från bostad {v['homeKm']} km, från tjänsteställe {v['baseKm']} km.",
                    10,
                    muted,
                )
        for label, item in [("2.1", row["commute"]), ("2.2", row["service"])]:
            status = (
                "Endast schemabelopp"
                if label == "2.2"
                and "scheduledTrips" in a
                and item["state"] == "estimate"
                else statuses[item["state"]]
            )
            line(
                f"{label}   {status} · {money(item.get('estimate',item['total']))} · {item['reason']}",
                10,
            )
        y -= 12
    c.save()
    stream.seek(0)
    return stream
