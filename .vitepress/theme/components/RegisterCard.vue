<script setup lang="ts">
// Register hover cards: point at (or tap, or tab to) a register name in a code listing and a card
// shows what it is: its title, address, access and reset value, its bit fields with what each value
// means, and a link to its page in the datasheet. The names are marked at build time by
// ../../register-hover.mts; the card reads /registers.json (scripts/register-data.py) the first time
// one opens. Fields holding bits the line names, (1 << 4), are marked "this line".
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, withBase } from 'vitepress'

type Value = [string, string]
// [hi, lo, name, type, reset, what, values or a sentence, the sentence leading into the values]
type Field = [number, number, string, string?, string?, string?, (Value[] | string)?, string?]
interface Reg { t: string; s?: string; o: string; a: string; r: string; p: number; f: Field[] }

const route = useRoute()
let data: Record<string, Reg> | null = null
let loading: Promise<void> | null = null
function load() {
  loading ??= fetch(withBase('/registers.json')).then((r) => r.json()).then((d) => { data = d }).catch(() => { loading = null })
  return loading
}

const open = ref(false)
const reg = ref<(Reg & { name: string }) | null>(null)
const inst = ref('')
const at = ref('')
const pins = ref<number[]>([])
const bits = ref<number[]>([])
const pos = ref({ left: 0, top: 0, below: true, maxH: 560 })
const card = ref<HTMLElement>()
const expanded = ref<Set<string>>(new Set())
const more = ref(false)       // content hidden below the card's fold: show the fade
let anchor: HTMLElement | null = null
let pinned = false
let showTimer = 0, hideTimer = 0

// GPIOF -> "Port F", TIMER0 -> "Timer 0"
const where = computed(() => {
  const i = inst.value
  let m = i.match(/^GPIO([A-F])$/)
  if (m) return 'Port ' + m[1]
  if ((m = i.match(/^(W?)TIMER(\d)$/))) return (m[1] ? 'Wide Timer ' : 'Timer ') + m[2]
  if (i === 'SYSCTL') return 'System Control'
  if (i === 'SCS') return 'Core'
  return i
})
const port = computed(() => inst.value.match(/^GPIO([A-F])$/)?.[1] ?? '')
const used = (f: Field) => bits.value.some((b) => b >= f[1] && b <= f[0])
// The datasheet's order (high bits first), with the fields this line touches moved to the top
const fields = computed(() => {
  const all = (reg.value?.f ?? []).filter((f) => f[2] !== 'reserved')
  return [...all.filter(used), ...all.filter((f) => !used(f))]
})
// A GPIO register with one bit per pin (DEN, DIR, DATA…): bits are pins
const perPin = computed(() => !!port.value && fields.value.length === 1 && fields.value[0][0] === 7 && fields.value[0][1] === 0)
const span = (f: Field) => (f[0] === f[1] ? String(f[0]) : `${f[0]}–${f[1]}`)
const pinList = (list: number[]) => list.map((b) => 'P' + port.value + b).join(', ')
const reset = computed(() => (reg.value?.r && reg.value.r !== '-' ? reg.value.r : ''))
const access = computed(() => ({ RO: 'read only', RW: 'read/write', WO: 'write only', W1C: 'write 1 to clear', RW1C: 'read, write 1 to clear' } as Record<string, string>)[reg.value?.a ?? ''] ?? '')
const pdf = computed(() => withBase(`/datasheets/tm4c123gh6pm.pdf#page=${reg.value?.p}`))
// Values show for the fields this line touches, and for any the reader opens; a short register
// shows them all
function showValues(f: Field) {
  return used(f) || fields.value.length <= 2 || expanded.value.has(f[2])
}
function toggle(f: Field) {
  const s = new Set(expanded.value)
  s.has(f[2]) ? s.delete(f[2]) : s.add(f[2])
  expanded.value = s
}

