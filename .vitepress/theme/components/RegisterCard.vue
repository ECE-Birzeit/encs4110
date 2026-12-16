<script setup lang="ts">
// Register panel: click (or tap, or tab to) a register name in a code listing and a panel opens on
// the right, the page making room beside it (a sheet at the bottom on narrow screens). It shows the
// register's title, address, access and reset value, its bit fields with what each value means, and a
// link to its page in the datasheet. Another name swaps what it shows; the close button, Esc or the
// same name again closes it. The names are marked at build time by ../../register-hover.mts; the panel
// reads /registers.json (scripts/register-data.py) the first time one opens. Fields holding bits the
// line names, (1 << 4), are marked "this line".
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
const card = ref<HTMLElement>()
const expanded = ref<Set<string>>(new Set())
// Wide enough for the page and the panel side by side; narrower, the panel is a bottom sheet
const WIDE = '(min-width: 1100px)'
const wide = ref(false)
let mq: MediaQueryList | null = null
const onMq = () => { wide.value = !!mq?.matches; split() }
// The panel's width: drag its left edge (or focus the edge and use the arrow keys); double-click
// it to go back to the default. Kept for the next visit. The page keeps the sidebar and 520px
// beside it.
const MIN_W = 320, MAX_W = 760, KEY = 'reg-panel-width'
const width = ref(0)          // 0: the default, set in the CSS
function setWidth(w: number, save = true) {
  const root = document.documentElement
  if (!w) { width.value = 0; root.style.removeProperty('--rc-w'); if (save) try { localStorage.removeItem(KEY) } catch {}; return }
  const side = document.querySelector('.VPSidebar')?.getBoundingClientRect().right ?? 0
  w = Math.round(Math.max(MIN_W, Math.min(MAX_W, window.innerWidth - Math.max(side, 0) - 520, w)))
  width.value = w
  root.style.setProperty('--rc-w', `max(${MIN_W}px, min(${w}px, calc(100vw - 792px)))`)
  if (save) try { localStorage.setItem(KEY, String(w)) } catch {}
}
const panelWidth = () => card.value?.offsetWidth ?? 0
function onEdgeDown(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  const edge = e.currentTarget as HTMLElement
  edge.setPointerCapture(e.pointerId)
  document.documentElement.classList.add('reg-resizing')
  const move = (ev: PointerEvent) => setWidth(window.innerWidth - ev.clientX, false)
  const up = () => {
    edge.removeEventListener('pointermove', move)
    document.documentElement.classList.remove('reg-resizing')
    if (width.value) setWidth(width.value)
  }
  edge.addEventListener('pointermove', move)
  edge.addEventListener('pointerup', up, { once: true })
  edge.addEventListener('pointercancel', up, { once: true })
}
function onEdgeKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 64 : 16
  if (e.key === 'ArrowLeft') setWidth(panelWidth() + step)
  else if (e.key === 'ArrowRight') setWidth(panelWidth() - step)
  else if (e.key === 'Home') setWidth(0)
  else return
  e.preventDefault()
}
let anchor: HTMLElement | null = null
let pointerFocus = false   // the focus a click gives the name: the click itself opens the panel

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
  el.setAttribute('aria-expanded', 'true')
  const before = el.getBoundingClientRect().top
  const wasOpen = open.value
  open.value = true
  split()
  await nextTick()
  card.value?.scrollTo({ top: 0 })
  // The page narrows to make room: keep the clicked line where it was
  if (!wasOpen && wide.value) window.scrollBy(0, el.getBoundingClientRect().top - before)
  try { window.gtag?.('event', 'register_card', { register: reg.value.name }) } catch {}
}
// The page makes room for the panel while it is open on a wide screen
function split() {
  document.documentElement.classList.toggle('reg-split', open.value && wide.value)
}
function hide() {
  if (!open.value) return
  open.value = false
  split()
  anchor?.removeAttribute('aria-expanded')
  anchor = null
}

const refOf = (t: EventTarget | null) => (t instanceof Element ? (t.closest('.reg-ref') as HTMLElement | null) : null)
const inCard = (t: EventTarget | null) => !!(t instanceof Node && card.value?.contains(t))

function onPointerDown(e: PointerEvent) { pointerFocus = !!refOf(e.target) }
// A click on a name opens the panel, or closes it if it already shows that name. On a narrow screen
// a tap outside the sheet closes it too; on a wide one the panel stays until closed.
function onClick(e: MouseEvent) {
  const el = refOf(e.target)
  if (el) {
    pointerFocus = false
    if (el === anchor && open.value) { hide(); return }
    show(el)
    return
  }
  if (open.value && !wide.value && !inCard(e.target)) hide()
}
function onFocusIn(e: FocusEvent) {
  if (pointerFocus) return
  const el = refOf(e.target)
  if (el && el !== anchor) show(el)
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') { const a = anchor; hide(); a?.focus() }
  else if ((e.key === 'Enter' || e.key === ' ') && refOf(e.target)) { e.preventDefault(); card.value?.querySelector<HTMLElement>('a, button')?.focus() }
}

