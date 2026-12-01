# plab helpers. Run inside `nix develop` (sops).

# Deploy the sprite embed endpoint (packages/plab/modal/embed.py) to Modal. The Modal
# credentials come from raider.yaml, and the endpoint's bearer token from galactica.yaml
# (where plab reads it), pushed into the Modal secret `plab-embed` before each deploy.
embed-deploy:
    #!/usr/bin/env bash
    set -euo pipefail
    cd "{{ justfile_directory() }}"
    MODAL_TOKEN_ID="$(sops -d --extract '["modal-token-id"]' secrets/sops/raider.yaml)"
    MODAL_TOKEN_SECRET="$(sops -d --extract '["modal-token-secret"]' secrets/sops/raider.yaml)"
    export MODAL_TOKEN_ID MODAL_TOKEN_SECRET
    env_file="$(mktemp)"
    trap 'rm -f "$env_file"' EXIT
    chmod 600 "$env_file"
    # Assigned first so `set -e` sees a failed decrypt; an empty or malformed token would
    # otherwise be uploaded and the endpoint would answer anyone.
    token="$(sops -d --extract '["plab-embed-token"]' secrets/sops/galactica.yaml)"
    if [[ ! "$token" =~ ^[0-9a-f]{64}$ ]]; then
        echo "plab-embed-token in galactica.yaml is not 64 hex chars; refusing to deploy" >&2
        exit 1
    fi
    printf 'PLAB_EMBED_TOKEN=%s\n' "$token" > "$env_file"
    unset token
    uvx --with python-dotenv modal==1.7.0 secret create --force plab-embed --from-dotenv "$env_file"
    rm -f "$env_file"
    uvx modal==1.7.0 deploy packages/plab/modal/embed.py
