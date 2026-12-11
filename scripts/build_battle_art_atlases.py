#!/usr/bin/env python3
"""Prepare the HPA-1312 battle art atlases from the generated originals.

Run from the repository root: python3 scripts/build_battle_art_atlases.py

- assets/wuxia/ink-portraits-battle-original.png -> static/images/wuxia/ink-portraits-battle.png
- assets/wuxia/ink-icons-battle-original.png     -> static/images/wuxia/ink-icons-battle.png
  Both sheets are resized to 2048x1024, the same 4 x 2 grid of 512 px cells as ink-portraits.png.
- assets/wuxia/ink-icon-monk-staff-original.png is resized to one 512 px cell and pasted into
  cell 1 of ink-icons-battle.png, replacing the first sheet's staff, which read as a sword in the
  HUD circle.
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
MONK_STAFF_CELL = 1


def resized(path: Path, size: tuple[int, int]) -> Image.Image:
    with Image.open(path) as source:
        return source.convert("RGB").resize(size, Image.LANCZOS)


def paste_cell(sheet: Image.Image, original: Path, index: int) -> None:
    """Resize one single-image original to a cell and paste it over cell `index` of the sheet."""
    cell = resized(original, (CELL, CELL))
    sheet.paste(cell, ((index % COLUMNS) * CELL, (index // COLUMNS) * CELL))


def main() -> None:
    resized(ASSETS / "ink-portraits-battle-original.png", SHEET_SIZE).save(
        OUT / "ink-portraits-battle.png", optimize=True
    )

    icons = resized(ASSETS / "ink-icons-battle-original.png", SHEET_SIZE)
    paste_cell(icons, ASSETS / "ink-icon-monk-staff-original.png", MONK_STAFF_CELL)
    icons.save(OUT / "ink-icons-battle.png", optimize=True)

    village_path = OUT / "ink-portraits.png"
    # Load fully and close the file before saving over it in place.
    with Image.open(village_path) as source:
        village = source.convert("RGB")
    if village.size != SHEET_SIZE:
        raise SystemExit(f"{village_path} is {village.size}, expected {SHEET_SIZE}")
    paste_cell(village, ASSETS / "ink-portrait-bandit-chief-original.png", BANDIT_CHIEF_CELL)
    village.save(village_path, optimize=True)


if __name__ == "__main__":
    main()
