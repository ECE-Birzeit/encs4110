<script setup lang="ts">
// A short multiple-choice self check students take before the lab. The questions are written in
// the page markdown as a numbered list; each question has a bullet list of choices (the right one
// starts with [x], the others with [ ]) and an optional blockquote that explains the answer:
//
//   <PrelabQuiz id="exp5">
//
//   1. Which register turns on a port's clock?
//      - [ ] `GPIODIR`
//      - [x] `RCGCGPIO`
//      > Each port has one bit in RCGCGPIO ...
//
//   </PrelabQuiz>
//
// One question at a time, to keep the page short: picking a choice shows right or wrong and the
// explanation at once; Previous / Next and the dots move between questions, and after the last
// one a result screen gives the score with the missed questions to revisit.
// Answers are checked in the browser; nothing is stored or sent except one anonymous GA4
// event per attempt (score and the numbers of the questions missed), like analytics.ts.
import { ref, computed, onMounted, nextTick } from "vue";

const props = defineProps<{ id: string; title?: string }>();

interface Question {
  prompt: string;
  options: { html: string; correct: boolean }[];
  explain: string;
}

const source = ref<HTMLElement>();
const root = ref<HTMLElement>();
const questions = ref<Question[]>([]);
const picked = ref<(number | null)[]>([]);
const at = ref(0); // the question shown; questions.length is the result screen
const error = ref("");
let attempts = 0;
let sent = false;

const total = computed(() => questions.value.length);
const answered = computed(() => picked.value.filter((p) => p !== null).length);
const isRight = (i: number) => picked.value[i] !== null && questions.value[i].options[picked.value[i]!].correct;
const score = computed(() => questions.value.filter((_, i) => isRight(i)).length);
const done = computed(() => total.value > 0 && answered.value === total.value);
const onResult = computed(() => at.value === total.value);
const q = computed(() => questions.value[at.value]);
const missed = computed(() => questions.value.map((_, i) => i).filter((i) => !isRight(i)));

// Links (the datasheet references on register names) would fire when a choice is clicked
function unlink(el: Element) {
  el.querySelectorAll("a").forEach((a) => a.replaceWith(...Array.from(a.childNodes)));
}

function parse(root: HTMLElement): Question[] {
  const list = root.querySelector(":scope > ol");
  if (!list) return [];
  return Array.from(list.children).map((li) => {
    const item = li.cloneNode(true) as HTMLElement;
    const ul = item.querySelector(":scope > ul");
    const quote = item.querySelector(":scope > blockquote");
    const options = Array.from(ul?.children || []).map((o) => {
      unlink(o);
      const m = o.innerHTML.match(/^\s*(<p>)?\s*\[([ xX])\]\s*/);
      return { html: m ? (m[1] || "") + o.innerHTML.slice(m[0].length) : o.innerHTML, correct: !!m && m[2] !== " " };
    });
    ul?.remove();
    quote?.remove();
    return { prompt: item.innerHTML.trim(), options, explain: quote?.innerHTML.trim() || "" };
  });
}

function choose(j: number) {
  if (picked.value[at.value] !== null) return;
  picked.value[at.value] = j;
  if (done.value && !sent) report();
}

function report() {
  sent = true;
  attempts++;
  try {
    window.gtag?.("event", "quiz_attempt", {
      page_path: location.pathname,
      quiz: props.id,
      score: score.value,
      total: total.value,
      missed: missed.value.map((i) => i + 1).join(","),
      all_correct: missed.value.length === 0,
      attempt: attempts,
    });
  } catch {}
}

// Moving keeps the quiz's top in view, so a long question doesn't leave the reader mid-page
function go(i: number) {
  at.value = Math.max(0, Math.min(i, total.value));
  nextTick(() => {
    const top = root.value?.getBoundingClientRect().top ?? 0;
    if (top < 64) root.value?.scrollIntoView({ block: "start", behavior: "smooth" });
  });
}
// From the last question, Next goes to the result, or to the first question left unanswered
const last = computed(() => at.value === total.value - 1);
function next() {
  if (!last.value) go(at.value + 1);
  else go(done.value ? total.value : picked.value.findIndex((p) => p === null));
}

function retry() {
  picked.value = questions.value.map(() => null);
  sent = false;
  go(0);
}

function dotClass(i: number) {
  if (picked.value[i] === null) return i === at.value ? "current" : "";
  return [isRight(i) ? "right" : "wrong", i === at.value ? "current" : ""].join(" ");
}

onMounted(() => {
  questions.value = parse(source.value!);
  const bad = questions.value.findIndex((q) => q.options.filter((o) => o.correct).length !== 1);
  if (bad !== -1) error.value = `Question ${bad + 1} needs exactly one [x] choice.`;
  picked.value = questions.value.map(() => null);
});
</script>

