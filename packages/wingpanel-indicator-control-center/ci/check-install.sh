#!/bin/sh
# Installs dist/*.deb in elementary OS 8 and checks that elementary's own
# Wingpanel loads the indicator, builds its popover and keeps running: a plugin
# that crashes takes the panel with it.
set -eux

export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq elementary-default-settings dbus xvfb ./dist/*.deb >/dev/null

plugin=/usr/lib/x86_64-linux-gnu/wingpanel/libcontrol-center-indicator.so
test -f "$plugin"
if ldd "$plugin" | grep 'not found'; then exit 1; fi

# timeout's 124 means the panel was still running after 20 s.
mkdir -p -m 700 /tmp/xdg
rc=0
XDG_RUNTIME_DIR=/tmp/xdg XDG_CURRENT_DESKTOP=Pantheon XDG_SESSION_TYPE=x11 GDK_BACKEND=x11 G_MESSAGES_DEBUG=all \
  xvfb-run -a dbus-run-session -- timeout 20 io.elementary.wingpanel >/tmp/panel.log 2>&1 || rc=$?
grep -q 'Control Center: ready' /tmp/panel.log || { cat /tmp/panel.log; exit 1; }
grep -q 'Control Center: hid Quick Settings' /tmp/panel.log || { cat /tmp/panel.log; exit 1; }
[ "$rc" = 124 ] || { cat /tmp/panel.log; echo "wingpanel exited with $rc" >&2; exit 1; }
# Bluetooth's belongs to a daemon that the container does not have.
if grep 'no setting' /tmp/panel.log | grep -v bluetooth; then exit 1; fi
