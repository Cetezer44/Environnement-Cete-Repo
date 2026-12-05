#!/bin/bash
# Installe « Cete Finder » : petite app sans fenêtre qui ouvre dans le Finder les liens cete-finder://open/<chemin Dropbox>
# envoyés par le bouton Dropbox de dashboard.cete.studio. Rien d'autre n'est modifié sur le Mac.
set -e
APP="$HOME/Applications/Cete Finder.app"
mkdir -p "$HOME/Applications" "$HOME/.cete"
cat > "$HOME/.cete/open-dropbox.sh" <<'SH'
#!/bin/bash
r="${1#cete-finder://open/}"
p="$(printf '%s' "$r" | /usr/bin/perl -pe 's/%([0-9A-Fa-f]{2})/chr(hex($1))/ge')"
case "$p" in *..*) exit 1 ;; esac
for b in "$HOME/Library/CloudStorage/Dropbox" "$HOME/Dropbox"; do
  if [ -d "$b/$p" ]; then exec open "$b/$p"; fi
done
open "$HOME/Library/CloudStorage"
SH
chmod +x "$HOME/.cete/open-dropbox.sh"
rm -rf "$APP"
osacompile -o "$APP" -e 'on open location u' -e 'do shell script quoted form of (POSIX path of (path to home folder) & ".cete/open-dropbox.sh") & " " & quoted form of u' -e 'end open location'
P="$APP/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$P" >/dev/null 2>&1 || true; }
pb 'Delete :CFBundleIdentifier'; pb 'Add :CFBundleIdentifier string studio.cete.finder'
pb 'Delete :LSUIElement'; pb 'Add :LSUIElement bool true'
pb 'Delete :CFBundleURLTypes'
/usr/libexec/PlistBuddy -c 'Add :CFBundleURLTypes array' -c 'Add :CFBundleURLTypes:0 dict' -c 'Add :CFBundleURLTypes:0:CFBundleURLName string Cete Finder' -c 'Add :CFBundleURLTypes:0:CFBundleURLSchemes array' -c 'Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string cete-finder' "$P"
codesign --force --deep -s - "$APP" 2>/dev/null || true
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"
/usr/libexec/PlistBuddy -c "Print :CFBundleURLTypes:0:CFBundleURLSchemes:0" "$P" | grep -q cete-finder
echo "Cete Finder installé. Recharge dashboard.cete.studio et clique sur Dropbox dans une fiche client."
