import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const paper = '#0c0b0a'
const ivory = '#f3ecdf'

function icon(size, { inset = 0.22, radius = 0.22 } = {}) {
  const mark = size * (1 - inset * 2)
  const x = (size - mark) / 2
  const r = size * radius
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="${paper}"/>
  <g transform="translate(${x} ${x}) scale(${mark / 32})">
    <path fill="none" stroke="${ivory}" stroke-width="2.25" stroke-linecap="round" d="M2 16h6.2M23.8 16H30"/>
    <circle cx="16" cy="16" r="8.25" fill="none" stroke="${ivory}" stroke-width="2.25"/>
    <circle cx="16" cy="16" r="1.7" fill="${ivory}"/>
  </g>
</svg>`
}

function png(svg, file) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: Number(svg.match(/width="(\d+)"/)[1]) } })
  writeFileSync(file, resvg.render().asPng())
}

const out = decodeURIComponent(new URL('../public', import.meta.url).pathname)
png(icon(180, { radius: 0.22 }), `${out}/apple-touch-icon.png`)
png(icon(192), `${out}/icon-192.png`)
png(icon(512), `${out}/icon-512.png`)
png(icon(512, { inset: 0.3, radius: 0 }), `${out}/icon-maskable-512.png`)
console.log('wrote icons')
