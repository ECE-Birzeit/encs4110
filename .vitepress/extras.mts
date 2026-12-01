// Extra experiments: pages in extras/ that aren't in the lab manual (PWM, I2C LCD, QEI).
// encs4110 only (lab.mts is shared by every lab site, so this stays out of it).
//
//   extras/slug.md   front matter `short:` is the sidebar name, `order:` its place in the group
//
// extrasGroup() adds them to the sidebar as one group, just above Downloads.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DefaultTheme } from 'vitepress'

type Item = DefaultTheme.SidebarItem

function field(text: string, key: string): string | undefined {
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const m = fm?.[1].match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))
  return m?.[1].trim().replace(/^(["'])(.*)\1$/, '$2')
}

export function extrasGroup(srcDir: string, items: Item[]): Item[] {
  const dir = join(srcDir, 'extras')
  if (!existsSync(dir)) return items
  const pages = readdirSync(dir)
    .filter((f) => /^[a-z0-9-]+\.md$/.test(f) && f !== 'index.md')
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8')
      return {
        order: Number(field(text, 'order') ?? 99),
        text: field(text, 'short') || field(text, 'title') || f,
        link: `/extras/${f.replace(/\.md$/, '')}`,
      }
    })
    .sort((a, b) => a.order - b.order)
    .map(({ text, link }) => ({ text, link }))
  if (!pages.length) return items
  const group: Item = { text: 'Extra Experiments', collapsed: false, items: pages }
  const at = items.findIndex((i) => i.text === 'Downloads')
  const out = items.slice()
  out.splice(at === -1 ? out.length : at, 0, group)
  return out
}
