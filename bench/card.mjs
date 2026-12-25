import * as api from '@napi-rs/canvas'
import { pngAsync } from './engines.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { W,H,fontFile,demo,landscape,fox,stats,draw } from './scene.mjs'

const {createCanvas, loadImage} = api
if (api.GlobalFonts) {
  if (!api.GlobalFonts.registerFromPath(fontFile, 'Card')) throw Error('Font registration failed')
} else api.registerFont(fontFile, { family: 'Card', weight: 'bold' })
const bg=createCanvas(W,H)
draw(bg.getContext('2d'),landscape())
const avatarShapes=fox()

export function paint(ctx, profile, avatar) {
  ctx.drawImage(bg,0,0)
  if (avatar) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(116,112,76,0,Math.PI*2)
    ctx.clip()
    const s=Math.min(avatar.width,avatar.height)
    ctx.drawImage(avatar,(avatar.width-s)/2,(avatar.height-s)/2,s,s,40,36,152,152)
    ctx.restore()
  } else draw(ctx,avatarShapes)
  const {shapes,labels}=stats(profile)
  draw(ctx,shapes)
  for(const {val,x,y,size,color} of labels){
    ctx.font='bold '+size+'px Card'
    ctx.fillStyle=color
    ctx.fillText(val,x,y)
  }
}

// Accept an already downloaded avatar as a Buffer.
export async function levelCard(profile, avatarBytes, pngOptions) {
  const canvas=createCanvas(W,H)
  paint(canvas.getContext('2d'),profile,avatarBytes && await loadImage(avatarBytes))
  return pngAsync(canvas, pngOptions)
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  mkdirSync('out',{recursive:true})
  writeFileSync('out/level.png',await levelCard({...demo,name:process.argv[2]||demo.name}))
}
