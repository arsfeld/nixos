# Pantheon's login and lock screen on Wayland (modules/desktop/pantheon-greeter):
# log in, check that no X server runs, lock, wait for the monitor to be turned
# off, wake it with a key, unlock. Also trips the greeter compositor's pointer
# locator, which aborted it upstream (elementary/gala#2987).
# It runs on inputs.nixpkgs (stable), whereas raider's greeter is built from unstable.
{pkgs, ...}: {
  name = "pantheon-greeter";
  enableOCR = true;

  nodes.machine = {
    imports = [
      "${pkgs.path}/nixos/tests/common/user-account.nix"
      (import ../modules/desktop/pantheon-greeter/default.nix).flake.modules.nixos.pantheon-greeter
    ];

    # Workaround ".gala-wrapped invoked oom-killer" (as upstream's test).
    virtualisation.memorySize = 3072;

    services.xserver.enable = true;
    services.desktopManager.pantheon.enable = true;

    environment.systemPackages = [pkgs.glib];
  };

  testScript = {nodes, ...}: let
    user = nodes.machine.users.users.alice;
    greeterUid = toString nodes.machine.users.users.lightdm.uid;
  in ''
    COMPOSITOR = "pgrep -u lightdm -f io.elementary.greeter-compositor"

    def as_greeter(cmd):
        return (
            "runuser -u lightdm -- env XDG_RUNTIME_DIR=/run/user/${greeterUid} "
            "DBUS_SESSION_BUS_ADDRESS=$(tr '\\0' '\\n' < /proc/$(pgrep -u lightdm -f greeter-session-manager | head -1)/environ"
            " | sed -n 's/^DBUS_SESSION_BUS_ADDRESS=//p') " + cmd
        )

    POWER = as_greeter(
        "gdbus call --session --dest org.gnome.Mutter.DisplayConfig"
        " --object-path /org/gnome/Mutter/DisplayConfig"
        " --method org.freedesktop.DBus.Properties.Get org.gnome.Mutter.DisplayConfig PowerSaveMode"
    )

    def check_wayland_greeter():
        machine.wait_until_succeeds(COMPOSITOR, timeout=60)
        sid = machine.succeed(
            "loginctl list-sessions --no-legend | awk '$3 == \"lightdm\" && /greeter/ {print $1}' | tail -1"
        ).strip()
        info = machine.succeed(f"loginctl show-session {sid} -p Type -p Class")
        assert "Type=wayland" in info and "Class=greeter" in info, info
        machine.fail("pgrep -x 'X|Xorg'")

    def wait_for_greeter_text():
        # Not wait_for_text: the greeter turns the monitor off after 60 s without
        # input, and on a busy CI runner one OCR pass takes longer than that, so
        # every later pass would read a black screen. A key press first lights it.
        for _ in range(20):
            machine.send_key("shift")
            machine.sleep(2)
            if any("${user.description}" in text for text in machine.get_screen_text_variants()):
                return
        raise Exception("the greeter never showed ${user.description}")

    def type_password():
        # The password entry may not be focused yet
        # (https://github.com/NixOS/nixpkgs/issues/211366).
        machine.sleep(5)
        machine.send_chars("${user.password}\n")

    machine.wait_for_unit("display-manager.service")

    with subtest("The login screen is a Wayland session"):
        check_wayland_greeter()
        wait_for_greeter_text()
        machine.screenshot("login")

    with subtest("The pointer locator does not take the greeter down"):
        pid = machine.succeed(COMPOSITOR)
        # Set in the greeter itself: it overwrites the key with each user's own.
        key = "org.gnome.desktop.interface locate-pointer"
        machine.succeed(as_greeter(f"gsettings set {key} true"))
        assert "true" in machine.succeed(as_greeter(f"gsettings get {key}"))
        machine.send_key("ctrl")
        machine.sleep(3)
        assert machine.succeed(COMPOSITOR) == pid, "the greeter compositor restarted"

    with subtest("Log in"):
        type_password()
        machine.wait_for_file("/run/user/${toString user.uid}/wayland-0", timeout=60)
        machine.wait_until_succeeds("pgrep -u alice -f io.elementary.wingpanel", timeout=60)
        machine.wait_until_fails(COMPOSITOR, timeout=60)
        machine.sleep(5)

    session = machine.succeed(
        "loginctl list-sessions --no-legend | awk '$3 == \"alice\" && $4 == \"seat0\" {print $1}'"
    ).strip()

    with subtest("Locking brings up a Wayland lock screen"):
        # Gala drops lock requests, without a word, until it has connected to the
        # session's services, which on a busy CI runner takes a while after login.
        machine.wait_until_succeeds(
            f"loginctl lock-session {session}; sleep 1;"
            f" loginctl show-session {session} -p LockedHint | grep yes",
            timeout=120,
        )
        # The session is now covered in black; input brings up the greeter.
        machine.send_key("shift")
        check_wayland_greeter()
        wait_for_greeter_text()
        machine.screenshot("locked")

    with subtest("The monitor goes off when idle and stays off"):
        # Reading the screen above can take longer than the idle time.
        machine.send_key("shift")
        machine.sleep(1)
        assert "<0>" in machine.wait_until_succeeds(POWER, timeout=60)
        machine.wait_until_succeeds(POWER + " | grep '<3>'", timeout=120)
        machine.sleep(12)
        machine.succeed(POWER + " | grep '<3>'")

    with subtest("A key turns it on again"):
        machine.send_key("shift")
        machine.wait_until_succeeds(POWER + " | grep '<0>'", timeout=10)
        wait_for_greeter_text()

    with subtest("Unlock returns to the same session"):
        type_password()
        machine.wait_until_fails(COMPOSITOR, timeout=60)
        machine.wait_until_succeeds(f"loginctl show-session {session} -p Active | grep yes", timeout=60)
        machine.wait_until_succeeds(f"loginctl show-session {session} -p LockedHint | grep no", timeout=60)
        machine.screenshot("unlocked")

    machine.fail("coredumpctl --json=short | grep greeter")
  '';
}
