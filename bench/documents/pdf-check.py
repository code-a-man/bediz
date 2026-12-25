"""Run after bench/documents/pdf.mjs and bench/upstream.mjs bediz pdf. Requires PyMuPDF."""
from pathlib import Path

import pymupdf


def read(path):
    doc = pymupdf.open(path)
    assert doc.is_pdf and not doc.is_repaired and len(doc), path
    return doc


def pixels(engine, scene):
    with read(f"out/pdf/{engine}-{scene}.pdf") as doc:
        assert len(doc) == 1
        page = doc[0]
        assert page.rect == pymupdf.Rect(0, 0, 480, 160)
        if scene == "text":
            assert page.get_text() == "Çağrı A4\nLEVEL 79\n"
            assert page.get_links()[0]["uri"] == "https://example.com/profile/79"
        assert len(page.get_images()) == (1 if scene == "sprites" else 0)
        return page.get_pixmap().samples


for scene in ["paths", "text", "sprites"]:
    a, b = pixels("bediz", scene), pixels("napi", scene)
    delta = [abs(x-y) for x, y in zip(a, b, strict=True)]
    print(scene, "RGB MAE", round(sum(delta)/len(delta), 4), "max", max(delta))
    assert sum(delta) <= len(delta) and max(delta) <= 16

folder = Path(".build/napi-spec/pdf-bediz")
for path in folder.glob("*.pdf"):
    with read(path) as doc:
        for page in doc:
            page.get_pixmap()
with read(folder / "multi-page.pdf") as doc:
    assert [(p.rect.width, p.rect.height) for p in doc] == [(595, 842), (612, 792)]
with read(folder / "toc-with-destinations.pdf") as doc:
    assert [link["page"] for link in doc[0].get_links()] == [1, 2, 3, 4]
with read(folder / "text.pdf") as doc:
    assert doc[0].get_text() == "Hello PDF World!\n@napi-rs/canvas\n"
