"""Läs Medvinds veckor från text med bevarade kolumnpositioner."""

from collections import Counter, defaultdict
from datetime import date, timedelta
import re
from statistics import median

PERIOD = re.compile(r"(20\d\d-\d\d-\d\d)\s*[-–—]\s*(20\d\d-\d\d-\d\d)")
DAY = re.compile(r"\b(\d{1,2})/(\d{1,2})\s+(mån|tis|ons|tor|fre|lör|sön)\b", re.I)
WEEKDAYS = "mån tis ons tor fre lör sön".split()
ENTRY = re.compile(r"\bLedig\b|\b(\d{1,2}[:.]\d{2})\s*[-–—]\s*(\d{1,2}[:.]\d{2})", re.I)
CODE = re.compile(r"\s*([a-zåäö]+)\b(?:\s+(\d{1,10})\b)?", re.I)
WORK = {"AR", "ÖT"}
ABSENCE = {"TB", "KO", "SJ", "SE", "LE"}
KNOWN = WORK | ABSENCE | {"RA"}


def clock(value):
    hour, minute = map(int, value.replace(".", ":").split(":"))
    if hour > 23 or minute > 59:
        raise ValueError("Ogiltigt klockslag")
    return f"{hour:02}:{minute:02}", hour * 60 + minute


def period_minutes(text, label):
    match = re.search(re.escape(label) + r"\s*([+-]?)(\d+):([0-5]\d)\b", text, re.I)
    if match:
        sign, h, m = match.groups()
        return (-1 if sign == "-" else 1) * (int(h) * 60 + int(m))


def group_shift(day, blocks):
    numbers = {b["num"] for b in blocks if b["num"]}
    if len(numbers) > 1:
        raise ValueError("Flera vaktnummer samma dag")
    totals = Counter()
    end = None
    for b in blocks:
        if b["code"] not in KNOWN:
            raise ValueError("Okänd schemakod")
        if end is not None and b["start"] != end:
            raise ValueError("Tidsraderna hänger inte ihop")
        end = b["end"]
        totals[b["code"]] += b["minutes"]
    if sum(totals.values()) >= 1440 or not totals.keys() - {"RA"}:
        raise ValueError("Kontrollera passets längd och koder")
    codes = list(dict.fromkeys(b["code"] for b in blocks if b["code"] != "RA"))
    work = totals["AR"] + totals["ÖT"]
    return dict(
        d=day,
        num=next(iter(numbers), ""),
        code="AR" if "AR" in codes else "ÖT" if work else codes[0],
        start=blocks[0]["start"],
        end=end,
        rest=totals["RA"],
        work=work,
        overtime=totals["ÖT"],
        blocks=blocks,
    )


def read_calendar(pages):
    text = "\n".join(pages).replace("\xa0", " ")
    span = PERIOD.search(text)
    if not span:
        raise ValueError("Schemaperiod saknas")
    first, last = map(date.fromisoformat, span.groups())
    if not 0 <= (last - first).days < 366:
        raise ValueError("Ogiltig schemaperiod")
    days = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    by_day = {(d.day, d.month): d for d in days}
    if len(by_day) != len(days):
        raise ValueError("Tvetydig schemaperiod")
    lines = text.splitlines()
    # Avståndet mellan datumen är oberoende av utskriftens sidstorlek.
    gaps = []
    for line in lines:
        headers = list(DAY.finditer(line))
        gaps.extend(b.start() - a.start() for a, b in zip(headers, headers[1:]))
    width = median(gaps) if gaps else 40
    columns = []
    blocks, free, errors = defaultdict(list), set(), {}
    seen = set()
    for line in lines:
        headers = list(DAY.finditer(line))
        if headers:
            columns = []
            for h in headers:
                current = by_day.get((int(h[1]), int(h[2])))
                if not current:
                    continue
                d = current.isoformat()
                if WEEKDAYS[current.weekday()] != h[3].lower() or d in seen:
                    errors[d] = "Kontrollera datum och veckodag"
                seen.add(d)
                columns.append((h.start(), d))
            continue
        if not columns:
            continue
        for match in ENTRY.finditer(line):
            x = match.start()
            anchor, d = min(columns, key=lambda a: abs(a[0] - x))
            if abs(anchor - x) >= width / 2:
                continue
            if match[1] is None:
                free.add(d)
                continue
            # Läs bara kod och nummer i samma kolumn, aldrig i summorna till höger.
            code = CODE.match(line, match.end(), int(anchor + width / 2))
            if not code:
                errors[d] = "Tidsrad utan kod"
                continue
            try:
                start, lo = clock(match[1])
                end, hi = clock(match[2])
                if lo == hi:
                    raise ValueError("Oklar tidslängd")
                blocks[d].append(
                    dict(
                        start=start,
                        end=end,
                        code=code[1].upper(),
                        num=code[2] or "",
                        minutes=(hi - lo) % 1440,
                    )
                )
            except ValueError as exc:
                errors[d] = str(exc)
    rows = []
    for day in days:
        d = day.isoformat()
        if d in errors:
            continue
        if d in free and not blocks[d]:
            rows.append(
                dict(
                    d=d,
                    num="",
                    code="LE",
                    freeDay=True,
                    start="00:00",
                    end="00:00",
                    rest=0,
                    work=0,
                    overtime=0,
                )
            )
        elif d in free or not blocks[d]:
            errors[d] = "Tom eller motstridig dagsruta"
        else:
            try:
                rows.append(group_shift(d, blocks[d]))
            except ValueError as exc:
                errors[d] = str(exc)
    return dict(
        format="Medvind",
        rows=rows,
        period=[first.isoformat(), last.isoformat()],
        contract=period_minutes(text, "Kontrakterad tid (vald period)"),
        balance=period_minutes(text, "+/- (vald period)"),
        skipped=[f"{day} · {errors[day]}" for day in sorted(errors)],
        ignored=len(errors),
    )
