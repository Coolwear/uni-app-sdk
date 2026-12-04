"""Build the Android uni-app bridge against the distributed Coolwear Android SDK."""

import argparse
import hashlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile


HERE = Path(__file__).resolve().parent
DESTINATION = HERE.parent / "plugins/Coolwear-Ble/android"
VENDOR_NAME = "coolwear-k6.aar"
VENDOR_MEMBER = "androidSDK-main/app/libs/coolwear_bluesdk-release.aar"
VENDOR_SHA256 = "242d4f677860c304ddd5461abfab5e3e16442942464e9fbd3f7caae70866d998"


def archive(entries):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as out:
        for name, data in sorted(entries.items()):
            entry = zipfile.ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            out.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
    return buffer.getvalue()


def build(options):
    if options.vendor_zip:
        with zipfile.ZipFile(options.vendor_zip) as supplied:
            vendor = supplied.read(VENDOR_MEMBER)
    else:
        vendor = (DESTINATION / VENDOR_NAME).read_bytes()
    if hashlib.sha256(vendor).hexdigest() != VENDOR_SHA256:
        raise ValueError("The vendor AAR differs from the 1.4.3 release used by this bridge")
    sdk = options.sdk / "platforms/android-36/android.jar"
    source = HERE / "bridge/src/main"
    # Stage files on the destination filesystem and publish after compilation succeeds.
    DESTINATION.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="coolwear-android-", dir=DESTINATION.parent) as work:
        work = Path(work)
        vendor_classes = work / "vendor.jar"
        with zipfile.ZipFile(io.BytesIO(vendor)) as aar:
            vendor_classes.write_bytes(aar.read("classes.jar"))
        runtime = options.uni
        if runtime.suffix.lower() == ".aar":
            with zipfile.ZipFile(runtime) as aar:
                runtime = work / "uni.jar"
                runtime.write_bytes(aar.read("classes.jar"))
        sources = sorted((source / "java").rglob("*.java"))
        classpath = os.pathsep.join(str(path.resolve()) for path in (sdk, vendor_classes, runtime, options.fastjson))
        compiled = work / "classes"
        compiled.mkdir()
        subprocess.run([options.javac, "--release", "8", "-encoding", "UTF-8", "-proc:none", "-g:source,lines",
                        "-classpath", classpath, "-d", str(compiled), *map(str, sources)], check=True)
        jar = archive({path.relative_to(compiled).as_posix(): path.read_bytes()
                       for path in compiled.rglob("*.class")})
        if options.check:
            test_source = HERE.parents[2] / "tests/android/VendorBridgeTest.java"
            checks = work / "checks"
            checks.mkdir()
            bridge_jar = work / "bridge.jar"
            bridge_jar.write_bytes(jar)
            test_classpath = str(bridge_jar) + os.pathsep + classpath
            subprocess.run([options.javac, "--release", "8", "-encoding", "UTF-8", "-classpath", test_classpath,
                            "-d", str(checks), str(test_source)], check=True)
            java = str(Path(options.javac).with_name("java"))
            subprocess.run([java, "-classpath", str(checks) + os.pathsep + test_classpath,
                            "com.coolwear.uni.VendorBridgeTest"], check=True)
        bridge = archive({"AndroidManifest.xml": (source / "AndroidManifest.xml").read_bytes().replace(b"\r\n", b"\n"),
                          "classes.jar": jar, "R.txt": b"",
                          "proguard.txt": (HERE / "bridge/consumer-rules.pro").read_bytes().replace(b"\r\n", b"\n")})
        outputs = {VENDOR_NAME: vendor, "Coolwear-Ble.aar": bridge}
        if not all((DESTINATION / name).is_file() and (DESTINATION / name).read_bytes() == data
                   for name, data in outputs.items()):
            staged = work / "android"
            saved = work / "previous"
            shutil.copytree(DESTINATION, staged)
            for name, data in outputs.items():
                (staged / name).write_bytes(data)
            DESTINATION.rename(saved)
            try:
                staged.rename(DESTINATION)
            except OSError:
                saved.rename(DESTINATION)
                raise
        for name, data in outputs.items():
            print(hashlib.sha256(data).hexdigest(), name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, default=os.environ.get("ANDROID_HOME"), help="Android SDK directory")
    parser.add_argument("--uni", type=Path, required=True, help="DCloud uniapp-v8-release.aar or its classes.jar")
    parser.add_argument("--fastjson", type=Path, required=True, help="com.alibaba:fastjson 1.2.83 JAR")
    parser.add_argument("--vendor-zip", type=Path, help="Import the original androidSDK-main.zip")
    parser.add_argument("--check", action="store_true", help="Run the repository's JVM bridge tests before publishing")
    java = Path(os.environ["JAVA_HOME"]) / "bin/javac" if "JAVA_HOME" in os.environ else "javac"
    parser.add_argument("--javac", default=str(java), help="JDK javac path")
    opts = parser.parse_args()
    if not opts.sdk:
        parser.error("set ANDROID_HOME or pass --sdk")
    build(opts)
