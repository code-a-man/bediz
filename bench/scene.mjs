import opentype from 'opentype.js'

export const W = 960, H = 320
export const fontFile = 'assets/SpaceGrotesk-Bold.ttf'
const font = opentype.loadSync(fontFile)
const ink = '172439', paper = 'fff1d3', red = 'ea512d', gold = 'ffb442'
export const demo = { name: 'Mira', level: 27, rank: 4, xp: 7480, goal: 10000 }

// Every shape is an RGB integer and one or more closed contours.
function drawing() {
  const shapes = []
  function add(hex, rings) {
    shapes.push({ color: parseInt(hex, 16), rings: rings.map(r => r.map(n => +n.toFixed(3))) })
  }
  const poly = (c, ...xy) => add(c, [xy])
  const rect = (c, x, y, w, h) => poly(c, x,y, x+w,y, x+w,y+h, x,y+h)
  const circle = (c, x, y, r) => {
    const p = [], n = Math.max(16, Math.ceil(Math.sqrt(r)*8))
    for (let i=0; i<n; i++) p.push(x+r*Math.cos(i*2*Math.PI/n), y+r*Math.sin(i*2*Math.PI/n))
    poly(c,...p)
  }
  function star(c,x,y,r) {
    const a=r*.23
    poly(c,x,y-r, x+a,y-a, x+r,y, x+a,y+a, x,y+r, x-a,y+a, x-r,y, x-a,y-a)
  }
  return { shapes, poly, circle, rect, star, add }
}

export function landscape() {
  const { shapes, poly, rect, circle, star } = drawing()
  rect(paper,0,0,W,H)
  circle('ff713d',785,136,111)
  // Wind streaks, distant ridges and swifts.
  for (const [x,y,w] of [[619,82,96],[642,75,87],[858,108,102],[828,116,103],[653,123,76]]) {
    poly(paper,x,y, x+w*.65,y-3, x+w,y, x+w*.4,y+2)
  }
  for (const [x,y,s] of [[585,73,1],[614,52,.7],[628,82,.48],[905,51,.75],[925,63,.45]]) {
    poly(ink,x-14*s,y-7*s, x-4*s,y-4*s, x,y, x+6*s,y-3*s,x+18*s,y-3*s, x+6*s,y, x,y+5*s, x-6*s,y-2*s)
  }
  poly('ffc079',525,195,566,148,573,166,639,117,723,192,960,126,960,320,652,320)
  poly('ff9957',542,218,619,152,648,162,695,119,758,159,847,124,890,151,945,106,960,123,960,320,594,320)
  poly('e9653a',523,237,594,196,624,168,646,183,695,150,749,174,939,146,960,156,960,320,601,320)
  poly('364463',542,251,619,215,667,179,717,153,758,115,776,110,792,112,824,145,864,170,888,199,960,221,960,320,595,320)
  poly('596486',582,241,676,179,718,154,768,115,723,171,713,191,685,197,655,224)
  poly('26324e',757,179,779,126,798,133,829,151,862,174,925,222,867,218,800,162,808,180,783,152)
  poly('fff7de',675,176,716,150,758,111,770,108,780,110,792,109,825,143,861,169,826,155,806,141,817,161,785,132,790,152,772,132,744,165,753,142,717,175,731,151)
  poly('ffc282',783,111,792,109,825,143,861,169,826,155,806,141,817,161,785,132,790,152,772,132)
  poly('bf4938',546,251,607,222,640,224,719,202,763,214,833,178,864,186,960,142,960,320,548,320)
  poly('883444',551,267,653,225,685,228,737,216,812,237,929,187,960,192,960,320,560,320)
  poly('3a3049',556,295,672,243,749,261,835,216,882,231,960,195,960,320,552,320)
  const tree=(x,y,h,c)=>{
    const pts=[0,0, .11,.32,.055,.29,.17,.55,.085,.52,.23,.77,.13,.73,.28,1]
    const xy=[]
    for(let i=0;i<pts.length;i+=2) xy.push(x+h*pts[i],y-h+h*pts[i+1])
    for(let i=pts.length-2;i>0;i-=2) xy.push(x-h*pts[i],y-h+h*pts[i+1])
    poly(c,...xy)
  }
  for(let i=0;i<35;i++) tree(570+i*12,321-i*2,26+(i*37%38), '3a3049')
  poly(ink,501,320,623,296,708,282,786,296,901,252,960,232,960,320)
  for (const [x,y,h] of [[581,319,53],[609,318,91],[648,314,65],[674,304,43],[758,316,67],[808,293,95],[842,288,64],[902,289,150],[954,268,113]]) tree(x,y,h,ink)
  star(gold,486,84,10)
  star(red,507,66,5)
  return shapes
}

