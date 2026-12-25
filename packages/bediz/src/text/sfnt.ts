// Offsets are relative to the beginning of a stand-alone SFNT face.
function table(bytes: Buffer, tag: string) {
  if (bytes.length < 12) return
  const end = 12 + bytes.readUInt16BE(4) * 16
  if (end > bytes.length) return
  for (let i = 12; i < end; i += 16) {
    if (bytes.toString('latin1', i, i + 4) !== tag) continue
    const offset = bytes.readUInt32BE(i + 8)
    const length = bytes.readUInt32BE(i + 12)
    if (offset >= end && offset + length <= bytes.length) return bytes.subarray(offset, offset + length)
  }
}

// Portable layout can use a TrueType face with metrics but no outlines.
// Rebuild the directory with an empty glyph table and a zeroed loca.
// The original bytes stay immutable, and Blood validates the entire face.
export function metricsOnly(bytes: Buffer) {
  if (bytes.length < 12 || bytes.readUInt32BE(0) !== 0x10000) return
  const count = bytes.readUInt16BE(4)
  const end = 12 + count * 16
  if (count >= 4095 || end > bytes.length || table(bytes, 'glyf')) return
  const loca = table(bytes, 'loca')
  if (!loca || loca.length > 262144) return
  const data = Buffer.alloc(bytes.length + 16 + loca.length)
  bytes.copy(data, 0, 0, end)
  bytes.copy(data, end + 16, end)
  data.writeUInt16BE(count + 1, 4)
  const selector = Math.floor(Math.log2(count + 1))
  data.writeUInt16BE(16 << selector, 6)
  data.writeUInt16BE(selector, 8)
  data.writeUInt16BE((count + 1) * 16 - (16 << selector), 10)
  for (let i = 12; i < end; i += 16) {
    const name = data.toString('latin1', i, i + 4)
    const offset = data.readUInt32BE(i + 8)
    if (name === 'glyf' || offset < end || offset + data.readUInt32BE(i + 12) > bytes.length) return
    data.writeUInt32BE(name === 'loca' ? bytes.length + 16 : offset + 16, i + 8)
    if (name === 'loca') data.writeUInt32BE(0, i + 4)
  }
  data.write('glyf', end)
  data.writeUInt32BE(data.length, end + 8)
  return data
}

// AAT horizontal tracking at the default track, in CSS pixels.
export function tracking(bytes: Buffer, size: number) {
  const trak = table(bytes, 'trak')
  const head = table(bytes, 'head')
  if (!trak || !head || head.length < 20 || trak.length < 12 || trak.readUInt32BE(0) !== 0x10000) return 0
  const base = trak.readUInt16BE(6)
  if (!base || base + 8 > trak.length) return 0
  const count = trak.readUInt16BE(base)
  const n = trak.readUInt16BE(base + 2)
  const sizes = trak.readUInt32BE(base + 4)
  if (!n || sizes + n * 4 > trak.length || base + 8 + count * 8 > trak.length) return 0
  for (let i = 0; i < count; i++) {
    const row = base + 8 + i * 8
    if (trak.readInt32BE(row) !== 0) continue
    const start = trak.readUInt16BE(row + 6)
    if (start + n * 2 > trak.length) return 0
    const scale = size / head.readUInt16BE(18)
    let prev = trak.readInt16BE(start)
    let x = trak.readInt32BE(sizes) / 65536
    for (let j = 1; j < n && x < size; j++) {
      const y = trak.readInt32BE(sizes + 4 * j) / 65536
      const next = trak.readInt16BE(start + 2 * j)
      if (y > size) return (prev + ((size - x) * (next - prev)) / (y - x)) * scale
      prev = next
      x = y
    }
    return prev * scale
  }
  return 0
}
