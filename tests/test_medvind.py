"""Syntetiska kalendrar. Inga kundfiler behövs för att köra testerna."""

import unittest

from medvind import read_calendar


def table(*rows, period="2030-01-01 - 2030-01-03"):
    # Datumrubriken är centrerad, tidsraderna börjar i vänsterkant.
    headers = ("1/1 tis", "2/1 ons", "3/1 tor")
    lines = [period, "".join(f"{h:^36}" for h in headers)]
    lines.extend("".join(f"{cell:<36}" for cell in row) for row in rows)
    return read_calendar(["\n".join(lines)])


class CalendarTests(unittest.TestCase):
    def test_cells(self):
        r = table(
            ("20:00-23:00 Ar 000021", "Ledig", "07:00-10:00 Ar 000035"),
            ("23:00-23:20 Ra", "", "10:00-10:35 ÖT 000035"),
            ("23:20-04:00 Ar 000021", "", ""),
        )
        self.assertEqual(r["skipped"], [])
        a, b, c = r["rows"]
        self.assertEqual((a["num"], a["work"], a["rest"]), ("000021", 460, 20))
        self.assertEqual((a["d"], a["end"]), ("2030-01-01", "04:00"))
        self.assertTrue(b["freeDay"])
        self.assertEqual((c["work"], c["overtime"]), (215, 35))

    def test_leave_not_work(self):
        r = table(
            ("20:00-23:15 Tb 000010", "19:00-22:00 Sj 000011", "Ledig"),
            ("23:15-23:45 Tb", "", ""),
            ("23:45-01:10 Ko 000010", "", ""),
        )
        a, b, c = r["rows"]
        self.assertEqual([x["minutes"] for x in a["blocks"]], [195, 30, 85])
        self.assertEqual([x["code"] for x in a["blocks"]], ["TB", "TB", "KO"])
        self.assertFalse(a["blocks"][1]["num"])
        self.assertEqual(b["code"], "SJ")
        self.assertEqual(sum(p["work"] for p in (a, b, c)), 0)

    def test_work_independent_of_duty_numbers(self):
        for suffix in ("", " 000444"):
            with self.subTest(suffix=suffix):
                result = table(
                    (
                        "10:00-11:00 Ar 000444",
                        "21:00-22:00 Tb" + suffix,
                        "20:00-23:00 Sj" + suffix,
                    ),
                    (
                        "11:00-12:00 Ko" + suffix,
                        "22:00-01:30 Ko" + suffix,
                        "23:00-02:00 Sj",
                    ),
                    ("12:00-12:15 ÖT 000444", "01:30-03:00 Sj" + suffix, ""),
                )
                self.assertEqual(result["skipped"], [])
                self.assertEqual(
                    [(x["work"], x["overtime"], x["rest"]) for x in result["rows"]],
                    [(75, 15, 0), (0, 0, 0), (0, 0, 0)],
                )
                self.assertEqual(
                    [x["code"] for x in result["rows"][1]["blocks"]], ["TB", "KO", "SJ"]
                )

    def test_bad_rows_are_not_work(self):
        r = table(
            ("25:15-02:00 Ar 123", "12:00-13:00 Ar 001", "09:00-17:00 XX 71"),
            ("", "14:00-17:00 Ar 001", ""),
        )
        self.assertEqual(r["rows"], [])
        self.assertEqual(r["ignored"], 3)

    def test_ambiguous_day(self):
        r = table(
            ("22:00-23:00 Ar 001", "Ledig", ""),
            ("23:00-23:30 Ar 002", "09:00-15:00 Ar 003", ""),
        )
        self.assertEqual(r["ignored"], 3)
        self.assertEqual(r["rows"], [])

    def test_wrong_weekday(self):
        r = read_calendar(["2030-01-01 - 2030-01-01\n   1/1 ons\nLedig"])
        self.assertFalse(r["rows"])
        self.assertEqual(r["ignored"], 1)

    def test_new_year_and_side_panel(self):
        r = read_calendar(
            [
                "2030-12-31 – 2031-01-01\n"
                "         31/12 tis                         1/1 ons\n"
                "22:00-03:00 Ar 000001             Ledig                           08:00-14:00 Ar 123\n"
                "Kontrakterad tid (vald period)   5:00\n+/- (vald period)  -0:05"
            ]
        )
        self.assertEqual([x["d"] for x in r["rows"]], ["2030-12-31", "2031-01-01"])
        self.assertEqual((r["contract"], r["balance"]), (300, -5))

    def test_no_period(self):
        with self.assertRaises(ValueError):
            read_calendar(["Medvind\n1/1 tis\n08:12-10:12 Ar 000001"])

    def test_missing_day(self):
        r = table(("Ledig", "", "Ledig"))
        self.assertEqual(len(r["rows"]), 2)
        self.assertEqual(r["ignored"], 1)
