<script setup lang="ts">
// Page feedback at the end of each doc page: "Was this page clear?" with a thumbs up or down, then
// an optional comment. On the lab-session experiments (labPages) it also asks whether the student
// finished, how long it took, and which part was hardest, from the page's own headings.
// Answers go to a Google Apps Script web app that writes them to a sheet (scripts/feedback/). The
// tap is sent at once; the details update the same row. A random id per browser lets a student
// change their own answer and lets the script limit how often one browser posts; nothing else
// about the student is sent. Hidden on the live site until an endpoint is set; in dev with no
// endpoint it logs what it would send. A page turns it off with `feedback: false`.
import { computed, nextTick, ref, watch } from 'vue'
import { inBrowser, onContentUpdated, useData } from 'vitepress'

const props = defineProps<{ endpoint: string; site: string; labPages?: RegExp }>()
const { page, frontmatter } = useData()

type Rating = 'up' | 'down'
interface Saved { id: string; rating: Rating | ''; finished: string; time: string; hardest: string; comment: string; done: boolean }

const FINISHED = ['Yes', 'Partly', 'No']
const TIMES = ['Under 1 hour', '1 to 2 hours', '2 to 3 hours', 'More than 3 hours']
const dev = import.meta.env.DEV

const path = computed(() => '/' + page.value.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, ''))
const show = computed(() => (!!props.endpoint || dev) && frontmatter.value.feedback !== false && !!page.value.relativePath)
const lab = computed(() => !!props.labPages?.test(path.value))

const rating = ref<Rating | ''>('')
const finished = ref('')
const time = ref('')
const hardest = ref('')
const comment = ref('')
const stage = ref<'ask' | 'form' | 'done'>('ask')
const sending = ref(false)
const failed = ref(false)
const website = ref('') // hidden: only bots fill it in
const parts = ref<string[]>([])
const box = ref<HTMLTextAreaElement>()
let id = ''

const key = () => `${props.site}-feedback:${path.value}`
const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, '')
function browserId() {
  const k = `${props.site}-feedback-browser`
  try {
    let b = localStorage.getItem(k)
    if (!b) { b = newId(); localStorage.setItem(k, b) }
    return b
  } catch { return newId() }
}

function load() {
  let s: Saved | null = null
  try { s = JSON.parse(localStorage.getItem(key()) || 'null') } catch {}
  id = s?.id || newId()
  rating.value = s?.rating || ''
  finished.value = s?.finished || ''
  time.value = s?.time || ''
  hardest.value = s?.hardest || ''
  comment.value = s?.comment || ''
  stage.value = s?.done ? 'done' : s?.rating ? 'form' : 'ask'
  failed.value = false
}
function save() {
  const s: Saved = { id, rating: rating.value, finished: finished.value, time: time.value, hardest: hardest.value, comment: comment.value, done: stage.value === 'done' }
  try { localStorage.setItem(key(), JSON.stringify(s)) } catch {}
}

