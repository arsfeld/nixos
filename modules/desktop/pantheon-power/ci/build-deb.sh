#!/bin/sh
# Builds the .deb in elementary OS 8 (ghcr.io/elementary/docker:circe-stable)
# and leaves it in ./dist with its version in dist/VERSION. Run from this
# directory; .github/workflows/pantheon-power-deb.yml does. As _package.nix, it
# adds our files and patch to elementary's release.
set -eu

# The last release for GTK 3, which is what Wingpanel in elementary OS 8 loads.
upstream=8.0.2
commit=4aaf2fda76cbf09b953fe916cb1480a0a715b780

export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq --no-install-recommends devscripts equivs lintian patch >/dev/null

here=$PWD
# Every commit sorts after the last: elementary's version, commit time (UTC), commit.
date=$(TZ=UTC git log -1 --format=%cd --date=format-local:%Y%m%d%H%M%S)
version="$upstream+git$date.$(git rev-parse --short=8 HEAD)"

work=$(mktemp -d)
git clone -q --depth 1 --branch "$upstream" https://github.com/elementary/wingpanel-indicator-power "$work/source" 2>/dev/null
cd "$work/source"
[ "$(git rev-parse HEAD)" = "$commit" ] || { echo "tag $upstream moved to $(git rev-parse HEAD)" >&2; exit 1; }
rm -rf .git
patch -p1 <"$here/indicator.patch"
mkdir -p src/Stats/tests
cp "$here"/*.vala src/Stats/
cp "$here/tests/TestReadings.vala" src/Stats/tests/
cp -r "$here/debian" .

DEBEMAIL="alex@rosenfeld.one" DEBFULLNAME="Alexandre Rosenfeld" \
  dch --newversion "$version" --distribution noble --force-distribution \
  "Build of $(git -C "$here" rev-parse HEAD)."
mk-build-deps --install --remove --tool 'apt-get -y -qq --no-install-recommends' debian/control >/dev/null
# The unit tests (meson test) run in dh_auto_test.
dpkg-buildpackage -b -us -uc

mkdir -p "$here/dist"
mv "$work"/*.deb "$here/dist/"
echo "$version" >"$here/dist/VERSION"
lintian --allow-root --info "$here"/dist/*.deb || echo "lintian reported issues (not fatal)"
