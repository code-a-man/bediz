export function draw(ctx, shapes) {
  for(const {color,rings} of shapes){
    ctx.fillStyle='#'+color.toString(16).padStart(6,'0')
    ctx.beginPath()
    for(const p of rings){
      ctx.moveTo(p[0],p[1])
      for(let i=2;i<p.length;i+=2) ctx.lineTo(p[i],p[i+1])
      ctx.closePath()
    }
    ctx.fill()
  }
}
