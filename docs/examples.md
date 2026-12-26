# Node.js examples

Run these ES modules with Node.js 18+ after [installing Bediz](../packages/bediz/README.md). See the [Node.js guide](../packages/bediz/README.md) for fonts and buffer output.

## Draw an SVG wave

<img src="assets/wave.svg" width="100%" alt="A ribbon of red Bézier curves crossing on a black canvas.">

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas, SvgExportFlag } from '@code-a-man/bediz'

const canvas = createCanvas(960, 180, SvgExportFlag.NoPrettyXML)
const ctx = canvas.getContext('2d')
ctx.fillStyle = '#090909'
ctx.fillRect(0, 0, 960, 180)
ctx.lineWidth = 1.5
ctx.strokeStyle = '#ff4057'

for (let i = 0; i < 44; i++) {
  const t = i / 43
  ctx.beginPath()
  ctx.moveTo(0, 40 + 100 * t)
  ctx.bezierCurveTo(340, 370 - 500 * t, 620, -190 + 520 * t, 960, 125 - 70 * t)
  ctx.stroke()
}
await writeFile('wave.svg', canvas.getContent())
```

## Watermark an image

Place a PNG named `report.png` in the working directory. This example keeps its original dimensions and adds a translucent label in the bottom right.

```js
import { writeFile } from 'node:fs/promises'
import { createCanvas, loadImage } from '@code-a-man/bediz'

const image = await loadImage('report.png')
const canvas = createCanvas(image.width, image.height)
const ctx = canvas.getContext('2d')
ctx.drawImage(image, 0, 0)
ctx.font = 'bold 36px sans-serif'
ctx.textAlign = 'right'
ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
ctx.fillText('PREVIEW', canvas.width - 32, canvas.height - 32)
await writeFile('preview.png', await canvas.encode('png'))
```
