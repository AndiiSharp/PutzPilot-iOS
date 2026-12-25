#!/bin/bash
# Baut die App fuer den Simulator, startet sie auf iPhone und iPad, fuehrt den Selbsttest aus
# und nimmt auf Wunsch (VIDEO=1) die Vorschauvideos auf. Der Store-Build bleibt davon unberuehrt.
set -eo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT/ios/App"
OUT="$ROOT/out"; rm -rf "$OUT"; mkdir -p "$OUT"
pick() { xcrun simctl list devices available -j | KIND="$1" python3 -c "
import json,sys,re,os
d=json.load(sys.stdin)['devices']; kind=os.environ['KIND']
pref={'iPhone':['iPhone 18 Pro Max','iPhone 17 Pro Max','iPhone 16 Pro Max','iPhone 17 Pro','iPhone 16 Pro'],'iPad':['iPad Pro 13-inch (M5)','iPad Pro 13-inch (M4)','iPad Air 13-inch (M3)']}[kind]
ver=lambda k:[int(x) for x in re.findall(r'\d+',k.split('SimRuntime.')[1])]
for k in sorted([k for k in d if re.search(r'SimRuntime\.iOS-\d+-\d+$',k)],key=ver,reverse=True):
    for p in pref+[kind]:
        for x in d[k]:
            if x['name']==p or (p==kind and x['name'].startswith(kind)):
                print(x['udid']); print(x['name'],k,file=sys.stderr); sys.exit()"; }
PHONE=$(pick iPhone); PAD=$(pick iPad)
(xcrun simctl boot "$PHONE" || true; xcrun simctl boot "$PAD" || true) 2>/dev/null &
xcodebuild -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/sim CODE_SIGNING_ALLOWED=NO build > "$OUT/build.log" 2>&1 || { grep -E "error:" "$OUT/build.log" | sort -u | head -40; tail -n 30 "$OUT/build.log"; exit 1; }
grep -E "App/App/.*warning:" "$OUT/build.log" | sort -u | head -20 || true
APP="$(pwd)/build/sim/Build/Products/Debug-iphonesimulator/App.app"
BID=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist"); echo "App: $BID"
for U in "$PHONE" "$PAD"; do
  xcrun simctl bootstatus "$U" -b > /dev/null
  xcrun simctl status_bar "$U" override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100 || true
  xcrun simctl install "$U" "$APP"; xcrun simctl launch "$U" "$BID" > /dev/null
done
sleep 45
FAIL=0
for P in "iPhone:$PHONE" "iPad:$PAD"; do
  U="${P#*:}"; K="${P%%:*}"; xcrun simctl io "$U" screenshot "$OUT/$K-start.png" > /dev/null 2>&1 || true
  xcrun simctl spawn "$U" launchctl list | grep "$BID" > /dev/null && echo "OK: laeuft auf $K" || { echo "FEHLER: $K abgestuerzt"; FAIL=1; }
  xcrun simctl terminate "$U" "$BID" || true
done
[ $FAIL = 0 ] || exit 1
# KALT=iPad misst nur Kaltstarts auf dem iPad (ohne Selbsttest), sonst iPhone
COLD="$PHONE"; IDLE="$PAD"; if [ "$KALT" = iPad ]; then COLD="$PAD"; IDLE="$PHONE"; fi
if [ "$VIDEO" != 1 ]; then xcrun simctl shutdown "$IDLE" || true; fi
# Unveraenderte App ein zweites Mal starten und nach Neuinstallation (wie bei einem Update) erneut
shot() { xcrun simctl io "$COLD" screenshot "$OUT/$1.png" > /dev/null 2>&1 || true; }
LOGS="$OUT/logs"; mkdir -p "$LOGS"
run() { SIMCTL_CHILD_OS_ACTIVITY_DT_MODE=1 xcrun simctl launch --terminate-running-process --stdout="$LOGS/$1.out" --stderr="$LOGS/$1.err" "$PHONE" "$BID" > /dev/null; }
if [ "$VIDEO" != 1 ]; then
  # Kaltstarts messen: Bridge-Protokoll mit Zeitstempeln, Bilder nach 8, 25 und 60 Sekunden; ab Lauf 4 nach Neuinstallation
  for N in 1 2 3 4 5; do
    if [ $N -ge 4 ]; then xcrun simctl uninstall "$COLD" "$BID" || true; xcrun simctl install "$COLD" "$APP"; fi
    echo "Kaltstart $N $(date +%T) Last $(sysctl -n vm.loadavg)"
    perl -MTime::HiRes=time -e 'printf "%.2f START\n", time' > "$LOGS/kalt$N.txt"
    (xcrun simctl launch --console-pty --terminate-running-process "$COLD" "$BID" < /dev/null 2>&1 | perl -MTime::HiRes=time -ne 'BEGIN{$|=1} next if /UIKBRendering|RTILog|cfprefsd/; printf "%.2f %s", time, substr($_,0,300); print "\n" unless /\n$/' >> "$LOGS/kalt$N.txt") &
    sleep 8; shot kalt$N-08s; sleep 17; shot kalt$N-25s; sleep 35; shot kalt$N-60s
    xcrun simctl terminate "$COLD" "$BID" || true; sleep 2
  done
fi
if [ "$KALT" = iPad ]; then ls -la "$OUT"; exit 0; fi
cp "$APP/public/index.html" "$OUT/index.orig"
inject() { # $1 Modus, $2 Sprache, $3 Geraet
  cp "$OUT/index.orig" "$APP/public/index.html"; { echo "window.DEMO={mode:'$1',lang:'$2'};"; cat "$ROOT/ci/demo.js"; } > "$APP/public/demo.js"
  perl -0pi -e 's#<head>#<head><script src="demo.js"></script>#' "$APP/public/index.html"; grep -q demo.js "$APP/public/index.html"
  xcrun simctl install "$3" "$APP"; }
inject selftest de "$PHONE"; run selbsttest
DATA=$(xcrun simctl get_app_container "$PHONE" "$BID" data)
for i in $(seq 1 180); do [ $i = 20 ] && shot selbsttest-40s; [ -f "$DATA/Documents/selftest.json" ] && break; sleep 2; done
xcrun simctl io "$PHONE" screenshot "$OUT/selftest.png" > /dev/null 2>&1 || true
[ -f "$DATA/Documents/selftest.json" ] || { echo "FEHLER: kein Selbsttest-Ergebnis"; xcrun simctl spawn "$PHONE" log show --last 6m --style compact --predicate "process == \"App\" OR process CONTAINS \"WebKit\"" 2>/dev/null | grep -iE "error|fail|crash|terminat|unrespons|jetsam" | tail -n 200 > "$OUT/app.log" || true; exit 1; }
cp "$DATA/Documents/selftest.json" "$OUT/"; cat "$OUT/selftest.json"; echo
python3 -c "import json,sys; r=json.load(open('$OUT/selftest.json')); sys.exit(0 if r['ok'] else 1)" || { echo "FEHLER: Selbsttest"; exit 1; }
xcrun simctl terminate "$PHONE" "$BID" || true
if [ "$VIDEO" = 1 ]; then
  for P in "iphone:$PHONE" "ipad:$PAD"; do U="${P#*:}"; K="${P%%:*}"; for L in de en; do
    inject video $L "$U"; xcrun simctl launch "$U" "$BID" > /dev/null; sleep 6; xcrun simctl terminate "$U" "$BID" || true
    xcrun simctl io "$U" recordVideo --codec=h264 --force "$OUT/$K-$L.mp4" & REC=$!
    sleep 3; xcrun simctl launch "$U" "$BID" -AppleLanguages "($L)" > /dev/null; sleep "${SECS:-45}"
    kill -INT $REC; wait $REC || true; xcrun simctl terminate "$U" "$BID" || true
  done; done
fi
rm -f "$OUT/index.orig"; ls -la "$OUT"
