#!/bin/bash
# Archiviert, signiert mit Verteilungszertifikat + App-Store-Profil und laedt zu App Store Connect hoch.
set -eo pipefail
cd "$(dirname "$0")/../ios/App"
: "${ASC_KEY_ID:?fehlt}" "${ASC_ISSUER_ID:?fehlt}" "${ASC_KEY_P8:?fehlt}" "${DIST_P12_B64:?fehlt}" "${PROFILE_B64:?fehlt}" "${PROFILE_UUID:?fehlt}" "${TEAM_ID:?fehlt}" "${BUILD_NR:?fehlt}"
KEYDIR=$(mktemp -d); KC="$KEYDIR/build.keychain-db"; KCPW=$(uuidgen)
trap 'security delete-keychain "$KC" 2>/dev/null || true; rm -rf "$KEYDIR"' EXIT
python3 - "$KEYDIR/AuthKey_$ASC_KEY_ID.p8" <<'PY'
import os,sys,re
b=re.sub(r"[^A-Za-z0-9+/=]","",re.sub(r"-----[A-Z ]+-----","",os.environ["ASC_KEY_P8"]))
open(sys.argv[1],"w").write("-----BEGIN PRIVATE KEY-----\n"+"\n".join(b[i:i+64] for i in range(0,len(b),64))+"\n-----END PRIVATE KEY-----\n")
PY
security create-keychain -p "$KCPW" "$KC"; security set-keychain-settings -lut 21600 "$KC"; security unlock-keychain -p "$KCPW" "$KC"
printf '%s' "$DIST_P12_B64" | tr -d '\r\n ' | base64 --decode > "$KEYDIR/dist.p12"
security import "$KEYDIR/dist.p12" -k "$KC" -P "$DIST_P12_PASS" -T /usr/bin/codesign -T /usr/bin/security
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KCPW" "$KC" > /dev/null
security list-keychains -d user -s "$KC" $(security list-keychains -d user | tr -d '"')
for D in "$HOME/Library/MobileDevice/Provisioning Profiles" "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"; do
  mkdir -p "$D"; printf '%s' "$PROFILE_B64" | tr -d '\r\n ' | base64 --decode > "$D/$PROFILE_UUID.mobileprovision"; done
xcodebuild -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath build/App.xcarchive \
  DEVELOPMENT_TEAM="$TEAM_ID" CURRENT_PROJECT_VERSION="$BUILD_NR" CODE_SIGNING_ALLOWED=NO archive > archive.log 2>&1 || { tail -n 60 archive.log; exit 1; }
BID=$(/usr/libexec/PlistBuddy -c 'Print ApplicationProperties:CFBundleIdentifier' build/App.xcarchive/Info.plist)
[ ! -e build/App.xcarchive/Products/Applications/App.app/public/demo.js ] || { echo "Demo-Skript im Store-Build"; exit 1; }
cat > build/export.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string><key>destination</key><string>upload</string><key>teamID</key><string>$TEAM_ID</string>
<key>signingStyle</key><string>manual</string><key>signingCertificate</key><string>Apple Distribution</string>
<key>provisioningProfiles</key><dict><key>$BID</key><string>$PROFILE_UUID</string></dict>
<key>uploadSymbols</key><true/><key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
EOF
xcodebuild -exportArchive -archivePath build/App.xcarchive -exportOptionsPlist build/export.plist -exportPath build/export \
  -authenticationKeyPath "$KEYDIR/AuthKey_$ASC_KEY_ID.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID" 2>&1 | tail -n 40
echo "HOCHGELADEN: $BID Build $BUILD_NR"
