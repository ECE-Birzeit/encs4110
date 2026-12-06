<script setup lang="ts">
// "Continue where you left off".
// mode="track" (in layout-bottom): remembers the last experiment page and section read.
// mode="card" (in home-hero-actions-after): shows a link back to it on the home page.
// The entry lives in a cookie on .birzeit.me, so birzeit.me can show it too.
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useData } from 'vitepress'

const props = defineProps<{ lab: string; mode: 'track' | 'card' }>()

type Entry = { lab: string; n: string; title: string; section?: string; url: string; t: number }

const KEY = `ece-last-${props.lab}`
const MAX_AGE = 60 * 60 * 24 * 180 // 180 days
const EXP = /\/experiments\/(?:exp)?(\d+)/

const route = useRoute()
const { page } = useData()
const last = ref<Entry | null>(null)

function read(): Entry | null {
  const m = document.cookie.match(new RegExp('(?:^|; )' + KEY + '=([^;]*)'))
  if (!m) return null
  try {
    const e = JSON.parse(decodeURIComponent(m[1]))
    return e && typeof e.url === 'string' && e.url.startsWith(location.protocol + '//') ? e : null
  } catch {
    return null
  }
}

function write(e: Entry) {
  const domain = location.hostname.endsWith('birzeit.me') ? '; domain=.birzeit.me' : ''
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${KEY}=${encodeURIComponent(JSON.stringify(e))}; path=/; max-age=${MAX_AGE}; SameSite=Lax${secure}${domain}`
}

function clean(text: string) {
  return text.replace(/[​#]/g, '').replace(/\s+/g, ' ').trim()
}

// The last h2 scrolled past the top of the viewport.
function currentSection(): { id: string; text: string } | null {
  let found: HTMLElement | null = null
  for (const h of document.querySelectorAll<HTMLElement>('.vp-doc h2[id]')) {
    if (h.getBoundingClientRect().top > 140) break
    found = h
  }
  return found ? { id: found.id, text: clean(found.textContent || '') } : null
}

function save() {
  const m = route.path.match(EXP)
  if (!m) return
  const s = currentSection()
  write({
    lab: props.lab,
    n: m[1],
    title: clean(page.value.title || '').replace(/^\d+\.\s*/, ''),
    section: s?.text,
    url: location.origin + route.path + (s ? '#' + s.id : ''),
    t: Date.now(),
  })
}

let timer: ReturnType<typeof setTimeout> | undefined
function onScroll() {
  clearTimeout(timer)
  timer = setTimeout(save, 500)
}
function onHide() {
  if (document.visibilityState === 'hidden') save()
}

onMounted(() => {
  if (props.mode === 'card') {
    last.value = read()
    return
  }
  nextTick(save)
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('visibilitychange', onHide)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('scroll', onScroll)
  document.removeEventListener('visibilitychange', onHide)
})

if (props.mode === 'track') {
  watch(() => route.path, () => nextTick(save))
}

</script>

<template>
  <div v-if="mode === 'card' && last" class="continue">
    <a class="continue-link" :href="last.url" :title="last.section ? `Continue at ${last.section}` : undefined">
      <span class="continue-kicker">Continue</span>
      <span class="continue-title">Exp {{ last.n }} · {{ last.title }}</span>
      <svg class="continue-arrow" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </a>
  </div>
</template>

<style scoped>
/* One line under the hero buttons, pill-shaped like them, so it adds a row and not a block */
.continue {
  display: flex;
  margin-top: 16px;
}
.continue-link {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  padding: 4px 14px 4px 4px;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 35%, transparent);
  border-radius: 20px;
  color: var(--vp-c-text-1);
  font-size: 14px;
  font-weight: 500;
  line-height: 24px;
  text-decoration: none;
  transition: border-color 0.2s, background-color 0.2s;
}
.continue-link:hover {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.continue-kicker {
  flex: none;
  padding: 2px 10px;
  border-radius: 16px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 12px;
  font-weight: 600;
}
.continue-title {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.continue-arrow {
  flex: none;
  color: var(--vp-c-brand-1);
  transition: transform 0.2s;
}
.continue-link:hover .continue-arrow {
  transform: translateX(2px);
}
@media (max-width: 959px) {
  .continue {
    justify-content: center;
  }
}
@media (prefers-reduced-motion: reduce) {
  .continue-arrow { transition: none; }
}
</style>
