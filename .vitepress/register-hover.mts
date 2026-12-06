// Register hover cards, the build-time half: a Shiki transformer that finds register names in code
// listings and wraps each in <span class="reg-ref" data-reg=…>. theme/components/RegisterCard.vue
// shows the card (title, address, fields, datasheet page) from public/registers.json, which
// scripts/register-data.py reads out of the local datasheet copy.
//
// What it finds:
//   C, CMSIS style   GPIOF->DEN, TIMER0->TAILR, SysTick->LOAD, NVIC->ISER[0], PWM0->_0_CTL
//   C or assembly    a name #define'd or EQU'd to a register's address in the same listing
//                    (GPIOF_DIR EQU 0x40025400), at its definition and at every use; an address in
//                    Port F's DATA window (0x40025008) is GPIODATA masked to those pins
// On a C line it also notes the bits the line names, (1 << 4) or a #define of one, so the card can
// point at the fields they fall in.
import { readFileSync } from 'node:fs'
import type { ShikiTransformer } from 'shiki'
import type { Element, ElementContent, Text } from 'hast'

type Field = [number, number, string, ...unknown[]]
interface Reg { o: string; b: [string, string][]; f: Field[] }

// "GPIO Port F (APB)" -> GPIOF, "16/32-bit Timer 0" -> TIMER0, "I2C 0" -> I2C0; AHB apertures and
// unnamed bases are left out (a lone "Base" is System Control or the core's SCS, named by family)
function instanceName(label: string): string | null {
  let m = label.match(/^GPIO Port ([A-F]) \(APB\)$/)
  if (m) return 'GPIO' + m[1]
  if ((m = label.match(/^16\/32-bit Timer (\d)$/))) return 'TIMER' + m[1]
  if ((m = label.match(/^32\/64-bit Wide Timer (\d)$/))) return 'WTIMER' + m[1]
  if ((m = label.replace(/\s+/g, '').match(/^(ADC|UART|I2C|SSI|QEI|PWM|CAN)(\d)$/))) return m[1] + m[2]
  return null
}

const FAMILY: [RegExp, string][] = [
  [/^GPIO[A-F]$/, 'GPIO'], [/^W?TIMER\d$/, 'GPTM'], [/^ADC\d$/, 'ADC'], [/^UART\d$/, 'UART'],
  [/^I2C\d$/, 'I2C'], [/^SSI\d$/, 'SSI'], [/^QEI\d$/, 'QEI'], [/^PWM\d$/, 'PWM'], [/^CAN\d$/, 'CAN'],
]
const SYSTICK: Record<string, string> = { CTRL: 'STCTRL', LOAD: 'STRELOAD', VAL: 'STCURRENT' }
const NVIC: Record<string, string> = { ISER: 'EN', ICER: 'DIS', ISPR: 'PEND', ICPR: 'UNPEND', IABR: 'ACTIVE' }
const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(8, '0')

