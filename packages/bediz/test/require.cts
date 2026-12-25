import bediz = require('@code-a-man/bediz')

const canvas = bediz.createCanvas(16, 16)
const ctx: bediz.SKRSContext2D = canvas.getContext('2d')
ctx.fillRect(0, 0, 1, 1)
const png: Buffer = canvas.toBuffer('image/png')
void png
