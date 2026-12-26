// Compare the native 12-double reply for each full face and its private
// metrics-only buffer. This bypasses the JS string cache on both paths.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { nativeTarget } from '../../packages/bediz/src/native/target.ts'

const binding = createRequire(import.meta.url)(process.argv[2] ?? `../../packages/bediz/dist/bediz.${nativeTarget()}.node`)
const base = 'others/napi-rs-canvas/__test__/fonts/'
const paths = [
  'assets/SpaceGrotesk-Bold.ttf',
  ...['Lato-Regular','SourceSerifPro-Regular','RMStatic-BoldItalic','Oswald','SourceHanSerifCN-Bold'].map(n => base+n+'.ttf'),
]
if (process.platform === 'darwin') paths.push('/System/Library/Fonts/Supplemental/Times New Roman.ttf')

const job = Buffer.from(JSON.stringify({commands:[],w:1,h:1,format:'font',level:1,filters:8}))
const labels = ['','  ','AV To','İpek ŞÜÖ','Çağrı\tA','Bold 17','\u200b\u200d','水漢字','🦊','A\u0301','  42 XP  ','\u00a0abc ']
for (const path of paths) {
  const full = readFileSync(path)
  const reply = binding.render(job,[full])
  const at = 46 + 29 * reply.readUInt16BE(44)
  const compact = reply.subarray(at+4+reply.readUInt32BE(at))
  assert(compact.length > 0 && compact.length < full.length && compact.length <= 4*1024*1024)
  assert.throws(()=>binding.render(job,[compact]))
  let count = 0
  for (const text of labels) for (const size of [9,31.25,72]) for (let i=0;i<24;i++) {
    const cmd = Buffer.alloc(28+Buffer.byteLength(text))
    cmd[1]=i%3
    cmd[2]=i%6
    cmd.writeDoubleBE(size,3)
    cmd.writeDoubleBE(i%2 ? 0.625 : 0,11)
    cmd.writeDoubleBE(i%3 ? -1.25 : 0,19)
    cmd[27]=Math.floor(i/6)
    cmd.write(text,28)
    const expected = binding.render(cmd,[full])
    assert.equal(expected.length,96)
    assert.deepEqual(binding.render(cmd,[compact]),expected,path+' '+text)
    count++
  }
  console.log(path,full.length,compact.length,count,'measurements matched')
}
