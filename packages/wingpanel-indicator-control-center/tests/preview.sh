#!/usr/bin/env bash
# preview.sh OUT [PAGE], inside tests/preview.nix's shell (`just
# pantheon::control-center-preview` does both). Draws the panel with
# tests/mock-services.py behind it, on its own X display, buses, sound server,
# home and in-memory settings. Its work folder, a few MB in /tmp, is left
# behind with the logs and printed.
#   PREVIEW_DARK=1        dark style
#   PREVIEW_DRIVE=<file>  a bash script to run once the panel is up, before the
#                         picture: xdotool clicks and `import -window root`.
set -euo pipefail
tests=$(dirname "$(realpath "$0")")
out=$1
page=${2:-}
# Not $TMPDIR: a socket path has to fit in 108 bytes.
work=$(mktemp -d /tmp/control-center-preview.XXXXXX)
export tests out page work
export HOME=$work XDG_RUNTIME_DIR=$work/run XDG_CURRENT_DESKTOP=Pantheon GSETTINGS_BACKEND=memory
unset WAYLAND_DISPLAY PULSE_SERVER
mkdir -m 700 "$XDG_RUNTIME_DIR"
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT

wait_for() { # a test and its arguments, for up to 10 s
    for _ in $(seq 100); do test "$@" && return; sleep 0.1; done
    echo "gave up waiting for: $*" >&2
    exit 1
}

meson setup "$work/build" "$tests/.." >"$work/build.log"
ninja -C "$work/build" preview >>"$work/build.log" 2>&1 || { cat "$work/build.log" >&2; exit 1; }

export XDG_DATA_DIRS=$PREVIEW_DATA:$GSETTINGS_SCHEMAS_PATH:${XDG_DATA_DIRS:-}
export GDK_BACKEND=x11 NO_AT_BRIDGE=1 GTK_THEME=io.elementary.stylesheet.blueberry${PREVIEW_DARK:+:dark}
magick -size 300x300 gradient:navy-gold "$work/cover.png"
export MOCK_ART=file://$work/cover.png

# The server picks a free display and writes its number to fd 3.
Xvfb -displayfd 3 -screen 0 460x800x24 3>"$work/display" >/dev/null 2>&1 &
wait_for -s "$work/display"
DISPLAY=:$(cat "$work/display")
export DISPLAY
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/system
dbus-daemon --config-file="$PREVIEW_DBUS_CONFIG" --address="$DBUS_SYSTEM_BUS_ADDRESS" --nofork >/dev/null 2>&1 &
wait_for -S "$XDG_RUNTIME_DIR/system"

dbus-run-session --config-file="$PREVIEW_DBUS_CONFIG" -- bash -c '
    trap "kill \$(jobs -p) 2>/dev/null" EXIT
    pulseaudio -n --daemonize=no --exit-idle-time=-1 -L module-native-protocol-unix \
        -L "module-null-sink sink_name=speakers sink_properties=device.description=Speakers" \
        -L "module-null-sink sink_name=hdmi sink_properties=device.description=HDMI" \
        -L "module-null-source source_name=mic" >/dev/null 2>&1 &
    python3 "$tests/mock-services.py" >"$work/services.log" 2>"$work/services.err" &
    for _ in $(seq 150); do grep -q "mock: ready" "$work/services.log" && break; sleep 0.1; done
    grep -q "mock: ready" "$work/services.log" || { cat "$work/services.err" >&2; exit 1; }
    "$work/build/preview" $page >"$work/panel.log" 2>&1 &
    sleep 3
    if [ -n "${PREVIEW_DRIVE:-}" ]; then bash "$PREVIEW_DRIVE"; fi
    import -window root "$out"
    cat "$work/services.log" "$work/panel.log"
'
echo "work folder: $work"
