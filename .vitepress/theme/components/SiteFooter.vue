<script setup lang="ts">
// The site footer, on the home page (doc pages have the sidebar and their own prev/next): the
// course and department, links to the main parts of the site and the PDFs, and a bottom bar with
// the credit, the analytics notice and the licences. Replaces VitePress's default footer, which
// was three grey centred lines.
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

const { frontmatter } = useData()
const show = computed(() => frontmatter.value.layout === 'home')
const year = new Date().getFullYear()

const columns = [
  {
    title: 'Course',
    links: [
      { text: 'Experiments', href: '/experiments/' },
      { text: 'Setup guide', href: '/setup/' },
      { text: 'Board pinout', href: '/setup/pinout' },
    ],
  },
  {
    title: 'Downloads',
    links: [
      { text: 'Lab manual (PDF)', href: '/manual/encs4110_manual.pdf', ext: true },
      { text: 'TM4C123 datasheet (PDF)', href: '/datasheets/tm4c123gh6pm.pdf', ext: true },
    ],
  },
  {
    title: 'Project',
    links: [
      { text: 'All ECE labs', href: 'https://birzeit.me/', ext: true },
      { text: 'Source on GitHub', href: 'https://github.com/ECE-Birzeit/encs4110', ext: true },
      { text: 'Report a problem', href: 'https://github.com/ECE-Birzeit/encs4110/issues', ext: true },
    ],
  },
]
const href = (h: string) => (h.startsWith('/') ? withBase(h) : h)
</script>

<template>
  <footer v-if="show" class="site-footer">
    <div class="sf-inner">
      <div class="sf-brand">
        <img :src="withBase('/favicon.svg')" alt="" width="40" height="40" />
        <div>
          <p class="sf-course">ENCS4110 <span>Computer Design Laboratory</span></p>
          <p class="sf-dept">Department of Electrical &amp; Computer Engineering<br />Birzeit University</p>
        </div>
      </div>
      <nav class="sf-cols" aria-label="Footer">
        <div v-for="c in columns" :key="c.title" class="sf-col">
          <h2>{{ c.title }}</h2>
          <ul>
            <li v-for="l in c.links" :key="l.text">
              <a :href="href(l.href)" :target="l.ext ? '_blank' : undefined" :rel="l.ext ? 'noopener' : undefined">{{ l.text }}<svg v-if="l.ext" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 7l4-4M3.5 3H7v3.5" /></svg></a>
            </li>
          </ul>
        </div>
      </nav>
    </div>
    <div class="sf-bar">
      <div class="sf-bar-inner">
        <p>Developed by <a href="https://mabushelbaia.com" target="_blank" rel="noopener">Mohammad Abu-Shelbaia</a> · {{ year }}</p>
        <p>Anonymous usage statistics (pages, searches, code copies) help improve the labs.</p>
        <p>Text <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · Code <a href="https://github.com/ECE-Birzeit/encs4110/blob/main/LICENSE-CODE" target="_blank" rel="noopener">MIT</a></p>
      </div>
    </div>
  </footer>
</template>

<style>
.site-footer { position: relative; z-index: 1; margin-top: 64px; border-top: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-alt) }
/* A thin band of the course colour along the top edge */
.site-footer::before { content: ''; position: absolute; inset: -1px 0 auto; height: 3px; background: linear-gradient(90deg, var(--vp-c-brand-1), var(--vp-c-brand-2) 40%, transparent) }
.sf-inner { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 2fr); gap: 40px; max-width: 1152px; margin: 0 auto; padding: 48px 24px 40px }
.sf-brand { display: flex; gap: 14px; align-items: flex-start }
.sf-brand img { flex: none; border-radius: 10px }
.sf-course { margin: 0; font-size: 17px; font-weight: 700; color: var(--vp-c-text-1); line-height: 1.3 }
.sf-course span { display: block; font-weight: 500; color: var(--vp-c-text-1) }
.sf-dept { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--vp-c-text-2) }
.sf-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px }
.sf-col h2 { margin: 0 0 12px; padding: 0; border: 0; font-size: 13px; font-weight: 600; letter-spacing: 0; color: var(--vp-c-text-1) }
.sf-col ul { margin: 0; padding: 0; list-style: none }
.sf-col li + li { margin-top: 8px }
.sf-col a { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; color: var(--vp-c-text-2); text-decoration: none; transition: color .15s }
.sf-col a:hover { color: var(--vp-c-brand-1) }
.sf-col svg, .sf-bar svg { width: 9px; height: 9px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; opacity: .7 }
.sf-bar { border-top: 1px solid var(--vp-c-divider) }
.sf-bar-inner { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 24px; max-width: 1152px; margin: 0 auto; padding: 16px 24px 20px; font-size: 13px; color: var(--vp-c-text-2) }
.sf-bar p { margin: 0 }
.sf-bar a { color: var(--vp-c-text-1); text-decoration: underline; text-decoration-color: var(--vp-c-divider); text-underline-offset: 3px }
.sf-bar a:hover { color: var(--vp-c-brand-1); text-decoration-color: currentColor }
@media (max-width: 860px) { .sf-inner { grid-template-columns: minmax(0, 1fr); gap: 32px } }
@media (max-width: 520px) {
  .sf-inner { padding: 36px 20px 28px }
  .sf-cols { grid-template-columns: repeat(2, minmax(0, 1fr)) }
  .sf-bar-inner { flex-direction: column; padding-inline: 20px }
}
</style>
