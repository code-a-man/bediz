// Package names are separate from the raster libraries they use.
export const packages = { bediz: 'bediz', napi: '@napi-rs/canvas', canvas: 'canvas' }

// Rotate the first process, including the middle slot in three-way runs.
export function order(engines, round) {
  const start = round % engines.length
  return [...engines.slice(start), ...engines.slice(0, start)]
}

export function pngSync(surface, options) {
  return surface.encodeSync
    ? surface.encodeSync('png', options)
    : surface.toBuffer('image/png', options)
}

export function pngAsync(surface, options) {
  if (surface.encode) return surface.encode('png', options)
  return new Promise((resolve, reject) => {
    surface.toBuffer((error, bytes) => error ? reject(error) : resolve(bytes), 'image/png', options)
  })
}
