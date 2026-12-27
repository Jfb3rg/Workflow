"""Kontrollera ikonen på en körande WorkFlow-instans utan att ändra uppgifter."""
from pathlib import Path
from struct import unpack
from sys import argv
from urllib.request import urlopen


def check(base):
    static = Path(__file__).resolve().parents[1] / "static"
    for filename, mime in (("icon.svg", "image/svg+xml"), ("workflow.png", "image/png")):
        expected = (static / filename).read_bytes()
        if filename.endswith(".png"):
            assert expected[:8] == b"\x89PNG\r\n\x1a\n"
            assert unpack(">II", expected[16:24]) == (256, 256)
        with urlopen(f"{base}/{filename}", timeout=5) as response:
            assert response.headers.get_content_type() == mime
            assert response.read() == expected
    print("Rätt SVG och 256 × 256 PNG")


if __name__ == "__main__":
    check(argv[1] if len(argv) > 1 else "http://127.0.0.1:8717")
