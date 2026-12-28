"""Installationsprov i en tom katalog utan åtkomst till Unraid eller Docker."""
import hashlib
from pathlib import Path
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]


class InstallationTests(unittest.TestCase):
    def test_links(self):
        for file, target in [("README.md", "install-unraid.sh"),
                             ("install-unraid.sh", "unraid/workflow.xml")]:
            body = (ROOT / file).read_text()
            self.assertIn(hashlib.sha256((ROOT / target).read_bytes()).hexdigest(), body)
            self.assertIn("https://raw.githubusercontent.com/Jfb3rg/Workflow/", body)

    def test_install(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "boot/config/plugins").mkdir(parents=True)
            (root / "mnt/user/appdata").mkdir(parents=True)
            (root / "unraid-version").touch()
            template = root / "boot/config/plugins/dockerMan/templates-user/my-workflow.xml"
            data = root / "mnt/user/appdata/workflow"
            script = (ROOT / "install-unraid.sh").read_text()
            script = (script.replace("/etc/unraid-version", str(root / "unraid-version"))
                      .replace("/boot", str(root / "boot"))
                      .replace("/mnt", str(root / "mnt"))
                      .replace("(( EUID == 0 ))", "true"))
            mocks = """
mountpoint() { return 0; }
docker() { return 0; }
ss() { [[ -z "${BUSY-}" ]] || echo used; }
curl() { cp unraid/workflow.xml "${!#}"; }
chown() { :; }
stat() {
    if [[ "$2" == "%u:%a" ]]; then
        if [[ "$3" == "." ]]; then echo 0:700; else echo 1000:700; fi
    else command stat "$@"; fi
}
"""
            def run(port, busy=""):
                return subprocess.run(["bash", "-c", mocks + script, "test", str(port)],
                                      cwd=ROOT, env={"BUSY": busy}, capture_output=True, text=True)
            self.assertNotEqual(run(8717, "yes").returncode, 0)
            self.assertFalse(data.exists())
            self.assertFalse(template.exists())
            result = run(9876)
            self.assertEqual(result.returncode, 0, result.stderr)
            xml = ET.parse(template)
            self.assertEqual(xml.findtext("Repository"), "ghcr.io/jfb3rg/workflow:latest")
            self.assertEqual(xml.findtext("WebUI"), "http://[IP]:[PORT:8717]/")
            port = xml.find("Config[@Type='Port']")
            self.assertEqual((port.get("Target"), port.get("Default"), port.text),
                             ("8717", "9876", "9876"))
            self.assertEqual(xml.findtext("Config[@Type='Path']"), "/mnt/user/appdata/workflow")
            backup=xml.find("Config[@Target='/backup']")
            self.assertEqual((backup.get("Mode"),backup.get("Required"),backup.get("Default")),("rw","false",""))
            existing = data / "test"
            existing.write_text("test")
            self.assertNotEqual(run(8717).returncode, 0)
            self.assertEqual(template.read_bytes(), (ROOT / "unraid/workflow.xml").read_bytes()
                             .replace(b'Default="8717"', b'Default="9876"')
                             .replace(b'>8717<', b'>9876<'))
            template.unlink()
            self.assertNotEqual(run(8717).returncode, 0)
            self.assertEqual(existing.read_text(), "test")