async function show(el: HTMLElement) {
  await load()
  if (!data) return
  const r = data[el.dataset.reg!]
  if (!r) return
  if (anchor && anchor !== el) anchor.removeAttribute('aria-expanded')
  anchor = el
  reg.value = { ...r, name: el.dataset.reg! }
  inst.value = el.dataset.inst ?? ''
  at.value = el.dataset.at ?? ''
  pins.value = el.dataset.pins ? el.dataset.pins.split(',').map(Number) : []
  bits.value = el.dataset.bits ? el.dataset.bits.split(',').map(Number) : []
  expanded.value = new Set()
  open.value = true
  el.setAttribute('aria-expanded', 'true')
  await nextTick()
  place()
  try { window.gtag?.('event', 'register_card', { register: reg.value.name }) } catch {}
}
// Below the name if the card fits there, else on whichever side has more room. Its height is capped
// to that side's space, so a long card scrolls inside itself instead of running off the screen.
const GAP = 6, MARGIN = 8
function place() {
  if (!anchor || !card.value) return
  const a = anchor.getBoundingClientRect(), el = card.value
  const vw = window.innerWidth, vh = window.innerHeight
  const w = Math.min(el.offsetWidth, vw - 2 * MARGIN)
  const left = Math.max(MARGIN, Math.min(a.left, vw - w - MARGIN))
  const cap = Math.min(vh * 0.7, 560)
  const natural = Math.min(el.scrollHeight + 2, cap) // + its 1px borders
  const roomBelow = vh - a.bottom - GAP - MARGIN, roomAbove = a.top - GAP - MARGIN
  const below = natural <= roomBelow || roomBelow >= roomAbove
  const maxH = Math.max(120, Math.min(cap, below ? roomBelow : roomAbove))
  const h = Math.min(natural, maxH)
  pos.value = { left, top: below ? a.bottom + GAP : a.top - GAP - h, below, maxH }
  nextTick(updateMore)
}
function updateMore() {
  const el = card.value
  more.value = !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 4
}
// Opening a field's values changes the card's height: place it again
const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place())
watch(card, (el) => { resize?.disconnect(); if (el) resize?.observe(el) })
function hide() {
  open.value = false
  pinned = false
  anchor?.removeAttribute('aria-expanded')
  anchor = null
}

const refOf = (t: EventTarget | null) => (t instanceof Element ? (t.closest('.reg-ref') as HTMLElement | null) : null)
const inCard = (t: EventTarget | null) => !!(t instanceof Node && card.value?.contains(t))

function onOver(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const el = refOf(e.target)
  if (el) {
    clearTimeout(hideTimer)
    if (el !== anchor || !open.value) { clearTimeout(showTimer); showTimer = window.setTimeout(() => show(el), 150) }
  } else if (inCard(e.target)) clearTimeout(hideTimer)
}
function onOut(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  if (!refOf(e.target) && !inCard(e.target)) return
  if (refOf(e.relatedTarget) === anchor || inCard(e.relatedTarget)) return
  clearTimeout(showTimer)
  if (!pinned) hideTimer = window.setTimeout(hide, 250)
}
// A tap or click opens the card and keeps it open until a tap elsewhere or Esc
function onClick(e: MouseEvent) {
  const el = refOf(e.target)
  if (el) {
    clearTimeout(showTimer); clearTimeout(hideTimer)
    if (el === anchor && open.value && pinned) { hide(); return }
    pinned = true
    if (el !== anchor || !open.value) show(el)
    return
  }
  if (open.value && !inCard(e.target)) hide()
}
function onFocusIn(e: FocusEvent) {
  const el = refOf(e.target)
  if (el && el !== anchor) { pinned = true; show(el) }
}
// Only when focus moves to something else: a button the card re-renders, or a click on plain page
// text, also drops focus (relatedTarget null), and clicks outside are handled by onClick
function onFocusOut(e: FocusEvent) {
  if (!open.value || !e.relatedTarget || refOf(e.relatedTarget) || inCard(e.relatedTarget)) return
  if (refOf(e.target) || inCard(e.target)) hide()
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') { const a = anchor; hide(); a?.focus() }
  else if ((e.key === 'Enter' || e.key === ' ') && refOf(e.target)) { e.preventDefault(); card.value?.querySelector<HTMLElement>('a, button')?.focus() }
}
// The page moving closes a hover card (a pinned one follows its name); scrolling inside the card
// itself is reading it, so it stays
function onScroll(e: Event) {
  if (!open.value || e.target === card.value) return
  pinned ? place() : hide()
}
function onResize() { if (open.value) { pinned ? place() : hide() } }

