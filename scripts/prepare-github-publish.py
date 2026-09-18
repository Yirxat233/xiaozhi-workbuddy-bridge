from __future__ import annotations

import json
import os
import shutil
import stat
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "publish" / "xiaozhi-usb-active-wake-workbuddy"


def remove_readonly(function, path, _error) -> None:
    os.chmod(path, stat.S_IWRITE)
    function(path)


def copy_tree(source: Path, destination: Path, excluded: set[str] | None = None) -> None:
    excluded = excluded or set()
    shutil.copytree(
        source,
        destination,
        ignore=lambda _directory, names: [name for name in names if name in excluded],
    )


def main() -> None:
    if DESTINATION.exists():
        expected_parent = (ROOT / "publish").resolve()
        if DESTINATION.resolve().parent != expected_parent:
            raise SystemExit(f"Refusing to replace unexpected directory: {DESTINATION}")
        shutil.rmtree(DESTINATION, onexc=remove_readonly)
    DESTINATION.mkdir(parents=True)

    for name in (
        ".env.example",
        ".gitignore",
        "LOCAL_USB_GUIDE.md",
        "README.md",
        "package-lock.json",
        "package.json",
        "tsconfig.json",
    ):
        shutil.copy2(ROOT / name, DESTINATION / name)
    for name in ("public", "src", "tests"):
        copy_tree(ROOT / name, DESTINATION / name)

    scripts = DESTINATION / "scripts"
    scripts.mkdir()
    for source in (ROOT / "scripts").iterdir():
        if source.is_file() and source.name not in {
            "package-firmware-release.py",
            "prepare-github-publish.py",
        }:
            shutil.copy2(source, scripts / source.name)

    firmware = DESTINATION / "firmware" / "xiaozhi-esp32"
    copy_tree(
        ROOT / "fwb" / "src",
        firmware,
        excluded={".git", "build", "managed_components", "sdkconfig.old"},
    )
    shutil.copy2(ROOT / "fwb" / "build-firmware.ps1", DESTINATION / "firmware" / "build-firmware.ps1")

    source_manifest = ROOT / "firmware-flash-20260908" / "release" / "manifest.json"
    manifest = json.loads(source_manifest.read_text(encoding="utf-8"))
    firmware_name = next(
        name for name in manifest["files"]
        if name.endswith(".bin") and "/" not in name
    )
    source_name = next(name for name in manifest["files"] if name.endswith("-source.zip"))
    release = DESTINATION / "release"
    release.mkdir()
    shutil.copy2(source_manifest, release / "manifest.json")
    (release / "README.md").write_text(
        "# Firmware release\n\n"
        "Tag: `wb4`\n\n"
        "The GitHub Release contains the merged 16 MB-flash image and the complete firmware "
        "source archive. Flash the merged image at address `0x0`; doing so resets NVS. To "
        "preserve Wi-Fi and activation data, build locally and flash only `xiaozhi.bin` at "
        "`0x20000`.\n\n"
        f"Firmware SHA-256: `{manifest['files'][firmware_name]['sha256']}`\n\n"
        f"Source SHA-256: `{manifest['files'][source_name]['sha256']}`\n",
        encoding="utf-8",
    )
    (DESTINATION / ".gitattributes").write_text("* text=auto\n*.bin binary\n*.ogg binary\n", encoding="utf-8")
    print(DESTINATION)


if __name__ == "__main__":
    main()
