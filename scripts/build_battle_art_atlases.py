#!/usr/bin/env python3
"""Build the HUD atlases from the generated originals.

Run from the repository root: python3 scripts/build_battle_art_atlases.py

Inputs (DVC-tracked):
- assets/wuxia/hud-anime/portraits/<name>.png (15 bust portraits)
- assets/wuxia/hud-anime/icons/<name>.png     (15 icons)
- assets/wuxia/ink-icons-seals-and-strikes-original.png (3 x 3 ink icons)
- assets/wuxia/arts-icons/sheet-<n>.png       (3 x 3 art and move icons)

Outputs (RGB PNGs with four columns of 512 px cells, 256 px for the arts):
- static/images/wuxia/ink-portraits.png        (cells 0-6, cell 7 plain cream)
- static/images/wuxia/ink-portraits-battle.png (cells 0-7)
- static/images/wuxia/ink-icons.png            (cells 0-6, cell 7 plain cream)
- static/images/wuxia/ink-icons-battle.png     (cells 0-16, cells 17-19 plain cream)
- static/images/wuxia/hud-atlas.png            (cell 0 Initiate portrait, cells 1-7 village icons)
- static/images/wuxia/ink-icons-arts.png       (nine arts, then 33 moves, cells 42-43 plain cream)

Exact prompts and cell order live in assets/wuxia/{anime-hud,battle-art,arts-icons}-prompts.txt.
"""

from pathlib import Path

from PIL import Image, ImageChops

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

ARTS_CELL = 256
ARTS_ROWS = 11
# Source of each cell as (sheet, tile), tiles counted left to right, top to bottom.
# The order is the contract with PAINTED_ARTS and PAINTED_MOVES in src/lib/hud/labels.ts.
# Sheet 6 repaints the four icons that looked too much like a neighbour.
ARTS_ICONS: tuple[tuple[int, int], ...] = (
    # Pine Wind Sword, Flowing Water Sabre, Breaking Sabre
    (1, 0), (6, 0), (1, 2),
    # Flying Locust Stones, Drifting Wind Staff, Cotton Palm
    (6, 2), (1, 4), (1, 5),
    # Vanguard Spear, Wandering Dragon Spear, Still Lake Method
    (1, 6), (1, 7), (1, 8),
    # Moves, three a row: Pine Wind Sword, Flowing Water Sabre, Breaking Sabre
    (2, 0), (2, 1), (2, 2),
    (2, 3), (2, 4), (2, 5),
    (2, 6), (2, 7), (2, 8),
    # Willow Darts, Flying Locust Stones, Monk Staff
    (3, 0), (3, 1), (3, 2),
    (3, 3), (3, 4), (3, 5),
    (3, 6), (3, 7), (3, 8),
    # Drifting Wind Staff, Stone Palm, Cotton Palm
    (4, 0), (6, 6), (6, 3),
    (4, 3), (4, 4), (4, 5),
    (4, 6), (4, 7), (4, 8),
    # Vanguard Spear, Wandering Dragon Spear
    (5, 0), (5, 1), (5, 2),
    (5, 3), (5, 4), (5, 5),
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


def cuts(profile: list[int]) -> list[int]:
    """Edges of three tiles: the middle of the widest empty gap near each third."""
    size = len(profile)
    edges = [0]
    for third in (size // 3, 2 * size // 3):
        best = (0, third)
        start = None
        for i in range(third - size // 12, third + size // 12):
            if profile[i] == 0:
                start = i if start is None else start
                best = max(best, (i - start + 1, (start + i) // 2))
            else:
                start = None
        if best[0] == 0:
            raise SystemExit("Icons touch: no empty gap between two tiles")
        edges.append(best[1])
    return [*edges, size]


def enclosing_circle(points: list[tuple[int, int]]) -> tuple[float, float, float]:
    """Smallest circle around the points, close enough after 300 shrinking steps."""
    x = sum(p[0] for p in points) / len(points)
    y = sum(p[1] for p in points) / len(points)
    for step in range(1, 301):
        far = max(points, key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)
        x += (far[0] - x) / (step + 1)
        y += (far[1] - y) / (step + 1)
    return x, y, max(((px - x) ** 2 + (py - y) ** 2) ** 0.5 for px, py in points)


def load_arts_sheet(number: int) -> list[Image.Image]:
    """The nine icons of one sheet, each scaled to fill the round HUD mask."""
    path = ASSETS / "arts-icons" / f"sheet-{number}.png"
    if not path.is_file():
        raise SystemExit(f"Missing source asset: {path}")
    with Image.open(path) as source:
        sheet = source.convert("RGB")
    # The painted background is a few levels off the HUD cream: shift it, then flatten it.
    corner = sheet.crop((0, 0, 12, 12)).resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
    lut = [min(255, round(v * want / got)) for want, got in zip(BLANK_BG, corner) for v in range(256)]
    sheet = sheet.point(lut)
    cream = Image.new("RGB", sheet.size, BLANK_BG)
    red, green, blue = ImageChops.difference(sheet, cream).split()
    distance = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    sheet.paste(cream, mask=distance.point(lambda d: max(0, min(255, (14 - d) * 42))))
    content = distance.point(lambda d: 255 if d > 24 else 0)

    width, height = sheet.size
    columns = cuts([content.crop((x, 0, x + 1, height)).getextrema()[1] for x in range(width)])
    rows = cuts([content.crop((0, y, width, y + 1)).getextrema()[1] for y in range(height)])
    icons = []
    for row in range(3):
        for col in range(3):
            left, top, right, bottom = columns[col], rows[row], columns[col + 1], rows[row + 1]
            mask = content.crop((left, top, right, bottom))
            # Only the ends of each pixel row can touch the smallest circle.
            spans = ((y, mask.crop((0, y, mask.width, y + 1)).getbbox()) for y in range(mask.height))
            points = [(x, y) for y, box in spans if box for x in (box[0], box[2] - 1)]
            x, y, radius = enclosing_circle(points)
            half = round(radius * 1.04)
            icon = Image.new("RGB", (2 * half, 2 * half), BLANK_BG)
            icon.paste(sheet.crop((left, top, right, bottom)), (half - round(x), half - round(y)))
            icons.append(icon.resize((ARTS_CELL, ARTS_CELL), Image.Resampling.LANCZOS))
    return icons


def build_arts_icons() -> Image.Image:
    sheets = {number: load_arts_sheet(number) for number in {number for number, _ in ARTS_ICONS}}
    atlas = Image.new("RGB", (COLUMNS * ARTS_CELL, ARTS_ROWS * ARTS_CELL), BLANK_BG)
    for index, (number, tile) in enumerate(ARTS_ICONS):
        position = ((index % COLUMNS) * ARTS_CELL, (index // COLUMNS) * ARTS_CELL)
        atlas.paste(sheets[number][tile], position)
    return atlas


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
    build_arts_icons().save(OUT / "ink-icons-arts.png", format="PNG", optimize=True)


if __name__ == "__main__":
    main()
