// Draws the home-page hero picture, public/images/launchpad-hero.svg: the EK-TM4C123GXL board
// artwork from the TM4C123 simulator (apps/web/board/launchpad.js, parts placed from TI's
// SPMR240 CAD data), exported as one static SVG with its stylesheet inlined. The RGB LED's
// green die and the power LED are drawn on, with no glow around them.
//
// Run from the repo root:  node scripts/draw-hero-board.mjs [path to TM4C123-simulator]
import { writeFileSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const sim = process.argv[2] ?? join(homedir(), 'TM4C123-simulator')
const dir = join(sim, 'apps/web/board')
const { BOARD_PART } = await import(pathToFileURL(join(dir, 'launchpad.js')).href)
const { mm } = await import(pathToFileURL(join(sim, 'apps/web/workspace/geometry.js')).href)

// Keep the artwork rules, drop the editor's hover, selection and focus states.
const css = readFileSync(join(dir, 'launchpad.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/[^{}]*(:hover|is-selected|:focus-visible|\.pressed)[^{}]*\{[^}]*\}/g, '')
  .replace(/\s+/g, ' ')
  .replace(/transition:[^;]+;/g, '')
  .trim()

let art = BOARD_PART.render()
  .replace(/EK-TM4C123GXL · simulated board view/, 'EK-TM4C123GXL')
  .replace(/<text[^>]*>ICDI ABOVE · TARGET MCU BELOW<\/text>/, '')
  // SW1 and SW2 sit 5 mm from the bottom edge, so their labels go above them, as RESET's does
  .replace(/(<text x="[\d.]+" y=")([\d.]+)(" class="lp-silk">SW[12]<\/text>)/g,
    (_, a, y, b) => a + (Number(y) - mm(6 + 2.0 + 0.9)).toFixed(2) + b)
  .replace(/ data-[a-z-]+="[^"]*"/g, '')
  .replace(/(id="greenLed"[^>]*class="lp-rgb-die green)"/, '$1 active"')
  .replace(/<circle[^>]*class="lp-rgb-glow" \/>/, '')
  .replace(/(lp-power-led">[\s\S]*?class="lp-led-off)"/, '$1 active"')
  .replace(/>\s+</g, '><')
  .trim()

const { width, height } = BOARD_PART.size
const pad = 12
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(width + 2 * pad).toFixed(2)} ${(height + 2 * pad).toFixed(2)}" role="img" aria-label="The EK-TM4C123GXL LaunchPad"><style>${css}</style>${art}</svg>\n`
writeFileSync('public/images/launchpad-hero.svg', svg)
console.log(`public/images/launchpad-hero.svg  ${(svg.length / 1024).toFixed(1)} KB`)
