#!/usr/bin/env python3
"""Pack the released male motion sheets into V64 renderer atlases."""
from __future__ import annotations

import argparse
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

CELL = 181
WEAPONS = ("hwandō", "bell", "bow", "spear", "fan", "gourd")
DIRECTIONS = ("south", "southeast", "east", "northeast", "north", "northwest", "west", "southwest")


def pack(images: list[Image.Image]) -> Image.Image:
    if not images or any(image.size != (CELL * 8, CELL * 6) for image in images):
        raise ValueError("Motion sheets must be 1448×1086 (6 weapons × 8 directions at 181px)")
    atlas = Image.new("RGBA", (CELL * len(images), CELL * 6 * 8), (0, 0, 0, 0))
    for frame, image in enumerate(images):
        for weapon in range(6):
            for direction in range(8):
                tile = image.crop((direction * CELL, weapon * CELL, (direction + 1) * CELL, (weapon + 1) * CELL))
                atlas.paste(tile, (frame * CELL, (weapon * 8 + direction) * CELL))
    return atlas


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path, help="SINMYODAM_MALE_MOTIONS.zip")
    parser.add_argument("--out", type=Path, default=Path("client/assets/motions/male"))
    args = parser.parse_args()
    base = "SINMYODAM_MALE_MOTIONS/"
    phases = {
        "idle": ["male_idle_master_6weapons_8dir.png"],
        "walk": [f"male_walk_phase_0{i}_{phase}.png" for i, phase in enumerate(("contact", "passing", "opposite_contact", "return"), 1)],
        "attack": [f"male_attack_phase_0{i}_{phase}.png" for i, phase in enumerate(("ready", "strike", "followthrough", "recovery"), 1)],
        "hit": ["male_hit_phase_01_impact.png", "male_hit_phase_02_recover.png"],
    }
    args.out.mkdir(parents=True, exist_ok=True)
    with ZipFile(args.archive) as archive:
        available = set(archive.namelist())
        if base + "README.txt" not in available:
            raise ValueError("The archive README is missing")
        for action, names in phases.items():
            images = [Image.open(archive.open(base + name)).convert("RGBA") for name in names]
            pack(images).save(args.out / f"{action}.webp", "WEBP", quality=94, method=4)
    (args.out / "README.txt").write_text(
        "Generated from the male motion release. Weapon rows: " + ", ".join(WEAPONS)
        + ". Direction columns: " + ", ".join(DIRECTIONS)
        + ". Packed atlas rows are weapon-major, then direction; frames remain in README phase order.\n",
        encoding="utf-8",
    )
    for path in sorted(args.out.glob("*.webp")):
        with Image.open(path) as image:
            print(f"{path}: {image.width}x{image.height}, {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
