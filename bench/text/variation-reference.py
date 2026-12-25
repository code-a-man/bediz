"""Pin the axes with FontTools, then compare both faces in the same Bediz build."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

fonts = Path("others/napi-rs-canvas/__test__/fonts")
samples = ["H", "Ä", "ç", "Hamburg", "AV0123"]
with TemporaryDirectory() as tmp:
    reference = Path(tmp) / "static.ttf"
    for family, weights in [
        ("RobotoMono-VariableFont_wght", [100, 700]),
        ("Oswald", [200, 700]),
        ("ScienceGothic-VariableFont", [100, 900]),
    ]:
        source = fonts / (family + ".ttf")
        for weight in weights:
            font = TTFont(source)
            keep = subset.Subsetter()
            keep.populate(text="".join(samples))
            keep.subset(font)
            axes = {a.axisTag: a.defaultValue for a in font["fvar"].axes}
            axes["wght"] = weight
            instantiateVariableFont(font, axes, inplace=True).save(reference)
            run(["node", "bench/text/variation-check.mjs", source, reference, str(weight), *samples], check=True)
