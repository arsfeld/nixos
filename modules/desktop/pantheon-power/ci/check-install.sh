#!/bin/bash
# Installs dist/*.deb over elementary's own indicator in elementary OS 8, checks
# that elementary's Wingpanel loads it and keeps running, and draws the popover
# with tests/preview.sh into dist/: Wingpanel builds it only when it is clicked.
# Run after build-deb.sh, whose build dependencies the preview needs.
set -eux

export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq wingpanel-indicator-power >/dev/null
apt-get install -y -qq bubblewrap dbus elementary-default-settings elementary-icon-theme fonts-inter \
  imagemagick io.elementary.stylesheet io.elementary.wingpanel librsvg2-common python3-dbus python3-gi xvfb ./dist/*.deb >/dev/null

if dpkg -s wingpanel-indicator-power 2>/dev/null | grep '^Status: install ok installed'; then exit 1; fi
plugin=/usr/lib/x86_64-linux-gnu/wingpanel/libpower.so
dpkg -S "$plugin" | grep '^pantheon-power'
if ldd "$plugin" | grep 'not found'; then exit 1; fi

# timeout's 124 means the panel was still running after 20 s.
mkdir -p -m 700 /tmp/xdg
rc=0
XDG_RUNTIME_DIR=/tmp/xdg XDG_CURRENT_DESKTOP=Pantheon XDG_SESSION_TYPE=x11 GDK_BACKEND=x11 G_MESSAGES_DEBUG=all \
  xvfb-run -a dbus-run-session -- timeout 20 io.elementary.wingpanel >/tmp/panel.log 2>&1 || rc=$?
grep 'Activating Power Indicator' /tmp/panel.log || { cat /tmp/panel.log; exit 1; }
[ "$rc" = 124 ] || { cat /tmp/panel.log; echo "wingpanel exited with $rc" >&2; exit 1; }

export PREVIEW_INDICATOR=$plugin PREVIEW_DATA=/usr/share PREVIEW_SCHEMAS=/usr/share
export PREVIEW_DBUS_CONFIG=/usr/share/dbus-1/session.conf PREVIEW_OPEN=sensors,apps,battery
for style in light dark; do
  if [ "$style" = dark ]; then export PREVIEW_DARK=1; fi
  tests/preview.sh "dist/$style.png" | tee /tmp/preview.log
  # Upstream's own message: the settings daemon is not installed here.
  if grep -E 'CRITICAL|WARNING|ERROR' /tmp/preview.log | grep -v 'settings-daemon schema not found'; then exit 1; fi
  # A popover that never opened leaves one flat colour.
  [ "$(identify -format %k "dist/$style.png")" -gt 100 ]
done
