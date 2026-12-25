"""Compare the full set of Type 2 path operators with FontTools."""
import json
import re
from pathlib import Path
from subprocess import check_output
from tempfile import TemporaryDirectory

from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

# Assign a private-use codepoint to each glyph to also check glyphs with
# no public Unicode mapping. The original CFF table stays intact.
def dump(font, path):
    table = CmapSubtable.newSubtable(4)
    table.platformID, table.platEncID, table.language = 3, 1, 0
    table.cmap = {0xe000+i: name for i, name in enumerate(font.getGlyphOrder())}
    font["cmap"] = newTable("cmap")
    font["cmap"].tableVersion = 0
    font["cmap"].tables = [table]
    font.flavor = None
    font.save(path)
    js = """
      const fs = require('node:fs')
      const { job, render } = require('./' + fs.globSync('packages/bediz/dist/native-*.cjs')[0])
      const text = Array.from({length:+process.argv[2]}, (_,i)=>String.fromCodePoint(0xe000+i)).join('')
      const cmd = {op:'svgRun', args:[+process.argv[3],0,0], text}
      process.stdout.write(render(job(1,1,[cmd],[fs.readFileSync(process.argv[1])],'svgRun')))
    """
    data = check_output(["node", "-e", js, path, str(len(table.cmap)), str(font["head"].unitsPerEm)])
    return json.loads(data)["glyphs"]


def commands(char_string):
    pen = RecordingPen()
    char_string.draw(pen)
    origin = last = None
    for op, points in pen.value:
        if op == "closePath":
            if last != origin:
                yield from ("L", origin[0], -origin[1])
            yield "Z"
            continue
        if op == "moveTo":
            origin = points[0]
        yield {"moveTo": "M", "curveTo": "C", "lineTo": "L"}[op]
        last = points[-1]
        for x, y in points:
            yield x
            yield -y


def compare(path, temp):
    font = TTFont(path)
    glyphs = dump(font, temp)
    char_strings = font["CFF "].cff.topDictIndex[0].CharStrings
    assert len(glyphs) == len(font.getGlyphOrder())
    for name, glyph in zip(font.getGlyphOrder(), glyphs):
        expected = list(commands(char_strings[name]))
        tokens = re.findall(r"[MLCZ]|-?[0-9.]+(?:e[+-]?\d+)?", glyph["d"])
        assert len(tokens) == len(expected), (path, name, len(tokens), len(expected))
        for a, b in zip(tokens, expected):
            if isinstance(b, str):
                assert a == b, (path, name, a, b)
            else:
                assert abs(float(a)-b) < 0.0002, (path, name, a, b)
    print(path.name, len(glyphs))
    return len(glyphs)


with TemporaryDirectory() as tmp:
    root = Path("others/napi-rs-canvas/__test__/fonts")
    files = [root / "Virgil.woff2", *root.glob("*.otf")]
    print("outlines checked", sum(compare(p, Path(tmp)/"test.otf") for p in files))
