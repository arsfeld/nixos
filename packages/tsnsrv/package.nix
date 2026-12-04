{pkgs, ...}:
pkgs.buildGoModule {
  pname = "tsnsrv";
  version = "0.0.0";

  src = pkgs.lib.sourceFilesBySuffices (pkgs.lib.sources.cleanSource ./src) [
    ".go"
    ".mod"
    ".sum"
  ];

  vendorHash = "sha256-qMncnUr/VUidhyTfu9I7bIzQBuoiNPE3F7OHbmGXS9U=";

  subPackages = ["cmd/tsnsrv"];

  ldflags = ["-s" "-w"];

  meta = with pkgs.lib; {
    description = "Tailscale reverse proxy service";
    homepage = "https://github.com/arsfeld/tsnsrv";
    mainProgram = "tsnsrv";
  };
}
