"""Prepare the project's HBuilderX local plugin from the binary SDK distribution."""

import filecmp
import json
from pathlib import Path
import shutil
import sys
import tempfile
from uuid import uuid4


PLUGIN = "Coolwear-Ble"
LIBRARIES = {
    "android": ("Coolwear-Ble.aar", "coolwear-k6.aar"),
    "ios": ("libCoolwearBle.a",),
}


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
        names = LIBRARIES[platform]
        paths = [Path(platform, name) for name in names]
        if not any((source / path).is_file() for path in paths):
            continue  # A source checkout can have an unbuilt platform.
        for path in paths:
            if not (source / path).is_file():
                raise FileNotFoundError(source / path)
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
        if current == descriptor and all((dest / path).is_file() and
                filecmp.cmp(source / path, dest / path, shallow=False) for path in files):
            return dest
    with tempfile.TemporaryDirectory(dir=sdk, prefix=".plugin-install-") as work:
        staged = Path(work) / PLUGIN
        staged.mkdir()
        for path in files:
            (staged / path.parent).mkdir(exist_ok=True)
            shutil.copyfile(source / path, staged / path)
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
    except (KeyError, OSError, ValueError) as exc:
        sys.exit(f"安装失败：{exc}")
    print(f"HBuilderX 本地插件已准备好：{path}")
