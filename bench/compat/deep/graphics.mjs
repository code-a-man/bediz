const modes = [
  'source-over', 'source-in', 'source-out', 'source-atop', 'destination-over', 'destination-in',
  'destination-out', 'destination-atop', 'lighter', 'copy', 'xor', 'multiply', 'screen', 'overlay',
  'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference',
  'exclusion', 'hue', 'saturation', 'color', 'luminosity',
]
const filters = [
  'none', 'brightness(150%)', 'contrast(50%)', 'grayscale(75%)', 'hue-rotate(60deg)', 'invert(80%)',
  'opacity(50%)', 'saturate(180%)', 'sepia(90%)', 'blur(2px)', 'drop-shadow(3px 1px 2px red)',
  'grayscale(50%) contrast(150%)', 'blur(1px) opacity(60%)',
]

function tile(api) {
  const s = api.createCanvas(8, 8).getContext('2d')
  s.fillStyle = '#d9471c'
  s.fillRect(0, 0, 4, 8)
  s.fillStyle = '#1825d080'
  s.fillRect(2, 2, 6, 4)
  return s.canvas
}

function shapes(c) {
  c.moveTo(1, 3)
  c.lineTo(14, 2)
  c.arcTo(29, 1, 28, 9, 4)
  c.bezierCurveTo(16, 14, 30, 18, 26, 28)
  c.quadraticCurveTo(11, 22, 3, 28)
  c.closePath()
  c.moveTo(20, 14)
  c.arc(14, 14, 6, 0, 2 * Math.PI)
  c.ellipse(15, 19, 7, 2, .7, 0, Math.PI, true)
  c.roundRect(6, 8, 12, 10, [2, 3, 1, 0])
}

// A case is reproducible from its numeric ID, independent of suite order.
function scene(c, seed) {
  let state = seed
  const next = n => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) >>> 8) % n
  for (let i = 0; i < 6; i++) {
    c.save()
    c.translate(next(30), next(30))
    c.rotate(next(12) * Math.PI / 6)
    c.globalAlpha = (1 + next(4)) / 4
    c.globalCompositeOperation = modes[next(modes.length)]
    c.fillStyle = c.strokeStyle = 'rgb(' + next(256) + ',' + next(256) + ',' + next(256) + ')'
    if (next(4) === 0) { c.beginPath(); c.rect(-5, -6, 14, 17); c.clip() }
    c.beginPath()
    switch (next(4)) {
      case 0: c.arc(0, 0, next(9) + 1, 0, Math.PI * 2); break
      case 1: c.roundRect(-6, -4, 12, 8, next(4)); break
      case 2: c.rect(-5, -4, next(13) + 3, next(12) + 2); break
      case 3: c.moveTo(-7, 4); c.quadraticCurveTo(0, -16, 8, 4); c.closePath(); break
    }
    if (next(2)) c.fill()
    else { c.lineWidth = 1 + next(4); c.stroke() }
    c.restore()
  }
}

export function graphics({ draw }) {
  for (const mode of modes) {
    for (const alpha of [true, false]) {
      draw('blend/' + alpha + '/' + mode, c => {
        c.fillStyle = '#ce354899'
        c.fillRect(0, 0, 24, 24)
        c.globalCompositeOperation = mode
        c.fillStyle = '#4892f480'
        c.fillRect(8, 8, 24, 24)
      }, 32, 32, { alpha })
    }
  }
  for (const filter of filters) {
    for (const source of ['fill', 'image']) {
      draw('filter/' + source + '/' + filter, (c, api) => {
        c.filter = filter
        if (source === 'image') c.drawImage(tile(api), 12, 12)
        else { c.fillStyle = '#6289d8a0'; c.fillRect(8, 8, 16, 16) }
      })
    }
  }
  for (const kind of ['linear', 'radial', 'conic']) {
    for (const transform of ['none', 'before', 'after']) {
      draw('gradient/' + kind + '/' + transform, c => {
        if (transform === 'before') c.translate(5, 3)
        const g = kind === 'linear' ? c.createLinearGradient(0, 0, 28, 18) :
          kind === 'radial' ? c.createRadialGradient(11, 15, 2, 16, 16, 14) : c.createConicGradient(.6, 16, 16)
        for (const [pos, color] of [[0, 'red'], [.5, '#00ff0080'], [.5, 'blue'], [1, 'transparent']]) {
          g.addColorStop(pos, color)
        }
        if (transform === 'after') c.translate(5, 3)
        c.fillStyle = g
        c.fillRect(0, 0, 32, 32)
      })
    }
  }
  for (const repeat of ['repeat', 'repeat-x', 'repeat-y', 'no-repeat']) {
    for (const transform of [false, true]) {
      draw('pattern/' + repeat + '/' + transform, (c, api) => {
        const p = c.createPattern(tile(api), repeat)
        if (transform) p.setTransform(new api.DOMMatrix().translate(2, 4).rotate(30))
        c.fillStyle = p
        c.fillRect(0, 0, 32, 32)
      })
    }
  }
  for (const level of ['off', 'low', 'medium', 'high']) {
    for (const method of ['drawImage', 'drawCanvas']) {
      for (const [size, args] of Object.entries({
        copy: [6, 7], up: [1, 2, 29, 26], down: [4, 3, 3, 5], crop: [2, 3, 4, 3, 6, 8, 15, 20],
        outside: [-2, -2, 8, 8, 0, 0, 24, 24], negative: [20, 20, -16, -12],
      })) {
        draw(method + '/' + size + '/' + level, (c, api) => {
          c.imageSmoothingEnabled = level !== 'off'
          if (level !== 'off') c.imageSmoothingQuality = level
          c[method](tile(api), ...args)
        })
      }
    }
  }
  draw('state/self-copy', (c, api) => {
    c.drawImage(tile(api), 0, 0)
    c.drawImage(c.canvas, 4, 0)
  })
  draw('state/dirty', (c, api) => {
    const data = tile(api).getContext('2d').getImageData(0, 0, 8, 8)
    c.translate(5, 5)
    c.globalAlpha = .2
    c.putImageData(data, -1, 2, 6, 7, -6, -4)
  })
  draw('state/clip', c => {
    c.save()
    c.rect(2, 2, 24, 22)
    c.rect(8, 8, 6, 4)
    c.clip('evenodd')
    c.fillRect(0, 0, 32, 32)
    c.clearRect(20, 20, 12, 12)
    c.restore()
    c.strokeRect(1.5, 1.5, 29, 29)
  })
  draw('state/dash', c => {
    c.setLineDash([4, 4])
    c.lineWidth = 2
    c.moveTo(0, 16)
    c.lineTo(32, 16)
    c.stroke()
  })
  for (const method of ['fill', 'evenodd', 'stroke', 'dash', 'clip']) {
    for (const path of [false, true]) {
      draw('curves/' + method + '/' + path, (c, api) => {
        const p = path ? new api.Path2D() : c
        shapes(p)
        const args = path ? [p] : []
        if (method === 'clip') { c.clip(...args); c.fillRect(0, 0, 32, 32) }
        else if (method === 'fill' || method === 'evenodd') c.fill(...args, method === 'fill' ? 'nonzero' : 'evenodd')
        else {
          if (method === 'dash') c.setLineDash([2, 4, 6])
          c.lineJoin = 'round'
          c.lineCap = 'square'
          c.lineWidth = 2.5
          c.stroke(...args)
        }
      })
    }
  }
  for (let seed = 1; seed <= 256; seed++) draw('scene/' + String(seed).padStart(3, '0'), c => scene(c, seed))
}
