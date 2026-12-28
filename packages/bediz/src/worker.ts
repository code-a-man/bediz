import { parentPort } from 'node:worker_threads'
import { clearRenderCaches, render } from './native/binding.js'

parentPort?.on('message', ({ clear, id, commands, resources, face, record, metadata }) => {
  if (clear) return clearRenderCaches()
  try {
    const assets = resources.map((b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength))
    const bytes = render({
      face,
      metadata,
      commands: Buffer.from(commands.buffer, commands.byteOffset, commands.byteLength),
      resources: assets,
    })
    // The addon creates a fresh, unpooled ArrayBuffer for every result.
    const recorded = record?.map(({ key, slot }: { key: string; slot: number }) => [key, assets[slot]])
    parentPort?.postMessage({ id, bytes, recorded }, [bytes.buffer as ArrayBuffer])
  } catch (e) {
    parentPort?.postMessage({ id, error: String(e) })
  }
})
parentPort?.postMessage({ ready: true })