// The sections a student could find hardest: the page's h3s (the examples and lab works), else
// its h2s
const headingText = (h: Element) => (h.textContent || '').replace(/​/g, '').replace(/^#\s*/, '').trim()
function readParts() {
  const doc = document.querySelector('.vp-doc')
  if (!doc) return
  let hs = Array.from(doc.querySelectorAll('h3'))
  if (hs.length < 2) hs = Array.from(doc.querySelectorAll('h2'))
  parts.value = [...new Set(hs.map(headingText).filter(Boolean))].slice(0, 14)
}

async function send() {
  const body = {
    id, browser: browserId(), site: props.site, page: path.value, title: page.value.title,
    rating: rating.value, finished: lab.value ? finished.value : '', time: lab.value ? time.value : '',
    hardest: lab.value ? hardest.value : '', comment: comment.value.trim(), website: website.value,
  }
  if (!props.endpoint) { console.info('[feedback] would send', body); (window as any).__feedback = [...((window as any).__feedback ?? []), body]; return true }
  try {
    // text/plain and no-cors: a "simple" request, so the browser sends it without asking the script
    // first; the reply can't be read, but a network failure still throws
    await fetch(props.endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
    return true
  } catch { return false }
}

async function rate(r: Rating) {
  const changed = rating.value !== r
  rating.value = r
  if (stage.value === 'ask') stage.value = 'form'
  save()
  if (changed) {
    try { window.gtag?.('event', 'page_feedback', { rating: r, page_path: path.value }) } catch {}
    failed.value = !(await send())
  }
  if (stage.value === 'form') nextTick(() => box.value?.focus({ preventScroll: true }))
}
async function submit() {
  sending.value = true
  const ok = await send()
  sending.value = false
  failed.value = !ok
  if (ok) { stage.value = 'done'; save() }
}
function skip() { stage.value = 'done'; save() }
function edit() { stage.value = 'form'; nextTick(() => box.value?.focus({ preventScroll: true })) }

const prompt = computed(() => (rating.value === 'down' ? 'What was confusing or missing?' : 'Anything that helped, or that could be better?'))

if (inBrowser) {
  watch(path, load, { immediate: true })
  onContentUpdated(readParts)
}
</script>

<template>
  <section v-if="show" class="fb" aria-labelledby="fb-q">
    <form v-if="stage !== 'done'" @submit.prevent="submit">
      <div class="fb-row">
        <p id="fb-q" class="fb-q">Was this page clear?</p>
        <div class="fb-rate" role="group" aria-labelledby="fb-q">
          <button type="button" class="fb-btn" :aria-pressed="rating === 'up'" @click="rate('up')">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 9v8H4V9h3Zm0 0 3.2-5.6a1.6 1.6 0 0 1 3 .9L12.6 8H16a1.5 1.5 0 0 1 1.5 1.8l-1.2 5.8A1.8 1.8 0 0 1 14.5 17H7" /></svg>
            Yes
          </button>
          <button type="button" class="fb-btn" :aria-pressed="rating === 'down'" @click="rate('down')">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13 11V3h3v8h-3Zm0 0-3.2 5.6a1.6 1.6 0 0 1-3-.9L7.4 12H4a1.5 1.5 0 0 1-1.5-1.8l1.2-5.8A1.8 1.8 0 0 1 5.5 3H13" /></svg>
            No
          </button>
        </div>
      </div>

      <template v-if="stage === 'form'">
        <p class="fb-thanks">Thanks. Tell us a little more if you like; every field is optional.</p>
        <fieldset v-if="lab" class="fb-lab">
          <legend class="sr-only">About the lab session</legend>
          <div class="fb-field">
            <span class="fb-label" id="fb-fin">Did you finish the examples in the lab?</span>
            <div class="fb-seg" role="radiogroup" aria-labelledby="fb-fin">
              <label v-for="o in FINISHED" :key="o" :class="{ on: finished === o }">
                <input v-model="finished" type="radio" name="fb-finished" :value="o" />{{ o }}
              </label>
            </div>
          </div>
          <label class="fb-field">
            <span class="fb-label">Roughly how long did it take?</span>
            <select v-model="time"><option value="">Choose</option><option v-for="o in TIMES" :key="o">{{ o }}</option></select>
          </label>
          <label class="fb-field">
            <span class="fb-label">Which part was hardest?</span>
            <select v-model="hardest"><option value="">Choose</option><option v-for="o in parts" :key="o">{{ o }}</option><option>Other</option></select>
          </label>
        </fieldset>
        <label class="fb-field">
          <span class="fb-label">{{ prompt }}</span>
          <textarea ref="box" v-model="comment" rows="3" maxlength="2000" />
        </label>
        <input v-model="website" class="fb-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
        <div class="fb-actions">
          <button type="submit" class="fb-send" :disabled="sending">{{ sending ? 'Sending…' : 'Send' }}</button>
          <button type="button" class="fb-link" @click="skip">No thanks</button>
        </div>
        <p class="fb-note">Anonymous: no name or account is sent.</p>
      </template>
      <p v-if="failed" class="fb-error" role="alert">Couldn't send it. Check your connection and try again.</p>
    </form>

    <div v-else class="fb-row">
      <p class="fb-q fb-done">Thanks for the feedback.</p>
      <button type="button" class="fb-link" @click="edit">Change your answer</button>
    </div>
  </section>
</template>

<style scoped>
.fb { margin: 48px 0 24px; padding: 16px 20px; border: 1px solid var(--vp-c-divider); border-radius: 12px; background: var(--vp-c-bg-soft) }
.fb-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px }
.fb-q { margin: 0; padding: 0; border: 0; font-size: 15px; font-weight: 600; line-height: 24px; letter-spacing: 0 }
.fb-done { font-weight: 500 }
.fb-rate { display: flex; gap: 8px }
.fb-btn { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px; border: 1px solid var(--vp-c-divider); border-radius: 999px; background: var(--vp-c-bg); color: var(--vp-c-text-1); font-size: 14px; font-weight: 500; cursor: pointer; transition: border-color .15s, background .15s }
.fb-btn:hover { border-color: var(--vp-c-brand-1) }
.fb-btn[aria-pressed=true] { border-color: var(--vp-c-brand-1); background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1) }
.fb-btn svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round }
.fb-thanks { margin: 14px 0 0; font-size: 14px; color: var(--vp-c-text-2) }
.fb-lab { margin: 0; padding: 0; border: 0; min-width: 0 }
.fb-lab select { max-width: 360px }
.fb-field { display: flex; flex-direction: column; gap: 6px; margin: 14px 0 0 }
.fb-label { font-size: 13px; font-weight: 500; color: var(--vp-c-text-1) }
.fb select, .fb textarea { width: 100%; padding: 7px 10px; border: 1px solid var(--vp-c-divider); border-radius: 8px; background: var(--vp-c-bg); color: var(--vp-c-text-1); font: inherit; font-size: 14px }
.fb select { height: 36px; padding-block: 0 }
.fb textarea { resize: vertical; min-height: 72px; line-height: 1.5 }
.fb select:focus-visible, .fb textarea:focus-visible, .fb-btn:focus-visible, .fb-seg label:focus-within, .fb-send:focus-visible, .fb-link:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px }
.fb-seg { display: inline-flex; width: max-content; max-width: 100%; border: 1px solid var(--vp-c-divider); border-radius: 8px; overflow: hidden; background: var(--vp-c-bg) }
.fb-seg label { position: relative; padding: 6px 16px; font-size: 14px; cursor: pointer; border-left: 1px solid var(--vp-c-divider) }
.fb-seg label:first-child { border-left: 0 }
.fb-seg label.on { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); font-weight: 500 }
.fb-seg input { position: absolute; opacity: 0; pointer-events: none }
.fb-actions { display: flex; align-items: center; gap: 16px; margin: 14px 0 0 }
.fb-send { height: 36px; padding: 0 18px; border: 0; border-radius: 8px; background: var(--vp-c-brand-1); color: var(--vp-c-white); font-size: 14px; font-weight: 600; cursor: pointer }
.fb-send:hover { background: var(--vp-c-brand-2) }
.fb-send:disabled { opacity: .6; cursor: default }
.fb-link { padding: 0; border: 0; background: none; color: var(--vp-c-text-2); font-size: 14px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px }
.fb-link:hover { color: var(--vp-c-text-1) }
.fb-note { margin: 10px 0 0; font-size: 12px; color: var(--vp-c-text-3) }
.fb-error { margin: 10px 0 0; font-size: 13px; color: var(--vp-c-danger-1) }
.fb-hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0 }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap }
@media (max-width: 560px) { .fb { padding: 14px 16px } .fb-lab select { max-width: none } }
</style>
