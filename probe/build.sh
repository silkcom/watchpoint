#!/bin/bash
set -eu
cd "$(dirname "$0")"
sdk=${CEF_SDK:?set CEF_SDK to the extracted macosarm64 CEF directory}
app=build/Watchpoint.app/Contents
helper="$app/Frameworks/Watchpoint Helper.app/Contents"
framework="Chromium Embedded Framework"
mkdir -p "$app/MacOS" "$helper/MacOS"
bundle() {
  cat >"$1/Info.plist" <<PLIST
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.watchpoint.$2</string>
<key>CFBundleExecutable</key><string>$3</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><$4/>
</dict></plist>
PLIST
}
bundle "$app" probe Watchpoint false
bundle "$helper" helper "Watchpoint Helper" true
ditto "$sdk/Release/$framework.framework" "$app/Frameworks/$framework.framework"
flags=(-mmacosx-version-min=15.0 -I"$sdk" -F"$sdk/Release" -framework "$framework")
clang "${flags[@]}" helper.c -o "$helper/MacOS/Watchpoint Helper"
install_name_tool -change "@executable_path/../Frameworks/$framework.framework/$framework" "@executable_path/../../../$framework.framework/$framework" "$helper/MacOS/Watchpoint Helper"
codesign --force -s - "$helper/MacOS/Watchpoint Helper"
for kind in Alerts GPU Plugin Renderer; do
    name="Watchpoint Helper ($kind)"
    path="$app/Frameworks/$name.app/Contents"
    mkdir -p "$path/MacOS"
    bundle "$path" "helper.$kind" "$name" true
    cp "$helper/MacOS/Watchpoint Helper" "$path/MacOS/$name"
done
clang "${flags[@]}" -framework Cocoa -dynamiclib desktop.m -install_name @executable_path/libwatchpoint.dylib -o build/libwatchpoint.dylib
cp build/libwatchpoint.dylib build/staged.dylib
mv build/staged.dylib "$app/MacOS/libwatchpoint.dylib"
blood build -o "$app/MacOS/Watchpoint"
