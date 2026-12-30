# Boots Pantheon with Pantheon Search (modules/desktop/pantheon-search.nix) and
# checks what a private headless Gala cannot: that the session starts the
# service with an environment that lets it watch the clipboard, that Gala's own
# keys reach it, and that Wingpanel loads the button and hides the stock menu.
{pkgs, ...}: {
  name = "pantheon-search";
  enableOCR = true;

  nodes.machine = {...}: {
    imports = [
      ./pantheon-no-blank.nix
      (import ../modules/desktop/pantheon-search.nix).flake.modules.nixos.pantheon-search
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

    environment.systemPackages = [pkgs.wl-clipboard];
  };

  testScript = {nodes, ...}: let
    user = nodes.machine.users.users.alice;
    env = "XDG_RUNTIME_DIR=/run/user/${toString user.uid} WAYLAND_DISPLAY=wayland-0 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${toString user.uid}/bus";
    log = "journalctl -b -q GLIB_DOMAIN=pantheon-search";
  in ''
    def as_user(cmd):
        return machine.succeed(f"su - alice -c '${env} {cmd}'")

    def wait_for_log(text, count=1):
        machine.wait_until_succeeds(f"test $(${log} | grep -c '{text}') -ge {count}", timeout=180)

    machine.wait_for_unit("display-manager.service")
    machine.wait_for_file("/run/user/${toString user.uid}/wayland-0")

    with subtest("The session starts the service, and it can watch the clipboard"):
        wait_for_log("Ready")
        wait_for_log("Clipboard history: watching")

    with subtest("Wingpanel shows its button and not the stock menu"):
        wait_for_log("Search: hid the applications menu")

    with subtest("Super+Space opens it, and it finds an app"):
        machine.send_key("meta_l-spc")
        wait_for_log("Opened")
        machine.sleep(2)
        machine.send_chars("calc")
        machine.wait_for_text("Calculator")
        machine.screenshot("search")
        machine.send_key("esc")
        machine.send_key("esc")
        wait_for_log("Closed")

    with subtest("Super+V opens the clipboard history, without what is marked secret"):
        as_user("wl-copy --sensitive hunter2hunter2")
        machine.sleep(2)
        as_user("wl-copy marmalade")
        machine.sleep(2)
        machine.send_key("meta_l-v")
        wait_for_log("Opened", 2)
        machine.wait_for_text("marmalade")
        machine.screenshot("clipboard")
        machine.fail("grep -r hunter2hunter2 /run/user/${toString user.uid}/pantheon-search")
        machine.send_key("esc")
        wait_for_log("Closed", 2)
  '';
}
