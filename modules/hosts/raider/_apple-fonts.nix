# Apple's SF Pro, SF Compact, SF Mono (Nerd Font patched) and New York, extracted from the
# DMGs Apple publishes. Replaces the apple-fonts.nix flake input (12 lock nodes for four
# downloads). Apple's URLs are unversioned: when Apple ships a new DMG the hash below stops
# matching and the fetch fails, but the old one stays substitutable from cache.arsfeld.dev,
# so nothing breaks until someone updates the hash on purpose.
{
  fetchurl,
  stdenvNoCC,
  p7zip,
  nerd-font-patcher,
}: let
  dmg = name: hash:
    fetchurl {
      url = "https://devimages-cdn.apple.com/design/resources/download/${name}.dmg";
      inherit hash;
    };

  # The DMG holds a .pkg whose cpio Payload holds Library/Fonts.
  extract = {
    name,
    src,
    pkgName,
    nerd ? false,
  }:
    stdenvNoCC.mkDerivation {
      inherit name src;
      nativeBuildInputs =
        [p7zip]
        ++ (
          if nerd
          then [nerd-font-patcher]
          else []
        );
      unpackPhase = ''
        7z x $src >/dev/null
        [ -f 'Payload~' ] || 7z x './*/${pkgName}' >/dev/null
        7z x -tcpio 'Payload~' >/dev/null
      '';
      installPhase =
        if nerd
        then ''
          mkdir -p $out/share/fonts/opentype
          for f in Library/Fonts/*.otf; do
            nerd-font-patcher --no-progressbars -c -out $out/share/fonts/opentype "$f"
          done
        ''
        else ''
          mkdir -p $out/share/fonts/opentype $out/share/fonts/truetype
          cp Library/Fonts/*.otf $out/share/fonts/opentype/ 2>/dev/null || true
          cp Library/Fonts/*.ttf $out/share/fonts/truetype/ 2>/dev/null || true
        '';
    };
in {
  sf-pro = extract {
    name = "sf-pro";
    src = dmg "SF-Pro" "sha256-CtitFyghLPSBIGyYseX4r+bo2XPhTRw30SXW5Uma1u0=";
    pkgName = "SFProFontsPackage.pkg";
  };
  sf-compact = extract {
    name = "sf-compact";
    src = dmg "SF-Compact" "sha256-vdUBRbrITmSDsmYSctPF5bSn6Yf8F9LK6kDxsVIXr3A=";
    pkgName = "SFCompactFontsPackage.pkg";
  };
  sf-mono-nerd = extract {
    name = "sf-mono-nerd";
    src = dmg "SF-Mono" "sha256-bUoLeOOqzQb5E/ZCzq0cfbSvNO1IhW1xcaLgtV2aeUU=";
    pkgName = "SF Mono Fonts.pkg";
    nerd = true;
  };
  ny = extract {
    name = "ny";
    src = dmg "NY" "sha256-HC7ttFJswPMm+Lfql49aQzdWR2osjFYHJTdgjtuI+PQ=";
    pkgName = "NY Fonts.pkg";
  };
}