onMounted(() => {
  mq = window.matchMedia(WIDE)
  wide.value = mq.matches
  try { const w = Number(localStorage.getItem(KEY)); if (w) setWidth(w, false) } catch {}
  mq.addEventListener('change', onMq)
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('click', onClick)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  mq?.removeEventListener('change', onMq)
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('click', onClick)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('keydown', onKey)
  document.documentElement.classList.remove('reg-split')
})
watch(() => route.path, hide)
</script>

<template>
  <Teleport to="body">
    <Transition name="rc-slide">
    <aside v-if="open && reg" ref="card" class="reg-card" :class="{ sheet: !wide }" role="complementary" :aria-label="`Register ${reg.name}: ${reg.t}`">
      <div class="rc-head">
        <code class="rc-name">{{ reg.name }}</code>
        <span class="rc-title">{{ reg.t }}</span>
        <button type="button" class="rc-close" aria-label="Close register panel" @click.stop="hide">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
        </button>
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
    </aside>
    </Transition>
    <div v-if="open && reg && wide" class="rc-edge" role="separator" aria-orientation="vertical" tabindex="0"
      aria-label="Resize register panel" :aria-valuenow="width || undefined" :aria-valuemin="MIN_W" :aria-valuemax="MAX_W"
      title="Drag to resize, double-click to reset" @pointerdown="onEdgeDown" @dblclick="setWidth(0)" @keydown="onEdgeKey" @click.stop></div>
  </Teleport>
</template>

<style>
/* The names in code listings: a quiet dotted underline says there is more */
.vp-doc .reg-ref { cursor: pointer; border-radius: 3px; text-decoration: underline dotted; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px }
.vp-doc .reg-ref:hover, .vp-doc .reg-ref[aria-expanded=true] { background: var(--vp-c-default-soft); text-decoration-color: currentColor }
.vp-doc .reg-ref:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px }

/* A column on the right, below the nav, the full height of the window; the page makes room for it */
:root { --rc-w: clamp(360px, 30vw, 460px) }
.reg-card { position: fixed; z-index: 25; top: calc(var(--vp-layout-top-height, 0px) + var(--vp-nav-height)); right: 0; bottom: 0; width: var(--rc-w); overflow-y: auto; overscroll-behavior: contain; padding: 16px 20px 24px; border-left: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-elv); font-size: 13px; line-height: 1.5; color: var(--vp-c-text-1) }
html.reg-split .VPContent { padding-right: var(--rc-w) !important }
html.reg-split .VPDoc .aside { display: none }
html.reg-split .VPDoc .content, html.reg-split .VPDoc .content-container { min-width: 0 !important }
html.reg-split .pinout-fab { right: calc(var(--rc-w) + 24px) }
/* The panel's left edge: drag it to resize */
.rc-edge { position: fixed; z-index: 26; top: calc(var(--vp-layout-top-height, 0px) + var(--vp-nav-height)); bottom: 0; right: var(--rc-w); width: 10px; margin-right: -5px; cursor: col-resize; touch-action: none }
.rc-edge::after { content: ''; position: absolute; inset: 0 4px; background: transparent; transition: background .15s }
.rc-edge:hover::after, .rc-edge:focus-visible::after, html.reg-resizing .rc-edge::after { background: var(--vp-c-brand-1) }
.rc-edge:focus-visible { outline: none }
html.reg-resizing, html.reg-resizing * { cursor: col-resize !important; user-select: none !important }
/* Narrow screens: a sheet over the bottom of the page */
.reg-card.sheet { z-index: 60; top: auto; left: 0; width: auto; max-height: 60vh; padding: 14px 16px 20px; border-left: 0; border-top: 1px solid var(--vp-c-divider); border-radius: 14px 14px 0 0; box-shadow: var(--vp-shadow-3) }
.reg-card.sheet .rc-head { top: -14px; margin: -14px -16px 0; padding: 14px 16px 6px }
.rc-slide-enter-active, .rc-slide-leave-active { transition: transform .2s ease, opacity .2s ease }
.rc-slide-enter-from, .rc-slide-leave-to { transform: translateX(24px); opacity: 0 }
.rc-slide-enter-from.sheet, .rc-slide-leave-to.sheet { transform: translateY(24px) }
@media (prefers-reduced-motion: reduce) { .rc-slide-enter-active, .rc-slide-leave-active { transition: none } }
.rc-close { display: grid; place-items: center; width: 28px; height: 28px; margin: -4px -6px 0 auto; border: 0; border-radius: 6px; background: none; color: var(--vp-c-text-2); cursor: pointer }
.rc-close:hover { background: var(--vp-c-default-soft); color: var(--vp-c-text-1) }
.rc-close svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round }
.reg-card code { font-family: var(--vp-font-family-mono); font-size: 12px }
.rc-head { position: sticky; top: -16px; z-index: 1; margin: -16px -20px 0; padding: 16px 20px 6px; background: var(--vp-c-bg-elv); display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px }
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
.rc-link svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round }
@media (max-width: 480px) { .rc-row { grid-template-columns: 34px auto minmax(0, 1fr) auto } .rc-values, .rc-desc { margin-inline-start: 0 } }
</style>
