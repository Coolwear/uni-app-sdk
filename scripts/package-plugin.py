"""Package one distributable sdk/ folder or a ready-to-open HBuilderX example."""

import argparse
import hashlib
import io
import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PLUGIN = Path("sdk/native/plugins/Coolwear-Ble")
HOST_PLUGIN = Path("nativeplugins/Coolwear-Ble")
ANDROID_MODULE = "com.coolwear.uni.CoolwearBleModule"
ANDROID_VENDOR = "ce.com.cenewbluesdk.proxy.CEBluetoothProxyBase"
NATIVE_FILES = {
    "android": ("Coolwear-Ble.aar", "coolwear-k6.aar"),
    "ios": ("libCoolwearBle.a",),
}


def verify_aar(path, required_class):
    with zipfile.ZipFile(path) as aar:
        aar.getinfo("AndroidManifest.xml")
        with zipfile.ZipFile(io.BytesIO(aar.read("classes.jar"))) as jar:
            bytecode = jar.read(required_class.replace(".", "/") + ".class")
            if not bytecode.startswith(bytes.fromhex("cafebabe")):
                raise ValueError(f"{path.name} 中的 {required_class} 不是有效的 Java 类")


def verify_ios_library(path):
    # Apple libtool writes a BSD ar archive with extended member names (#1/length).
    required = {b"_OBJC_CLASS_$_CWUniBleModule", b"_OBJC_CLASS_$_CEProductK6"}
    with path.open("rb") as library:
        if library.read(8) != b"!<arch>\n":
            raise ValueError("iOS 静态库不是 ar 归档")
        while header := library.read(60):
            if len(header) != 60 or header[58:] != b"`\n":
                raise ValueError("iOS 静态库归档头损坏")
            size = int(header[48:58].strip())
            if size < 0 or size > path.stat().st_size - library.tell():
                raise ValueError("iOS 静态库归档内容不完整")
            data = library.read(size)
            if size % 2 and len(library.read(1)) != 1:
                raise ValueError("iOS 静态库归档结尾不完整")
            if header.startswith(b"#1/"):
                data = data[int(header[3:16].strip()):]
            # Mach-O magic and CPU_TYPE_ARM64 in a little-endian 64-bit file.
            if data.startswith(bytes.fromhex("cffaedfe0c000001")):
                required -= {symbol for symbol in required if symbol in data}
    if required:
        raise ValueError("iOS 静态库缺少 arm64 的 CWUniBleModule 或 CEProductK6")


def native_files(platform):
    paths = [PLUGIN / platform / name for name in NATIVE_FILES[platform]]
    for path in paths:
        if not (ROOT / path).is_file():
            raise FileNotFoundError(f"缺少 {path.as_posix()}，请先放入同版本的 {platform} 原生插件")
    if platform == "android":
        for path, class_name in zip(paths, (ANDROID_MODULE, ANDROID_VENDOR)):
            verify_aar(ROOT / path, class_name)
    else:
        verify_ios_library(ROOT / paths[0])
    return paths


def project_files():
    paths = [Path(name) for name in ("README.md", "App.vue", "main.js", "pages.json")]
    routes = json.loads((ROOT / "pages.json").read_text(encoding="utf-8"))
    required = [page["path"] + ".vue" for page in routes["pages"]]
    for name in required:
        if not (ROOT / name).is_file():
            raise FileNotFoundError(name)
    for folder in ("pages", "docs"):
        paths.extend(path.relative_to(ROOT) for path in sorted((ROOT / folder).rglob("*")) if path.is_file())
    return paths


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def package(platform, sdk_only=False):
    platforms = tuple(NATIVE_FILES) if platform == "all" else (platform,)
    binaries = [path for name in platforms for path in native_files(name)]
    files = [Path(name) for name in ("sdk/README.md", "sdk/docs/commands.md", "sdk/install-plugin.py")]
    files.extend(Path("sdk/docs", name) for name in ("api-reference.md", "app-integration.md"))
    files.extend(path.relative_to(ROOT) for path in sorted((ROOT / "sdk/coolwear").rglob("*"))
                 if path.is_file() and path.suffix in (".js", ".ts"))
    for required in ("sdk/coolwear/index.js", "sdk/coolwear/index.d.ts"):
        if Path(required) not in files:
            raise FileNotFoundError(required)
    descriptor = json.loads((ROOT / PLUGIN / "package.json").read_text(encoding="utf-8"))
    descriptor["_dp_nativeplugin"] = {name: descriptor["_dp_nativeplugin"][name] for name in platforms}
    plugin_dirs = [PLUGIN]
    if not sdk_only:
        plugin_dirs.append(HOST_PLUGIN)
        files.extend(project_files())
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        info = manifest["app-plus"]["nativePlugins"][descriptor["id"]]["__plugin_info__"]
        info["platforms"] = ",".join({"android": "Android", "ios": "iOS"}[name] for name in platforms)
    suffix = "-sdk" if sdk_only else ""
    output = ROOT / "dist" / f"Coolwear-Ble-{descriptor['version']}-{platform}{suffix}.zip"
    output.parent.mkdir(exist_ok=True)
    # Publish only after the ZIP has been closed and all entries pass their CRC checks.
    with tempfile.NamedTemporaryFile(prefix=".coolwear-", dir=output.parent, delete=False) as file:
        candidate = Path(file.name)
    try:
        with zipfile.ZipFile(candidate, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for plugin_dir in plugin_dirs:
                archive.writestr((plugin_dir / "package.json").as_posix(), json_bytes(descriptor))
                for path in binaries:
                    archive.write(ROOT / path, (plugin_dir / path.relative_to(PLUGIN)).as_posix())
            if not sdk_only:
                archive.writestr("manifest.json", json_bytes(manifest))
            for path in files:
                archive.write(ROOT / path, path.as_posix())
        with zipfile.ZipFile(candidate) as archive:
            invalid = archive.testzip()
            if invalid:
                raise ValueError(f"ZIP 校验失败，文件 {invalid}")
        os.replace(candidate, output)
    finally:
        candidate.unlink(missing_ok=True)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成指定平台可单独打开的 HBuilderX 示例和 SDK")
    parser.add_argument("--platform", choices=("all", "android", "ios"), default="android",
                        help="打包平台，默认 Android")
    parser.add_argument("--sdk-only", action="store_true", help="仅打包客户需要复制的 sdk/ 文件夹")
    options = parser.parse_args()
    try:
        result = package(options.platform, options.sdk_only)
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
        sys.exit(f"打包失败：{error}")
    print(f"{result}\nSHA-256 {hashlib.sha256(result.read_bytes()).hexdigest()}")