onMounted(() => {
  document.addEventListener('pointerover', onOver)
  document.addEventListener('pointerout', onOut)
  document.addEventListener('click', onClick)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  document.addEventListener('keydown', onKey)
  window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  window.addEventListener('resize', onResize)
})
onUnmounted(() => {
  document.removeEventListener('pointerover', onOver)
  document.removeEventListener('pointerout', onOut)
  document.removeEventListener('click', onClick)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('focusout', onFocusOut)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('scroll', onScroll, { capture: true })
  window.removeEventListener('resize', onResize)
  resize?.disconnect()
})
watch(() => route.path, hide)
</script>

<template>
  <Teleport to="body">
    <div v-if="open && reg" ref="card" class="reg-card" role="dialog" :aria-label="`${reg.name}: ${reg.t}`"
      :style="{ left: pos.left + 'px', top: pos.top + 'px', maxHeight: pos.maxH + 'px' }" @scroll.passive="updateMore">
      <div class="rc-head">
        <code class="rc-name">{{ reg.name }}</code>
        <span class="rc-title">{{ reg.t }}</span>
      </div>
      <p v-if="reg.s" class="rc-sum">{{ reg.s }}</p>
      <dl class="rc-meta">
        <div v-if="where"><dt>Peripheral</dt><dd>{{ where }}</dd></div>
        <div v-if="at"><dt>Address</dt><dd><code>{{ at }}</code></dd></div>
        <div><dt>Offset</dt><dd><code>{{ reg.o }}</code></dd></div>
        <div v-if="access"><dt>Access</dt><dd>{{ access }}</dd></div>
        <div v-if="reset"><dt>Reset</dt><dd><code>{{ reset }}</code></dd></div>
        <div><a class="rc-link" :href="pdf" target="_blank" rel="noopener">Datasheet p. {{ reg.p }}
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a></div>
      </dl>
      <p v-if="pins.length" class="rc-note">This address is the DATA register masked to <b>{{ pinList(pins) }}</b>: only {{ pins.length === 1 ? 'that pin is' : 'those pins are' }} read or written.</p>
      <p v-else-if="perPin && bits.length" class="rc-note">One bit per pin. This line uses <b>{{ pinList(bits) }}</b>.</p>
      <ul class="rc-fields">
        <li v-for="f in fields" :key="f[2]" :class="{ used: used(f) && !perPin }">
          <button v-if="Array.isArray(f[6]) && !(used(f) || fields.length <= 2)" type="button" class="rc-row" :aria-expanded="showValues(f)" @click.stop="toggle(f)">
            <span class="rc-bits">{{ span(f) }}</span><code class="rc-field">{{ f[2] }}</code><span class="rc-what">{{ f[5] }}</span>
            <svg class="rc-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 4 5 6.5 7.5 4" /></svg>
          </button>
          <div v-else class="rc-row">
            <span class="rc-bits">{{ span(f) }}</span><code class="rc-field">{{ f[2] }}</code><span class="rc-what">{{ f[5] }}</span>
            <span v-if="used(f) && !perPin" class="rc-tag">this line</span>
          </div>
          <p v-if="f[7] && showValues(f)" class="rc-desc">{{ f[7] }}</p>
          <dl v-if="Array.isArray(f[6]) && showValues(f)" class="rc-values">
            <div v-for="v in f[6]" :key="v[0]"><dt><code>{{ v[0] }}</code></dt><dd>{{ v[1] }}</dd></div>
          </dl>
          <p v-else-if="typeof f[6] === 'string' && showValues(f)" class="rc-desc">{{ f[6] }}</p>
        </li>
      </ul>
      <div v-if="more" class="rc-fade" aria-hidden="true"><span>Scroll for more</span></div>
    </div>
  </Teleport>
</template>