export function fox() {
  const {shapes, poly, circle, star} = drawing()
  circle(ink,116,112,76)
  circle('30405c',116,112,69)
  star(gold,62,97,5)
  star(paper,163,82,6)
  star(paper,118,60,4)
  poly('f56a30',70,65,106,90,132,89,157,66,154,105,169,134,142,159,116,172,86,157,61,134,76,106)
  poly('973735',78,78,99,94,82,107)
  poly('973735',149,80,133,95,149,107)
  poly('ff9b34',76,108,99,91,132,89,154,105,146,124,117,148,86,129)
  poly(paper,61,134,82,126,104,132,117,144,130,131,153,124,169,134,149,137,155,142,116,167,77,143,83,137)
  for(const x of [96,137]){
    circle(ink,x,119,5.5)
    circle(paper,x-1,117,1.5)
  }
  poly(ink,108,140,125,140,122,146,116.5,149,111,146)
  return shapes
}

export function stats({name,level,rank,xp,goal}) {
  if (!name || ![level,rank,xp,goal].every(Number.isSafeInteger) || level<0 || rank<1 || xp<0 || goal<=0 || xp>goal)
    throw Error('Invalid profile')
  const {shapes,rect} = drawing()
  const labels = []
  const text=(val,x,y,size,c=ink,max=Infinity)=>{
    const scale=Math.min(size,max/font.getAdvanceWidth(val,1))
    labels.push({val,x,y,size:scale,color:'#'+c})
  }
  text(name,218,117,69,ink,300)
  text('LEVEL '+level,221,158,24,red,151)
  text('RANK #'+rank,388,158,24,ink,138)
  const num=n=>n.toLocaleString('en-US')
  text(num(xp)+' / '+num(goal)+' XP',42,273,26,ink,365)
  text(Math.round(xp/goal*100)+'%',449,273,26,ink,70)
  rect('e5d7be',44,212,470,19)
  if (xp) rect(red,44,212,470*xp/goal,19)
  return {shapes,labels}
}

// Flatten quadratic TrueType outlines once so path-only APIs see identical vertices.
export function outlines(labels) {
  const {shapes,add}=drawing()
  for(const {val,x,y,size,color} of labels){
    font.forEachGlyph(val,x,y,size,{},(glyph,gx,gy,s)=>{
      const rings=[]
      let p
      for(const cmd of glyph.getPath(gx,gy,s).commands) {
        if(cmd.type==='M') { p=[cmd.x,cmd.y]; rings.push(p) }
        else if(cmd.type==='L') p.push(cmd.x,cmd.y)
        else if(cmd.type==='Q') {
          const a=p.at(-2), b=p.at(-1)
          for(let i=1;i<=6;i++){
            const t=i/6, u=1-t
            p.push(u*u*a+2*t*u*cmd.x1+t*t*cmd.x,u*u*b+2*t*u*cmd.y1+t*t*cmd.y)
          }
        } else if(cmd.type!=='Z') throw Error(cmd.type)
      }
      if(rings.length) add(color.slice(1),rings)
    })
  }
  return shapes
}

export {draw} from './draw.mjs'
export function alphabet(chars) {
  return [...new Set(chars)].map(ch=>({
    code:ch.codePointAt(0), advance:font.getAdvanceWidth(ch,1),
    rings:outlines([{val:ch,x:0,y:0,size:1,color:'#000000'}])[0]?.rings??[]
  }))
}
