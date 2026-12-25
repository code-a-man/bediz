"""Compare Bediz web-font reconstruction with FontTools outside the runtime."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from fontTools.ttLib import TTFont
from fontTools.ttLib.woff2 import compress


def compare(path, folder):
    original = TTFont(path)
    reference = folder / (path.stem + ".ttf")
    decoded = folder / (path.stem + ".bediz.ttf")
    original.flavor = None
    original.save(reference)
    run(["node", "bench/text/woff-check.mjs", path, reference, decoded], check=True)
    expected = TTFont(reference)
    actual = TTFont(decoded)
    assert expected.getGlyphOrder() == actual.getGlyphOrder()
    assert expected["hmtx"].metrics == actual["hmtx"].metrics
    assert expected.getBestCmap() == actual.getBestCmap()
    if "CFF " in original:
        assert original.reader["CFF "] == actual.reader["CFF "]
        print(path.name, "CFF", len(expected.getGlyphOrder()), flush=True)
        return len(expected.getGlyphOrder())
    for name in expected.getGlyphOrder():
        a, b = expected["glyf"][name], actual["glyf"][name]
        assert a.numberOfContours == b.numberOfContours, (path, name)
        if a.numberOfContours:
            for key in ("xMin", "yMin", "xMax", "yMax", "program"):
                assert getattr(a, key, None) == getattr(b, key, None), (path, name, key)
            assert a.getCoordinates(expected["glyf"]) == b.getCoordinates(actual["glyf"]), (path, name)
    print(path.name, len(expected.getGlyphOrder()), flush=True)
    return len(expected.getGlyphOrder())


with TemporaryDirectory() as directory:
    folder = Path(directory)
    files = list(Path("others/napi-rs-canvas/__test__").glob("fonts*/*.[wW]off2"))
    assert files
    cff = TTFont("others/napi-rs-canvas/__test__/fonts/NotoSansCJKjp-Regular-subset-halt.otf")
    cff.flavor = "woff"
    cff.save(folder / "noto.woff")
    files.append(folder / "noto.woff")
    transforms = [[], ["glyf", "loca"], ["glyf", "loca", "hmtx"], ["hmtx"]]
    for i, tags in enumerate(transforms):
        path = folder / f"card{i}.woff2"
        compress("assets/SpaceGrotesk-Bold.ttf", path, transform_tables=tags)
        files.append(path)
    print("glyphs checked", sum(compare(path, folder) for path in files))
