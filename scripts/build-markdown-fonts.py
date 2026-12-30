"""Regenerate SVG outlines after a deliberate change to the bundled fonts.

The generated file is checked in. Normal builds do not require Python.
After npm ci, use a Python 3 environment with fonttools[woff]==4.69.1
and Brotli installed, then run:

    python scripts/build-markdown-fonts.py

Reads only local fonts from the pinned Excalidraw package. Keep the font
notices in src/markdown/fonts/OFL.txt in sync when upgrading the input.
"""

import gzip
import struct
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "node_modules/@excalidraw/excalidraw/dist/prod/fonts"
EM = 256


def cjk_subset():
    # GB 2312 level one, plus kana, ideographic punctuation and full-width forms.
    chars = {ord(c)
             for i in range(0xB0, 0xD8)
             for j in range(0xA1, 0xFF)
             for c in bytes([i, j]).decode("gb2312", "ignore")}
    # A few common technical and diagram labels outside the level-one set.
    extra = "伽浏渲熵體國學數圖表達寫語測試積圓範例與變點時間標準線編輯図円積値"
    return (chars | set(range(0x3000, 0x3100)) | set(range(0xFF01, 0xFF61))
            | set(map(ord, extra + "‘’“”·—…•℃×÷√≈≠≤≥→←↑↓±∞")))


def integer(data, value):
    while value >= 128:
        data.append(128 | value & 127)
        value >>= 7
    data.append(value)


def zigzag(n):
    return n * 2 if n >= 0 else -n * 2 - 1


def outline(font, name, baseline):
    # SVG is y-down. Keep the original quadratic contours and implicit points.
    scale = EM / font["head"].unitsPerEm
    advance = round(font["hmtx"][name][0] * scale)
    glyf = font["glyf"]
    coords, ends, flags = glyf[name].getCoordinates(glyf)
    start = x = y = 0
    data = bytearray()
    for end in ends:
        integer(data, end + 1 - start)
        for i in range(start, end + 1):
            px = round(coords[i][0] * scale)
            py = round(-coords[i][1] * scale + EM * baseline)
            integer(data, zigzag(px - x) * 2 + (flags[i] & 1))
            integer(data, zigzag(py - y))
            x, y = px, py
        start = end + 1
    return struct.pack("<HH", advance, len(data)) + data


def face(directory, baseline=0, subset=None):
    glyphs = {}
    for path in sorted((SOURCE / directory).glob("*.woff2")):
        font = TTFont(path)
        for cp, name in font.getBestCmap().items():
            if cp in glyphs or not 32 <= cp < 65535 or (subset and cp not in subset):
                continue
            glyphs[cp] = outline(font, name, baseline)
    assert glyphs, directory
    body = bytearray(struct.pack("<H", len(glyphs)))
    for cp, data in sorted(glyphs.items()):
        body += struct.pack("<H", cp) + data
    print(directory, len(glyphs), "glyphs,", len(body), "bytes")
    return body


if __name__ == "__main__":
    # Excalifont's baseline sits lower than the other typefaces.
    data = (face("Excalifont", -0.10) + face("Cascadia")
            + face("Xiaolai", 0.03, cjk_subset()))
    target = ROOT / "src/markdown/fonts/outlines.gz"
    target.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    print(target.relative_to(ROOT), target.stat().st_size, "bytes")
