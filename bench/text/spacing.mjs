// Compare both packages with the same detached-canvas fixtures and each other.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const base = 'others/napi-rs-canvas/__test__/'
const fixture = name => JSON.parse(readFileSync(base+'fixtures/text-fonts/'+name+'.json'))
const groups = {
  lengths:fixture('spacing-units').rows,
  nominal:fixture('spacing-units-nominal').spacing,
}
const engines = {}
for (const key of ['@napi-rs/canvas','bediz']) {
  const {createCanvas,GlobalFonts} = await import(key)
  assert(GlobalFonts.registerFromPath(base+'fonts/Lato-Regular.ttf','SpLato'))
  assert(GlobalFonts.registerFromPath(base+'fonts/NominalProbe.ttf','SpNominal'))
  engines[key] = () => createCanvas(10,10).getContext('2d')
}

function run(context,ops) {
  const ctx = context()
  for (const [key,value] of ops) {
    if (key==='save' || key==='restore' || key==='reset') ctx[key]()
    else ctx[key] = value
  }
  const ref = context()
  ref.font = ctx.font
  ref.lang = ctx.lang
  const delta = text => ctx.measureText(text).width - ref.measureText(text).width
  const lsPx = delta('Hello')/5
  const wsPx = (delta('a b c')-5*lsPx)/2
  return {font:ctx.font,letterSpacing:ctx.letterSpacing,wordSpacing:ctx.wordSpacing,
    hello:ctx.measureText('Hello').width,lsPx,wsPx}
}

function differences(actual,expected) {
  return Object.keys(expected).filter(k=>typeof expected[k]==='number'
    ? !(Math.abs(actual[k]-expected[k])<=0.001) : actual[k]!==expected[k])
}

const reports = {}
for (const [name,rows] of Object.entries(groups)) {
  const report = {total:rows.length,bedizVsChrome:[],napiVsChrome:[],bedizVsNapi:[]}
  for (const {id,ops,chrome} of rows) {
    const bediz=run(engines.bediz,ops)
    const napi=run(engines['@napi-rs/canvas'],ops)
    for(const [key,actual,expected] of [['bedizVsChrome',bediz,chrome],['napiVsChrome',napi,chrome],['bedizVsNapi',bediz,napi]]) {
      const fields=differences(actual,expected)
      if(fields.length)report[key].push({id,fields,actual,expected})
    }
  }
  reports[name]=report
  console.log(name,rows.length,'cases',report.bedizVsNapi.length,'differences from napi-rs',
    report.bedizVsChrome.length,'differences from Chrome')
}
mkdirSync('out',{recursive:true})
writeFileSync('out/spacing-results.json',JSON.stringify(reports,null,2))
assert.equal(reports.lengths.bedizVsChrome.length,0)
for (const report of Object.values(reports)) assert.equal(report.bedizVsNapi.length,0)
