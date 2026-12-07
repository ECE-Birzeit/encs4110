// Every experiment page's number, title, description and links, read from its front matter at build
// time, for the Lab Overview's cards (ExperimentIndex.vue). Adding a page is enough for it to be
// listed: nothing here to update.
import { createContentLoader } from 'vitepress'

export interface Experiment {
  n: number // from expN-slug.md
  url: string
  title: string
  text: string // description:, or else topics:
  part?: string // part: groups the cards under headings
  manual?: string // the manual chapter, a PDF link
  slides?: string // the lecture slides, a PDF link
}

declare const data: Experiment[]
export { data }

export default createContentLoader('experiments/exp*.md', {
  transform(raw): Experiment[] {
    return raw
      .map((p) => {
        const fm = p.frontmatter
        return {
          n: Number(p.url.match(/\/exp(\d+)-/)?.[1]),
          url: p.url,
          title: fm.title ?? '',
          text: fm.description ?? fm.topics ?? '',
          part: fm.part,
          manual: fm.manual,
          slides: fm.slides,
        }
      })
      .filter((e) => e.n)
      .sort((a, b) => a.n - b.n)
  },
})
