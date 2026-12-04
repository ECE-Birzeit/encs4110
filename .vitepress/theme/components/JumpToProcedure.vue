<script setup lang="ts">
// Buttons at the top of an experiment page: "Jump to the procedure" (the first section after
// Background: Examples, Configuration Steps, ...) and "Lab manual (PDF)": the page's own `manual:`
// link (its chapter) or, failing that, the lab's whole manual (themeConfig.lab.manual, set by
// lab-template's config). Same component on every lab site. "Datasheet (PDF)" appears when the
// page's front matter has `datasheet:`, a link to the chapter the experiment uses.
// encs4110 only: `preview:` (on a current experiment) and `current:` (on a page in preview/) link the
// two versions of a reworked experiment to each other; see .vitepress/preview.mts.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'
import { pinoutOpen } from '../pinout'
const openPinout = () => { pinoutOpen.value = true }

const route = useRoute()
const { frontmatter, theme } = useData()
const target = ref<{ id: string } | null>(null)
const IDS = ['procedure', 'examples', 'example', 'lab-work', 'tasks']
const isExperiment = computed(() => /\/(experiments\/exp\d+-|extras\/[a-z])/.test(route.path))
const other = computed(() => {
  const fm = frontmatter.value
  if (!isExperiment.value) return null
  if (typeof fm.preview === 'string') return { href: withBase(fm.preview), text: 'New version (preview)' }
  if (typeof fm.current === 'string') return { href: withBase(fm.current), text: 'Current version' }
  return null
})
const manual = computed(() => {
  const link = frontmatter.value.manual || theme.value.lab?.manual
  return isExperiment.value && link ? withBase(link) : ''
})
const datasheet = computed(() => {
  const link = frontmatter.value.datasheet
  return isExperiment.value && typeof link === 'string' ? withBase(link) : ''
})

function find() {
  target.value = null
  if (!isExperiment.value) return
  const h2s = Array.from(document.querySelectorAll<HTMLElement>('.vp-doc h2[id]'))
  const bg = h2s.findIndex((h) => h.id === 'background')
  if (bg !== -1 && h2s[bg + 1]) { target.value = { id: h2s[bg + 1].id }; return }
  for (const id of IDS) {
    const h = h2s.find((x) => x.id === id || x.id.startsWith(id + '-'))
    if (h) { target.value = { id: h.id }; return }
  }
}
onMounted(find)
watch(() => route.path, () => nextTick(find))

function go(e: MouseEvent) {
  const h = target.value && document.getElementById(target.value.id)
  if (!h) return
  e.preventDefault()
  history.pushState(null, '', '#' + target.value!.id)
  h.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}
</script>

<template>
  <div v-if="target || manual || datasheet || other" class="jump-row">
    <button v-if="isExperiment && frontmatter.pinout !== false" type="button" class="jump alt" aria-haspopup="dialog" @click="openPinout">Pinout <svg class="icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    <a v-if="other" class="jump alt" :href="other.href">{{ other.text }} <svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
    <a v-if="manual" class="jump alt" :href="manual" target="_blank" rel="noopener">Lab manual (PDF) <svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
    <a v-if="datasheet" class="jump alt" :href="datasheet" target="_blank" rel="noopener">Datasheet (PDF) <svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
    <a v-if="target" class="jump" :href="'#' + target.id" @click="go">Jump to the procedure <svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M4 9l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
  </div>
</template>

<style scoped>
.jump-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-bottom: 8px }
.jump {
  display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 14px;
  border: 1px solid var(--vp-c-brand-1); border-radius: 18px; color: var(--vp-c-brand-1);
  font-size: 13.5px; font-weight: 600; text-decoration: none; transition: background .2s, color .2s, border-color .2s;
}
.jump:hover { background: var(--vp-c-brand-1); color: var(--vp-c-bg) }
.jump.alt { border-color: var(--vp-c-divider); color: var(--vp-c-text-2) }
.jump.alt:hover { border-color: var(--vp-c-text-1); background: transparent; color: var(--vp-c-text-1) }
.jump .icon { flex: none; transition: transform .3s }
.jump:hover .icon { transform: translateY(2px) }
.jump.alt:hover .icon { transform: translate(1px, -1px) }
.jump.alt:hover span { transform: translate(2px, -2px) }
@media (prefers-reduced-motion: reduce) { .jump span { transition: none } }
</style>
