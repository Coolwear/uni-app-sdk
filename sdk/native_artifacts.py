"""Validate the native inputs shared by the customer installer and release packager."""

import hashlib
import io
from pathlib import Path
import struct
import zipfile


ANDROID_BRIDGE = "Coolwear-Ble.aar"
ANDROID_VENDOR = "coolwear-k6.aar"
IOS_BRIDGE = "libCoolwearBle.a"
FRAMEWORK = Path("ios/BluetoothLibrary.framework")
FRAMEWORK_EXECUTABLE = FRAMEWORK / "BluetoothLibrary"
MODULE_CLASS = b"_OBJC_CLASS_$_CWUniBleModule"
VENDOR_CLASS = b"_OBJC_CLASS_$_CEProductK6"
# Official Android AAR and the contents of iOS sdk/sdk.zip, excluding Finder metadata.
ANDROID_SHA256 = "242d4f677860c304ddd5461abfab5e3e16442942464e9fbd3f7caae70866d998"
FRAMEWORK_SHA256 = "2bf6b9e0c8cbdc1ab126e7b0998c834e9b8bdcdc66492d0e7efa5fa867fe729d"


def framework_files(plugin):
    root = plugin / FRAMEWORK
    if not root.is_dir():
        raise FileNotFoundError(f"缺少官方 iOS 动态框架 {root}")
    files = sorted((path for path in root.rglob("*") if path.is_file() and path.name != ".DS_Store"),
                   key=lambda path: path.relative_to(root).as_posix())
    digest = hashlib.sha256()
    for path in files:
        name = path.relative_to(root).as_posix()
        checksum = hashlib.sha256(path.read_bytes()).hexdigest()
        digest.update(f"{checksum}  {name}\n".encode("utf-8"))
    # The pinned tree includes the device Mach-O exporting CEProductK6, headers,
    # Info.plist, module map and the vendor's original code-signing resources.
    if digest.hexdigest() != FRAMEWORK_SHA256:
        raise ValueError("BluetoothLibrary.framework 文件缺失或内容不匹配，请使用本版官方完整框架")
    return [path.relative_to(plugin) for path in files]


def bridge_symbols(obj):
    # The build script emits thin arm64 MH_OBJECT files targeting an iOS 13 device.
    if len(obj) < 32 or struct.unpack_from("<III", obj) != (0xfeedfacf, 0x100000c, 0):
        raise ValueError("iOS 桥接库含非 arm64 Mach-O 成员")
    kind, count, size = struct.unpack_from("<III", obj, 12)
    if kind != 1 or size > len(obj) - 32:
        raise ValueError("iOS 桥接库成员不是有效的目标文件")
    offset = 32
    device = False
    table = None
    for _ in range(count):
        if offset + 8 > 32 + size:
            raise ValueError("iOS 桥接库 Mach-O 指令头不完整")
        command, length = struct.unpack_from("<II", obj, offset)
        if length < 8 or offset + length > 32 + size:
            raise ValueError("iOS 桥接库 Mach-O 指令长度无效")
        if command == 0x32 and length >= 24:  # LC_BUILD_VERSION
            platform, minimum = struct.unpack_from("<II", obj, offset + 8)
            device = platform == 2 and minimum <= 0x0d0000
        elif command == 0x25 and length >= 16:  # LC_VERSION_MIN_IPHONEOS
            device = struct.unpack_from("<I", obj, offset + 8)[0] <= 0x0d0000
        elif command == 2 and length >= 24:  # LC_SYMTAB
            table = struct.unpack_from("<IIII", obj, offset + 8)
        offset += length
    if not device:
        raise ValueError("iOS 桥接库必须面向 iPhoneOS 真机且支持 iOS 13.0")
    if table is None:
        return set()
    symoff, nsyms, stroff, strsize = table
    if symoff + nsyms * 16 > len(obj) or stroff + strsize > len(obj):
        raise ValueError("iOS 桥接库符号表不完整")
    strings = obj[stroff:stroff + strsize]
    relevant = set()
    for index in range(nsyms):
        name_offset, kind, section, _, value = struct.unpack_from("<IBBHQ", obj, symoff + index * 16)
        if kind not in (0x0f, 0x01):
            continue
        for symbol in (MODULE_CLASS, VENDOR_CLASS):
            if strings.startswith(symbol + b"\0", name_offset):
                if kind == 0x0f and section:
                    relevant.add((symbol, "defined"))
                elif kind == 0x01 and not value:
                    relevant.add((symbol, "external"))
    return relevant


def verify_ios_bridge(path):
    data = path.read_bytes()
    if not data.startswith(b"!<arch>\n"):
        raise ValueError("iOS 桥接库不是静态 ar 归档")
    offset = 8
    symbols = set()
    while offset < len(data):
        header = data[offset:offset + 60]
        if len(header) != 60 or header[58:] != b"`\n":
            raise ValueError("iOS 桥接库归档头损坏")
        size = int(header[48:58].strip())
        start = offset + 60
        offset = start + size + size % 2
        if size < 0 or offset > len(data):
            raise ValueError("iOS 桥接库归档内容不完整")
        name = header[:16].rstrip()
        obj = data[start:start + size]
        if name.startswith(b"#1/"):  # BSD extended filename
            length = int(name[3:])
            name, obj = obj[:length].rstrip(b"\0"), obj[length:]
        if name.startswith(b"__.SYMDEF") or name in (b"/", b"//", b"/SYM64/"):
            continue
        symbols.update(bridge_symbols(obj))
    if ((MODULE_CLASS, "defined") not in symbols or (VENDOR_CLASS, "external") not in symbols
            or (VENDOR_CLASS, "defined") in symbols):
        raise ValueError("iOS 静态桥需定义 CWUniBleModule，并从动态框架引用 CEProductK6")


def verify_ios_config(config):
    name = FRAMEWORK.name
    if name not in config.get("frameworks", []) or name not in config.get("embedFrameworks", []):
        raise ValueError(f"iOS 描述必须在 frameworks 和 embedFrameworks 同时声明 {name}")
    module = {"type": "module", "name": "Coolwear-Ble", "class": "CWUniBleModule"}
    if config.get("integrateType") != "library" or module not in config.get("plugins", []):
        raise ValueError("iOS 描述缺少静态库桥接模块 CWUniBleModule")


def platform_files(plugin, platform):
    if platform == "ios":
        bridge = Path("ios", IOS_BRIDGE)
        if not (plugin / bridge).is_file():
            raise FileNotFoundError(f"缺少 {bridge.as_posix()}，请先在 Mac 运行 sdk/native/ios/build.sh 构建 uni-app 桥")
        verify_ios_bridge(plugin / bridge)
        return [bridge, *framework_files(plugin)]
    if platform != "android":
        raise ValueError(f"未知原生插件平台 {platform}")
    paths = [Path("android", ANDROID_BRIDGE), Path("android", ANDROID_VENDOR)]
    if hashlib.sha256((plugin / paths[1]).read_bytes()).hexdigest() != ANDROID_SHA256:
        raise ValueError(f"{ANDROID_VENDOR} 与本版官方 Android SDK 校验值不匹配")
    with zipfile.ZipFile(plugin / paths[0]) as aar:
        aar.getinfo("AndroidManifest.xml")
        with zipfile.ZipFile(io.BytesIO(aar.read("classes.jar"))) as jar:
            bytecode = jar.read("com/coolwear/uni/CoolwearBleModule.class")
            if not bytecode.startswith(bytes.fromhex("cafebabe")):
                raise ValueError("Coolwear-Ble.aar 缺少有效的 uni-app 桥接类")
    return paths
