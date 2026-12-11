// The site's announcements, one markdown file per item in news/ (front matter: title, date,
// tag New | Update | Fix, optional link, optional pinned: true). Pinned items first, then newest first. Shown on /news and as the home page strip
// (NewsList.vue, HomeNews.vue). Adding a file is enough: nothing here to update.
import { createContentLoader } from 'vitepress'

export interface NewsItem {
  title: string
  date: string // YYYY-MM-DD
  tag: string
  link?: string
  pinned: boolean
  html: string
}

declare const data: NewsItem[]
export { data }

export default createContentLoader('news/*.md', {
  render: true,
  transform(raw): NewsItem[] {
    return raw
      .map((p) => ({
        title: p.frontmatter.title as string,
        date: new Date(p.frontmatter.date).toISOString().slice(0, 10),
        tag: (p.frontmatter.tag as string) || 'Update',
        link: p.frontmatter.link as string | undefined,
        pinned: p.frontmatter.pinned === true,
        html: p.html ?? '',
      }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date))
  },
})
