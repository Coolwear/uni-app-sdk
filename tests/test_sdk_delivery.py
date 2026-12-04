import json
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile


ROOT = Path(__file__).resolve().parents[1]
PLUGIN = Path("sdk/native/plugins/Coolwear-Ble")
HOST_PLUGIN = Path("nativeplugins/Coolwear-Ble")


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        # Use the real release inputs but keep archives and installed plugins in the fixture.
        for folder in ("sdk/coolwear", "sdk/docs", PLUGIN, "pages", "docs"):
            shutil.copytree(ROOT / folder, self.root / folder)
        for name in ("sdk/install-plugin.py", "sdk/README.md", "README.md", "App.vue",
                     "main.js", "manifest.json", "pages.json"):
            shutil.copyfile(ROOT / name, self.root / name)
        self.package = runpy.run_path(str(ROOT / "scripts/package-plugin.py"))["package"]
        self.package.__globals__["ROOT"] = self.root

    def test_platform_archives(self):
        with zipfile.ZipFile(self.package("android", sdk_only=True)) as sdk:
            names = set(sdk.namelist())
            self.assertTrue(all(name.startswith("sdk/") for name in names))
            self.assertIn("sdk/coolwear/index.js", names)
            self.assertIn("sdk/docs/commands.md", names)
            self.assertIn("sdk/install-plugin.py", names)
            for guide in ("api-reference.md", "app-integration.md"):
                self.assertEqual(sdk.read("sdk/docs/" + guide), (self.root / "sdk/docs" / guide).read_bytes())
            self.assertEqual({p for p in names if p.startswith("sdk/native/")}, {
                (PLUGIN / name).as_posix() for name in (
                    "package.json", "android/Coolwear-Ble.aar", "android/coolwear-k6.aar")})
            plugin = json.loads(sdk.read((PLUGIN / "package.json").as_posix()))
            self.assertEqual(set(plugin["_dp_nativeplugin"]), {"android"})
            with zipfile.ZipFile(self.package("android")) as demo:
                self.assertEqual(demo.read("sdk/coolwear/index.js"), sdk.read("sdk/coolwear/index.js"))
                for guide in ("api-reference.md", "app-integration.md"):
                    self.assertEqual(demo.read("sdk/docs/" + guide), sdk.read("sdk/docs/" + guide))
                    self.assertEqual(demo.read("docs/" + guide), (self.root / "docs" / guide).read_bytes())
                self.assertEqual(json.loads(demo.read("manifest.json"))["app-plus"]["nativePlugins"]
                                 ["Coolwear-Ble"]["__plugin_info__"]["platforms"], "Android")
                for name in names:
                    if name.startswith(PLUGIN.as_posix() + "/"):
                        host = HOST_PLUGIN / Path(name).relative_to(PLUGIN)
                        self.assertEqual(demo.read(host.as_posix()), sdk.read(name))

    def test_customer_install_and_upgrade(self):
        customer = self.root / "customer"
        with zipfile.ZipFile(self.package("android", sdk_only=True)) as sdk:
            sdk.extractall(customer)
        (customer / "manifest.json").write_text("{}", encoding="utf-8")
        elsewhere = customer / "nativeplugins/Other/example.txt"
        elsewhere.parent.mkdir(parents=True)
        elsewhere.write_bytes(b"other plugin")
        install = [sys.executable, str(customer / "sdk/install-plugin.py")]
        dest = customer / HOST_PLUGIN
        backups = customer / "sdk/.plugin-backups"
        for _ in range(2):
            subprocess.run(install, check=True, capture_output=True)
        self.assertFalse(backups.exists())
        bridge = Path("android/Coolwear-Ble.aar")
        self.assertEqual((dest / bridge).read_bytes(), (customer / PLUGIN / bridge).read_bytes())
        (dest / bridge).write_bytes(b"previous build")
        subprocess.run(install, check=True, capture_output=True)
        old, = backups.iterdir()
        self.assertEqual((old / bridge).read_bytes(), b"previous build")
        self.assertEqual((dest / bridge).read_bytes(), (customer / PLUGIN / bridge).read_bytes())
        (dest / "package.json").write_text('{"id":"other"}', encoding="utf-8")
        self.assertNotEqual(subprocess.run(install, capture_output=True).returncode, 0)
        self.assertEqual(json.loads((dest / "package.json").read_bytes())["id"], "other")
        self.assertEqual(elsewhere.read_bytes(), b"other plugin")

    def test_single_platform_update_keeps_other_platform(self):
        source = self.root / PLUGIN
        full = json.loads((source / "package.json").read_bytes())
        # The released Android descriptor need not include iOS. Simulate a customer's
        # second platform to exercise upgrade handling independently of the release.
        full["_dp_nativeplugin"].setdefault("ios", {
            "integrateType": "library",
            "plugins": [{"type": "module", "name": "Coolwear-Ble", "class": "CWUniBleModule"}],
        })
        install = [sys.executable, str(self.root / "sdk/install-plugin.py")]
        dest = self.root / HOST_PLUGIN
        for incoming, existing in (("android", "ios"), ("ios", "android")):
            with self.subTest(incoming=incoming):
                if dest.exists():
                    shutil.rmtree(dest)
                dest.mkdir(parents=True)
                current = dict(full)
                old_platform = dict(full["_dp_nativeplugin"][existing], customerSetting=True)
                current["_dp_nativeplugin"] = {existing: old_platform}
                (dest / "package.json").write_text(json.dumps(current), encoding="utf-8")
                (dest / existing).mkdir()
                old_binary = "libCoolwearBle.a" if existing == "ios" else "Coolwear-Ble.aar"
                (dest / existing / old_binary).write_bytes(b"existing customer binary")
                selected = dict(full)
                selected["_dp_nativeplugin"] = {incoming: full["_dp_nativeplugin"][incoming]}
                (source / "package.json").write_text(json.dumps(selected), encoding="utf-8")
                if incoming == "ios":
                    # Installation only copies the incoming artifact; this is an installer fixture.
                    (source / "ios").mkdir(exist_ok=True)
                    (source / "ios/libCoolwearBle.a").write_bytes(b"incoming iOS binary")
                subprocess.run(install, check=True, capture_output=True)
                merged = json.loads((dest / "package.json").read_bytes())["_dp_nativeplugin"]
                self.assertEqual(merged[existing], old_platform)
                self.assertEqual(merged[incoming], full["_dp_nativeplugin"][incoming])
                self.assertEqual((dest / existing / old_binary).read_bytes(), b"existing customer binary")
                backups = self.root / "sdk/.plugin-backups"
                before = set(backups.iterdir())
                subprocess.run(install, check=True, capture_output=True)
                self.assertEqual(set(backups.iterdir()), before)


if __name__ == "__main__":
    unittest.main()
