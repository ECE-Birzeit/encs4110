<script setup lang="ts">
// The Lab Overview's experiment cards, one per page in experiments/ (experiment-index.data.ts), under
// a heading per part when the pages name one. Each card links its manual chapter and slides, and the
// experiment last opened (the ContinueReading cookie) is marked. Experiments not written yet come
// from the `planned` prop or, on sites built from lab.config.mts, its planned list, dimmed and
// without a link. The same file on every lab site.
import { computed, onMounted, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import { data as written, type Experiment } from '../experiment-index.data'

type Planned = { n: number; title: string; topics?: string; part?: string }
const props = defineProps<{ lab: string; planned?: Planned[] }>()
const { theme } = useData()

type Card = Partial<Experiment> & { n: number; title: string; text: string }
const cards = computed<Card[]>(() => {
  const have = new Set(written.map((e) => e.n))
  const planned = (props.planned ?? theme.value.lab?.planned ?? [])
    .filter((p: Planned) => !have.has(p.n))
    .map((p: Planned) => ({ n: p.n, title: p.title, text: p.topics ?? '', part: p.part }))
  return [...written, ...planned].sort((a, b) => a.n - b.n)
})
// Parts in the order their first experiment comes; one unnamed group when no page names a part
const groups = computed(() => {
  const names = [...new Set(cards.value.map((c) => c.part ?? ''))]
  return names.map((name) => ({ name, items: cards.value.filter((c) => (c.part ?? '') === name) }))
})

// "This experiment introduces X" -> "Introduces X"
function blurb(t: string) {
  const d = t.replace(/^This experiment /, '')
  return d.charAt(0).toUpperCase() + d.slice(1)
}
// "...pdf#nameddest=chapter.5" or "section.5" -> "chapter 5", "...pdf#page=27" -> "page 27"
function manualLabel(m: string) {
  const ch = m.match(/(?:chapter|section)\.(\d+)/)?.[1]
  if (ch) return `Manual, chapter ${ch}`
  const pg = m.match(/page=(\d+)/)?.[1]
  return pg ? `Manual, page ${pg}` : 'Manual'
}
const pad = (n: number) => String(n).padStart(2, '0')
const link = (u: string) => withBase(u.replace(/\.html$/, ''))
const partNo = (g: string) => g.match(/^Part (\d+)/)?.[1]
const partName = (g: string) => g.replace(/^Part \d+:\s*/, '')

// The same cookie ContinueReading writes: on birzeit.me the subdomain names it
const lastN = ref('')
onMounted(() => {
  const host = location.hostname
  const key = `ece-last-${host.endsWith('.birzeit.me') ? host.split('.')[0] : props.lab}`
  const m = document.cookie.match(new RegExp('(?:^|; )' + key + '=([^;]*)'))
  try { lastN.value = m ? String(JSON.parse(decodeURIComponent(m[1])).n ?? '') : '' } catch {}
})
</script>

<template>
  <div class="xidx">
    <section v-for="g in groups" :key="g.name" class="xidx-group">
      <h3 v-if="g.name" class="xidx-part">
        <span v-if="partNo(g.name)" class="xidx-partno">Part {{ partNo(g.name) }}</span>{{ partName(g.name) }}
      </h3>
      <div class="xidx-cards">
        <article v-for="c in g.items" :key="c.n" class="xidx-card" :class="{ last: String(c.n) === lastN, planned: !c.url }">
          <div class="xidx-top">
            <span class="xidx-n">{{ pad(c.n) }}</span>
            <span v-if="!c.url" class="xidx-tag soon">Coming soon</span>
            <span v-else-if="String(c.n) === lastN" class="xidx-tag">Last opened</span>
          </div>
          <h4><a v-if="c.url" :href="link(c.url)" class="xidx-main">{{ c.title }}</a><template v-else>{{ c.title }}</template></h4>
          <p v-if="c.text">{{ blurb(c.text) }}</p>
          <div v-if="c.manual || c.slides" class="xidx-foot">
            <a v-if="c.manual" :href="withBase(c.manual)" target="_blank" rel="noopener" class="xidx-side">{{ manualLabel(c.manual) }}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a>
            <a v-if="c.slides" :href="withBase(c.slides)" target="_blank" rel="noopener" class="xidx-side">Slides<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style>
.xidx { margin-top: 16px }
.xidx-group + .xidx-group { margin-top: 28px }
.vp-doc h3.xidx-part { display: flex; align-items: baseline; gap: 10px; margin: 20px 0 12px; font-size: 16px }
.xidx-partno { font-family: var(--vp-font-family-mono); font-size: 12px; font-weight: 500; color: var(--vp-c-brand-1) }
.xidx-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px }
/* The whole card is the link (its title's link stretched over it); the manual and slides links sit on top */
.xidx-card { position: relative; display: flex; flex-direction: column; padding: 16px 18px; border: 1px solid var(--vp-c-divider); border-radius: 12px; background: var(--vp-c-bg-soft); transition: border-color .2s, background-color .2s }
.xidx-card:not(.planned):hover { border-color: var(--vp-c-brand-1) }
.xidx-card.last { border-color: color-mix(in srgb, var(--vp-c-brand-1) 55%, var(--vp-c-divider)) }
.xidx-card.planned { border-style: dashed; background: transparent }
.xidx-card.planned h4, .xidx-card.planned p { color: var(--vp-c-text-3) !important }
.xidx-top { display: flex; align-items: center; justify-content: space-between; min-height: 20px }
.xidx-n { font-family: var(--vp-font-family-mono); font-size: 13px; font-weight: 600; color: var(--vp-c-brand-1) }
.xidx-card.planned .xidx-n { color: var(--vp-c-text-3) }
.xidx-tag { padding: 0 8px; border-radius: 999px; background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); font-size: 12px; font-weight: 500; line-height: 20px }
.xidx-tag.soon { background: var(--vp-c-default-soft); color: var(--vp-c-text-2) }
/* static, not VitePress's relative h4, so the title link's ::after stretches over the whole card */
.vp-doc .xidx-card h4 { position: static; margin: 6px 0 0; font-size: 15px; line-height: 1.4; color: var(--vp-c-text-1) }
.vp-doc .xidx-card h4 a { color: var(--vp-c-text-1); text-decoration: none }
.xidx-main::after { content: ''; position: absolute; inset: 0; border-radius: inherit }
.vp-doc .xidx-card p { margin: 6px 0 0; font-size: 13.5px; line-height: 1.55; color: var(--vp-c-text-2); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden }
.xidx-foot { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: auto; padding-top: 10px }
.vp-doc a.xidx-side { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--vp-c-text-2); text-decoration: none }
.vp-doc a.xidx-side:hover { color: var(--vp-c-brand-1) }
.xidx-side svg { width: 9px; height: 9px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round }
@media (max-width: 640px) { .xidx-cards { grid-template-columns: minmax(0, 1fr) } }
</style>
