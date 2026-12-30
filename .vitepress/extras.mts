// Sidebar groups built from a folder of pages, placed just above Downloads. encs4110 only
// (lab-core is shared by every lab site, so this stays out of it).
//
//   extras/slug.md   Extra Experiments: PWM, I2C LCD, QEI (not in the lab manual)
//   notes/slug.md    Lab Notes: techniques that cut across experiments
//   training/slug.md Training Assignments: games and projects to practise on, no starter code
//
// Front matter `short:` is the sidebar name and `order:` the place in the group. Pass `subgroups`
// to split a folder: each page names its subgroup with `group:`, and `order:` counts within it.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DefaultTheme } from 'vitepress'

type Item = DefaultTheme.SidebarItem

function field(text: string, key: string): string | undefined {
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const m = fm?.[1].match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))
  return m?.[1].trim().replace(/^(["'])(.*)\1$/, '$2')
}

export function folderGroup(srcDir: string, items: Item[], folder: string, title: string, subgroups: string[] = []): Item[] {
  const dir = join(srcDir, folder)
  if (!existsSync(dir)) return items
  const pages = readdirSync(dir)
    .filter((f) => /^[a-z0-9-]+\.md$/.test(f) && f !== 'index.md')
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8')
      return {
        order: Number(field(text, 'order') ?? 99),
        group: field(text, 'group') ?? '',
        text: field(text, 'short') || field(text, 'title') || f,
        link: `/${folder}/${f.replace(/\.md$/, '')}`,
      }
    })
    .sort((a, b) => a.order - b.order)
  if (!pages.length) return items
  const entry = ({ text, link }: { text: string; link: string }) => ({ text, link })
  // Pages without a known subgroup stay directly under the group, after the subgroups
  const nested: Item[] = subgroups
    .map((name) => ({ text: name, collapsed: false, items: pages.filter((p) => p.group === name).map(entry) }))
    .filter((g) => g.items.length)
  const loose = pages.filter((p) => !subgroups.includes(p.group)).map(entry)
  const group: Item = { text: title, collapsed: false, items: [...nested, ...loose] }
  const at = items.findIndex((i) => i.text === 'Downloads')
  const out = items.slice()
  out.splice(at === -1 ? out.length : at, 0, group)
  return out
}

// Puts several top-level groups under one parent, as subgroups, where the first of them was. A
// group whose items are all subgroups already (Lab Notes) gives up its subgroups instead, so the
// sidebar stays two levels deep. `collapsed` applies to the parent; subgroups stay open.
export function merge(items: Item[], title: string, names: string[], collapsed = false): Item[] {
  const picked = names.map((n) => items.find((i) => i.text === n)).filter((i): i is Item => !!i)
  if (!picked.length) return items
  const children: Item[] = []
  for (const g of picked) {
    const sub = g.items ?? []
    if (sub.length && sub.every((i) => i.items)) children.push(...sub)
    else children.push({ text: g.text, collapsed: false, items: sub })
  }
  const at = items.indexOf(picked[0])
  const out = items.filter((i) => !picked.includes(i))
  out.splice(at, 0, { text: title, collapsed, items: children })
  return out
}

// Previous / Next stay inside a sidebar group: the first page of each top-level group (Getting
// Started, Experiments, Lab Notes, ...) has no Previous, and the last has no Next. A page's own
// prev: or next: front matter wins. For transformPageData.
function groupLinks(item: Item): string[] {
  const own = item.link && item.link.startsWith('/') && !(item as any).target ? [item.link] : []
  return [...own, ...(item.items ?? []).flatMap(groupLinks)]
}

export function groupEdges() {
  return (pageData: { relativePath: string; frontmatter: Record<string, any> }, ctx: { siteConfig: any }) => {
    const sidebar = (ctx.siteConfig.site.themeConfig.sidebar ?? []) as Item[]
    const path = '/' + pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
    const same = (link: string) => link.replace(/\.html$/, '') === path
    for (const group of sidebar) {
      const links = groupLinks(group)
      const i = links.findIndex(same)
      if (i === -1) continue
      if (i === 0 && pageData.frontmatter.prev === undefined) pageData.frontmatter.prev = false
      if (i === links.length - 1 && pageData.frontmatter.next === undefined) pageData.frontmatter.next = false
      return
    }
  }
}
