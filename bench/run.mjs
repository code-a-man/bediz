// Run the release workloads sequentially. Later jobs use the PNGs from earlier ones.
import { execFileSync } from 'node:child_process'

for (const command of [
  'jobs.mjs',
  'jobs.mjs jpeg',
  'jobs.mjs webp',
  'jobs.mjs avif',
  'prepare.mjs',
  'profile.mjs --node',
  'profile.mjs --async',
  'rgba.mjs',
  'paint.mjs',
  'shadow.mjs',
  'shadow.mjs --filter',
  'codec-node.mjs',
  'image/export.mjs',
  'documents/svg-export.mjs',
]) {
  execFileSync(process.execPath, ('bench/' + command).split(' '), { stdio: 'inherit' })
}
