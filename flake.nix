{
  inputs = {
    # Helper inputs of inputs (flake-parts, systems, home-manager, ...) follow ours to keep
    # flake.lock small. Their nixpkgs is a separate decision, made per input below.
    nixpkgs.url = "github:nixos/nixpkgs/nixos-26.11"; # Core nixpkgs - stable 26.11
    nixpkgs-unstable.url = "github:nixos/nixpkgs/nixos-unstable"; # Unstable packages for latest versions
    determinate.url = "https://flakehub.com/f/DeterminateSystems/determinate/*"; # Determinate Nix
    disko.url = "github:nix-community/disko"; # Declarative disk partitioning
    disko.inputs.nixpkgs.follows = "nixpkgs";
    sops-nix.url = "github:Mic92/sops-nix"; # sops-nix secret management
    sops-nix.inputs.nixpkgs.follows = "nixpkgs";
    home-manager.url = "github:nix-community/home-manager/release-26.11";
    home-manager.inputs.nixpkgs.follows = "nixpkgs";
    home-manager-unstable.url = "github:nix-community/home-manager"; # Unstable HM for hosts on nixpkgs-unstable
    nix-darwin.url = "github:nix-darwin/nix-darwin/nix-darwin-26.11"; # The Macs (darwinConfigurations)
    nix-darwin.inputs.nixpkgs.follows = "nixpkgs";
    home-manager-unstable.inputs.nixpkgs.follows = "nixpkgs-unstable";
    flake-parts.url = "github:hercules-ci/flake-parts"; # Flake framework for modular development
    flake-parts.inputs.nixpkgs-lib.follows = "nixpkgs";
    import-tree.url = "github:vic/import-tree"; # Loads every .nix file under modules/ as a flake-parts module
    git-hooks.url = "github:cachix/git-hooks.nix"; # Git hooks framework
    git-hooks.inputs.nixpkgs.follows = "nixpkgs";
    nix-flatpak.url = "github:gmodena/nix-flatpak"; # Flatpak support for NixOS
    nix-index-database.url = "github:nix-community/nix-index-database"; # Faster command-not-found
    nix-index-database.inputs.nixpkgs.follows = "nixpkgs";
    vpn-confinement.url = "github:Maroka-chan/VPN-Confinement"; # VPN namespace confinement for services
    # Chaotic-Nyx: CachyOS kernel (BORE scheduler) and bleeding-edge Mesa et al.
    # Deliberately does NOT follow our nixpkgs — the nyxpkgs-unstable cache is
    # keyed to its own lock, and a `follows` makes every package a local build.
    chaotic.url = "github:chaotic-cx/nyx/nyxpkgs-unstable";
    chaotic.inputs.home-manager.follows = "home-manager-unstable"; # only its HM module uses it
    det-nix-eval-jobs.url = "https://flakehub.com/f/DeterminateSystems/nix-eval-jobs/*"; # Determinate Nix eval-jobs
    det-nix-eval-jobs.inputs.nix.follows = "determinate/nix"; # the nix it links is the one we run
    llm-agents.url = "github:numtide/llm-agents.nix"; # AI coding agents and development tools
    llm-agents.inputs.flake-parts.follows = "flake-parts";
    niks3.url = "github:Mic92/niks3"; # S3-backed binary cache coordinator (nixosModules not in nixpkgs)
    niks3.inputs.nixpkgs.follows = "nixpkgs";
    # Hermes for the board's creature (cylon-bot-voice.nix). A fast-moving project whose
    # toolset semantics have changed between releases: the weekly `nix flake update` moves it, so
    # re-check `GET /v1/toolsets` after every bump. Does not follow our nixpkgs: it builds its own
    # python closure against its own lock.
    hermes-agent.url = "github:NousResearch/hermes-agent";
    hermes-agent.inputs.flake-parts.follows = "flake-parts";
    hermes-agent.inputs.home-manager.follows = "home-manager-unstable";
    # RecompLauncher (raider): its own flake packages it; we apply its overlay to raider's pkgs.
    recomplauncher.url = "github:elripalda/RecompLauncher";
    recomplauncher.inputs.nixpkgs.follows = "nixpkgs-unstable";
    terranix.url = "github:terranix/terranix"; # Nix DSL for OpenTofu/Terraform configuration
    terranix.inputs.nixpkgs.follows = "nixpkgs";
    terranix.inputs.flake-parts.follows = "flake-parts";
    terranix.inputs.import-tree.follows = "import-tree";
    terranix.inputs.systems.follows = "llm-agents/systems";
    # ESP-IDF toolchain for firmware/cylon-bot (nixpkgs has none). Does NOT follow our nixpkgs:
    # its IDF build is pinned against its own lock.
    nixpkgs-esp-dev.url = "github:mirrexagon/nixpkgs-esp-dev";
    nixpkgs-esp-dev.inputs.flake-utils.inputs.systems.follows = "llm-agents/systems";
    # Espressif's Rust (Xtensa) toolchain for the board firmware, fetched by fixed hash. Not a flake
    # input on purpose: its own flake points at itself with a path: input, so only package.nix is used.
    esp-rs-nix = {
      url = "github:leighleighleigh/esp-rs-nix";
      flake = false;
    };
  };

  # Every .nix file under modules/ is a flake-parts module, except paths with a
  # `/_` component. See modules/flake/ for the flake's own wiring.
  outputs = inputs: inputs.flake-parts.lib.mkFlake {inherit inputs;} (inputs.import-tree ./modules);
}
