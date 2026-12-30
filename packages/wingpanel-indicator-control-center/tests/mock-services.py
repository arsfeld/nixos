"""Simulated services for tests/preview.vala, on the private buses that
tests/preview.sh starts: a laptop on battery with Wi-Fi, Bluetooth, power
modes, backlights and a player. Every write is kept, so the panel follows its
own clicks, and logged as `mock: <what>`, which is what to look for after a click.
"""

import os
import subprocess
import sys

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

# Not imported from dbusmock: that replaces how dbus-python finds the methods below.
MOCK = "org.freedesktop.DBus.Mock"
PROPS = "org.freedesktop.DBus.Properties"


def log(*what):
    print("mock:", *what, flush=True)


class Service(dbus.service.Object):
    """Properties of any number of interfaces, plus methods that only log."""

    def __init__(self, bus, name, path, props, after=None):
        self.busname = dbus.service.BusName(name, bus)
        super().__init__(self.busname, path)
        self.props = props
        self.after = after

    @dbus.service.method(PROPS, in_signature="ss", out_signature="v")
    def Get(self, iface, prop):
        return self.props[iface][prop]

    @dbus.service.method(PROPS, in_signature="s", out_signature="a{sv}")
    def GetAll(self, iface):
        return self.props.get(iface, {})

    @dbus.service.method(PROPS, in_signature="ssv")
    def Set(self, iface, prop, value):
        log("set", prop, value)
        self.change(iface, prop, value)

    @dbus.service.signal(PROPS, signature="sa{sv}as")
    def PropertiesChanged(self, iface, changed, invalidated):
        pass

    def change(self, iface, prop, value):
        self.props[iface][prop] = value
        self.PropertiesChanged(iface, {prop: value}, [])


PLAYER = "org.mpris.MediaPlayer2.Player"


class Player(Service):
    @dbus.service.method(PLAYER)
    def PlayPause(self):
        log("PlayPause")
        playing = self.props[PLAYER]["PlaybackStatus"] == "Playing"
        self.change(PLAYER, "PlaybackStatus", "Paused" if playing else "Playing")

    @dbus.service.method(PLAYER)
    def Next(self):
        log("Next")


class SessionManager(Service):
    IFACE = "org.gnome.SessionManager"

    @dbus.service.method(IFACE, in_signature="susu", out_signature="u")
    def Inhibit(self, app, xid, reason, flags):
        log("Inhibit", flags)
        return dbus.UInt32(7)

    @dbus.service.method(IFACE, in_signature="u")
    def Uninhibit(self, cookie):
        log("Uninhibit", cookie)

    @dbus.service.method(IFACE, in_signature="u")
    def Logout(self, mode):
        log("Logout")

    @dbus.service.method(IFACE)
    def Shutdown(self):
        log("Shutdown")


class ScreenSaver(Service):
    @dbus.service.method("org.gnome.ScreenSaver")
    def Lock(self):
        log("Lock")


def template(name, parameters):
    subprocess.Popen([sys.executable, "-m", "dbusmock", "--system", "--template", name, "-p", parameters],
                     stdout=sys.stderr)


dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
system = dbus.SystemBus()
session = dbus.SessionBus()

template("networkmanager", '{"WirelessEnabled": true}')
template("bluez5", "{}")
for name in ("org.freedesktop.NetworkManager", "org.bluez"):
    while not system.name_has_owner(name):
        GLib.usleep(50000)

nm = dbus.Interface(system.get_object("org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager"), MOCK)
wifi = nm.AddWiFiDevice("wlan0", "wlp2s0", 100)
points = [("home", "Maple Street", 82, 0x100), ("home5", "Maple Street", 64, 0x100), ("cafe", "Cafe Guest", 58, 0),
          ("n", "A neighbour with a really long network name", 45, 0x100), ("p", "Printer Setup", 22, 0x100)]
paths = {key: nm.AddAccessPoint(wifi, key, ssid, "00:23:F8:7E:12:B%d" % i, 2, 2425, 5400, strength, security)
         for i, (key, ssid, strength, security) in enumerate(points)}
saved = nm.AddWiFiConnection(wifi, "home_conn", "Maple Street", "wpa-psk")
nm.AddActiveConnection([wifi], saved, paths["home"], "act1", 2)
device = dbus.Interface(system.get_object("org.freedesktop.NetworkManager", wifi), MOCK)
device.AddProperty("org.freedesktop.NetworkManager.Device", "Capabilities", dbus.UInt32(3))
device.AddProperty("org.freedesktop.NetworkManager.Device.Wireless", "ActiveAccessPoint", dbus.ObjectPath(paths["home"]))

bluez = dbus.Interface(system.get_object("org.bluez", "/org/bluez"), MOCK)
bluez_mock = dbus.Interface(system.get_object("org.bluez", "/org/bluez"), "org.bluez.Mock")
bluez_mock.AddAdapter("hci0", "laptop")
for address, name in (("11:22:33:44:55:66", "Pixel Buds"), ("11:22:33:44:55:67", "MX Master 3")):
    bluez_mock.AddDevice("hci0", address, name)
    bluez_mock.PairDevice("hci0", address)
bluez_mock.ConnectDevice("hci0", "11:22:33:44:55:66")

GSD = "org.gnome.SettingsDaemon.Power"
keep = [
    Service(session, GSD, "/org/gnome/SettingsDaemon/Power", {
        GSD + ".Screen": {"Brightness": dbus.Int32(64)},
        GSD + ".Keyboard": {"Brightness": dbus.Int32(33), "Steps": dbus.Int32(4)},
    }),
    Service(system, "net.hadess.PowerProfiles", "/net/hadess/PowerProfiles", {"net.hadess.PowerProfiles": {
        "ActiveProfile": "balanced",
        "Profiles": dbus.Array([{"Profile": p} for p in ("power-saver", "balanced", "performance")], signature="a{sv}"),
    }}),
    Service(system, "org.freedesktop.UPower", "/org/freedesktop/UPower", {"org.freedesktop.UPower": {"OnBattery": True}}),
    Service(system, "org.freedesktop.UPower", "/org/freedesktop/UPower/devices/DisplayDevice", {"org.freedesktop.UPower.Device": {
        "IsPresent": True, "Percentage": 78.0, "State": dbus.UInt32(2), "TimeToEmpty": dbus.Int64(11520), "TimeToFull": dbus.Int64(0),
    }}),
    SessionManager(session, SessionManager.IFACE, "/org/gnome/SessionManager", {}),
    ScreenSaver(session, "org.gnome.ScreenSaver", "/org/gnome/ScreenSaver", {}),
    Player(session, "org.mpris.MediaPlayer2.demo", "/org/mpris/MediaPlayer2", {
        "org.mpris.MediaPlayer2": {"Identity": "Demo Player", "DesktopEntry": "demo"},
        PLAYER: {"PlaybackStatus": "Playing", "CanGoNext": True, "CanGoPrevious": False, "Metadata": dbus.Dictionary({
            "xesam:title": "Clair de lune", "xesam:artist": dbus.Array(["Claude Debussy"], signature="s"),
            "mpris:artUrl": os.environ.get("MOCK_ART", "")}, signature="sv")},
    }),
]
log("ready")
GLib.MainLoop().run()
