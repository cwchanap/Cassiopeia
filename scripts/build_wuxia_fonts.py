#!/usr/bin/env python3
import argparse
import hashlib
import re
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'static' / 'fonts' / 'wuxia'
GLYPHS_FILE = OUT / 'hanzi-glyphs.txt'
I18N = ROOT / 'src' / 'lib' / 'i18n'


# LXGW WenKai TC draws these two in the old inherited forms 眞 and 爲. Klee One, the design it
# derives from, has the forms that readers of Traditional Chinese expect today.
MODERN_FORMS = '真為'


def subset_font(
    source: Path, dest: Path, unicodes: str, modern_forms: Path | None = None
) -> TTFont:
    options = subset.Options()
    options.flavor = 'woff2'
    options.name_IDs = '*'
    # Keeping the source's timestamp makes a rebuild with the same glyphs byte-identical.
    font = TTFont(source, recalcTimestamp=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=unicodes)
    subsetter.subset(font)
    if modern_forms:
        donor = TTFont(modern_forms)
        for cp in map(ord, MODERN_FORMS):
            name, donor_name = font.getBestCmap()[cp], donor.getBestCmap()[cp]
            font['glyf'][name] = donor['glyf'][donor_name]
            font['hmtx'][name] = donor['hmtx'][donor_name]
    font.flavor = 'woff2'
    font.save(dest)
    return font


def write_checks(font: TTFont, dest: Path, stem: str) -> None:
    """Commit what the subset covers, bound to its bytes, so the unit tests need no font parser."""
    (OUT / f'{stem}-coverage.txt').write_text(
        '\n'.join(f'U+{cp:04X}' for cp in sorted(font.getBestCmap())) + '\n', encoding='utf-8'
    )
    (OUT / f'{stem}.sha256').write_text(
        hashlib.sha256(dest.read_bytes()).hexdigest() + '\n', encoding='utf-8'
    )


def catalog_glyphs(locale: str) -> str:
    """Every glyph a language draws from its own font: its translations, the picker names and digits.

    Letters, ASCII marks and the middle dot stay with the Latin font, so a language font can lead
    the stack. Digits do not: the Latin font's old-style digits sink beside full-height characters.
    """
    text = ''.join(
        double or single
        for file in sorted((I18N / 'catalog').glob('*.ts'))
        for single, double in re.findall(
            rf"""\b{locale}:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")""",
            file.read_text(encoding='utf-8'),
        )
    )
    text += ''.join(re.findall(r"name: '([^']+)'", (I18N / 'translate.ts').read_text('utf-8')))
    return ''.join(sorted({ch for ch in text if ord(ch) > 0x7F and ch != '·'} | set('0123456789')))


def main() -> None:
    parser = argparse.ArgumentParser(description='Rebuild the HUD font subsets that are given.')
    parser.add_argument('--hanzi', type=Path, metavar='MaShanZheng-Regular.ttf')
    parser.add_argument('--latin', type=Path, metavar='CormorantGaramond.ttf')
    parser.add_argument('--zh', type=Path, metavar='LXGWWenKaiTC-Regular.ttf')
    parser.add_argument('--ja', type=Path, metavar='KleeOne-Regular.ttf')
    args = parser.parse_args()
    if not any(vars(args).values()):
        parser.error('give at least one source TTF')
    if args.zh and not args.ja:
        parser.error('--zh also needs --ja, which supplies two of its glyphs')

    if args.hanzi:
        hanzi = ''.join(ch for ch in GLYPHS_FILE.read_text(encoding='utf-8') if not ch.isspace())
        dest = OUT / 'MaShanZheng-hanzi.woff2'
        write_checks(subset_font(args.hanzi, dest, ''.join(dict.fromkeys(hanzi))), dest, 'hanzi-subset')

    if args.latin:
        latin = ''.join(chr(cp) for cp in range(0x20, 0x7F)) + '’‘“”–—…·'
        subset_font(args.latin, OUT / 'CormorantGaramond.woff2', latin)

    for locale, source, name, modern_forms in (
        ('zh', args.zh, 'LXGWWenKaiTC-zh.woff2', args.ja),
        ('ja', args.ja, 'KleeOne-ja.woff2', None),
    ):
        if source:
            dest = OUT / name
            font = subset_font(source, dest, catalog_glyphs(locale), modern_forms)
            write_checks(font, dest, f'{locale}-subset')


if __name__ == '__main__':
    main()
