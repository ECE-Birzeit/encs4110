// Every experiment, extra experiment, lab note and training assignment, read from the pages' front
// matter at build time, for the Experiment Navigator and the home page (PageIndex.vue,
// HomeSections.vue). Adding a page is enough for it to be listed: nothing here to update.
import { createContentLoader } from 'vitepress'

export interface PageEntry {
  section: 'experiments' | 'extras' | 'notes' | 'training'
  url: string
  slug: string
  n?: number // experiment number, from expN-slug.md
  title: string
  short?: string
  description?: string
  group?: string // part, sidebar subgroup or training level
  order: number
  manual?: string
}

declare const data: PageEntry[]
export { data }

export default createContentLoader(['experiments/*.md', 'extras/*.md', 'notes/*.md', 'training/*.md'], {
  transform(raw): PageEntry[] {
    return raw
      .filter((p) => !p.url.endsWith('/')) // the folder's index page
      .map((p) => {
        const fm = p.frontmatter
        const section = p.url.split('/')[1] as PageEntry['section']
        const slug = p.url.split('/').pop()!.replace(/\.html$/, '')
        const n = Number(slug.match(/^exp(\d+)-/)?.[1]) || undefined
        return {
          section, url: p.url, slug, n,
          title: fm.title, short: fm.short, description: fm.description,
          group: fm.part ?? fm.group, order: n ?? Number(fm.order ?? 99), manual: fm.manual,
        }
      })
      .sort((a, b) => a.order - b.order)
  },
})
