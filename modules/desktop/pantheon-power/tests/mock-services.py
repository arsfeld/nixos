"""UPower, the power modes and the screen backlight of a made-up laptop, on the
private buses preview.sh starts."""

import math
import os
import time

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

PROPS = "org.freedesktop.DBus.Properties"
UPOWER = "org.freedesktop.UPower"
DEVICE = UPOWER + ".Device"
BATTERY = "/org/freedesktop/UPower/devices/battery_BAT0"
DISPLAY = "/org/freedesktop/UPower/devices/DisplayDevice"
CHARGING = bool(os.environ.get("PREVIEW_CHARGING"))


class Service(dbus.service.Object):
    def __init__(self, bus, name, path, props):
        self.busname = dbus.service.BusName(name, bus)
        super().__init__(self.busname, path)
        self.props = props

    @dbus.service.method(PROPS, in_signature="ss", out_signature="v")
    def Get(self, iface, prop):
        return self.props[iface][prop]

    @dbus.service.method(PROPS, in_signature="s", out_signature="a{sv}")
    def GetAll(self, iface):
        return self.props.get(iface, {})

    @dbus.service.method(PROPS, in_signature="ssv")
    def Set(self, iface, prop, value):
        self.props[iface][prop] = value


class UPower(Service):
    @dbus.service.method(UPOWER, out_signature="ao")
    def EnumerateDevices(self):
        return [BATTERY]

    @dbus.service.method(UPOWER, out_signature="o")
    def GetDisplayDevice(self):
        return DISPLAY


class Battery(Service):
    @dbus.service.method(DEVICE, in_signature="suu", out_signature="a(udu)")
    def GetHistory(self, kind, timespan, resolution):
        # Charging at first, then half an hour of use with a busy spell, newest first.
        now = int(time.time())
        points = []
        for age in range(0, 3600, 30):
            if age > 2400:
                points.append((now - age, 36 + 2 * math.sin(age / 200), 1))
            elif age <= 2000:
                busy = 24 * math.exp(-((age - 1200) / 200) ** 2)
                points.append((now - age, 13 + 2 * math.sin(age / 90) + busy, 2))
        return dbus.Array(points, signature="(udu)")


def battery():
    return {DEVICE: {
        "HasHistory": True, "HasStatistics": True, "IsPresent": True, "IsRechargeable": True, "Online": False,
        "PowerSupply": True, "Capacity": 87.0, "Energy": 51.0, "EnergyEmpty": 0.0, "EnergyFull": 66.1,
        "EnergyFullDesign": 76.0, "EnergyRate": 14.2, "Luminosity": 0.0, "Percentage": 78.0, "Temperature": 0.0,
        "Voltage": 15.6, "TimeToEmpty": dbus.Int64(11520), "TimeToFull": dbus.Int64(2400), "Model": "ASUS Battery",
        "NativePath": "BAT0", "Serial": "", "Vendor": "ASUSTeK", "State": dbus.UInt32(1 if CHARGING else 2),
        "BatteryLevel": dbus.UInt32(1), "Technology": dbus.UInt32(1), "Type": dbus.UInt32(2),
        "UpdateTime": dbus.UInt64(int(time.time())),
    }}


dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
system = dbus.SystemBus()
session = dbus.SessionBus()
keep = [
    UPower(system, UPOWER, "/org/freedesktop/UPower", {UPOWER: {"OnBattery": not CHARGING, "LidIsClosed": False}}),
    Battery(system, UPOWER, BATTERY, battery()),
    Battery(system, UPOWER, DISPLAY, battery()),
    Service(system, "net.hadess.PowerProfiles", "/net/hadess/PowerProfiles", {"net.hadess.PowerProfiles": {
        "ActiveProfile": "balanced",
        "Profiles": dbus.Array([{"Profile": p} for p in ("power-saver", "balanced", "performance")], signature="a{sv}"),
    }}),
    Service(session, "org.gnome.SettingsDaemon.Power", "/org/gnome/SettingsDaemon/Power", {
        "org.gnome.SettingsDaemon.Power.Screen": {"Brightness": dbus.Int32(64)},
    }),
]
print("mock: ready", flush=True)
GLib.MainLoop().run()
