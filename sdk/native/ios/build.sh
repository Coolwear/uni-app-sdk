#!/bin/bash
set -euo pipefail

bridge_dir="$(cd "$(dirname "$0")" && pwd)"
plugin_dir="$bridge_dir/../plugins/Coolwear-Ble/ios"
dcloud_sdk="${1:?用法: bash sdk/native/ios/build.sh /path/to/匹配版本的DCloud-iOSSDK}"
[[ -d "$dcloud_sdk" ]] || { echo "DCloud SDK directory not found: $dcloud_sdk" >&2; exit 2; }
dcloud_sdk="$(cd "$dcloud_sdk" && pwd)"
iphone_sdk="$(xcrun --sdk iphoneos --show-sdk-path)"
framework="$plugin_dir/BluetoothLibrary.framework"
framework_hash="997abb68914fa294b9bb8c3e1da625de992c2e8ea15e13acdd9aa822e7584d94"
(cd "$framework" && printf '%s  BluetoothLibrary\n' "$framework_hash" | shasum -a 256 -c -)

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
find "$dcloud_sdk" -name WXModuleProtocol.h -print > "$work/uni-headers"
[[ -s "$work/uni-headers" ]] || { echo "WXModuleProtocol.h missing in $dcloud_sdk" >&2; exit 2; }
IFS= read -r uni_header < "$work/uni-headers"
flags=(-target arm64-apple-ios13.0 -isysroot "$iphone_sdk" -fobjc-arc -fblocks -O2
       -I"$(dirname "$uni_header")" -F"$plugin_dir")
while IFS= read -r -d '' bundle; do
  flags+=(-F"$(dirname "$bundle")")
done < <(find "$dcloud_sdk" -type d -name '*.framework' -print0)
find "$dcloud_sdk" -type f -name '*.h' -exec dirname {} \; | sort -u > "$work/include-dirs"
while IFS= read -r include_dir; do
  flags+=(-I"$include_dir")
done < "$work/include-dirs"

objects=()
for unit in CWCommands CWEvents CWUniBleModule; do
  xcrun --sdk iphoneos clang "${flags[@]}" -c "$bridge_dir/$unit.m" -o "$work/$unit.o"
  objects+=("$work/$unit.o")
done
library="$work/libCoolwearBle.a"
xcrun --sdk iphoneos libtool -static -o "$library" "${objects[@]}"
xcrun lipo -verify_arch arm64 "$library"
xcrun nm -gU "$library" > "$work/defined"
grep -Fq '_OBJC_CLASS_$_CWUniBleModule' "$work/defined"
xcrun nm -u "$library" > "$work/undefined"
grep -Fq '_OBJC_CLASS_$_CEProductK6' "$work/undefined"
cp "$library" "$plugin_dir/libCoolwearBle.a"
printf 'Built %s\n' "$plugin_dir/libCoolwearBle.a"
