// Keeps code-group tabs in step: picking a tab ("Shifts in place", "With #defines")
// in one group picks the same-named tab in every group on the page, and the choice
// is remembered for the next page. VitePress itself only switches the group clicked.
import { inBrowser, onContentUpdated } from 'vitepress'

const KEY = 'encs4110-code-tab'

function select(group: Element, title: string): boolean {
  const labels = Array.from(group.querySelectorAll(':scope > .tabs > label'))
  const i = labels.findIndex((l) => l.textContent?.trim() === title)
  if (i < 0) return false
  const inputs = group.querySelectorAll<HTMLInputElement>(':scope > .tabs > input')
  const blocks = group.querySelector(':scope > .blocks')
  if (!inputs[i] || !blocks || !blocks.children[i]) return false
  inputs[i].checked = true
  Array.from(blocks.children).forEach((b, j) => b.classList.toggle('active', j === i))
  return true
}

function applyAll(title: string, except?: Element) {
  document.querySelectorAll('.vp-code-group').forEach((g) => {
    if (g !== except) select(g, title)
  })
}

export function useCodeTabSync() {
  if (!inBrowser) return

  onContentUpdated(() => {
    let saved: string | null = null
    try { saved = localStorage.getItem(KEY) } catch {}
    if (saved) applyAll(saved)
  })

  window.addEventListener('click', (e) => {
    const el = e.target as HTMLElement
    if (!e.isTrusted || !el.matches('.vp-code-group input')) return
    const group = el.closest('.vp-code-group')
    const title = group?.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()
    if (!group || !title) return

    // Other groups above this one change height: keep the clicked one where it is
    const top = group.getBoundingClientRect().top
    applyAll(title, group)
    window.scrollBy(0, group.getBoundingClientRect().top - top)

    try { localStorage.setItem(KEY, title) } catch {}
  })
}