export function registerHover(jsonPath: string): ShikiTransformer {
  const regs: Record<string, Reg> = JSON.parse(readFileSync(jsonPath, 'utf8'))
  // instance -> base address; address -> [register, instance]
  const bases: Record<string, number> = { SYSCTL: 0x400fe000, SCS: 0xe000e000 }
  const byAddr = new Map<number, [string, string]>()
  const gpioBase: Record<number, string> = {}
  for (const [name, r] of Object.entries(regs)) {
    for (const [label, b] of r.b) {
      const base = parseInt(b, 16)
      const inst = instanceName(label) ?? (label === 'Base' ? (base === 0xe000e000 ? 'SCS' : base === 0x400fe000 ? 'SYSCTL' : null) : null)
      if (!inst) continue
      bases[inst] = base
      if (inst.startsWith('GPIO')) gpioBase[base] = inst
      const at = base + parseInt(r.o, 16)
      if (!byAddr.has(at)) byAddr.set(at, [name, inst])
    }
  }

  // A CMSIS access -> [register, instance, address]
  function cmsis(inst: string, member: string, index?: string): [string, string, number] | null {
    let name: string | null = null, base = bases[inst], where = inst
    if (inst === 'SYSCTL') name = member
    else if (inst === 'SysTick') { name = SYSTICK[member] ?? null; base = bases.SCS; where = 'SysTick' }
    else if (inst === 'NVIC') {
      base = bases.SCS
      if (NVIC[member]) name = NVIC[member] + (index ?? '0')
      else if (member === 'IP' && index) name = 'PRI' + Math.floor(Number(index) / 4)
    } else {
      const fam = FAMILY.find(([re]) => re.test(inst))?.[1]
      if (fam) name = fam + member.replace(/^_(\d)_/, '$1')
    }
    if (!name || !regs[name] || base === undefined) return null
    return [name, where, base + parseInt(regs[name].o, 16)]
  }

  // An address -> [register, instance, pins of a masked GPIO DATA address]
  function byAddress(at: number): [string, string, number[]?] | null {
    const hit = byAddr.get(at)
    if (hit) return hit[0] === 'GPIODATA' ? [hit[0], hit[1], [0, 1, 2, 3, 4, 5, 6, 7]] : hit
    const port = gpioBase[at & ~0xfff]
    const off = at & 0xfff
    if (port && off < 0x400 && off % 4 === 0) {
      const mask = off >> 2
      return ['GPIODATA', port, [0, 1, 2, 3, 4, 5, 6, 7].filter((b) => mask & (1 << b))]
    }
    return null
  }

  return {
    name: 'register-hover',
    code(code) {
      const lang = (this.options.lang || '').toLowerCase()
      const isC = lang === 'c' || lang === 'h' || lang === 'cpp'
      const isAsm = lang === 'asm' || lang === 'armasm' || lang === 's'
      if (!isC && !isAsm) return
      const lines = code.children.filter((n): n is Element => n.type === 'element' && (n.properties?.class as string[] | string | undefined)?.toString().includes('line'))
      const textOf = (el: Element): string => el.children.map((c) => (c.type === 'text' ? c.value : c.type === 'element' ? textOf(c) : '')).join('')
      const source = lines.map(textOf)

      // Names given a register's address in this listing, and names of single bits ((1 << 5))
      const named = new Map<string, [string, string, number, number[]?]>()
      const bitNames = new Map<string, number[]>()
      const def = isC ? /^\s*#define\s+(\w+)\s+(.*)$/ : /^\s*(\w+)\s+EQU\s+(.*)$/i
      for (const ln of source) {
        const m = ln.replace(isC ? /\/\/.*$/ : /;.*$/, '').match(def)
        if (!m) continue
        const addr = m[2].match(/0x([0-9A-Fa-f]{8})\b/)
        const hit = addr && byAddress(parseInt(addr[1], 16))
        if (hit) named.set(m[1], [hit[0], hit[1], parseInt(addr![1], 16), hit[2]])
        else bitNames.set(m[1], bitsIn(m[2], bitNames))
      }

      lines.forEach((line, i) => {
        const text = source[i]
        const code = text.replace(isC ? /\/\/.*$/ : /;.*$/, '')
        const marks: { s: number; e: number; attrs: Record<string, string> }[] = []
        const bits = isC ? bitsIn(code.replace(/^.*?(\|=|&=|=)/, ''), bitNames) : []
        if (isC) {
          for (const m of code.matchAll(/\b([A-Za-z][A-Za-z0-9_]*)->(\w+)(?:\[(\d+)\])?/g)) {
            const hit = cmsis(m[1], m[2], m[3])
            if (!hit) continue
            const s = m.index! + m[1].length + 2
            marks.push({ s, e: s + m[2].length, attrs: attrs(hit[0], hit[1], hit[2], undefined, bits) })
          }
        }
        for (const [name, hit] of named) {
          for (const m of code.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) {
            marks.push({ s: m.index!, e: m.index! + name.length, attrs: attrs(hit[0], hit[1], hit[2], hit[3], isC && !def.test(code) ? bits : []) })
          }
        }
        // Right to left, so a split doesn't move the marks still to come
        marks.sort((a, b) => b.s - a.s).forEach((mk) => wrap(line, mk.s, mk.e, mk.attrs))
      })
    },
  }
}

// The bits a piece of C or assembly names: (1 << 4), 1U << 4, 0x10 (small constants only), and
// names #define'd to bits earlier
function bitsIn(expr: string, names: Map<string, number[]>): number[] {
  const out = new Set<number>()
  for (const m of expr.matchAll(/\b1U?L?\s*<<\s*(\d+)/g)) out.add(Number(m[1]))
  for (const m of expr.matchAll(/\b0x([0-9A-Fa-f]{1,4})\b/g)) {
    const v = parseInt(m[1], 16)
    for (let b = 0; b < 16; b++) if (v & (1 << b)) out.add(b)
  }
  for (const m of expr.matchAll(/\b[A-Z_][A-Z0-9_]*\b/g)) names.get(m[0])?.forEach((b) => out.add(b))
  return [...out].filter((b) => b < 32).sort((a, b) => a - b)
}

function attrs(reg: string, inst: string, at: number, pins?: number[], bits: number[] = []): Record<string, string> {
  const a: Record<string, string> = { class: 'reg-ref', 'data-reg': reg, 'data-inst': inst, 'data-at': hex(at), tabindex: '0' }
  if (pins && pins.length < 8) a['data-pins'] = pins.join(',')
  if (bits.length) a['data-bits'] = bits.join(',')
  return a
}

// Wrap characters s..e of a line in a span with these attributes, splitting the token spans that
// hold them (Shiki tokens carry spaces, and a whole line of assembly can be one token)
function wrap(line: Element, s: number, e: number, a: Record<string, string>) {
  let pos = 0
  for (let k = 0; k < line.children.length; k++) {
    const tok = line.children[k] as Element
    const t = tok.type === 'element' && tok.children.length === 1 && tok.children[0].type === 'text' ? (tok.children[0] as Text).value : null
    const len = t !== null ? t.length : tok.type === 'text' ? (tok as unknown as Text).value.length : 0
    if (t !== null && pos <= s && e <= pos + len) {
      const clone = (v: string): Element => ({ type: 'element', tagName: tok.tagName, properties: { ...tok.properties }, children: [{ type: 'text', value: v }] })
      const before = t.slice(0, s - pos), mid = t.slice(s - pos, e - pos), after = t.slice(e - pos)
      const inner = clone(mid)
      const outer: Element = { type: 'element', tagName: 'span', properties: { className: [a.class], ...Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'class')) }, children: [inner] }
      const parts: ElementContent[] = []
      if (before) parts.push(clone(before))
      parts.push(outer)
      if (after) parts.push(clone(after))
      line.children.splice(k, 1, ...parts)
      return
    }
    pos += len
  }
}
