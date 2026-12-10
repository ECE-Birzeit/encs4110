<script setup lang="ts">
// A slim bar above the nav on every page announcing the newest item of news/ (../news.data.ts) for
// 14 days. Closing it hides that item for good (localStorage). It also puts a dot on the nav's
// "What's New" link until /news has been opened since the newest item. VitePress offsets the nav
// and the sidebar by --vp-layout-top-height, which is set only while the bar is showing.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, withBase } from 'vitepress'
import { data as items } from '../news.data'

const DAYS = 14
const latest = items[0]
const id = latest ? `${latest.date} ${latest.title}` : ''
const bar = ref<HTMLElement | null>(null)
const show = ref(false)
const route = useRoute()

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}

function setOffset() {
  const root = document.documentElement
  if (show.value && bar.value) root.style.setProperty('--vp-layout-top-height', bar.value.offsetHeight + 'px')
  else root.style.removeProperty('--vp-layout-top-height')
}
function markNav() {
  const unseen = !!latest && store.get('news-seen') !== latest.date
  document.querySelectorAll('.VPNavBarMenuLink[href$="/news"], .VPNavScreenMenuLink[href$="/news"]').forEach((el) => el.classList.toggle('news-unseen', unseen))
}
function seenIfOnNews() {
  if (latest && /\/news(\.html)?\/?$/.test(route.path)) store.set('news-seen', latest.date)
  markNav()
}
function close() {
  store.set('news-dismissed', id)
  show.value = false
  setOffset()
}

onMounted(async () => {
  const fresh = latest && Date.now() - new Date(latest.date).getTime() < DAYS * 864e5
  show.value = !!fresh && store.get('news-dismissed') !== id
  await nextTick()
  setOffset()
  seenIfOnNews()
  window.addEventListener('resize', setOffset)
})
watch(() => route.path, async () => { await nextTick(); seenIfOnNews() })
onBeforeUnmount(() => {
  window.removeEventListener('resize', setOffset)
  document.documentElement.style.removeProperty('--vp-layout-top-height')
})
</script>

<template>
  <div v-if="show && latest" ref="bar" class="ann-bar" role="region" aria-label="Announcement">
    <a :href="withBase(latest.link ?? '/news')" class="ann-link">
      <span class="ann-tag">{{ latest.tag }}</span>
      <span class="ann-title">{{ latest.title }}</span>
      <span class="ann-more">{{ latest.link ? 'Take a look' : "See what's new" }}</span>
    </a>
    <button class="ann-close" type="button" aria-label="Dismiss announcement" @click="close">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
    </button>
  </div>
</template>

<style>
.ann-bar { position: fixed; top: 0; left: 0; right: 0; z-index: var(--vp-z-index-layout-top, 40); display: flex; align-items: center; justify-content: center; min-height: 36px; padding: 6px 44px; background: linear-gradient(var(--vp-c-brand-soft), var(--vp-c-brand-soft)), var(--vp-c-bg); border-bottom: 1px solid var(--vp-c-divider); font-size: 13.5px; line-height: 20px }
.ann-link { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; color: var(--vp-c-text-1); text-decoration: none !important }
.ann-tag { font-size: 11px; font-weight: 700; line-height: 18px; padding: 0 8px; border-radius: 9px; background: var(--vp-c-brand-1); color: var(--vp-c-white) }
.ann-title { font-weight: 600 }
.ann-more { color: var(--vp-c-brand-1); font-weight: 500 }
.ann-link:hover .ann-more { text-decoration: underline }
.ann-close { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--vp-c-text-2); cursor: pointer }
.ann-close:hover { background: var(--vp-c-default-soft); color: var(--vp-c-text-1) }
.ann-close svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round }
@media (max-width: 520px) { .ann-more { display: none } }

/* The dot on the nav link until the news page has been opened */
.news-unseen { position: relative }
.news-unseen::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--vp-c-brand-1); vertical-align: 2px }
</style>
