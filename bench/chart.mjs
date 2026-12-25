// Regenerate the README charts from the checked-in measurements.
import { writeFileSync } from 'node:fs'
import { measurements } from './results.mjs'

const assets = new URL('../docs/assets/', import.meta.url)
const labels = ['Bediz', '@napi-rs/canvas', 'canvas']
const operations = ['RGBA read + write', 'Vertical gradient', 'Conic gradient', 'Fill + stroke',
  'Shadow · 4 px', 'CSS filter · 2 px', 'Export · Default PNG', 'Export · PNG 1']
const scenarios = ['Report chart', 'Watermark', 'Thumbnail', 'Profile card · PNG 6', 'Profile card · PNG 1']
const number = (value) => value === null ? 'n/a' : value.toLocaleString('en-US', {maximumFractionDigits: 1})
const fills = ['#f02743', 'url(#hatch)', '#97979e']
const columns = [771, 1005, 1164]
const multiple = (values, i) => i === 1 ? '1×' : (values[i] / values[1]).toFixed(2) + '×'

function plot([name, ...values], i) {
  if (values.some(v => v !== null && !(Number.isFinite(v) && v > 0))) throw Error(name)
  const peak = Math.max(...values)
  const bars = values.map((v, j) => v === null ? '' :
    `    <rect x="339" y="${-19 + j*13}" width="${(307*v/peak).toFixed(1)}" height="10" fill="${fills[j]}"/>`).join('\n')
  const rates = values.map((v, j) => {
    const x = columns[j]
    if (v === null) return `      <text x="${x}" y="7" fill="#b9b4b5">n/a</text>`
    return `      <text x="${x}" y="-3" fill="${j === 0 ? '#ff5268' : '#eae7e7'}">${number(v)}</text>
      <text x="${x}" y="21" font-size="18" fill="${j === 0 ? '#ff8794' : '#b9b4b5'}">${multiple(values, j)}</text>`
  }).join('\n')
  return `  <g transform="translate(0 ${111 + i * 66})">
    <text x="36" y="7">${name}</text>
${bars}
    <g text-anchor="end">
${rates}
    </g>
  </g>`
}
function chart(filename, host, rows, unit, note) {
  const height = 156 + rows.length * 66
  const description = rows.map(([name, ...values]) =>
    name + ', ' + values.map((v,i) => labels[i] + ' ' + number(v) +
      (v === null ? '' : ' (' + multiple(values, i) + ')')).join(', ')).join('. ')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${height}" width="1200" height="${height}" role="img" aria-labelledby="title desc">
  <title id="title">CPU throughput on ${host}, in ${unit} per second</title>
  <desc id="desc">Bars follow column order and scale independently per row. ${description}.</desc>
  <defs>
    <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse">
      <path d="M-1 1L1-1M0 7L7 0M6 8L8 6" stroke="#eeeaea" stroke-width="2"/>
    </pattern>
  </defs>
  <rect width="1200" height="${height}" fill="#090909"/>
  <g font-family="SFMono-Regular, Consolas, Liberation Mono, monospace" font-size="23" fill="#eae7e7">
    <g font-size="20" fill="#b9b4b5">
      <text x="36" y="51">${unit.toUpperCase()} / SEC</text>
      <text x="339" y="51">napi-rs = 1×</text>
      <g text-anchor="end">
        <text x="771" y="51" fill="#ff5268">bediz</text>
        <text x="1005" y="51">@napi-rs/canvas</text>
        <text x="1164" y="51">canvas</text>
      </g>
    </g>
${rows.map(plot).join('\n')}
    <g font-size="19" fill="#b9b4b5">
      <text x="36" y="${height-41}">${host}   /   Node 24.15.0   /   CPU</text>
      <text x="1164" y="${height-41}" text-anchor="end">${note}</text>
    </g>
  </g>
</svg>\n`
  writeFileSync(new URL(filename, assets), svg)
}


for (const [host, title] of [['m4', 'Apple M4'], ['linux', 'Hetzner Linux x64']]) {
  const rows = measurements(host)
  const byName = new Map(rows.map(row => [row.name, row.rates]))
  const select = names => names.map(name => [name, ...byName.get(name)])
  const suffix = host === 'm4' ? '.svg' : '-linux.svg'
  chart('throughput' + suffix, title, select(operations), 'operations', 'n/a = unsupported by canvas 3.2.5')
  chart('scenarios' + suffix, title, select(scenarios), 'images', 'PNG level 6 unless marked PNG 1')

  const formats = rows.filter(row => row.file.startsWith('jobs-')).map(row => [row.name, ...row.rates])
  chart('formats' + suffix, title, formats, 'images', 'Quality 85 / canvas supports JPEG only')

  const fields = [...Object.keys(rows[0].stats[0]), 'mae', 'psnr']
  const csv = [['workload', 'package', ...fields, 'cpu_scope', 'source']]
  for (const {name, file, stats, scope} of rows) {
    stats.forEach((s,i) => {
      if (s) csv.push([name, labels[i], ...fields.map(field => s[field]), scope, file + '.json'])
    })
  }
  const dir = new URL('../benchmarks/' + host + '/', assets)
  writeFileSync(new URL('metrics.csv', dir), csv.map(row => row.join(',')).join('\n') + '\n')

  const lines = [
    '# ' + title + ' results', '',
    '[Benchmark protocol](../../../BENCHMARK.md) · [Output gallery](outputs/README.md) · [Resource measurements](metrics.csv)', '',
    'Median requests per second, one request at a time. Select a workload to inspect all rounds. The number beneath each rate compares it with `@napi-rs/canvas` (1×). A dash marks an unsupported operation.', '',
    'Report charts, watermarks and thumbnails use PNG level 6 unless marked JPEG, WebP or AVIF. All three formats use quality 85. The [CSV](metrics.csv) includes the file size, RGB error and PSNR for these nine jobs.', '',
    '| Workload | Bediz | @napi-rs/canvas | canvas |',
    '| --- | ---: | ---: | ---: |',
  ]
  for (const {name, file, rates} of rows) {
    const values = rates.map((rate, i) => rate === null ? '—' :
      `${number(rate)}<br><sub>${multiple(rates, i)}</sub>`)
    lines.push('| [' + name + '](' + file + '.json) | ' + values.join(' | ') + ' |')
  }
  writeFileSync(new URL('README.md', dir), lines.join('\n') + '\n')
}
