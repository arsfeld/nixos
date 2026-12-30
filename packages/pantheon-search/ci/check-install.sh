#!/bin/bash
# Installs dist/*.deb in elementary OS 8 and checks that the unit is enabled,
# that Gala's shortcuts run it, that elementary's Wingpanel loads the button and
# hides the Applications menu (slingshot-launcher), and that the window opens, which it draws into
# dist/. Run after build-deb.sh.
set -eux

export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq dbus elementary-default-settings elementary-icon-theme fonts-inter imagemagick \
  io.elementary.stylesheet io.elementary.wingpanel io.elementary.terminal slingshot-launcher xvfb ./dist/*.deb >/dev/null

libdir=/usr/lib/x86_64-linux-gnu
service=$(sed -n 's/^ExecStart=//p' /usr/lib/systemd/user/pantheon-search.service)
for file in "$libdir/wingpanel/libsearch-indicator.so" "$service" /usr/bin/pantheon-search; do
  dpkg -S "$file" | grep '^pantheon-search'
  if ldd "$file" | grep 'not found'; then exit 1; fi
done
test -L /etc/systemd/user/graphical-session.target.wants/pantheon-search.service
for key in overlay-action panel-main-menu-action; do
  [ "$(XDG_CURRENT_DESKTOP=Pantheon gsettings get io.elementary.desktop.wm.behavior $key)" = "'pantheon-search toggle'" ]
done

mkdir -p -m 700 /tmp/xdg
export XDG_RUNTIME_DIR=/tmp/xdg XDG_CURRENT_DESKTOP=Pantheon XDG_SESSION_TYPE=x11 GDK_BACKEND=x11

# timeout's 124 means the panel was still running after 20 s.
rc=0
G_MESSAGES_DEBUG=all xvfb-run -a dbus-run-session -- timeout 20 io.elementary.wingpanel >/tmp/panel.log 2>&1 || rc=$?
if [ "$rc" != 124 ] || ! grep 'Search: hid the applications menu' /tmp/panel.log; then
  cat /tmp/panel.log; echo "wingpanel exited with $rc" >&2; exit 1
fi

# The bus has no systemd here, so the service is started by hand.
export SERVICE=$service GSK_RENDERER=cairo G_MESSAGES_DEBUG=pantheon-search
rc=0
timeout 60 xvfb-run -a -s '-screen 0 1280x800x24' dbus-run-session -- bash -eux -c '
  "$SERVICE" >/tmp/search.log 2>&1 &
  sleep 4
  pantheon-search toggle
  sleep 4
  import -window root dist/search.png
  pantheon-search show clipboard
  sleep 2
  import -window root dist/clipboard.png
  kill %1
' || rc=$?
cat /tmp/search.log
[ "$rc" = 0 ]
grep 'Opened' /tmp/search.log
# A window that never opened leaves one flat colour.
[ "$(identify -format %k dist/search.png)" -gt 100 ]
set +x # TEMP
for f in search clipboard; do echo "IMG $f $(convert dist/$f.png -quality 70 jpg:- | base64 -w0)"; done # TEMP
dpkg-deb -c dist/*.deb; dpkg -s pantheon-search | grep Depends; dpkg-query -W gala libgtk-4-1 # TEMP
