# How galactica's services are shown on its dashboards (glance.nix and dradis.nix).
# A service missing here still appears, under "Other" with its own name.
{
  # Icons are Dashboard Icons (`di:`) names.
  meta = {
    # Media
    plex = {
      category = "Media";
      icon = "di:plex";
    };
    jellyfin = {
      category = "Media";
      icon = "di:jellyfin";
    };
    audiobookshelf = {
      category = "Media";
      icon = "di:audiobookshelf";
    };
    kavita = {
      category = "Media";
      icon = "di:kavita";
    };
    komga = {
      category = "Media";
      icon = "di:komga";
    };
    tautulli = {
      category = "Media";
      icon = "di:tautulli";
    };
    stash = {
      category = "Media";
      icon = "di:stash";
    };
    romm = {
      category = "Media";
      icon = "di:romm";
    };
    ohdio = {
      category = "Media";
      icon = "di:radio";
    };
    games = {
      category = "Media";
      icon = "di:retroarch";
    };
    mydia = {
      category = "Media";
      icon = "di:plex";
    };

    # Downloads
    transmission = {
      category = "Downloads";
      icon = "di:transmission";
    };
    qbittorrent = {
      category = "Downloads";
      icon = "di:qbittorrent";
    };
    jackett = {
      category = "Downloads";
      icon = "di:jackett";
    };
    autobrr = {
      category = "Downloads";
      icon = "di:autobrr";
    };
    bitmagnet = {
      category = "Downloads";
      icon = "di:bitmagnet";
    };
    flaresolverr = {
      category = "Downloads";
      icon = "di:flaresolverr";
    };
    pinchflat = {
      category = "Downloads";
      icon = "di:pinchflat";
    };
    headphones = {
      category = "Downloads";
      icon = "di:headphones";
    };

    # Management
    radarr = {
      category = "Management";
      icon = "di:radarr";
    };
    sonarr = {
      category = "Management";
      icon = "di:sonarr";
    };
    lidarr = {
      category = "Management";
      icon = "di:lidarr";
    };
    bazarr = {
      category = "Management";
      icon = "di:bazarr";
    };
    prowlarr = {
      category = "Management";
      icon = "di:prowlarr";
    };
    fileflows = {
      category = "Management";
      icon = "di:fileflows";
    };
    qui = {
      category = "Management";
      icon = "di:qbittorrent";
    };

    # Files
    syncthing = {
      category = "Files";
      icon = "di:syncthing";
    };
    resilio = {
      name = "Resilio Sync";
      category = "Files";
      icon = "di:resilio-sync";
    };
    filebrowser = {
      category = "Files";
      icon = "di:filebrowser";
    };
    filestash = {
      category = "Files";
      icon = "di:filestash";
    };
    opencloud = {
      category = "Files";
      icon = "di:owncloud";
    };
    cloud = {
      category = "Files";
      icon = "di:nextcloud";
    };
    transfer = {
      category = "Files";
      icon = "di:filebrowser";
    };

    # Photos
    immich = {
      category = "Photos";
      icon = "di:immich";
    };

    # Home / Automation
    hass = {
      name = "Home Assistant";
      category = "Home";
      icon = "di:home-assistant";
    };
    n8n = {
      category = "Home";
      icon = "di:n8n";
    };
    finance-tracker = {
      name = "Finance Tracker";
      category = "Home";
      icon = "di:firefly-iii";
    };
    actual = {
      name = "Actual Budget";
      category = "Home";
      icon = "di:actual-budget";
    };

    # Development
    forgejo = {
      category = "Development";
      icon = "di:forgejo";
    };
    ask = {
      name = "Ask";
      category = "Development";
      # Vane has no dashboard-icons entry (nor did perplexica); perplexity is
      # the closest match for what it is.
      icon = "di:perplexity";
    };
    ollama-api = {
      name = "Ollama API";
      category = "Development";
      icon = "di:ollama";
    };
    termix = {
      category = "Development";
      icon = "di:terminal";
    };

    # System
    grafana = {
      category = "System";
      icon = "di:grafana";
    };
    netdata = {
      category = "System";
      icon = "di:netdata";
    };
    beszel = {
      category = "System";
      icon = "di:beszel";
    };
    ntfy = {
      category = "System";
      icon = "di:ntfy";
    };

    # Security
    vault = {
      category = "Security";
      icon = "di:vaultwarden";
    };

    # Utilities
    stirling = {
      name = "Stirling PDF";
      category = "Utilities";
      icon = "di:stirling-pdf";
    };
    search = {
      category = "Utilities";
      icon = "di:searxng";
    };
    yarr = {
      name = "Yarr";
      category = "Utilities";
      icon = "di:rss";
    };

    # No icon of their own: the default, their name, falls back to a letter.
    cinephage = {
      category = "Management";
    };
    codeman = {
      category = "Development";
    };
    cylon-bot = {
      name = "Cylon Bot";
      category = "Home";
    };
    linkding = {
      category = "Utilities";
    };
    plab = {
      category = "Downloads";
    };
    stashfin = {
      category = "Media";
    };
    t3code = {
      name = "T3 Code";
      category = "Development";
    };
    webmail = {
      category = "Utilities";
    };
  };

  # Self-references and auth backends: not useful as links.
  hidden = ["home" "www" "auth" "dex" "users"];
}
