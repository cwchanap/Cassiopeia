#!/usr/bin/env python3
"""Prepare the village textures from the generated originals in assets/wuxia/.

Run from the repository root before scripts/build_wuxia_assets.py: python3 scripts/build_material_atlas.py

- material-sheet-original.png -> material-atlas.png, 2048x2048 with four equal rows and columns of
  512 px swatches. roof-tiles-original.png and paving-original.png replace their two cells, because
  those swatches repeat across large surfaces.
- ground-grass-original.png, ground-earth-original.png -> ground-grass.png, ground-earth.png,
  1024x1024 squares that repeat without a seam.

The prompts and the swatch order are in assets/wuxia/image-prompt.txt and ground-prompts.txt.
"""

from pathlib import Path

from PIL import Image

ASSETS = Path(__file__).resolve().parent.parent / "assets" / "wuxia"

CELL = 512
GRID = 4
# Trimmed from each side of a sheet swatch, so a slightly crooked cut never shows its neighbour.
TRIM = 0.02
ROOF_CELL, PAVING_CELL = 5, 15
GROUND_SIZE = 1024
# Share of the square that cross-fades into its opposite edge.
SEAM = 0.12


def original(name: str) -> Image.Image:
    with Image.open(ASSETS / f"{name}-original.png") as source:
        return source.convert("RGB")


def seamless(image: Image.Image, size: int) -> Image.Image:
    """Cross-fade the right and bottom margins into the opposite edges, so the square repeats."""
    for _ in range(2):
        width, height = image.size
        fade = round(width * SEAM)
        body = image.crop((0, 0, width - fade, height))
        mask = Image.linear_gradient("L").rotate(90).resize((fade, height))
        body.paste(Image.composite(body.crop((0, 0, fade, height)),
                                   image.crop((width - fade, 0, width, height)), mask), (0, 0))
        # The second pass closes the other pair of edges; two turns restore the orientation.
        image = body.transpose(Image.Transpose.TRANSPOSE)
    return image.resize((size, size), Image.LANCZOS)


def build_atlas() -> None:
    sheet = original("material-sheet")
    step_x, step_y = sheet.width / GRID, sheet.height / GRID
    atlas = Image.new("RGB", (CELL * GRID, CELL * GRID))
    replaced = {ROOF_CELL: "roof-tiles", PAVING_CELL: "paving"}
    for index in range(GRID * GRID):
        row, column = divmod(index, GRID)
        if index in replaced:
            swatch = original(replaced[index]).resize((CELL, CELL), Image.LANCZOS)
        else:
            box = ((column + TRIM) * step_x, (row + TRIM) * step_y,
                   (column + 1 - TRIM) * step_x, (row + 1 - TRIM) * step_y)
            swatch = sheet.resize((CELL, CELL), Image.LANCZOS, box=box)
        atlas.paste(swatch, (column * CELL, row * CELL))
    atlas.save(ASSETS / "material-atlas.png")


def main() -> None:
    build_atlas()
    for name in ("ground-grass", "ground-earth"):
        seamless(original(name), GROUND_SIZE).save(ASSETS / f"{name}.png")


if __name__ == "__main__":
    main()
