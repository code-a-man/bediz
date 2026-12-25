import {mkdirSync,writeFileSync} from 'node:fs'
import {landscape,fox,stats,outlines,demo,alphabet} from './scene.mjs'
mkdirSync('out',{recursive:true})
const backdrop=landscape(), avatar=fox(), base=[...backdrop,...avatar]
const variants=Array.from({length:10},(_,i)=>({...demo,name:['Mira','Kuzey','İpek','Atlas','Deniz'][i%5],level:27+i,rank:4+i,xp:7480+i*219}))
const overlays=variants.map(p=>{
  const {shapes,labels}=stats(p)
  return [...shapes,...outlines(labels)]
})
const full=[...base,...overlays[0]]
writeFileSync('out/scene.json',JSON.stringify({backdrop,avatar,overlay:overlays[0],profiles:variants,glyphs:alphabet(" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÇçĞğİıÖöŞşÜü0123456789,.%/#_-")}))
writeFileSync('out/paths.txt',full.length+'\n'+full.map(({color,rings})=>[color,rings.length,...rings.flatMap(r=>[r.length/2,...r])].join(' ')).join('\n')+'\n')
writeFileSync('out/variants.json', JSON.stringify(variants))
const {createCanvas}=await import('@napi-rs/canvas')
const {draw}=await import('./draw.mjs')
const icon=createCanvas(152,152)
const ctx=icon.getContext('2d')
ctx.translate(-40,-36)
draw(ctx,avatar)
writeFileSync('out/avatar.png',icon.toBuffer('image/png'))
