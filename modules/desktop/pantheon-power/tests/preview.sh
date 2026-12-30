#!/usr/bin/env bash
# preview.sh OUT, inside _preview.nix's shell (`just pantheon::power-preview`
# does both). Draws the indicator's popover, loaded as Wingpanel loads it, with
# a made-up laptop behind it: /sys, UPower and nvidia-smi. Its own X display,
# buses, home and in-memory settings; the work folder is printed and left behind.
#   PREVIEW_DARK=1      dark style
#   PREVIEW_CHARGING=1  on a USB-C charger, with the NVIDIA card asleep
#   PREVIEW_OPEN=sensors,battery   the open sections, of sensors, apps and battery
set -euo pipefail
tests=$(dirname "$(realpath "$0")")
out=$1
# Not $TMPDIR: a socket path has to fit in 108 bytes.
work=$(mktemp -d /tmp/power-preview.XXXXXX)
export tests out work
export HOME=$work XDG_RUNTIME_DIR=$work/run XDG_CURRENT_DESKTOP=Pantheon GSETTINGS_BACKEND=memory
unset WAYLAND_DISPLAY
mkdir -m 700 "$XDG_RUNTIME_DIR"
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT

wait_for() { # a test and its arguments, for up to 10 s
    for _ in $(seq 100); do test "$@" && return; sleep 0.1; done
    echo "gave up waiting for: $*" >&2
    exit 1
}

valac -o "$work/preview" -d "$work" --pkg gtk+-3.0 --pkg gmodule-2.0 --pkg wingpanel "$tests/preview.vala" >"$work/build.log" 2>&1 \
    || { cat "$work/build.log" >&2; exit 1; }

put() { mkdir -p "$(dirname "$work/sys/$1")"; echo "$2" >"$work/sys/$1"; }
battery=class/power_supply/BAT0
put $battery/type Battery
put $battery/status "$([ -n "${PREVIEW_CHARGING:-}" ] && echo Charging || echo Discharging)"
put $battery/power_now "$([ -n "${PREVIEW_CHARGING:-}" ] && echo 38400000 || echo 14230000)"
put $battery/voltage_now 15640000
put $battery/energy_full 66100000
put $battery/energy_full_design 76000000
put $battery/cycle_count 312
put $battery/charge_control_end_threshold 80
put class/hwmon/hwmon1/name k10temp
put class/hwmon/hwmon1/temp1_input 62375
put class/hwmon/hwmon2/name amdgpu
put class/hwmon/hwmon2/in1_label vddnb
put class/hwmon/hwmon2/temp1_input 58000
put class/hwmon/hwmon2/power1_average 6120000
put class/hwmon/hwmon3/name nvme
put class/hwmon/hwmon3/temp1_input 41850
put class/hwmon/hwmon4/name asus
put class/hwmon/hwmon4/fan1_input 2300
put class/hwmon/hwmon4/fan1_label cpu_fan
put class/hwmon/hwmon4/fan2_input 2100
put class/hwmon/hwmon4/fan2_label gpu_fan
if [ -n "${PREVIEW_CHARGING:-}" ]; then
    port=class/power_supply/ucsi-source-psy-USBC000:001
    put $port/type USB
    put $port/online 1
    put $port/voltage_now 20000000
    put $port/current_now 3250000
fi
card=bus/pci/devices/0000:01:00.0
put $card/vendor 0x10de
put $card/class 0x030000
put $card/power/runtime_status "$([ -n "${PREVIEW_CHARGING:-}" ] && echo suspended || echo active)"
mkdir "$work/bin"
printf '#!/bin/sh\necho "4.12, 47"\n' >"$work/bin/nvidia-smi"
chmod +x "$work/bin/nvidia-smi"

export PATH=$work/bin:$PATH
export XDG_DATA_DIRS=$PREVIEW_DATA:$PREVIEW_SCHEMAS:${GSETTINGS_SCHEMAS_PATH:-}:${XDG_DATA_DIRS:-}
export GDK_BACKEND=x11 NO_AT_BRIDGE=1 GTK_THEME=io.elementary.stylesheet.blueberry${PREVIEW_DARK:+:dark}

# Three made-up apps, busy for part of each 100 ms. Orphans, as a launcher's children are.
mkdir -p "$work/apps/applications"
export XDG_DATA_DIRS=$work/apps:$XDG_DATA_DIRS
cat >"$work/busy.c" <<'C'
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
int main(int argc, char **argv) {
    long busy = atol(argv[1]) * 1000;
    alarm(60);
    for (;;) {
        for (clock_t start = clock(); clock() - start < busy;) {}
        usleep(100000 - busy);
    }
}
C
cc -o "$work/busy" "$work/busy.c"
for app in "webby:Web Browser:60" "editor:Code:25" "player:Music:5" "long:An App With a Name Longer Than the Popover Is Wide:0"; do
    IFS=: read -r program title busy <<<"$app"
    cp "$work/busy" "$work/bin/$program"
    printf '[Desktop Entry]\nType=Application\nName=%s\nExec=%s\n' "$title" "$work/bin/$program" >"$work/apps/applications/$program.desktop"
    [ "$busy" = 0 ] || (setsid "$work/bin/$program" "$busy" >/dev/null 2>&1 &)
done

# The server picks a free display and writes its number to fd 3.
Xvfb -displayfd 3 -screen 0 460x900x24 3>"$work/display" >/dev/null 2>&1 &
wait_for -s "$work/display"
DISPLAY=:$(cat "$work/display")
export DISPLAY
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/system
dbus-daemon --config-file="$PREVIEW_DBUS_CONFIG" --address="$DBUS_SYSTEM_BUS_ADDRESS" --nofork >/dev/null 2>&1 &
wait_for -S "$XDG_RUNTIME_DIR/system"

dbus-run-session --config-file="$PREVIEW_DBUS_CONFIG" -- bash -c '
    trap "kill \$(jobs -p) 2>/dev/null" EXIT
    python3 "$tests/mock-services.py" >"$work/services.log" 2>&1 &
    for _ in $(seq 100); do grep -q "mock: ready" "$work/services.log" && break; sleep 0.1; done
    grep -q "mock: ready" "$work/services.log" || { cat "$work/services.log" >&2; exit 1; }
    # Only the panel sees the made-up /sys.
    bwrap --dev-bind / / --bind "$work/sys" /sys "$work/preview" "$PREVIEW_INDICATOR" >"$work/panel.log" 2>&1 &
    sleep 3
    # Longer figures and a longer name, which must not change the width, and a
    # processor the battery has yet to catch up with: power use must cover both.
    echo 14230000 >"$work/sys/class/power_supply/BAT0/power_now"
    echo 45000000 >"$work/sys/class/hwmon/hwmon2/power1_average"
    (setsid "$work/bin/long" 90 >/dev/null 2>&1 &)
    sleep 4
    import -window root "$out"
    cat "$work/panel.log"
'
echo "work folder: $work"
