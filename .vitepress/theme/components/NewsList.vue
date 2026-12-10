<script setup lang="ts">
// Every announcement, newest first, grouped by month (the /news page). Items are the markdown
// files in news/ (../news.data.ts).
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data as items } from '../news.data'

const month = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const day = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const groups = computed(() => {
  const out: { name: string; items: typeof items }[] = []
  for (const it of items) {
    const name = month(it.date)
    const g = out.find((x) => x.name === name)
    g ? g.items.push(it) : out.push({ name, items: [it] })
  }
  return out
})
const href = (h: string) => (h.startsWith('/') ? withBase(h) : h)
</script>

<template>
  <div class="news">
    <section v-for="g in groups" :key="g.name">
      <h2 class="news-month">{{ g.name }}</h2>
      <article v-for="it in g.items" :key="it.title + it.date" class="news-item">
        <time class="news-date" :datetime="it.date">{{ day(it.date) }}</time>
        <div>
          <h3 class="news-title">
            {{ it.title }}
            <span class="news-tag" :data-tag="it.tag">{{ it.tag }}</span>
          </h3>
          <div class="news-body vp-doc" v-html="it.html" />
          <a v-if="it.link" :href="href(it.link)" class="news-link">Take a look</a>
        </div>
      </article>
    </section>
  </div>
</template>

<style>
.news { margin-top: 8px }
.news-month { margin: 36px 0 4px !important; padding: 0 0 8px; border-top: 0 !important; font-size: 13px !important; font-weight: 600; letter-spacing: 0; color: var(--vp-c-text-2); border-bottom: 1px solid var(--vp-c-divider) }
.news-item { display: grid; grid-template-columns: 64px 1fr; gap: 16px; padding: 20px 0; border-bottom: 1px solid var(--vp-c-divider) }
.news-date { font-size: 13px; line-height: 28px; color: var(--vp-c-text-3); font-variant-numeric: tabular-nums }
.news-title { margin: 0 !important; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 17px !important; line-height: 28px !important; font-weight: 600 }
.news-tag { font-size: 11px; font-weight: 600; line-height: 18px; padding: 0 8px; border-radius: 9px; background: var(--vp-c-default-soft); color: var(--vp-c-text-2) }
.news-tag[data-tag="New"] { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1) }
.news-body p { margin: 4px 0 0; font-size: 14.5px; line-height: 1.65; color: var(--vp-c-text-2) }
.news-link { display: inline-block; margin-top: 8px; font-size: 14px; font-weight: 500 }
@media (max-width: 520px) { .news-item { grid-template-columns: 1fr; gap: 2px } .news-date { line-height: 20px } }
</style>
