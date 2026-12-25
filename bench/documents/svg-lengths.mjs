// Compare the public Image size in both text renderers on macOS.
import assert from 'node:assert/strict'
import bediz from 'bediz'
import napi from '@napi-rs/canvas'

const units = 'px em ex ch cap ic lh pt pc cm mm in q vw dvh svmin cqb rem rch rex rlh'.split(' ')
const values = [
  'calc(pi * 5px)', 'calc(e * 3px)', 'calc(infinity * 1px)', 'calc(-infinity * 1px)',
  'calc(0px / 0)', 'calc(50% + 0px)', 'calc(10px + -5px)', 'min(10px,5%)',
  'calc(40% + 10px * .25)', 'calc(10px * (3/4))', 'calc(4% + 3)', 'calc(2 +2)',
  'calc(1px + 4)', 'calc(3px / 2px)', 'calc(20px*5em)', 'calc(2 + 1% * 2)',
  'min(1,2px)', 'max(1px,2%)', 'calc( 1px - 2px )', 'calc(18.5px - 2.5px)',
  'calc(10e1px - 2e-1px)', 'calc(-1e-2em + 22px)'
]
for (const unit of units) for (const n of [0, 0.25, 1, 1.5, 2, 3, 10.5, 27, 55.75]) {
  const l = n + unit
  values.push(l, `calc(${l})`, `calc(2*(${l} + 3px) - 2px)`, `calc(${l} + 10%)`,
    `calc(50% + ${l})`, `min(${l}, 5em, 10px)`, `max(${l}, 1em)`, `clamp(2px,${l},1in)`,
    `calc(100% - ${l})`, `calc(1cm + 20% + ${l})`)
}

for (const mode of ['portable', 'system']) {
  for (const api of [bediz, napi]) api.setTextRenderer(mode)
  for (const value of values) {
    const src = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${value}" height="20"><rect width="10" height="20"/></svg>`)
    const sizes = [bediz, napi].map(api => {
      const image = new api.Image()
      image.src = src
      return [image.naturalWidth, image.naturalHeight]
    })
    assert.deepEqual(sizes[0], sizes[1], mode + ' ' + value)
  }
  console.log(mode, values.length, 'SVG sizes matched')
}
