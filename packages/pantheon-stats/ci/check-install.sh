#!/bin/bash
# Installs dist/*.deb in elementary OS 8, checks that elementary's Wingpanel
# loads every module and keeps running, and draws a popover of each and the app
# into dist/ with tests/preview.sh: Wingpanel builds them only when clicked.
# Run after build-deb.sh, whose build dependencies the preview needs.
set -eux

export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq dbus elementary-default-settings elementary-icon-theme fonts-inter imagemagick \
  io.elementary.stylesheet io.elementary.wingpanel librsvg2-common python3 xvfb ./dist/*.deb >/dev/null

libdir=/usr/lib/x86_64-linux-gnu
modules="processor memory network"
for file in $(printf "$libdir/wingpanel/libstats-%s.so " $modules) $libdir/pantheon-stats/libpantheon-stats-panel.so /usr/bin/io.github.arsfeld.stats; do
  dpkg -S "$file" | grep '^pantheon-stats'
  if ldd "$file" | grep 'not found'; then exit 1; fi
done
desktop-file-validate /usr/share/applications/io.github.arsfeld.stats.desktop

# timeout's 124 means the panel was still running after 20 s.
mkdir -p -m 700 /tmp/xdg
rc=0
XDG_RUNTIME_DIR=/tmp/xdg XDG_CURRENT_DESKTOP=Pantheon XDG_SESSION_TYPE=x11 GDK_BACKEND=x11 G_MESSAGES_DEBUG=all \
  xvfb-run -a dbus-run-session -- timeout 20 io.elementary.wingpanel >/tmp/panel.log 2>&1 || rc=$?
for module in $modules; do
  grep "Stats: $module ready" /tmp/panel.log || { cat /tmp/panel.log; exit 1; }
done
[ "$rc" = 124 ] || { cat /tmp/panel.log; echo "wingpanel exited with $rc" >&2; exit 1; }

export PREVIEW_PLUGINS=$libdir/wingpanel PREVIEW_APP=/usr/bin/io.github.arsfeld.stats
export PREVIEW_DATA=/usr/share PREVIEW_SCHEMAS=/usr/share PREVIEW_DBUS_CONFIG=/usr/share/dbus-1/session.conf
for what in panel app; do
  for module in $modules; do
    tests/preview.sh "dist/$what-$module.png" $what "$module" >"/tmp/$what-$module.log" 2>&1 &
  done
  wait
done
for what in panel app; do
  for module in $modules; do
    cat "/tmp/$what-$module.log"
    # Granite asks the accounts service and the portal, which are not running here.
    if grep -E 'CRITICAL|WARNING|ERROR' "/tmp/$what-$module.log" | grep -v ' Settings.vala:\|interface-color-scheme'; then exit 1; fi
    # A window that never opened leaves one flat colour.
    [ "$(identify -format %k "dist/$what-$module.png")" -gt 100 ]
  done
done
