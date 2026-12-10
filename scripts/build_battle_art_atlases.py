#!/usr/bin/env python3
"""Prepare the HPA-1312 battle art atlases from the generated originals.

Run from the repository root: python3 scripts/build_battle_art_atlases.py

- assets/wuxia/ink-portraits-battle-original.png -> static/images/wuxia/ink-portraits-battle.png
- assets/wuxia/ink-icons-battle-original.png     -> static/images/wuxia/ink-icons-battle.png
  Both sheets are resized to 2048x1024, the same 4 x 2 grid of 512 px cells as ink-portraits.png.
- assets/wuxia/ink-portrait-bandit-chief-original.png is resized to one 512 px cell and pasted
  into cell 6 of static/images/wuxia/ink-portraits.png. The script edits that atlas in place and
  only ever overwrites cell 6, so running it twice gives the same file.

The prompts and the cell order are in assets/wuxia/battle-art-prompts.txt.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "wuxia"
OUT = ROOT / "static" / "images" / "wuxia"

CELL = 512
COLUMNS = 4
SHEET_SIZE = (CELL * COLUMNS, CELL * 2)
BANDIT_CHIEF_CELL = 6


def resized(path: Path, size: tuple[int, int]) -> Image.Image:
    return Image.open(path).convert("RGB").resize(size, Image.LANCZOS)


def main() -> None:
    for original, runtime in (
        ("ink-portraits-battle-original.png", "ink-portraits-battle.png"),
        ("ink-icons-battle-original.png", "ink-icons-battle.png"),
    ):
        resized(ASSETS / original, SHEET_SIZE).save(OUT / runtime, optimize=True)

    village_path = OUT / "ink-portraits.png"
    village = Image.open(village_path).convert("RGB")
    if village.size != SHEET_SIZE:
        raise SystemExit(f"{village_path} is {village.size}, expected {SHEET_SIZE}")
    chief = resized(ASSETS / "ink-portrait-bandit-chief-original.png", (CELL, CELL))
    column, row = BANDIT_CHIEF_CELL % COLUMNS, BANDIT_CHIEF_CELL // COLUMNS
    village.paste(chief, (column * CELL, row * CELL))
    village.save(village_path, optimize=True)


if __name__ == "__main__":
    main()
