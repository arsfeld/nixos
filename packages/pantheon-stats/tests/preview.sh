#!/usr/bin/env bash
# preview.sh OUT.png panel|app MODULE, inside preview.nix's shell (`just
# pantheon::stats-preview` does both). Draws the top bar with one popover open,
# or the app on one page, on a made-up computer. Its own X display, bus, home
# and in-memory settings; the work folder is printed and left behind.
#   PREVIEW_DARK=1        dark style
#   PREVIEW_COLOURS=1     the Colours setting (panel only)
#   PREVIEW_MODE=settings the app's settings instead of its overview
#   PREVIEW_WIDGETS='processor:ring,bars;network:history'   (panel only)
set -euo pipefail
tests=$(dirname "$(realpath "$0")")
out=$1 what=$2 module=$3
# Not $TMPDIR: a socket path has to fit in 108 bytes.
work=$(mktemp -d /tmp/stats-preview.XXXXXX)
export out work module
export HOME=$work XDG_RUNTIME_DIR=$work/run XDG_CURRENT_DESKTOP=Pantheon GSETTINGS_BACKEND=memory
unset WAYLAND_DISPLAY
mkdir -m 700 "$XDG_RUNTIME_DIR"
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT

wait_for() { # a test and its arguments, for up to 10 s
    for _ in $(seq 100); do test "$@" && return; sleep 0.1; done
    echo "gave up waiting for: $*" >&2
    exit 1
}

python3 "$tests/preview.py" "$work/root" >"$work/ready" &
wait_for -s "$work/ready"
export STATS_PREVIEW_ROOT=$work/root

mkdir -p "$work/apps/applications" "$work/bin"
for app in "webby:Web Browser" "editor:Code" "player:Music" "notes:Notes"; do
    ln -s /bin/sh "$work/bin/${app%%:*}"
    printf '[Desktop Entry]\nType=Application\nName=%s\nExec=%s\n' "${app#*:}" "$work/bin/${app%%:*}" >"$work/apps/applications/${app%%:*}.desktop"
done
export XDG_DATA_DIRS=$work/apps:$PREVIEW_DATA:$PREVIEW_SCHEMAS:${GSETTINGS_SCHEMAS_PATH:-}:${XDG_DATA_DIRS:-}
export GDK_BACKEND=x11 NO_AT_BRIDGE=1 GTK_A11Y=none GSK_RENDERER=cairo

if [ "$what" = panel ]; then
    export GTK_THEME=io.elementary.stylesheet.blueberry${PREVIEW_DARK:+:dark}
    valac -o "$work/preview" -d "$work" --pkg gtk+-3.0 --pkg gmodule-2.0 --pkg wingpanel "$tests/preview.vala" >"$work/build.log" 2>&1 \
        || { cat "$work/build.log" >&2; exit 1; }
    size=${PREVIEW_SIZE:-420x560} command=("$work/preview" "$PREVIEW_PLUGINS" "$module")
else
    # The GTK 4 half of elementary's theme is picked by its Granite.
    export ADW_DEBUG_COLOR_SCHEME=default GTK_THEME=io.elementary.stylesheet.blueberry${PREVIEW_DARK:+:dark}
    size=${PREVIEW_SIZE:-820x1000} command=("$PREVIEW_APP" "$module" "${PREVIEW_MODE:-overview}")
fi

# The server picks a free display and writes its number to fd 3.
Xvfb -displayfd 3 -screen 0 "${size}x24" 3>"$work/display" >/dev/null 2>&1 &
wait_for -s "$work/display"
DISPLAY=:$(cat "$work/display")
export DISPLAY
# Long enough for a full chart: 60 readings, 200 ms apart.
dbus-run-session --config-file="$PREVIEW_DBUS_CONFIG" -- bash -c '
    "$@" >"$work/output.log" 2>&1 &
    sleep 15
    import -window root "$out"
    kill %1
' preview "${command[@]}" || true
cat "$work/output.log"
echo "work folder: $work"
[ -s "$out" ]
