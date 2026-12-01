// Keeps the code tabs in step: every example has a plain file (main.c, lcd.h, ...) and a
// version with named bits (main_defines.c, main_equ.s, ...). Picking one kind in any block
// picks the same kind in every block on the page, and the choice is remembered for the next
// page. VitePress itself only switches the block clicked.
import { inBrowser, onContentUpdated } from 'vitepress'

const KEY = 'encs4110-code-kind'
type Kind = 'plain' | 'named'

const kindOf = (title: string): Kind => (/_(defines|equ)\./.test(title) ? 'named' : 'plain')

// Only groups that pair a plain file with its named version take part
function isPair(group: Element) {
  const labels = Array.from(group.querySelectorAll(':scope > .tabs > label'))
  return labels.length === 2 && kindOf(labels[0].textContent || '') === 'plain' && kindOf(labels[1].textContent || '') === 'named'
}

function select(group: Element, kind: Kind) {
  const i = kind === 'plain' ? 0 : 1
  const inputs = group.querySelectorAll<HTMLInputElement>(':scope > .tabs > input')
  const blocks = group.querySelector(':scope > .blocks')
  if (!inputs[i] || !blocks || !blocks.children[i]) return
  inputs[i].checked = true
  Array.from(blocks.children).forEach((b, j) => b.classList.toggle('active', j === i))
}

function applyAll(kind: Kind, except?: Element) {
  document.querySelectorAll('.vp-code-group').forEach((g) => {
    if (g !== except && isPair(g)) select(g, kind)
  })
}

export function useCodeTabSync() {
  if (!inBrowser) return

  onContentUpdated(() => {
    let saved: string | null = null
    try { saved = localStorage.getItem(KEY) } catch {}
    if (saved === 'plain' || saved === 'named') applyAll(saved)
  })

  window.addEventListener('click', (e) => {
    const el = e.target as HTMLElement
    if (!e.isTrusted || !el.matches('.vp-code-group input')) return
    const group = el.closest('.vp-code-group')
    const title = group?.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()
    if (!group || !title || !isPair(group)) return
    const kind = kindOf(title)

    // Blocks above this one change height: keep the clicked one where it is
    const top = group.getBoundingClientRect().top
    applyAll(kind, group)
    window.scrollBy(0, group.getBoundingClientRect().top - top)

    try { localStorage.setItem(KEY, kind) } catch {}
  })
}
