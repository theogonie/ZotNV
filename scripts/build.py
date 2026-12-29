#!/usr/bin/env python3
"""Build the reproducible ZotNV XPI with the Python standard library."""
# Run as python3 scripts/build.py, from anywhere. The version is read from
# manifest.json; tests/runtime/run.py calls this before it installs the plugin.
import hashlib
import json
from pathlib import Path
import zipfile

# The plugin's folder, and the files that go in the package. A unit test
# checks that every file the plugin loads is listed here.
ROOT = Path(__file__).resolve().parents[1]
RUNTIME_FILES = (
    "bootstrap.js",
    "content/notes.js",
    "content/notes.xhtml",
    "elsewhere.js",
    "explorer.css",
    "explorer.js",
    "highlight.js",
    "icons/icon-48.png",
    "icons/icon-96.png",
    "locale/en-US/note-explorer.ftl",
    "locale/fr-FR/note-explorer.ftl",
    "manifest.json",
    "markdown.js",
    "page.js",
    "panel.js",
    "prefs.js",
    "prefs.xhtml",
    "search.js",
    "store.js",
    "strings.js",
)
# Where the versions are published: the XPI of each, and the updates.json
# that tells Zotero which version is the latest.
RELEASES = "https://github.com/theogonie/ZotNV/releases"


# Adds one file to the archive with a fixed date and fixed permissions, so
# that the same sources always give the same XPI, byte for byte, and so the
# same checksum.
def add_file(archive, path, name):
    info = zipfile.ZipInfo(name, (2026, 12, 18, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    archive.writestr(info, path.read_bytes())


# Writes dist/ZotNV-<version>.xpi, SHA256SUMS.txt and updates.json, after
# checking that the manifest says what a release needs.
def build():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    app = manifest["applications"]["zotero"]
    for key in ("id", "update_url", "strict_min_version", "strict_max_version"):
        assert app.get(key), f"Missing required Zotero manifest field: {key}"
    assert app["update_url"] == f"{RELEASES}/latest/download/updates.json", "Unexpected update URL"
    version = manifest["version"]
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    target = dist / f"ZotNV-{version}.xpi"
    with zipfile.ZipFile(target, "w") as archive:
        for name in sorted(RUNTIME_FILES):
            add_file(archive, ROOT / name, name)
        add_file(archive, ROOT / "LICENSE", "LICENSE")
    # Read back: the archive is sound, and holds the files meant and no other.
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        assert set(archive.namelist()) == set(RUNTIME_FILES) | {"LICENSE"}
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    (dist / "SHA256SUMS.txt").write_text(f"{digest}  {target.name}\n")
    # What Zotero reads, at the update URL, to learn that a new version exists.
    updates = {"addons": {app["id"]: {"updates": [{
        "version": version,
        "update_link": f"{RELEASES}/download/v{version}/{target.name}",
        "update_hash": f"sha256:{digest}",
        "applications": {"zotero": {
            "strict_min_version": app["strict_min_version"],
            "strict_max_version": app["strict_max_version"],
        }},
    }]}}}
    (dist / "updates.json").write_text(json.dumps(updates, indent=2) + "\n")
    print(f"Built {target.name} ({target.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
