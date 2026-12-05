// Sidebar groups built from a folder of pages, placed just above Downloads. encs4110 only
// (lab.mts is shared by every lab site, so this stays out of it).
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
