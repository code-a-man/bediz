// Read the measured rounds, including the two middle rates for the four-round codec tests.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const engines = ['bediz', 'napi', 'canvas']

function median(values) {
  assert(values.every(Number.isFinite))
  values.sort((a,b) => a-b)
  const mid = Math.floor(values.length/2)
  return values.length % 2 ? values[mid] : (values[mid-1]+values[mid])/2
}

// Each harness reports its own timing window. Preserve that window in the CSV.
const cpuScope = {
  jobs: '30 requests', 'jobs-jpeg': '30 requests', 'jobs-webp': '30 requests', 'jobs-avif': '30 requests',
  rgba: '120 operations', 'paint-results': 'process',
  'node-profile-results': 'process', 'async-profile-results': 'process',
  'shadow-results': '100 frames', 'filter-results': '100 frames',
  'codec-node': '12 frames', 'export-results': 'per image',
}

function metrics(samples) {
  const profile = !!samples[0].sizes
  const mid = fn => median(samples.map(fn))
  const latency = key => samples[0][key] == null ? '' : mid(s => s[key]) / (profile ? 1000 : 1)
  const rates = samples.map(s => s.fps)
  assert(rates.every(v => v > 0))
  const bytes = s => profile && s.bytes == null ? s.sizes.reduce((a,b) => a+b, 0) / s.sizes.length : s.bytes ?? s.size
  return {
    fps: median(rates), min_fps: Math.min(...rates), max_fps: Math.max(...rates), rounds: samples.length,
    p50_ms: latency(samples[0].p50ms == null ? 'p50' : 'p50ms'), p99_ms: latency('p99'),
    peak_MiB: mid(s => s.peakMiB ?? s.rss) / (profile ? 1048576 : 1),
    cpu_ms: mid(s => s.cpuMs ?? 1000 * (s.cpuSeconds ?? s.cpu)),
    bytes: bytes(samples[0]) == null ? '' : mid(bytes),
  }
}

export function measurements(host) {
  const dir = new URL('../docs/benchmarks/' + host + '/', import.meta.url)
  const load = file => JSON.parse(readFileSync(new URL(file + '.json', dir)))
  const rows = []
  function add(name, file, runs, summary) {
    assert.equal(runs.length, file === 'codec-node' ? 4 : 5)
    const stats = engines.map(engine => runs.every(run => !run[engine]) ? null : metrics(runs.map(run => run[engine])))
    if (summary) {
      engines.forEach((engine, i) => {
        if (stats[i]) Object.assign(stats[i], summary[engine].pixels)
      })
    }
    const rates = stats.map(s => s?.fps ?? null)
    assert(name && rates[0] && rates[1] && cpuScope[file])
    rows.push({ name, file, rates, stats, scope: cpuScope[file] })
  }

  const jobs = load('jobs')
  const titles = { report: 'Report chart', watermark: 'Watermark', thumbnail: 'Thumbnail' }
  for (const [key, label] of Object.entries(titles)) {
    add(label, 'jobs', jobs[key].runs)
  }
  for (const [format, title] of Object.entries({ jpeg: 'JPEG', webp: 'WebP', avif: 'AVIF' })) {
    const file = 'jobs-' + format
    const data = load(file)
    assert.equal(data.format, format)
    assert.equal(data.quality, 85)
    if (format === 'avif') assert.deepEqual([data.chromaSubsampling, data.speed, data.threads], [0, 8, 1])
    for (const [key, label] of Object.entries(titles)) {
      const { runs, summary } = data.results[key]
      add(label + ' · ' + title, file, runs, summary)
    }
  }
  for (const type of ['node', 'async']) {
    const file = type + '-profile-results'
    const {modes, results} = load(file)
    for (const [mode, options] of Object.entries(modes)) {
      const label = type === 'node' ? 'Profile card' : 'Async profile'
      add(label + ' · PNG ' + options.compressionLevel, file, results.filter(row => row.mode === mode))
    }
  }
  add('RGBA read + write', 'rgba', load('rgba').runs)
  const names = {
    horizontal: 'Horizontal gradient', vertical: 'Vertical gradient', diagonal: 'Diagonal gradient',
    radial: 'Radial gradient', conic: 'Conic gradient', fillonly: 'Path fill',
    strokeonly: 'Dashed stroke', paths: 'Fill + stroke',
    jpeg92: 'JPEG 92', jpeg100: 'JPEG 100', webp100: 'WebP 100', gif: 'GIF',
    defaultPng: 'Default PNG', png: 'PNG 1',
  }
  for (const {name, runs} of load('paint-results').results) add(names[name], 'paint-results', runs)
  for (const effect of ['shadow', 'filter']) {
    const file = effect + '-results'
    const label = effect === 'shadow' ? 'Shadow' : 'CSS filter'
    for (const {summary, runs} of load(file)) add(label + ' · ' + summary.blur + ' px', file, runs)
  }
  for (const [name, runs] of Object.entries(load('codec-node').results)) {
    const [format, quality] = name.split('-q')
    add((format === 'avif' ? 'AVIF' : 'WebP') + ' · quality ' + quality, 'codec-node', runs)
  }
  for (const {summary, runs} of load('export-results')) add('Export · ' + names[summary.name], 'export-results', runs)
  assert.equal(rows.length, 41)
  assert.equal(new Set(rows.map(row => row.name)).size, rows.length)
  return rows
}
