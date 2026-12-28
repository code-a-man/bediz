// Run from the repository root with node bench/text/rgba.mjs.
// BEDIZ_CHECK_RATIO=1 fails the run when any warm time exceeds 1.10
// times napi-rs. The extra fonts default to Linux paths below.
// Use fresh processes so each workload pays for its own cache warmup.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const phases = process.env.BEDIZ_TEXT_PHASES === '1'
const engines = ['bediz', '@napi-rs/canvas']
const extra = {
  zh: [process.env.BEDIZ_FONT_ZH ?? '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf', [...'你好世界画布文字渲染测试速度']],
  ja: [process.env.BEDIZ_FONT_JA ?? '/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf', [...'日本語かなカナ東京描画文字列']],
  ko: [process.env.BEDIZ_FONT_KO ?? '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', [...'한글문자그리기속도테스트서울']],
  ar: [process.env.BEDIZ_FONT_AR ?? '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', [...'مرحباكتسعقنفلي']],
  he: [process.env.BEDIZ_FONT_HE ?? '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', [...'אבגדהוזחטיכלמנ']],
  unicode: [process.env.BEDIZ_FONT_UNICODE ?? '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', ['İ','ğ','Ü','ç','Ω','ξ','Я','Ж','é','á','ș','π','λ']],
  emoji: [process.env.BEDIZ_FONT_EMOJI ?? '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf', ['😀','🚀','❤️','👩🏽‍💻','🇹🇷','🐱','🌈','🦊','👍🏽','🎉','💚','🌍','🍓','🔥']],
}
const cases = ['counter', 'fixed', 'varied', 'fill', 'miter', ...Object.keys(extra)]

function label(mode, i) {
  if (mode === 'fixed' || mode === 'counter') return 'Bediz Canvas ' + (mode === 'fixed' ? 0 : i)
  const chars = extra[mode]?.[1] ?? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from({ length: 14 }, (_, j) =>
    chars[(Math.imul(i + 3, 2654435761 + j * 178213) >>> 12) % chars.length]).join('')
}

async function sample(engine, mode) {
  const startLoad = phases ? performance.now() : 0
  const { createCanvas, GlobalFonts } = await import(engine)
  const loaded = phases ? performance.now() : 0
  assert(GlobalFonts.registerFromPath(extra[mode]?.[0] ?? 'assets/SpaceGrotesk-Bold.ttf', 'Sample'))
  const registered = phases ? performance.now() : 0
  let breakdown
  const rtl = mode === 'ar' || mode === 'he'
  const x = rtl ? 1032 : 48
  const times = []
  let first, last
  for (let i = 0; i < 56; i++) {
    const trace = phases && i === 0
    const ctx = createCanvas(1080, 400).getContext('2d')
    const created = trace ? performance.now() : 0
    const text = label(mode, i)
    ctx.font = extra[mode] ? '60px Sample' : 'bold 60px Sample'
    if (rtl) ctx.direction = 'rtl'
    ctx.lineJoin = mode === 'miter' ? 'miter' : 'round'
    ctx.lineWidth = 10
    ctx.strokeStyle = '#ff4057'
    ctx.fillStyle = '#ffffff'
    const start = performance.now()
    if (mode !== 'fill') ctx.strokeText(text, x, 210)
    const stroked = trace ? performance.now() : 0
    ctx.fillText(text, x, 210)
    const filled = trace ? performance.now() : 0
    const data = ctx.getImageData(0, 0, 1080, 400).data
    const end = performance.now()
    times.push(end - start)
    if (trace) breakdown = {
      importMs: loaded - startLoad, registerMs: registered - loaded,
      canvasMs: created - registered, setupMs: start - created,
      strokeMs: mode === 'fill' ? 0 : stroked - start, fillMs: filled - stroked,
      readMs: end - filled, importToReadMs: end - startLoad,
    }
    first ??= data
    last = data
  }
  assert.equal(first.length, 1080 * 400 * 4)
  assert(first.some(v => v > 0))
  assert.equal(Buffer.from(first).equals(Buffer.from(last)), mode === 'fixed')
  // Check each cluster outside the timing loop. Distinct nonempty images
  // rule out a repeated missing-glyph box. Color emoji must carry chroma.
  if (extra[mode]) {
    const glyphs = new Set()
    for (const char of [...extra[mode][1], '\u0378']) {
      const ctx = createCanvas(96, 96).getContext('2d')
      ctx.font = '60px Sample'
      if (rtl) ctx.direction = 'rtl'
      ctx.fillText(char, rtl ? 88 : 8, 70)
      const bytes = Buffer.from(ctx.getImageData(0, 0, 96, 96).data)
      if (char === '\u0378') {
        assert(!glyphs.has(bytes.toString('base64')), engine + ' rendered a missing glyph')
        break
      }
      let ink = 0
      for (let i = 0; i < bytes.length; i += 4) {
        if (bytes[i+3] && (mode !== 'emoji' || bytes[i] !== bytes[i+1] || bytes[i] !== bytes[i+2])) ink++
      }
      assert(ink > 30, engine + ' failed to render ' + char)
      glyphs.add(bytes.toString('base64'))
    }
    assert.equal(glyphs.size, extra[mode][1].length)
    if (rtl) {
      const ctx = createCanvas(512, 96).getContext('2d')
      ctx.font = '60px Sample'
      ctx.direction = 'rtl'
      const word = mode === 'ar' ? 'سلام' : 'שלום'
      if (mode === 'ar') assert(ctx.measureText(word).width < ctx.measureText('س‌ل‌ا‌م').width)
      ctx.fillText(word, 480, 70)
      assert(ctx.getImageData(256, 0, 256, 96).data.some(v => v > 0))
      assert(!ctx.getImageData(0, 0, 256, 96).data.some(v => v > 0))
    }
  }
  return { firstMs: times[0], firstEightMs: times.slice(0, 8).reduce((a, b) => a + b), warmMs: median(times.slice(11)), ...breakdown }
}

const [, , engine, mode] = process.argv
if (engine) {
  assert(engines.includes(engine) && cases.includes(mode))
  console.log(JSON.stringify(await sample(engine, mode)))
} else {
  for (const name of cases) {
    if (extra[name] && !existsSync(extra[name][0])) {
      console.log(JSON.stringify({ name, missingFont: extra[name][0] }))
      process.exitCode = 1
      continue
    }
    const runs = []
    for (let i = 0; i < 5; i++) {
      const row = {}
      for (const id of engines) {
        row[id] = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), id, name]))
      }
      runs.push(row)
      engines.reverse()
    }
    const summary = {}
    for (const id of engines) {
      summary[id] = Object.fromEntries(Object.keys(runs[0][id]).map(key => [key, median(runs.map(run => run[id][key]))]))
    }
    const ratio = summary.bediz.warmMs / summary['@napi-rs/canvas'].warmMs
    console.log(JSON.stringify({ name, ratio, summary, runs }))
    if (process.env.BEDIZ_CHECK_RATIO === '1' && ratio > 1.10) process.exitCode = 1
    if (process.env.BEDIZ_CHECK_FIRST === '1' && summary.bediz.firstMs > 1.10 * summary['@napi-rs/canvas'].firstMs)
      process.exitCode = 1
  }
}
