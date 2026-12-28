import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

// Check after timing. A repeated file invalidates the entire batch.
export function unique(outputs, count) {
  assert.equal(outputs.length, count)
  const digests = outputs.map(output => createHash('sha256').update(output).digest('hex'))
  assert.equal(new Set(digests).size, count, 'Repeated output within timed batch')
}
