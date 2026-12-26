import { Canvas } from '../canvas/canvas.js'
import type { CanvasRenderingContext2D } from '../canvas/context.js'
import { frame } from '../canvas/frame.js'
import { maxRasterPixels } from '../image/pixels.js'
import { type Command, job, render } from '../native/binding.js'

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface PDFMetadata {
  title?: string
  author?: string
  subject?: string
  keywords?: string
  creator?: string
  producer?: string
  rasterDPI?: number
  encodingQuality?: number
  compressionLevel?: number
  pdfa?: boolean
}

export class PDFDocument {
  #page?: Canvas
  #closed = false
  #commands: Command[] = []
  #resources: Buffer[] = []
  #scale: number

  constructor(metadata?: PDFMetadata | null) {
    const m = metadata ?? {}
    const level = m.compressionLevel ?? -1
    const quality = m.encodingQuality ?? 101
    this.#scale = m.rasterDPI && m.rasterDPI > 0 && Number.isFinite(m.rasterDPI) ? m.rasterDPI / 72 : 1
    const text = JSON.stringify({
      title: m.title ?? '',
      author: m.author ?? '',
      subject: m.subject ?? '',
      keywords: m.keywords ?? '',
      creator: m.creator ?? '',
      producer: m.producer ?? 'Bediz',
      compressionLevel: level >= 0 && level <= 9 ? Math.trunc(level) : 6,
      encodingQuality: quality >= 0 && quality <= 100 ? Math.trunc(quality) : 101,
      pdfa: m.pdfa ?? false,
    })
    this.#commands.push({ op: 'metadata', args: [], text })
  }

  beginPage(width: number, height: number, rect?: Rect | null): CanvasRenderingContext2D {
    const w = Math.round(width)
    const h = Math.round(height)
    if (this.#closed || !(w > 0 && h > 0 && w * h <= maxRasterPixels)) throw Error('Failed to begin page')
    this.endPage()
    this.#page = new Canvas(w, h)
    frame(this.#page).annotations = []
    const ctx = this.#page.getContext('2d')
    if (rect) {
      const x = Math.max(0, rect.left)
      const y = Math.max(0, rect.top)
      ctx.rect(x, y, Math.max(0, Math.min(w, rect.right) - x), Math.max(0, Math.min(h, rect.bottom) - y))
      ctx.clip()
      ctx.beginPath()
      ctx.translate(x, y)
    }
    return ctx
  }

  endPage() {
    if (!this.#page) return
    const f = frame(this.#page)
    const page = job(f.w, f.h, f.commands.concat(f.annotations ?? []), f.resources, 'pdfPage')
    this.#commands.push({ op: 'page', args: [this.#resources.length, this.#scale], text: '' })
    this.#resources.push(page.commands)
    for (const resource of page.resources) this.#resources.push(resource)
    this.#page = undefined
  }

  close(): Buffer {
    this.endPage()
    this.#closed = true
    if (!this.#resources.length) return Buffer.alloc(0)
    const request = job(1, 1, this.#commands, this.#resources, 'pdf')
    this.#commands = []
    this.#resources = []
    return render(request)
  }
}
