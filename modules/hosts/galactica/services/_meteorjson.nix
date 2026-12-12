# Python package overrides that replace orjson with meteorjson, Trail of Bits' fork.
#
# On 2026-12-10 Trail of Bits disclosed critical, unpatched vulnerabilities in orjson
# (arbitrary code execution when serializing untrusted data, tampered results when
# parsing it): https://blog.trailofbits.com/2026/12/10/unpatched-critical-vulnerabilities-in-orjson/
# Home Assistant 2026.12.2 fixes it by switching to meteorjson. Stable nixpkgs has
# 2026.11.3, so until a fixed Home Assistant reaches the channel galactica uses, this
# makes `import orjson` load meteorjson in every Python package set on galactica
# (applied as a pythonPackagesExtensions overlay from home-assistant.nix).
#
# meteorjson is packaged as in nixpkgs master. The `orjson` package below is
# meteorjson's own orjson-compat alias module (`_meteorjson_orjson/orjson`), installed
# under the name orjson so every dependency's `import orjson` gets meteorjson without
# the .pth import hook upstream uses. It carries orjson's distribution name and the
# version it replaces, so the runtime-deps checks of packages that pin orjson still pass.
#
# Delete this file, and the overlay in home-assistant.nix, once galactica's
# home-assistant is 2026.12.2 or later.
self: super: let
  meteorjson = self.buildPythonPackage rec {
    pname = "meteorjson";
    version = "3.13.0";
    pyproject = true;

    src = self.pkgs.fetchFromGitHub {
      owner = "trailofbits";
      repo = "meteorjson";
      tag = "v${version}";
      hash = "sha256-NqBn9pSzHWKkMtzb1Ck7KUdK+Ea/t4bvIbz2vuGrqnU=";
    };

    cargoDeps = self.pkgs.rustPlatform.fetchCargoVendor {
      inherit pname version src;
      hash = "sha256-UsBdRcU6YmRNJOQ9KPR182Xvf3cLsyNrt3Jnp6Y2JLQ=";
    };

    nativeBuildInputs = with self.pkgs.rustPlatform; [
      cargoSetupHook
      maturinBuildHook
    ];

    pythonImportsCheck = ["meteorjson"];
  };
in {
  inherit meteorjson;

  orjson = self.buildPythonPackage {
    pname = "orjson";
    inherit (super.orjson) version;
    pyproject = true;

    src = self.pkgs.runCommand "orjson-meteorjson-src" {} ''
      mkdir -p $out/orjson
      cp ${meteorjson.src}/orjson-compat/_meteorjson_orjson/orjson/__init__.py $out/orjson/
      cat > $out/pyproject.toml <<EOF
      [project]
      name = "orjson"
      version = "${super.orjson.version}"
      [build-system]
      requires = ["setuptools"]
      build-backend = "setuptools.build_meta"
      [tool.setuptools]
      packages = ["orjson"]
      EOF
    '';

    build-system = [self.setuptools];
    dependencies = [meteorjson];

    # The alias module replaces itself with meteorjson in sys.modules.
    pythonImportsCheck = ["orjson"];
  };
}
