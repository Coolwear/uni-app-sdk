"""Prepare the project's HBuilderX local plugin from the binary SDK distribution."""

import filecmp
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile
from uuid import uuid4
from native_artifacts import (ANDROID_BRIDGE, ANDROID_VENDOR, FRAMEWORK_EXECUTABLE, IOS_BRIDGE,
                              platform_files, verify_ios_config)


PLUGIN = "Coolwear-Ble"


def install(sdk):
    project = sdk.parent
    if not (project / "manifest.json").is_file():
        raise ValueError("请把 sdk 文件夹放在 HBuilderX 项目 manifest.json 同级目录")
    source = sdk / "native" / "plugins" / PLUGIN
    descriptor = json.loads((source / "package.json").read_text(encoding="utf-8"))
    if descriptor["id"] != PLUGIN:
        raise ValueError(f"SDK 插件标识不匹配：{descriptor['id']}")
    platforms = descriptor["_dp_nativeplugin"]
    installed = {}
    files = []
    for platform, config in platforms.items():
        # A multi-platform checkout can contain the iOS vendor framework before
        # the separate uni-app bridge has been compiled on a Mac.
        if len(platforms) > 1:
            if platform == "ios" and not (source / "ios" / IOS_BRIDGE).exists():
                continue
            if platform == "android" and not any((source / "android" / name).exists()
                                                  for name in (ANDROID_BRIDGE, ANDROID_VENDOR)):
                continue
        paths = platform_files(source, platform)
        if platform == "ios":
            verify_ios_config(config)
        installed[platform] = config
        files.extend(paths)
    if not installed:
        raise ValueError("SDK 内没有已构建的 Android 或 iOS 原生插件")
    descriptor["_dp_nativeplugin"] = installed

    dest = project / "nativeplugins" / PLUGIN
    if dest.resolve() != dest:
        raise ValueError(f"目标是链接，请检查 {dest}")
    dest.parent.mkdir(exist_ok=True)
    if dest.exists():
        current = json.loads((dest / "package.json").read_text(encoding="utf-8"))
        if current.get("id") != PLUGIN:
            raise ValueError(f"已有其他插件占用 {dest}")
        # An Android-only update must keep the host's iOS registration, and vice versa.
        descriptor["_dp_nativeplugin"] = {**current["_dp_nativeplugin"], **installed}
        current_files = {path.relative_to(dest) for name in installed for path in (dest / name).rglob("*")
                         if path.is_file() and path.name != ".DS_Store"}
        if current == descriptor and current_files == set(files) and all(
                filecmp.cmp(source / path, dest / path, shallow=False) for path in files):
            if "ios" in installed and os.name != "nt":
                (dest / FRAMEWORK_EXECUTABLE).chmod(0o755)
            return dest
    with tempfile.TemporaryDirectory(dir=sdk, prefix=".plugin-install-") as work:
        staged = Path(work) / PLUGIN
        staged.mkdir()
        for path in files:
            (staged / path.parent).mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / path, staged / path)
        if "ios" in installed and os.name != "nt":
            (staged / FRAMEWORK_EXECUTABLE).chmod(0o755)
        (staged / "package.json").write_text(
            json.dumps(descriptor, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        backup = None
        if dest.exists():
            # Keep the other platform's files and host-specific plugin configuration active.
            for entry in dest.iterdir():
                if entry.name in installed or entry.name == "package.json":
                    continue
                if entry.resolve() != entry:
                    raise ValueError(f"已有插件内含链接，请检查 {entry}")
                if entry.is_dir():
                    shutil.copytree(entry, staged / entry.name, symlinks=True)
                else:
                    shutil.copy2(entry, staged / entry.name)
            # Keep local edits and binaries from the previous installation outside HBuilderX's plugin list.
            backups = sdk / ".plugin-backups"
            if backups.resolve() != backups:
                raise ValueError(f"备份目录是链接，请检查 {backups}")
            backups.mkdir(exist_ok=True)
            backup = backups / (PLUGIN + "-" + uuid4().hex)
            dest.rename(backup)
        try:
            staged.rename(dest)
        except OSError:
            if backup and not dest.exists():
                backup.rename(dest)
            raise
        if backup:
            print(f"原插件已备份到 {backup}")
    return dest


if __name__ == "__main__":
    try:
        path = install(Path(__file__).resolve().parent)
    except (KeyError, OSError, ValueError, zipfile.BadZipFile) as exc:
        sys.exit(f"安装失败：{exc}")
    print(f"HBuilderX 本地插件已准备好：{path}")
