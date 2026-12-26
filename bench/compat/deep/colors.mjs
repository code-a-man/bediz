const css = [
  'red', '#FF000080', 'rgb(255 0 0 / 50%)', 'hsl(0,100%,50%)', 'hwb(180 10% 20%)',
  'lab(60% 20 -40)', 'lch(60% 40 45)', 'oklab(60% .2 -.1)', 'oklch(60% .2 45)',
  'color(rec2020 0.1 0.5 0.8)', 'color(xyz-d50 .5 .4 .2)', 'currentColor', 'transparent',
  'rgb(from #123 calc(r + 10) g b)', 'rgb(100% 0% 0% / calc(1 / 2))',
  'hsl(from red 180 s l)', 'rgb(calc(255 - 50) 0 0)', 'rgb(none 120 50)', 'invalid',
  ...['srgb', 'oklab', 'srgb-linear', 'hsl', 'lab', 'lch', 'oklch', 'display-p3'].map(
    space => 'color-mix(in ' + space + ', red, blue)'),
]
export function colors({ test, draw }) {
  for (const color of css) {
    draw('css/' + color, ctx => {
      ctx.fillStyle = '#30ab20'
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
    }, 1, 1)
    test('style/' + color, api => {
      const c = api.createCanvas(1, 1).getContext('2d')
      return ['fillStyle', 'strokeStyle', 'shadowColor'].map(key => {
        c[key] = '#30ab20'
        c[key] = color
        return c[key]
      })
    })
    test('stop/' + color, api => {
      const g = api.createCanvas(1, 1).getContext('2d').createLinearGradient(0, 0, 1, 1)
      try { g.addColorStop(0, color) } catch (e) { return e.name }
      return 'accepted'
    })
  }
  for (const colorSpace of ['srgb', 'display-p3']) {
    for (const color of ['red', 'color(display-p3 1 0 0)', 'color(display-p3 0 1 0)', 'color(display-p3 1 .5 .1)']) {
      draw('profile/' + colorSpace + '/' + color, c => {
        c.fillStyle = color
        c.fillRect(0, 0, 1, 1)
      }, 1, 1, { colorSpace })
    }
  }
  for (const alpha of [true, false]) {
    for (const mode of ['direct', 'pattern', 'filter', 'shadow', 'p3', 'copy']) {
      test('float/' + alpha + '/' + mode, api => {
        const options = { pixelFormat: 'rgba-float32' }
        const s = api.createCanvas(1, 1).getContext('2d', { colorType: 'float16', alpha })
        const p = s.createImageData(1, 1, options)
        p.data.set([.87, .49, .131, .25])
        s.putImageData(p, 0, 0)
        const d = api.createCanvas(1, 1).getContext('2d', mode === 'direct' ? {} :
          { colorType: 'float16', colorSpace: mode === 'p3' ? 'display-p3' : 'srgb' })
        if (mode === 'pattern') {
          d.fillStyle = d.createPattern(s.canvas, 'repeat')
          d.fillRect(0, 0, 1, 1)
        } else {
          if (mode === 'filter') d.filter = 'brightness(75%)'
          if (mode === 'shadow') { d.shadowColor = 'red'; d.shadowBlur = 2 }
          d.drawImage(s.canvas, 0, 0)
        }
        return {
          rgba: [...d.getImageData(0, 0, 1, 1).data],
          float: [...d.getImageData(0, 0, 1, 1, options).data].map(n => +n.toFixed(5)),
          raw: d.canvas.data().toString('hex'),
        }
      })
    }
  }
}
