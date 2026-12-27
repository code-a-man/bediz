// Some exporters wrap attribute values in typographic quotes. Only normalize
// complete delimiter pairs, leaving ordinary quoted values and text intact.
// The native XML scanner still validates the entire repaired document.
export function repairSvgMarkup(data: Buffer) {
  if (!data.includes('”') && !data.includes('’')) return data
  const source = data.toString('utf8')
  if (source.includes('\ufffd')) return data
  const tag = /<([\w:.-]+)/y
  const field = /\s+([\w:.-]+)\s*=\s*("[^"<]*"|'[^'<]*'|“[^”<]*”|‘[^’<]*’)/y
  const tail = /\s+([+\d.eE-]+\s+[+\d.eE-]+\s+[+\d.eE-]+)”(?=\s*\/?>)/y
  let cursor = 0
  let copied = 0
  let output = ''
  for (;;) {
    const at = source.indexOf('<', cursor)
    if (at < 0) break
    const end = source.startsWith('<!--', at)
      ? '-->'
      : source.startsWith('<![CDATA[', at)
        ? ']]>'
        : source.startsWith('<?', at)
          ? '?>'
          : ''
    if (end) {
      const close = source.indexOf(end, at + 2)
      if (close < 0) return data
      cursor = close + end.length
      continue
    }
    tag.lastIndex = at
    const start = tag.exec(source)
    if (!start) {
      cursor = at + 1
      continue
    }
    cursor = tag.lastIndex
    for (;;) {
      field.lastIndex = cursor
      const attr = field.exec(source)
      if (!attr) break
      cursor = field.lastIndex
      const [, name, quoted] = attr
      const value = quoted.slice(1, -1)
      const quote = quoted[0] === '“' ? '"' : quoted[0] === '‘' ? "'" : ''
      const namespace = name === 'xmlns' && value === '“http://www.w3.org/2000/svg”'
      if (quote || namespace) {
        if (quote && value.includes(quote)) return data
        const delim = quote || quoted[0]
        output +=
          source.slice(copied, cursor - quoted.length) +
          delim +
          (namespace ? value.slice(1, -1) : value) +
          delim
        copied = cursor
      }
      // A damaged viewBox can repeat its last three numbers. Discard only
      // that exact duplicate at the end of the svg start tag.
      if (start[1] !== 'svg' || name !== 'viewBox') continue
      tail.lastIndex = cursor
      const extra = tail.exec(source)
      if (!extra) continue
      const parts = value.trim().split(/[\s,]+/)
      if (parts.length !== 4 || parts.slice(1).join(' ') !== extra[1].split(/\s+/).join(' ')) continue
      output += source.slice(copied, cursor)
      copied = cursor = tail.lastIndex
    }
  }
  return copied ? Buffer.from(output + source.slice(copied)) : data
}

// Only inline SVG data is eligible. Never resolve an embedded URL or file.
export function svgData(uri: string) {
  const header = /^data:image\/svg\+xml(?:;charset=utf-8)?(;base64)?,/i.exec(uri)
  if (!header) return
  const payload = uri.slice(header[0].length)
  if (header[1]) {
    if (!/^[a-z0-9+/\s]+={0,2}$/i.test(payload)) return
    return Buffer.from(payload, 'base64')
  }
  try {
    return Buffer.from(decodeURIComponent(payload))
  } catch {
    // A malformed image must not prevent its siblings from rendering.
  }
}
