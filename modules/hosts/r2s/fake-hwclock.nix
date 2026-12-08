# The R2S has no RTC: restore the last saved time at boot so it is never back in 1970
# before NTP answers, and save it every 15 minutes and at shutdown. From
# github:EHfive/flakes (MIT, (c) 2022 Huang-Huang Bao), modules/fake-hwclock and
# packages/fake-hwclock, copied here so r2s does not need the whole flake as an input.
{
  configurations.nixos.r2s.module = {pkgs, ...}: let
    fakeHwClock = pkgs.writeShellScriptBin "fake-hwclock" ''
      export PATH="$PATH''${PATH:+:}${pkgs.coreutils}/bin"
      ${builtins.readFile ./_fake-hwclock.sh}
    '';
    bin = "${fakeHwClock}/bin/fake-hwclock";
  in {
    systemd.services.fake-hwclock = {
      description = "Restore system time on boot and save it on shutdown";
      after = ["multi-user.target"];
      wantedBy = ["multi-user.target"];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${bin} load";
        ExecStop = "${bin} save";
        RemainAfterExit = true;
      };
    };

    systemd.services.fake-hwclock-save = {
      description = "Periodically saves system time to file";
      after = ["fake-hwclock.service"];
      requires = ["fake-hwclock.service"];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${bin} save";
        StandardOutput = "null";
      };
    };

    systemd.timers.fake-hwclock-save = {
      description = "Periodically saves system time to file";
      after = ["fake-hwclock.service"];
      wantedBy = ["fake-hwclock.service"];
      timerConfig = {
        OnActiveSec = "15min";
        OnUnitActiveSec = "15min";
      };
    };

    system.activationScripts.fake-hwclock-save.text = ''
      echo "[fake-hwclock] synchronizing fake hardware clock"
      ${bin} save >/dev/null
      ${bin} load >/dev/null
    '';
  };
}
