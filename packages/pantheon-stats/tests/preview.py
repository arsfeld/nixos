#!/usr/bin/env python3
"""preview.py ROOT: a made-up /proc and /sys that keeps changing, for preview.sh."""
import math, os, random, sys, time

root = sys.argv[1]
random.seed(4)


def put(path, text):
    full = os.path.join(root, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full + "~", "w") as file:
        file.write(text + "\n")
    os.rename(full + "~", full)


CORES = 16
put("proc/loadavg", "2.31 1.87 1.42 3/1200 4242")
put("proc/uptime", "187200.0 1.0")
put("proc/pressure/memory", "some avg10=0.40 avg60=0.1 avg300=0.0 total=1")
for core in range(CORES):
    put(f"sys/devices/system/cpu/cpu{core}/cpufreq/scaling_cur_freq", str(1400000 + core * 210000))
put("sys/class/net/wlan0/device/vendor", "0x8086")
put("sys/class/net/wlan0/wireless/status", "0")
put("sys/class/net/wlan0/operstate", "up")

APPS = [("webby", 0.45, 610000), ("editor", 0.2, 280000), ("player", 0.05, 90000), ("backup-tool", 0.03, 60000), ("notes", 0.004, 31000)]
ticks = [[0.0, 0.0] for _ in range(CORES)]
spent = [0.0] * len(APPS)
down, up, step = 3.1e9, 2.4e8, 0
while True:
    wave = 0.24 + 0.16 * math.sin(step / 16) + (0.4 if 60 < step % 110 < 72 else 0)
    for core in range(CORES):
        share = min(max(wave * (1.7 - core * 0.09) + random.uniform(-0.12, 0.12), 0.01), 1)
        ticks[core][0] += 100 * share
        ticks[core][1] += 100 * (1 - share)
    lines = [(sum(t[0] for t in ticks), sum(t[1] for t in ticks))] + [tuple(t) for t in ticks]
    put("proc/stat", "\n".join(f"cpu{'' if i == 0 else i - 1}  {busy * .8:.0f} 0 {busy * .2:.0f} {idle:.0f} 0 0 0 0 0 0" for i, (busy, idle) in enumerate(lines)))
    for i, (name, share, pages) in enumerate(APPS):
        spent[i] += 100 * CORES * wave * share
        put(f"proc/{1000 + i}/stat", f"{1000 + i} ({name}) S 1 1 1 0 -1 0 0 0 0 0 {spent[i]:.0f} 0 0 0 20 0 1 0")
        put(f"proc/{1000 + i}/statm", f"0 {pages} 0 0 0 0 0")
    available = 32e6 * (0.52 - 0.08 * math.sin(step / 40))
    put("proc/meminfo", f"MemTotal: 32000000 kB\nMemAvailable: {available:.0f} kB\nCached: 11400000 kB\nShmem: 900000 kB\nSwapTotal: 8388608 kB\nSwapFree: 7900000 kB")
    # Per 50 ms, which stands for half a second.
    down += 0.05 * max(0, 1.4e6 + 1.2e6 * math.sin(step / 9) + random.uniform(-3e5, 3e5)) * (6 if step % 90 > 70 else 1)
    up += 0.05 * max(0, 3e5 + random.uniform(-2e5, 6e5))
    put("proc/net/dev", f"a|b\n wlan0: {down:.0f} 0 0 0 0 0 0 0 {up:.0f} 0")
    if step == 0:
        print("ready", flush=True)
    step += 1
    time.sleep(0.05)
