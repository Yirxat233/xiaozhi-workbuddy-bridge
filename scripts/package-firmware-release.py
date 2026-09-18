from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "fwb" / "src"
BUILD = SOURCE / "build"
RELEASE = ROOT / "firmware-flash-20260908" / "release"
VERSION = "2.2.3-taiji-pdm-wb4"
STEM = "xiaozhi-2.2.3-taiji-pi-s3-v2-active-speak-workbuddy-wb4"


def digest(path: Path) -> dict[str, int | str]:
    return {
        "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


def main() -> None:
    RELEASE.mkdir(parents=True, exist_ok=True)
    merged = RELEASE / f"{STEM}.bin"
    source_zip = RELEASE / f"{STEM}-source.zip"
    shutil.copy2(BUILD / "merged-binary.bin", merged)
    shutil.copy2(ROOT / "LOCAL_USB_GUIDE.md", RELEASE / "LOCAL_USB_GUIDE.md")

    segment_sources = {
        "segments/bootloader/bootloader.bin": BUILD / "bootloader" / "bootloader.bin",
        "segments/partition_table/partition-table.bin": BUILD / "partition_table" / "partition-table.bin",
        "segments/ota_data_initial.bin": BUILD / "ota_data_initial.bin",
        "segments/xiaozhi.bin": BUILD / "xiaozhi.bin",
        "segments/generated_assets.bin": BUILD / "generated_assets.bin",
        "segments/flasher_args.json": BUILD / "flasher_args.json",
    }
    for relative, source in segment_sources.items():
        destination = RELEASE / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)

    excluded_dirs = {".git", "build", "managed_components"}
    with ZipFile(source_zip, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(SOURCE.rglob("*")):
            relative = path.relative_to(SOURCE)
            if path.is_dir() or excluded_dirs.intersection(relative.parts) or path.name == "sdkconfig.old":
                continue
            archive.write(path, (Path("xiaozhi-esp32") / relative).as_posix())
        archive.write(ROOT / "fwb" / "build-firmware.ps1", "build-firmware.ps1")

    release_files = [
        Path("LOCAL_USB_GUIDE.md"),
        *map(Path, segment_sources),
        Path("upstream-pr-1939.diff"),
        source_zip.relative_to(RELEASE),
        merged.relative_to(RELEASE),
    ]
    manifest = {
        "version": VERSION,
        "hardware": "JC3636W518 V2 / taiji-pi-s3-pdm / 16MB flash / 8MB PSRAM",
        "esp_idf": "5.5.2",
        "base": "https://github.com/78/xiaozhi-esp32/tree/v2.2.3",
        "active_speak_pr": "https://github.com/78/xiaozhi-esp32/pull/1939",
        "pr_head": "16144bb612fe17a5c689be64094b9a9cfff7123b",
        "usb_mode": "host audio input -> official xiaozhi.me conversation -> cloud TTS",
        "merged_flash_address": "0x0",
        "merged_resets_nvs": True,
        "actual_flash_preserved_nvs": True,
        "files": {path.as_posix(): digest(RELEASE / path) for path in release_files},
    }
    (RELEASE / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"firmware": digest(merged), "source": digest(source_zip)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
