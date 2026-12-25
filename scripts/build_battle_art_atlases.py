#!/usr/bin/env python3
"""Build the HUD atlases from the generated originals.

Run from the repository root: python3 scripts/build_battle_art_atlases.py

Inputs (DVC-tracked):
- assets/wuxia/hud-anime/portraits/<name>.png (15 bust portraits)
- assets/wuxia/hud-anime/icons/<name>.png     (15 icons)
- assets/wuxia/ink-icons-seals-and-strikes-original.png (3 x 3 ink icons)

Outputs (RGB PNGs with four columns of 512 px cells):
- static/images/wuxia/ink-portraits.png        (cells 0-6, cell 7 plain cream)
- static/images/wuxia/ink-portraits-battle.png (cells 0-7)
- static/images/wuxia/ink-icons.png            (cells 0-6, cell 7 plain cream)
- static/images/wuxia/ink-icons-battle.png     (cells 0-16, cells 17-19 plain cream)
- static/images/wuxia/hud-atlas.png            (cell 0 Initiate portrait, cells 1-7 village icons)

Exact prompts and cell order live in assets/wuxia/{anime-hud,battle-art}-prompts.txt.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "wuxia"
ANIME = ASSETS / "hud-anime"
PORTRAITS = ANIME / "portraits"
ICONS = ANIME / "icons"
OUT = ROOT / "static" / "images" / "wuxia"

CELL = 512
COLUMNS = 4
ROWS = 2
SHEET_SIZE = (CELL * COLUMNS, CELL * ROWS)
BLANK_BG = (0xF1, 0xE8, 0xD5)

VILLAGE_PORTRAITS: tuple[Path | None, ...] = (
    PORTRAITS / "initiate.png",
    PORTRAITS / "elder-shen.png",
    PORTRAITS / "senior-brother-lu.png",
    PORTRAITS / "auntie-qin.png",
    PORTRAITS / "old-zhu.png",
    PORTRAITS / "peddler-wei.png",
    PORTRAITS / "bandit-chief.png",
    None,
)

BATTLE_PORTRAITS: tuple[Path | None, ...] = (
    PORTRAITS / "mei.png",
    PORTRAITS / "shi.png",
    PORTRAITS / "lan.png",
    PORTRAITS / "tao.png",
    PORTRAITS / "sparring-disciple.png",
    PORTRAITS / "senior-disciple.png",
    PORTRAITS / "dart-thrower.png",
    PORTRAITS / "gate-bandit.png",
)

VILLAGE_ICONS: tuple[Path | None, ...] = (
    ICONS / "qinggong.png",
    ICONS / "strike.png",
    ICONS / "qi-burst.png",
    ICONS / "healing-pill.png",
    ICONS / "qi-pill.png",
    ICONS / "bag.png",
    ICONS / "training-robe.png",
    None,
)

BATTLE_ICONS: tuple[Path | None, ...] = (
    ICONS / "stone-palm.png",
    ICONS / "monk-staff.png",
    ICONS / "willow-darts.png",
    ICONS / "sect-breathing.png",
    ICONS / "iron-body.png",
    ICONS / "flowing-cloud-steps.png",
    ICONS / "manual.png",
    ICONS / "guard.png",
)

HUD_ATLAS: tuple[Path | None, ...] = (
    PORTRAITS / "initiate.png",
    *VILLAGE_ICONS[:7],
)


def load_cell(path: Path) -> Image.Image:
    if not path.is_file():
        raise SystemExit(f"Missing source asset: {path}")
    with Image.open(path) as source:
        return source.convert("RGB").resize((CELL, CELL), Image.Resampling.LANCZOS)


def build_sheet(cells: tuple[Path | None, ...]) -> Image.Image:
    if len(cells) != COLUMNS * ROWS:
        raise SystemExit(f"Expected {COLUMNS * ROWS} cells, got {len(cells)}")
    sheet = Image.new("RGB", SHEET_SIZE, BLANK_BG)
    for index, path in enumerate(cells):
        if path is None:
            continue
        sheet.paste(load_cell(path), ((index % COLUMNS) * CELL, (index // COLUMNS) * CELL))
    return sheet


def build_battle_icons() -> Image.Image:
    sheet = Image.new("RGB", (COLUMNS * CELL, 5 * CELL), BLANK_BG)
    sheet.paste(build_sheet(BATTLE_ICONS), (0, 0))
    with Image.open(ASSETS / "ink-icons-seals-and-strikes-original.png") as source:
        ink = source.convert("RGB").resize((3 * CELL, 3 * CELL), Image.Resampling.LANCZOS)

    # The painted rows sit slightly closer together than the columns. Center each
    # crop on the artwork so the round HUD mask clears the sword tips and staff.
    for row, y in enumerate((0, CELL - 24, 2 * CELL - 48)):
        for col in range(3):
            x = col * CELL
            tile = ink.crop((x, y, x + CELL, y + CELL))
            index = len(BATTLE_ICONS) + row * 3 + col
            sheet.paste(tile, ((index % COLUMNS) * CELL, (index // COLUMNS) * CELL))
    return sheet


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    outputs: tuple[tuple[str, tuple[Path | None, ...]], ...] = (
        ("ink-portraits.png", VILLAGE_PORTRAITS),
        ("ink-portraits-battle.png", BATTLE_PORTRAITS),
        ("ink-icons.png", VILLAGE_ICONS),
        ("hud-atlas.png", HUD_ATLAS),
    )
    for filename, cells in outputs:
        build_sheet(cells).save(OUT / filename, format="PNG", optimize=True)
    build_battle_icons().save(OUT / "ink-icons-battle.png", format="PNG", optimize=True)


if __name__ == "__main__":
    main()
