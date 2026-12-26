const document = body => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32">' + body + '</svg>')
const rect = attrs => '<rect width="32" height="32" ' + attrs + '/>'
const red = rect('fill="red"')
const filters = {
  flood: '<feFlood flood-color="blue"/>',
  blend: '<feFlood flood-color="blue" result="b"/><feBlend in="SourceGraphic" in2="b" mode="screen"/>',
  composite: '<feComposite in="SourceGraphic" in2="SourceGraphic" operator="out"/>',
  transfer: '<feComponentTransfer><feFuncR type="linear" slope="0"/><feFuncG type="linear" intercept="1" slope="0"/></feComponentTransfer>',
  morphology: '<feMorphology operator="erode" radius="4"/>',
  matrix: '<feColorMatrix type="saturate" values="0"/>',
  turbulence: '<feTurbulence baseFrequency="0.1" numOctaves="2" type="turbulence"/>',
  offset: '<feOffset dx="4" dy="6"/>',
  blur: '<feGaussianBlur stdDeviation="2"/>',
  merge: '<feOffset dx="15" result="o"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="o"/></feMerge>',
  tile: '<feOffset dx="4" result="o"/><feTile in="o"/>',
  convolve: '<feConvolveMatrix order="3" kernelMatrix="1 0 0 0 0 0 0 0 0"/>',
}

export function svg({ draw, reference }) {
  function image(id, bytes) {
    draw(id, async (c, api) => c.drawImage(await api.loadImage(bytes), 0, 0, 32, 32))
  }
  const ctx = reference.createCanvas(8, 8).getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 8, 8)
  for (const format of ['png', 'jpeg', 'webp', 'gif', 'svg+xml']) {
    const bytes = format === 'svg+xml' ? document(red) : ctx.canvas.encodeSync(format)
    image('direct/' + format, bytes)
    image('embedded/' + format, document('<image xlink:href="data:image/' + format + ';base64,' +
      bytes.toString('base64') + '" width="32" height="32"/>'))
  }
  for (const [name, primitive] of Object.entries(filters)) {
    image('svg-filter/' + name, document('<defs><filter id="f">' + primitive +
      '</filter></defs>' + rect('filter="url(#f)" fill="red"')))
  }
  for (const dash of ['4 4', '4,4', '3 2 1']) {
    for (const shape of ['path d="M0 16L32 16"', 'line x1="0" y1="16" x2="32" y2="16"']) {
      image('svg-dash/' + shape.split(' ')[0] + '/' + dash,
        document('<' + shape + ' stroke="red" stroke-width="2" stroke-dasharray="' + dash + '"/>'))
    }
  }
  const fills = ['hsl(0,100%,50%)', 'rgba(255,0,0,.5)', 'rgb(100%,0%,0%)', 'rgb(255 0 0)',
    'rgb(255,0,0)', '#ff000080', 'rebeccapurple', 'tomato', 'hotpink', 'orange', 'steelblue',
    'lightgray', 'cyan', 'magenta', 'teal', 'lime', 'yellowgreen', 'gold', 'pink', 'crimson']
  for (const fill of fills) image('svg-fill/' + fill, document(rect('fill="' + fill + '"')))
  const features = {
    style: rect('style="fill:currentColor;color:red"'),
    color: rect('fill="currentColor" color="red"'),
    stroke: rect('stroke="red" stroke-width="5" fill="none"'),
    opacity: rect('fill="red" opacity=".5"'),
    inherit: '<g fill="red"><g transform="translate(8 8)">' + rect('') + '</g></g>',
    clip: '<clipPath id="c" clipPathUnits="objectBoundingBox"><rect width=".5" height="1"/></clipPath>' + rect('clip-path="url(#c)"'),
    selector: '<style>g > .icon { fill: red }</style><g>' + rect('class="icon"') + '</g>',
    marker: '<defs><marker id="m" markerWidth="6" markerHeight="6"><rect width="5" height="5" fill="red"/></marker></defs><path stroke="black" d="M0 16H16" marker-end="url(#m)"/>',
    switch: '<switch><g requiredExtensions="urn:unused">' + red + '</g>' + rect('fill="blue"') + '</switch>',
    hidden: '<g visibility="hidden">' + red + '</g>',
    use: '<defs><rect id="a" width="4" height="4"/></defs><use xlink:href="#a" x="4" y="8"/>',
    reflect: '<linearGradient id="g" x2="25%" spreadMethod="reflect"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>' + rect('fill="url(#g)"'),
  }
  for (const [name, body] of Object.entries(features)) image('svg/' + name, document(body))
}
