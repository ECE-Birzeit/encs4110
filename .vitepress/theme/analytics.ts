// Anonymous usage events for Google Analytics (gtag is loaded in config.mts). Four questions:
// what students search for, which code they copy, how far down each page they read, and which
// pages break in their browsers. No identifiers are sent; GA links events to its own anonymous
// client id as it does for page views.
import { inBrowser, onContentUpdated } from 'vitepress'

declare global {
  interface Window { gtag?: (...args: any[]) => void }
}

function send(name: string, params: Record<string, string | number | boolean>) {
  try { window.gtag?.('event', name, params) } catch {}
}

const page = () => location.pathname

// The h2 above an element: names the section a snippet or an error belongs to
function sectionOf(el: Element): string {
  const headings = Array.from(document.querySelectorAll('.vp-doc h2'))
  let name = ''
  for (const h of headings) {
    if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) name = headingText(h)
    else break
  }
  return name
}

// Heading text without VitePress's "#" anchor
const headingText = (h: Element) => (h.textContent || '').replace(/​/g, '').replace(/^#\s*/, '').trim().slice(0, 100)

// 1. Site search: the term once typing pauses, with the number of results, and the result picked.
function trackSearch() {
  let timer: number | undefined
  let last = ''
  document.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement
    if (input.id !== 'localsearch-input') return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const term = input.value.trim().toLowerCase()
      if (term.length < 2 || term === last) return
      last = term
      const results = document.querySelectorAll('.VPLocalSearchBox .result').length
      send('search', { search_term: term, results, no_results: results === 0 })
    }, 1500)
  })
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.('.VPLocalSearchBox .result')
    const input = document.getElementById('localsearch-input') as HTMLInputElement | null
    if (!link || !input) return
    const href = link.getAttribute('href') || ''
    send('search_select', { search_term: input.value.trim().toLowerCase(), target: href.split('#')[0] })
  }, true)
}

// 2. Code copies: VitePress's copy button, with the language, file tab and section.
function trackCopies() {
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest?.('.vp-doc button.copy')
    if (!button) return
    const block = button.closest('div[class*="language-"]')
    if (!block) return
    const lang = (Array.from(block.classList).find((c) => c.startsWith('language-')) || '').slice(9)
    // In a code group, the label of the active tab (main.c, lcd.h, ...)
    const group = block.closest('.vp-code-group')
    const checked = group?.querySelector<HTMLInputElement>(':scope > .tabs > input:checked')
    const tab = checked ? group!.querySelector(`label[for="${checked.id}"]`)?.textContent?.trim() || '' : ''
    const lines = (block.querySelector('pre code')?.textContent || '').split('\n').filter((l) => l.trim()).length
    send('code_copy', { page_path: page(), section: sectionOf(block), language: lang, file: tab, lines })
  })
}

// 3. Reading depth: each h2 the first time it scrolls into view, with its position on the page.
let observer: IntersectionObserver | undefined
function trackDepth() {
  observer?.disconnect()
  const headings = Array.from(document.querySelectorAll('.vp-doc h2'))
  if (!headings.length) return
  const seen = new Set<Element>()
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || seen.has(entry.target)) continue
      seen.add(entry.target)
      observer!.unobserve(entry.target)
      const index = headings.indexOf(entry.target) + 1
      send('section_reached', {
        page_path: page(),
        section: headingText(entry.target),
        section_index: index,
        section_count: headings.length,
        last_section: index === headings.length,
      })
    }
  }, { rootMargin: '0px 0px -40% 0px' })
  headings.forEach((h) => observer!.observe(h))
}

// 4. Errors: script errors, rejected promises and assets (images, scripts, styles) that fail to
// load. At most ten per page view, so one broken loop cannot flood the reports.
function trackErrors() {
  let count = 0
  let path = page()
  const report = (kind: string, message: string, source = '') => {
    if (page() !== path) { path = page(); count = 0 }
    if (++count > 10) return
    send('site_error', { page_path: path, kind, message: message.slice(0, 150), source: source.slice(0, 150) })
  }
  window.addEventListener('error', (e) => {
    const target = e.target as HTMLElement | null
    if (target && target !== (window as any) && 'tagName' in target) {
      const src = (target as HTMLImageElement).src || (target as HTMLLinkElement).href || ''
      report('asset', `${target.tagName.toLowerCase()} failed to load`, src)
    } else {
      report('script', e.message || 'error', `${e.filename || ''}:${e.lineno || 0}`)
    }
  }, true)
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason instanceof Error ? e.reason.message : String(e.reason)
    report('promise', reason)
  })
}

let started = false
export function useAnalytics() {
  if (!inBrowser) return
  if (!started) {
    started = true
    trackSearch()
    trackCopies()
    trackErrors()
  }
  onContentUpdated(trackDepth)
}
