import json
from pathlib import Path
import runpy
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile


ROOT = Path(__file__).resolve().parents[1]
PLUGIN = Path("sdk/native/plugins/Coolwear-Ble")
HOST_PLUGIN = Path("nativeplugins/Coolwear-Ble")
FRAMEWORK = Path("ios/BluetoothLibrary.framework")


def ios_bridge_fixture(*, platform=2, defines_vendor=False):
    # Structural fixture for the packager's Mach-O/arch checks. Never shipped.
    names = b"\0_OBJC_CLASS_$_CWUniBleModule\0_OBJC_CLASS_$_CEProductK6\0"
    commands = struct.pack("<6I", 0x32, 24, platform, 13 << 16, 18 << 16, 0)
    commands += struct.pack("<6I", 2, 24, 80, 2, 112, len(names))
    symbols = struct.pack("<IBBHQ", 1, 0x0f, 1, 0, 0)
    symbols += struct.pack("<IBBHQ", names.index(b"_OBJC_CLASS_$_CEProductK6"),
                           0x0f if defines_vendor else 0x01, int(defines_vendor), 0, 0)
    obj = struct.pack("<8I", 0xfeedfacf, 0x100000c, 0, 1, 2, len(commands), 0, 0) + commands + symbols + names
    header = f"{'fixture.o/':16}{0:12}{0:6}{0:6}{'100644':8}{len(obj):<10}`\n".encode("ascii")
    return b"!<arch>\n" + header + obj + (b"\n" if len(obj) % 2 else b"")


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        # Use the real release inputs but keep archives and installed plugins in the fixture.
        for folder in ("sdk/coolwear", "sdk/docs", "sdk/native/ios", PLUGIN, "pages", "docs", "scripts"):
            shutil.copytree(ROOT / folder, self.root / folder)
        for name in ("sdk/install-plugin.py", "sdk/native_artifacts.py", "sdk/README.md", "README.md", "App.vue",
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
            self.assertIn("sdk/native_artifacts.py", names)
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

    def test_checkout_installs_android_before_ios_bridge_is_built(self):
        plugin = self.root / PLUGIN
        (plugin / "ios/libCoolwearBle.a").unlink(missing_ok=True)
        self.assertTrue((plugin / FRAMEWORK / "BluetoothLibrary").is_file())
        subprocess.run([sys.executable, str(self.root / "sdk/install-plugin.py")], check=True, capture_output=True)
        installed = self.root / HOST_PLUGIN
        self.assertFalse((installed / "ios").exists())
        self.assertEqual(set(json.loads((installed / "package.json").read_bytes())["_dp_nativeplugin"]), {"android"})

    def test_single_platform_update_keeps_other_platform(self):
        source = self.root / PLUGIN
        full = json.loads((source / "package.json").read_bytes())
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
                if incoming == "ios" and not (source / "ios/libCoolwearBle.a").is_file():
                    (source / "ios/libCoolwearBle.a").write_bytes(ios_bridge_fixture())
                subprocess.run(install, check=True, capture_output=True)
                merged = json.loads((dest / "package.json").read_bytes())["_dp_nativeplugin"]
                self.assertEqual(merged[existing], old_platform)
                self.assertEqual(merged[incoming], full["_dp_nativeplugin"][incoming])
                self.assertEqual((dest / existing / old_binary).read_bytes(), b"existing customer binary")
                backups = self.root / "sdk/.plugin-backups"
                before = set(backups.iterdir())
                subprocess.run(install, check=True, capture_output=True)
                self.assertEqual(set(backups.iterdir()), before)

    def test_ios_distribution_includes_and_installs_full_framework(self):
        plugin = self.root / PLUGIN
        bridge = plugin / "ios/libCoolwearBle.a"
        if not bridge.is_file():
            bridge.write_bytes(ios_bridge_fixture())
        with zipfile.ZipFile(self.package("ios", sdk_only=True)) as sdk:
            customer = self.root / "customer"
            sdk.extractall(customer)
            descriptor = json.loads(sdk.read((PLUGIN / "package.json").as_posix()))
            self.assertEqual(set(descriptor["_dp_nativeplugin"]), {"ios"})
            ios = descriptor["_dp_nativeplugin"]["ios"]
            self.assertIn("BluetoothLibrary.framework", ios["frameworks"])
            self.assertIn("BluetoothLibrary.framework", ios["embedFrameworks"])
            executable = sdk.getinfo((PLUGIN / FRAMEWORK / "BluetoothLibrary").as_posix())
            self.assertEqual(executable.create_system, 3)
            self.assertEqual(executable.external_attr >> 16, 0o100755)
            self.assertFalse(any("/android/" in name for name in sdk.namelist()))
            self.assertFalse(any("CWCommands.m" in name for name in sdk.namelist()))
        (customer / "manifest.json").write_text("{}")
        install = [sys.executable, str(customer / "sdk/install-plugin.py")]
        subprocess.run(install, check=True, capture_output=True)
        expected = [p.relative_to(plugin) for p in (plugin / FRAMEWORK).rglob("*") if p.is_file() and p.name != ".DS_Store"]
        self.assertEqual(len(expected), 102)
        for path in expected:
            self.assertEqual((customer / HOST_PLUGIN / path).read_bytes(), (plugin / path).read_bytes())
        self.assertEqual((customer / HOST_PLUGIN / "ios/libCoolwearBle.a").read_bytes(), bridge.read_bytes())
        with zipfile.ZipFile(self.package("all")) as demo:
            self.assertEqual(json.loads(demo.read("manifest.json"))["app-plus"]["nativePlugins"]
                             ["Coolwear-Ble"]["__plugin_info__"]["platforms"], "Android,iOS")
            for path in expected:
                self.assertEqual(demo.read((HOST_PLUGIN / path).as_posix()), demo.read((PLUGIN / path).as_posix()))

    def test_ios_binary_release_rejects_incomplete_or_incompatible_inputs(self):
        plugin = self.root / PLUGIN
        bridge = plugin / "ios/libCoolwearBle.a"
        bridge.unlink(missing_ok=True)
        with self.assertRaisesRegex(FileNotFoundError, "libCoolwearBle"):
            self.package("ios")
        bridge.write_bytes(ios_bridge_fixture(platform=7))
        with self.assertRaisesRegex(ValueError, "iPhoneOS"):
            self.package("ios")
        bridge.write_bytes(ios_bridge_fixture(defines_vendor=True))
        with self.assertRaisesRegex(ValueError, "CEProductK6"):
            self.package("ios")
        bridge.write_bytes(ios_bridge_fixture())
        config = plugin / "package.json"
        previous = config.read_bytes()
        incomplete = json.loads(previous)
        incomplete["_dp_nativeplugin"]["ios"].pop("embedFrameworks")
        config.write_text(json.dumps(incomplete), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "embedFrameworks"):
            self.package("ios")
        config.write_bytes(previous)
        (plugin / FRAMEWORK / "Headers/CEProductK6.h").unlink()
        with self.assertRaisesRegex(ValueError, "BluetoothLibrary.framework"):
            self.package("ios")
        self.assertFalse((self.root / "dist").exists())

    def test_mac_build_kit_repackages_without_external_repository(self):
        kit = self.package("ios", build_kit=True)
        self.assertTrue(kit.name.endswith("-ios-build-kit.zip"))
        with zipfile.ZipFile(kit) as archive:
            self.assertIsNone(archive.testzip())
            names = archive.namelist()
            self.assertIn("sdk/native/ios/build.sh", names)
            self.assertIn("sdk/native/ios/CWUniBleModule.m", names)
            self.assertNotIn((PLUGIN / "ios/libCoolwearBle.a").as_posix(), names)
            self.assertFalse(any(n.startswith("nativeplugins/") or "/android/" in n for n in names))
            source = self.root / "build-kit"
            archive.extractall(source)
        # Prefer the real compiled bridge whenever the release checkout has one.
        bridge = self.root / PLUGIN / "ios/libCoolwearBle.a"
        compiled = bridge.read_bytes() if bridge.is_file() else ios_bridge_fixture()
        (source / PLUGIN / "ios/libCoolwearBle.a").write_bytes(compiled)
        for flags in ([], ["--sdk-only"]):
            subprocess.run([sys.executable, str(source / "scripts/package-plugin.py"), "--platform", "ios", *flags],
                           check=True, capture_output=True)
        self.assertEqual(len(list((source / "dist").glob("*.zip"))), 2)


if __name__ == "__main__":
    unittest.main()
