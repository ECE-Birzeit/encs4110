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
// Answers are checked in the browser; nothing is stored or sent except one anonymous GA4
// event per attempt (score and the numbers of the questions missed), like analytics.ts.
import { ref, computed, onMounted } from "vue";

const props = defineProps<{ id: string; title?: string }>();

interface Question {
  prompt: string;
  options: { html: string; correct: boolean }[];
  explain: string;
}

const source = ref<HTMLElement>();
const questions = ref<Question[]>([]);
const picked = ref<(number | null)[]>([]);
const checked = ref(false);
const error = ref("");
let attempts = 0;

const answered = computed(() => picked.value.filter((p) => p !== null).length);
const score = computed(
  () => questions.value.filter((q, i) => picked.value[i] !== null && q.options[picked.value[i]!].correct).length,
);
const isRight = (i: number) => picked.value[i] !== null && questions.value[i].options[picked.value[i]!].correct;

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

function check() {
  checked.value = true;
  attempts++;
  const missed = questions.value.map((_, i) => i + 1).filter((n) => !isRight(n - 1));
  try {
    window.gtag?.("event", "quiz_attempt", {
      page_path: location.pathname,
      quiz: props.id,
      score: score.value,
      total: questions.value.length,
      missed: missed.join(","),
      all_correct: missed.length === 0,
      attempt: attempts,
    });
  } catch {}
}

function retry() {
  checked.value = false;
  picked.value = questions.value.map(() => null);
}

onMounted(() => {
  questions.value = parse(source.value!);
  const bad = questions.value.findIndex((q) => q.options.filter((o) => o.correct).length !== 1);
  if (bad !== -1) error.value = `Question ${bad + 1} needs exactly one [x] choice.`;
  picked.value = questions.value.map(() => null);
});
</script>

<template>
  <div class="quiz" :class="{ checked, perfect: checked && score === questions.length }">
    <div class="quiz-head">
      <span class="quiz-title">{{ title || "Pre-lab quiz" }}</span>
      <span class="quiz-count" v-if="!checked">{{ answered }} / {{ questions.length }} answered</span>
      <span class="quiz-count" v-else>Score: {{ score }} / {{ questions.length }}</span>
    </div>
    <div ref="source" class="quiz-source" hidden><slot /></div>
    <p v-if="error" class="quiz-error">{{ error }}</p>
    <ol class="quiz-list">
      <li v-for="(q, i) in questions" :key="i" class="quiz-q" :class="checked && (isRight(i) ? 'right' : 'wrong')">
        <div class="quiz-prompt">
          <span class="quiz-num">{{ i + 1 }}.</span>
          <span v-html="q.prompt" />
          <svg v-if="checked && isRight(i)" class="quiz-mark" viewBox="0 0 24 24" aria-label="Correct" role="img">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else-if="checked" class="quiz-mark" viewBox="0 0 24 24" aria-label="Wrong" role="img">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
          </svg>
        </div>
        <div class="quiz-options" role="radiogroup">
          <label
            v-for="(o, j) in q.options"
            :key="j"
            class="quiz-option"
            :class="{
              chosen: picked[i] === j,
              correct: checked && o.correct,
              missed: checked && picked[i] === j && !o.correct,
            }"
          >
            <input type="radio" :name="`quiz-${id}-${i}`" :value="j" v-model="picked[i]" :disabled="checked" />
            <span v-html="o.html" />
          </label>
        </div>
        <div v-if="checked && q.explain" class="quiz-explain" v-html="q.explain" />
      </li>
    </ol>
    <div class="quiz-foot">
      <button v-if="!checked" type="button" class="quiz-btn primary" :disabled="answered < questions.length" @click="check">
        Check answers
      </button>
      <template v-else>
        <span class="quiz-result">
          {{ score === questions.length ? "All correct. You're ready for the lab." : "Read the explanations, then try again." }}
        </span>
        <button type="button" class="quiz-btn" @click="retry">Try again</button>
      </template>
      <span v-if="!checked && answered < questions.length" class="quiz-hint">Answer every question to check.</span>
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
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--vp-c-divider);
}
.quiz-title {
  font-weight: 600;
}
.quiz-count {
  margin-left: auto;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.quiz-error {
  margin: 8px 16px;
  color: var(--vp-c-danger-1);
}
.vp-doc ol.quiz-list {
  list-style: none;
  margin: 0;
  padding: 0 16px;
}
.vp-doc .quiz-list li.quiz-q {
  margin: 0;
  padding: 14px 0;
}
.vp-doc .quiz-list li + li {
  border-top: 1px solid var(--vp-c-divider);
}
.quiz-prompt {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-weight: 500;
}
.quiz-prompt p {
  margin: 0;
}
.quiz-num {
  flex: none;
  color: var(--vp-c-text-2);
  font-variant-numeric: tabular-nums;
}
.quiz-mark {
  flex: none;
  width: 18px;
  height: 18px;
  margin-left: auto;
  align-self: center;
}
.quiz-q.right .quiz-mark {
  color: var(--vp-c-green-1);
}
.quiz-q.wrong .quiz-mark {
  color: var(--vp-c-danger-1);
}
.quiz-options {
  display: grid;
  gap: 6px;
  margin: 10px 0 0 22px;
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
.quiz-option p {
  margin: 0;
}
.quiz-option:hover {
  border-color: var(--vp-c-brand-1);
}
.quiz-option.chosen {
  border-color: var(--vp-c-brand-1);
}
.checked .quiz-option {
  cursor: default;
}
.checked .quiz-option:not(.correct):not(.missed) {
  color: var(--vp-c-text-2);
  border-color: var(--vp-c-divider);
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
  margin: 10px 0 0 22px;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.6;
}
.vp-doc .quiz-explain p {
  margin: 0;
}
.vp-doc .quiz-explain p + p {
  margin-top: 6px;
}
.quiz-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--vp-c-divider);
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
.quiz-hint,
.quiz-result {
  color: var(--vp-c-text-2);
  font-size: 14px;
}
.quiz-result {
  margin-right: auto;
}
</style>
