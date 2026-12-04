"""Package one distributable sdk/ folder or a ready-to-open HBuilderX example."""

import argparse
import hashlib
import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PLUGIN = Path("sdk/native/plugins/Coolwear-Ble")
HOST_PLUGIN = Path("nativeplugins/Coolwear-Ble")
sys.path.insert(0, str(ROOT / "sdk"))
from native_artifacts import FRAMEWORK_EXECUTABLE, framework_files, platform_files, verify_ios_config

IOS_BUILD_INPUTS = ("build.sh", "README.md", "CWCommands.h", "CWCommands.m", "CWEvents.h",
                    "CWEvents.m", "CWUniBleModule.m")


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


def package(platform, sdk_only=False, *, build_kit=False):
    platforms = ("android", "ios") if platform == "all" else (platform,)
    if build_kit and (platform != "ios" or sdk_only):
        raise ValueError("Mac 构建材料仅适用于 iOS，请使用 --ios-build-kit")
    plugin = ROOT / PLUGIN
    if build_kit:
        binaries = [PLUGIN / path for path in framework_files(plugin)]
    else:
        binaries = [PLUGIN / path for name in platforms for path in platform_files(plugin, name)]
    files = [Path(name) for name in ("sdk/README.md", "sdk/docs/commands.md", "sdk/install-plugin.py",
                                     "sdk/native_artifacts.py")]
    files.extend(Path("sdk/docs", name) for name in ("api-reference.md", "app-integration.md"))
    files.extend(path.relative_to(ROOT) for path in sorted((ROOT / "sdk/coolwear").rglob("*"))
                 if path.is_file() and path.suffix in (".js", ".ts"))
    for required in ("sdk/coolwear/index.js", "sdk/coolwear/index.d.ts"):
        if Path(required) not in files:
            raise FileNotFoundError(required)
    descriptor = json.loads((ROOT / PLUGIN / "package.json").read_text(encoding="utf-8"))
    descriptor["_dp_nativeplugin"] = {name: descriptor["_dp_nativeplugin"][name] for name in platforms}
    if "ios" in platforms:
        verify_ios_config(descriptor["_dp_nativeplugin"]["ios"])
    plugin_dirs = [PLUGIN]
    if build_kit:
        files.extend(Path("sdk/native/ios", name) for name in IOS_BUILD_INPUTS)
        files.append(Path("scripts/package-plugin.py"))
    elif not sdk_only:
        plugin_dirs.append(HOST_PLUGIN)
    if not sdk_only:
        files.extend(project_files())
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        info = manifest["app-plus"]["nativePlugins"][descriptor["id"]]["__plugin_info__"]
        info["platforms"] = ",".join({"android": "Android", "ios": "iOS"}[name] for name in platforms)
    suffix = "-build-kit" if build_kit else ("-sdk" if sdk_only else "")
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
                    relative = path.relative_to(PLUGIN)
                    entry = (plugin_dir / relative).as_posix()
                    if relative == FRAMEWORK_EXECUTABLE:
                        # Windows does not preserve the executable bit of a framework.
                        info = zipfile.ZipInfo.from_file(ROOT / path, entry)
                        info.create_system = 3
                        info.external_attr = 0o100755 << 16
                        archive.writestr(info, (ROOT / path).read_bytes(), compress_type=archive.compression)
                    else:
                        archive.write(ROOT / path, entry)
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
    parser.add_argument("--platform", choices=("all", "android", "ios"),
                        help="打包平台，默认 Android")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--ios-build-kit", action="store_true", help="打包 macOS 构建材料，含桥源码和厂商框架")
    mode.add_argument("--sdk-only", action="store_true", help="仅打包客户需要复制的 sdk/ 文件夹")
    options = parser.parse_args()
    try:
        target = options.platform or ("ios" if options.ios_build_kit else "android")
        result = package(target, options.sdk_only, build_kit=options.ios_build_kit)
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
        sys.exit(f"打包失败：{error}")
    print(f"{result}\nSHA-256 {hashlib.sha256(result.read_bytes()).hexdigest()}")
