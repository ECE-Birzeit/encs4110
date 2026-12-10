<script setup lang="ts">
// The latest announcements on the home page, above the section strip: the newest three as one line
// each, and a link to all of them (/news). Items come from news/ (../news.data.ts).
import { withBase } from 'vitepress'
import { data as items } from '../news.data'

const latest = items.slice(0, 3)
const day = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const href = (h: string) => (h.startsWith('/') ? withBase(h) : h)
</script>

<template>
  <section v-if="latest.length" class="home-news" aria-label="What's new">
    <div class="hn-head">
      <h2>What's new</h2>
      <a :href="withBase('/news')">All updates</a>
    </div>
    <ul>
      <li v-for="it in latest" :key="it.title + it.date">
        <time :datetime="it.date">{{ day(it.date) }}</time>
        <a :href="href(it.link ?? '/news')" class="hn-title">{{ it.title }}</a>
        <span class="hn-tag" :data-tag="it.tag">{{ it.tag }}</span>
      </li>
    </ul>
  </section>
</template>

<style>
.home-news { max-width: 1152px; margin: 0 auto 40px; padding: 0 24px; box-sizing: content-box }
.hn-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--vp-c-divider) }
.hn-head h2 { margin: 0; padding: 0; border: 0; font-size: 13px; font-weight: 600; letter-spacing: 0; color: var(--vp-c-text-2) }
.hn-head a { font-size: 13px; font-weight: 500 }
.home-news ul { list-style: none; margin: 0; padding: 0 }
/* The whole row is the link: the title link's ::after stretches over it */
.home-news li { position: relative; display: flex; align-items: baseline; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--vp-c-divider); margin: 0 }
.home-news time { flex: none; width: 52px; font-size: 13px; color: var(--vp-c-text-3); font-variant-numeric: tabular-nums }
.hn-title { font-size: 14.5px; font-weight: 500; color: var(--vp-c-text-1); text-decoration: none !important }
.hn-title::after { content: ''; position: absolute; inset: 0 }
.home-news li:hover .hn-title { color: var(--vp-c-brand-1) }
.hn-tag { margin-left: auto; font-size: 11px; font-weight: 600; line-height: 18px; padding: 0 8px; border-radius: 9px; background: var(--vp-c-default-soft); color: var(--vp-c-text-2) }
.hn-tag[data-tag="New"] { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1) }
@media (min-width: 640px) { .home-news { padding-inline: 48px } }
@media (min-width: 960px) { .home-news { padding-inline: 64px } }
</style>
