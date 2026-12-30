# Boots Pantheon with the Control Center indicator
# (modules/desktop/pantheon-control-center.nix) and checks what the simulated
# services of its own preview cannot: that the real Wingpanel loads it, that the
# popover opens with the tiles a machine like this one should have, and
# that the panel survives it.
{pkgs, ...}: let
  wingpanelAction = pkgs.writeShellScriptBin "wingpanel-action" ''
    exec ${pkgs.glib.bin}/bin/gdbus call --session --dest org.elementary.wingpanel \
      --object-path /org/elementary/wingpanel --method org.gtk.Actions.Activate \
      "$1-indicator" "[<'session'>]" '{}'
  '';
in {
  name = "pantheon-control-center";
  enableOCR = true;

  nodes.machine = {...}: {
    imports = [
      ./pantheon-no-blank.nix
      (import ../modules/desktop/pantheon-control-center.nix).flake.modules.nixos.pantheon-control-center
    ];

    # Workaround ".gala-wrapped invoked oom-killer" (as upstream's test).
    virtualisation.memorySize = 2047;

    users.users.alice = {
      isNormalUser = true;
      uid = 1000;
      password = "foobar";
    };

    services.xserver.enable = true;
    services.desktopManager.pantheon.enable = true;
    services.displayManager = {
      defaultSession = "pantheon-wayland";
      autoLogin = {
        enable = true;
        user = "alice";
      };
    };
    services.power-profiles-daemon.enable = true;

    environment.systemPackages = [wingpanelAction];
  };

  testScript = {nodes, ...}: let
    user = nodes.machine.users.users.alice;
    bus = "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${toString user.uid}/bus";
    panel = "pgrep -f '(^|/)io\\.elementary\\.wingpanel$'";
    domain = "GLIB_DOMAIN=io.elementary.wingpanel.control-center";
  in ''
    def as_user(cmd):
        return machine.succeed(f"su - alice -c '${bus} {cmd}'")

    machine.wait_for_unit("display-manager.service")
    machine.wait_for_file("/run/user/${toString user.uid}/wayland-0")

    with subtest("Wingpanel loads the indicator"):
        machine.wait_until_succeeds("${panel}")
        machine.wait_until_succeeds("journalctl -b -q ${domain} | grep -q 'Control Center: ready'", timeout=120)
        machine.succeed("journalctl -b -q ${domain} | grep -q 'Control Center: hid Quick Settings'")
        panel_pid = machine.succeed("${panel}").strip()

    with subtest("The popover opens with its tiles"):
        as_user("wingpanel-action open")
        machine.wait_until_succeeds("journalctl -b -q ${domain} | grep -q 'Control Center: opened'")
        machine.wait_for_text("Do Not Disturb")
        machine.wait_for_text("Dark Style")
        machine.wait_for_text("Keep Awake")
        machine.sleep(2)
        machine.screenshot("control_center")

    with subtest("Every settings schema was found"):
        machine.fail("journalctl -b -q ${domain} | grep 'no setting'")

    with subtest("It closes and opens again"):
        as_user("wingpanel-action close")
        machine.sleep(1)
        as_user("wingpanel-action open")
        machine.wait_for_text("Do Not Disturb")

    with subtest("It logged no warning and the panel never restarted"):
        machine.fail("journalctl -b -q ${domain} -p warning | grep .")
        assert machine.succeed("${panel}").strip() == panel_pid, "wingpanel restarted"
  '';
}
