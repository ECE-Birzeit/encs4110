<script setup lang="ts">
// A list of one part of the site, built from the pages' front matter (../pages.data.ts), for the
// Lab Overview (the experiments themselves are ExperimentIndex.vue, shared by every lab site).
// section="extras" gives cards with the theory PDF; "notes" and "training" give rows under each subgroup.
import { computed, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as pages, type PageEntry } from '../pages.data'

const props = defineProps<{ section: PageEntry['section'] }>()

const ORDER: Record<string, string[]> = {
  notes: ['Programming Patterns', 'Peripherals', 'C Reference', 'Assembly', 'Lab Skills'],
  training: ['Assembly', 'Level 1', 'Level 2', 'Level 3', 'Challenge Projects'],
}

const list = computed(() => pages.filter((p) => p.section === props.section))
const groups = computed(() => {
  const names = [...new Set(list.value.map((p) => p.group ?? ''))]
  const order = ORDER[props.section]
  if (order) names.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
  return names.map((name) => ({ name, items: list.value.filter((p) => (p.group ?? '') === name) }))
})
const cards = computed(() => props.section === 'experiments' || props.section === 'extras')

// "This experiment introduces X" -> "Introduces X"; "A training assignment: X" -> "X"
function blurb(p: PageEntry) {
  let d = p.description ?? ''
  d = d.replace(/^This experiment /, '').replace(/^(A training assignment|A challenge project):\s*/, '')
  return d.charAt(0).toUpperCase() + d.slice(1)
}
const chapter = (p: PageEntry) => p.manual?.match(/chapter\.(\d+)/)?.[1]
const pad = (n?: number) => String(n ?? '').padStart(2, '0')
const link = (u: string) => withBase(u.replace(/\.html$/, ''))
// The part's name without "Part 1: "
const partName = (g: string) => g.replace(/^Part \d+:\s*/, '')
const partNo = (g: string) => g.match(/^Part (\d+)/)?.[1]

const lastN = ref('')
onMounted(() => {
  const m = document.cookie.match(/(?:^|; )ece-last-encs4110=([^;]*)/)
  try { lastN.value = m ? String(JSON.parse(decodeURIComponent(m[1])).n ?? '') : '' } catch {}
})
</script>

<template>
  <div class="pidx" :class="`pidx-${section}`">
    <section v-for="g in groups" :key="g.name" class="pidx-group">
      <h3 v-if="g.name && section === 'experiments'" class="pidx-part">
        <span class="pidx-partno">Part {{ partNo(g.name) }}</span>{{ partName(g.name) }}
      </h3>
      <h3 v-else-if="g.name" class="pidx-part">{{ g.name }}</h3>

      <div v-if="cards" class="pidx-cards">
        <article v-for="p in g.items" :key="p.url" class="pidx-card" :class="{ last: section === 'experiments' && String(p.n) === lastN }">
          <div class="pidx-top">
            <span v-if="p.n" class="pidx-n">{{ pad(p.n) }}</span>
            <span v-if="section === 'experiments' && String(p.n) === lastN" class="pidx-tag">Last opened</span>
          </div>
          <h4><a :href="link(p.url)" class="pidx-main">{{ p.title }}</a></h4>
          <p>{{ blurb(p) }}</p>
          <div class="pidx-foot">
            <a v-if="chapter(p)" :href="withBase(p.manual!)" target="_blank" rel="noopener" class="pidx-side">Manual, chapter {{ chapter(p) }}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a>
            <a v-else-if="section === 'extras'" :href="withBase(`/extras/encs4110_${p.slug}.pdf`)" target="_blank" rel="noopener" class="pidx-side">Theory (PDF)<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a>
          </div>
        </article>
      </div>

      <ul v-else class="pidx-rows">
        <li v-for="p in g.items" :key="p.url">
          <a :href="link(p.url)">
            <span class="pidx-title">{{ p.title }}</span>
            <span class="pidx-desc">{{ blurb(p) }}</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<style>
.pidx-group + .pidx-group { margin-top: 28px }
.vp-doc h3.pidx-part { display: flex; align-items: baseline; gap: 10px; margin: 20px 0 12px; font-size: 16px }
.pidx-partno { font-family: var(--vp-font-family-mono); font-size: 12px; font-weight: 500; color: var(--vp-c-brand-1) }
.pidx-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px }
.pidx-extras .pidx-cards { grid-template-columns: repeat(3, minmax(0, 1fr)) }
/* The whole card is the link (its title's link stretched over it); the manual link sits on top */
.pidx-card { position: relative; display: flex; flex-direction: column; padding: 16px 18px; border: 1px solid var(--vp-c-divider); border-radius: 12px; background: var(--vp-c-bg-soft); transition: border-color .2s, background-color .2s }
.pidx-card:hover { border-color: var(--vp-c-brand-1) }
.pidx-card.last { border-color: color-mix(in srgb, var(--vp-c-brand-1) 55%, var(--vp-c-divider)) }
.pidx-top { display: flex; align-items: center; justify-content: space-between; min-height: 20px }
.pidx-n { font-family: var(--vp-font-family-mono); font-size: 13px; font-weight: 600; color: var(--vp-c-brand-1) }
.pidx-tag { padding: 0 8px; border-radius: 999px; background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); font-size: 12px; font-weight: 500; line-height: 20px }
/* static, not VitePress's relative h4, so the title link's ::after stretches over the whole card */
.vp-doc .pidx-card h4 { position: static; margin: 6px 0 0; font-size: 15px; line-height: 1.4 }
.vp-doc .pidx-card h4 a { color: var(--vp-c-text-1); text-decoration: none }
.pidx-main::after { content: ''; position: absolute; inset: 0; border-radius: inherit }
.vp-doc .pidx-card p { margin: 6px 0 0; font-size: 13.5px; line-height: 1.55; color: var(--vp-c-text-2); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden }
.pidx-foot { margin-top: auto; padding-top: 10px }
.vp-doc a.pidx-side { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--vp-c-text-2); text-decoration: none }
.vp-doc a.pidx-side:hover { color: var(--vp-c-brand-1) }
.pidx-side svg { width: 9px; height: 9px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round }
.vp-doc ul.pidx-rows { margin: 0; padding: 0; list-style: none; border: 1px solid var(--vp-c-divider); border-radius: 12px; overflow: hidden }
.vp-doc .pidx-rows li { margin: 0 }
.vp-doc .pidx-rows li + li { border-top: 1px solid var(--vp-c-divider) }
.vp-doc .pidx-rows a { display: grid; grid-template-columns: minmax(150px, 220px) minmax(0, 1fr); gap: 4px 20px; padding: 12px 16px; color: inherit; text-decoration: none; transition: background-color .2s }
.vp-doc .pidx-rows a:hover { background: var(--vp-c-bg-soft) }
.vp-doc .pidx-rows a:hover .pidx-title { color: var(--vp-c-brand-1) }
.pidx-title { font-size: 14.5px; font-weight: 600; color: var(--vp-c-text-1) }
.pidx-desc { font-size: 13.5px; line-height: 1.55; color: var(--vp-c-text-2) }
@media (max-width: 760px) { .pidx-extras .pidx-cards { grid-template-columns: minmax(0, 1fr) } }
@media (max-width: 640px) {
  .pidx-cards { grid-template-columns: minmax(0, 1fr) }
  .vp-doc .pidx-rows a { grid-template-columns: minmax(0, 1fr) }
}
</style>