<template>
  <div ref="root" class="quiz" :class="{ perfect: onResult && score === total }">
    <div class="quiz-head">
      <span class="quiz-title">{{ title || "Pre-lab quiz" }}</span>
      <div class="quiz-dots" role="group" aria-label="Questions">
        <button
          v-for="(_, i) in questions"
          :key="i"
          type="button"
          class="quiz-dot"
          :class="dotClass(i)"
          :aria-label="`Question ${i + 1}${picked[i] === null ? '' : isRight(i) ? ', correct' : ', wrong'}`"
          :aria-current="i === at ? 'step' : undefined"
          @click="go(i)"
        />
      </div>
      <span class="quiz-count">{{ onResult ? `Score ${score} / ${total}` : `${at + 1} / ${total}` }}</span>
    </div>
    <div ref="source" class="quiz-source" hidden><slot /></div>
    <p v-if="error" class="quiz-error">{{ error }}</p>

    <div v-if="q && !onResult" class="quiz-q" :class="picked[at] !== null && (isRight(at) ? 'right' : 'wrong')">
      <div class="quiz-prompt" v-html="q.prompt" />
      <div class="quiz-options" role="radiogroup" :aria-label="`Question ${at + 1}`">
        <label
          v-for="(o, j) in q.options"
          :key="`${at}-${j}`"
          class="quiz-option"
          :class="{
            chosen: picked[at] === j,
            correct: picked[at] !== null && o.correct,
            missed: picked[at] === j && !o.correct,
            locked: picked[at] !== null,
          }"
        >
          <input type="radio" :name="`quiz-${id}-${at}`" :checked="picked[at] === j" :disabled="picked[at] !== null" @change="choose(j)" />
          <span v-html="o.html" />
        </label>
      </div>
      <div v-if="picked[at] !== null" class="quiz-explain" role="status">
        <b>{{ isRight(at) ? "Correct." : "Not quite." }}</b>
        <span v-if="q.explain" v-html="q.explain" />
      </div>
    </div>

    <div v-else-if="onResult" class="quiz-result-box">
      <p class="quiz-big">{{ score === total ? "All correct. You're ready for the lab." : `${score} of ${total} right.` }}</p>
      <p v-if="missed.length" class="quiz-missed">
        Go back over
        <template v-for="(i, k) in missed" :key="i">
          <button type="button" class="quiz-link" @click="go(i)">question {{ i + 1 }}</button><template v-if="k < missed.length - 2">, </template><template v-else-if="k === missed.length - 2"> and </template>
        </template>, then try again.
      </p>
    </div>

    <div class="quiz-foot">
      <button type="button" class="quiz-btn" :disabled="at === 0" @click="go(at - 1)">Previous</button>
      <span class="quiz-hint" v-if="!onResult && picked[at] === null">Pick an answer</span>
      <span class="quiz-spacer" />
      <button v-if="onResult" type="button" class="quiz-btn" @click="retry">Try again</button>
      <button v-else type="button" class="quiz-btn primary" :disabled="picked[at] === null" @click="next">
        {{ !last ? "Next" : done ? "See result" : "Next unanswered" }}
      </button>
    </div>
  </div>
</template>

<style>
.quiz {
  margin: 24px 0;
  border: 1px solid var(--vp-c-divider);
  border-left: 4px solid var(--vp-c-brand-1);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
}
.quiz.perfect {
  border-left-color: var(--vp-c-green-1);
}
.quiz-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--vp-c-divider);
}
.quiz-title {
  font-weight: 600;
}
/* One dot per question: hollow until answered, then green or red; the current one is ringed */
.quiz-dots {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
}
.quiz-dot {
  width: 12px;
  height: 12px;
  padding: 0;
  border: 1.5px solid var(--vp-c-text-3);
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}
.quiz-dot.right {
  border-color: var(--vp-c-green-1);
  background: var(--vp-c-green-1);
}
.quiz-dot.wrong {
  border-color: var(--vp-c-danger-1);
  background: var(--vp-c-danger-1);
}
.quiz-dot.current {
  box-shadow: 0 0 0 2px var(--vp-c-bg-soft), 0 0 0 3.5px var(--vp-c-brand-1);
}
.quiz-count {
  min-width: 64px;
  text-align: right;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.quiz-error {
  margin: 8px 16px;
  color: var(--vp-c-danger-1);
}
.quiz-q,
.quiz-result-box {
  padding: 14px 16px;
}
.quiz-prompt {
  font-weight: 500;
}
.vp-doc .quiz-prompt p {
  margin: 0;
}
.quiz-options {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}
.quiz-option {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 6px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  cursor: pointer;
  line-height: 1.5;
}
.vp-doc .quiz-option p {
  margin: 0;
}
.quiz-option:hover:not(.locked),
.quiz-option.chosen {
  border-color: var(--vp-c-brand-1);
}
.quiz-option.locked {
  cursor: default;
}
.quiz-option.locked:not(.correct):not(.missed) {
  color: var(--vp-c-text-2);
}
.quiz-option.correct {
  border-color: var(--vp-c-green-1);
  background: var(--vp-c-green-soft);
}
.quiz-option.missed {
  border-color: var(--vp-c-danger-1);
  background: var(--vp-c-danger-soft);
}
.quiz-option input {
  flex: none;
  width: 15px;
  height: 15px;
  accent-color: var(--vp-c-brand-1);
  transform: translateY(2px);
  cursor: inherit;
}
.quiz-explain {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.6;
}
.quiz-explain b {
  margin-right: 6px;
}
.quiz-q.right .quiz-explain b {
  color: var(--vp-c-green-1);
}
.quiz-q.wrong .quiz-explain b {
  color: var(--vp-c-danger-1);
}
.vp-doc .quiz-explain p {
  display: inline;
  margin: 0;
}
.quiz-big {
  margin: 0 !important;
  font-size: 17px;
  font-weight: 600;
}
.quiz-missed {
  margin: 6px 0 0 !important;
  color: var(--vp-c-text-2);
}
.quiz-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--vp-c-brand-1);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.quiz-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--vp-c-divider);
}
.quiz-spacer {
  flex: 1;
}
.quiz-btn {
  padding: 4px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
}
.quiz-btn:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}
.quiz-btn.primary {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: var(--vp-c-white);
}
.quiz-btn.primary:hover:not(:disabled) {
  background: var(--vp-c-brand-2);
}
.quiz-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.quiz-hint {
  color: var(--vp-c-text-2);
  font-size: 14px;
}
@media (max-width: 480px) {
  .quiz-dots { order: 3; width: 100%; margin-left: 0 }
  .quiz-count { margin-left: auto }
}
</style>
