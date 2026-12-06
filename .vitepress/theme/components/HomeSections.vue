<script setup lang="ts">
// The home page below the hero: what is on the site, one item per part, with counts from the pages
// themselves (../pages.data.ts), so a new experiment or note shows up here without an edit.
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data as pages } from '../pages.data'

const count = (s: string) => pages.filter((p) => p.section === s).length

const cards = computed(() => [
  { title: 'Experiments', meta: `${count('experiments')} experiments · ${count('extras')} extras`, text: 'Cortex-M4 assembly, GPIO, interrupts, timers, the LCD, ADC and UART.', href: '/experiments/' },
  { title: 'Training', meta: `${count('training')} assignments`, text: 'Exam-level projects, from a binary counter to Battleship over UART.', href: '/experiments/#training-assignments' },
  { title: 'Lab Notes', meta: `${count('notes')} notes`, text: 'Debouncing, state machines, C, bit operations and debugging in Keil.', href: '/experiments/#lab-notes' },
  { title: 'Setup', meta: 'Keil and the LaunchPad', text: 'Install Keil, create a project and check that the board runs.', href: '/setup/' },
])
</script>

<template>
  <nav class="home-sections" aria-label="On this site">
    <a v-for="c in cards" :key="c.title" :href="withBase(c.href)" class="hs-item">
      <span class="hs-title">
        {{ c.title }}
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" /></svg>
      </span>
      <span class="hs-text">{{ c.text }}</span>
      <span class="hs-meta">{{ c.meta }}</span>
    </a>
  </nav>
</template>

<style>
/* A strip under the hero, not a set of boxes: same type and colours as the hero, a hairline on top,
   hairlines between the items, and the same width and side padding as .VPHero's container. */
.VPHome { margin-bottom: 0 !important }
.home-sections { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); max-width: 1152px; margin: 0 auto; padding: 0 24px; box-sizing: content-box }
.home-sections::before { content: ''; grid-column: 1 / -1; height: 1px; margin-bottom: 32px; background: var(--vp-c-divider) }
.hs-item { display: flex; flex-direction: column; gap: 6px; padding: 0 24px; border-left: 1px solid var(--vp-c-divider); color: inherit; text-decoration: none !important }
.hs-item:nth-of-type(4n + 1) { padding-left: 0; border-left: 0 }
.hs-title { display: flex; align-items: center; gap: 6px; font-size: 17px; font-weight: 600; color: var(--vp-c-text-1); transition: color .2s }
.hs-title svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; color: var(--vp-c-text-3); transition: color .2s, transform .2s }
.hs-item:hover .hs-title, .hs-item:hover .hs-title svg { color: var(--vp-c-brand-1) }
.hs-item:hover .hs-title svg { transform: translateX(3px) }
.hs-text { font-size: 14px; line-height: 1.6; color: var(--vp-c-text-2) }
.hs-meta { margin-top: auto; padding-top: 4px; font-size: 13px; font-weight: 500; color: var(--vp-c-brand-1) }
@media (min-width: 640px) { .home-sections { padding-inline: 48px } }
@media (min-width: 960px) { .home-sections { padding-inline: 64px } }
/* Below 960px the hero centres its text, so the strip does too, two items per row */
@media (max-width: 959px) {
  .home-sections { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 28px; text-align: center }
  .hs-item, .hs-item:nth-of-type(4n + 1) { padding: 0 20px; border-left: 0 }
  .hs-item:nth-of-type(2n) { border-left: 1px solid var(--vp-c-divider) }
  .hs-title { justify-content: center }
}
@media (max-width: 480px) {
  .home-sections { grid-template-columns: minmax(0, 1fr); row-gap: 0 }
  .home-sections::before { margin-bottom: 0 }
  .hs-item, .hs-item:nth-of-type(4n + 1), .hs-item:nth-of-type(2n) { padding: 20px 0; border-left: 0; border-top: 1px solid var(--vp-c-divider) }
  .hs-item:first-of-type { border-top: 0 }
}
@media (prefers-reduced-motion: reduce) { .hs-title svg { transition: none } .hs-item:hover .hs-title svg { transform: none } }
</style>