<style>
/* The names in code listings: a quiet dotted underline says there is more */
.vp-doc .reg-ref { cursor: help; border-radius: 3px; text-decoration: underline dotted; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px }
.vp-doc .reg-ref:hover, .vp-doc .reg-ref[aria-expanded=true] { background: var(--vp-c-default-soft); text-decoration-color: currentColor }
.vp-doc .reg-ref:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px }

.reg-card { position: fixed; z-index: 60; width: min(440px, calc(100vw - 16px)); max-height: min(70vh, 560px); overflow-y: auto; overscroll-behavior: contain; padding: 14px 16px 12px; border: 1px solid var(--vp-c-divider); border-radius: 12px; background: var(--vp-c-bg-elv); box-shadow: var(--vp-shadow-3); font-size: 13px; line-height: 1.5; color: var(--vp-c-text-1) }
.reg-card code { font-family: var(--vp-font-family-mono); font-size: 12px }
.rc-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px }
.rc-name { font-size: 15px !important; font-weight: 600; color: var(--vp-c-brand-1) }
.rc-title { font-weight: 500 }
.rc-sum { margin: 6px 0 0; color: var(--vp-c-text-2) }
.rc-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 8px 0 0; padding: 0 0 10px; border-bottom: 1px solid var(--vp-c-divider) }
.rc-meta div { display: flex; gap: 6px; align-items: baseline }
.rc-meta dt { color: var(--vp-c-text-3); font-size: 12px }
.rc-meta dd { margin: 0 }
.rc-note { margin: 10px 0 0; padding: 8px 10px; border-radius: 8px; background: var(--vp-c-brand-soft); font-size: 12.5px }
.rc-fields { margin: 6px 0 0; padding: 0; list-style: none }
.rc-fields li { border-bottom: 1px solid var(--vp-c-divider) }
.rc-fields li:last-child { border-bottom: 0 }
.rc-row { display: grid; grid-template-columns: 40px auto minmax(0, 1fr) auto; align-items: baseline; gap: 8px; width: 100%; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; text-align: start }
button.rc-row { cursor: pointer }
/* A folded field is one line; open it for its values */
button.rc-row[aria-expanded=false] .rc-what { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
button.rc-row:hover .rc-what { color: var(--vp-c-text-1) }
.rc-bits { font-family: var(--vp-font-family-mono); font-size: 11.5px; color: var(--vp-c-text-3); white-space: nowrap }
.rc-field { font-weight: 600 }
.rc-what { color: var(--vp-c-text-2) }
.rc-chev { width: 10px; height: 10px; fill: none; stroke: var(--vp-c-text-3); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s }
button.rc-row[aria-expanded=true] .rc-chev { transform: rotate(180deg) }
.rc-tag { padding: 0 6px; border-radius: 999px; background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); font-size: 11px; font-weight: 500; white-space: nowrap }
.rc-fields li.used .rc-field { color: var(--vp-c-brand-1) }
.rc-values { margin: 0 0 8px 48px; display: grid; gap: 2px }
.rc-values div { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 8px }
.rc-values dt { color: var(--vp-c-text-2) }
.rc-values dd { margin: 0; color: var(--vp-c-text-2); font-size: 12.5px }
.rc-desc { margin: 0 0 8px 48px; color: var(--vp-c-text-2); font-size: 12.5px }
.rc-link { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500; color: var(--vp-c-brand-1); text-decoration: none }
.rc-link:hover { text-decoration: underline }
/* Pinned to the bottom of the scrolling card while more is hidden below */
.rc-fade { position: sticky; bottom: -12px; display: flex; align-items: flex-end; justify-content: center; height: 44px; margin: -44px -16px 0; padding-bottom: 6px; background: linear-gradient(transparent, var(--vp-c-bg-elv) 70%); pointer-events: none }
.rc-fade span { font-size: 11.5px; font-weight: 500; color: var(--vp-c-text-3) }
.rc-link svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round }
@media (max-width: 480px) { .rc-row { grid-template-columns: 34px auto minmax(0, 1fr) auto } .rc-values, .rc-desc { margin-inline-start: 0 } }
</style>
