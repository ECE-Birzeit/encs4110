// A link to a heading inside a closed <details> box (a folded "Bit fields" or
// "Full background" box) opens the box first, so the link lands on something visible.
import { inBrowser, onContentUpdated } from 'vitepress'

function reveal(id: string) {
  const el = id && document.getElementById(id)
  if (!el) return
  let d = el.closest('details')
  let opened = false
  while (d) {
    if (!d.open) { d.open = true; opened = true }
    d = d.parentElement?.closest('details') ?? null
  }
  if (opened) requestAnimationFrame(() => el.scrollIntoView())
}

export function useOpenOnHash() {
  if (!inBrowser) return
  const fromHash = () => reveal(decodeURIComponent(location.hash.slice(1)))
  onContentUpdated(() => setTimeout(fromHash))
  window.addEventListener('hashchange', fromHash)
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a && a.origin === location.origin && a.pathname === location.pathname && a.hash)
      reveal(decodeURIComponent(a.hash.slice(1)))
  }, true)
}
