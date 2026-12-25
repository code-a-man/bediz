import { createCanvas, PDFDocument } from '@code-a-man/bediz'
import { expect, test } from 'vitest'

test('PDF freezes pages and references byte offsets across binary streams', () => {
  const doc = new PDFDocument({ title: 'A (B) \\ C', author: 'İpek' })
  doc.endPage()
  const first = doc.beginPage(150, 95)
  first.fillRect(4, 5, 8, 7)
  const second = doc.beginPage(80, 120)
  first.fillRect(0, 0, 1, 1)
  second.fillStyle = 'red'
  second.fillRect(1, 2, 3, 4)
  const pdf = doc.close().toString('latin1')
  expect(pdf).toContain('/Title (A \\(B\\) \\\\ C)')
  expect(pdf).toContain('/Author <FEFF013000700065006B>')
  expect(pdf).toContain('/Count 2')
  expect(pdf).toContain('/MediaBox [0 0 150 95]')
  expect(pdf).toContain('/MediaBox [0 0 80 120]')
  const start = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)?.[1])
  const lines = pdf.slice(start).split('\n')
  expect(lines[0]).toBe('xref')
  const count = Number(lines[1].split(' ')[1])
  expect(count).toBeGreaterThan(5)
  for (let i = 1; i < count; i++) {
    const at = Number(lines[i + 2].slice(0, 10))
    expect(pdf.slice(at).startsWith(`${i} 0 obj\n`)).toBe(true)
  }
  expect(doc.close()).toHaveLength(0)
  expect(() => doc.beginPage(1, 1)).toThrow('Failed to begin page')
  expect(new PDFDocument(null).close()).toHaveLength(0)
})

test('PDF annotations capture the current matrix and remain active on raster pages', () => {
  const doc = new PDFDocument()
  const ctx = doc.beginPage(80, 100, { left: 10, top: 20, right: 70, bottom: 80 })
  ctx.scale(2, 3)
  ctx.annotateLinkUrl(1, 2, 8, 9, 'https://example.org/(a)')
  ctx.resetTransform()
  ctx.annotateLinkToDestination(1, 2, 8, 9, 'sayfa')
  ctx.filter = 'blur(1px)'
  ctx.fillRect(1, 2, 10, 20)
  doc.endPage()
  const next = doc.beginPage(160, 120)
  next.annotateNamedDestination(5, 7, 'sayfa')
  const pdf = doc.close().toString('latin1')
  expect(pdf).toContain('/Rect [12 53 26 74]')
  expect(pdf).toContain('/URI (https://example.org/\\(a\\))')
  expect(pdf).toContain('/Rect [1 91 8 98]')
  expect(pdf).toContain('/XYZ 5 113 null')
  expect(pdf).toContain('/Subtype /Image')
  const raster = createCanvas(1, 1).getContext('2d')
  raster.annotateNamedDestination(0, 0, 'ignored')
  expect([...raster.getImageData(0, 0, 1, 1).data]).toEqual([0, 0, 0, 0])
})

test('PDF preserves source revisions, compression settings and transparency', () => {
  const doc = new PDFDocument({ compressionLevel: 0 })
  const page = doc.beginPage(200, 80)
  const src = createCanvas(32, 16)
  const s = src.getContext('2d')
  s.fillRect(0, 0, 32, 16)
  page.drawImage(src, 0, 0, 8, 4)
  page.drawImage(src, 8, 0, 8, 4)
  s.clearRect(0, 0, 16, 8)
  page.drawImage(src, 24, 0)
  const pdf = doc.close().toString('latin1')
  expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(3)
  expect(pdf.match(/\/SMask /g)).toHaveLength(1)
  expect(pdf).not.toContain('/FlateDecode')
  expect(pdf.match(/ Do Q/g)).toHaveLength(3)
})

test('PDF/A metadata is escaped and raster DPI applies to filtered geometry', () => {
  const doc = new PDFDocument({ title: 'A & B <C>', pdfa: true, rasterDPI: 144 })
  const ctx = doc.beginPage(32, 24)
  ctx.filter = 'blur(1px)'
  ctx.fillRect(4, 4, 16, 16)
  const pdf = doc.close().toString('latin1')
  expect(pdf).toContain('/Width 64 /Height 48')
  expect(pdf).toContain('/MediaBox [0 0 32 24]')
  expect(pdf).toContain('A &amp; B &lt;C&gt;')
  expect(pdf).toContain('/OutputIntents')
  expect(pdf).toContain('/Subtype /XML')
})

test('PDF direct pixel writes keep their pixel grid when raster DPI changes', () => {
  for (const rasterDPI of [36, 144]) {
    const doc = new PDFDocument({ rasterDPI, compressionLevel: 0 })
    const ctx = doc.beginPage(4, 2)
    const pixels = ctx.createImageData(4, 2)
    pixels.data.set([255, 0, 0, 255], 28)
    ctx.putImageData(pixels, 0, 0)
    const pdf = doc.close().toString('latin1')
    expect(pdf).toContain('/Width 4 /Height 2')
    expect(pdf).toContain(`${'\x00'.repeat(7)}\xff\nendstream`)
  }
})
