<script setup lang="ts">
// "Updated 11 Dec 2026" at the top of every doc page, from the page's last git commit
// (lastUpdated: true in config.mts; the deploy checks out the full history for it). Day first,
// month as a word: "12/11/26" in the default footer reads as 12 November here. A page can hide it
// with `lastUpdated: false` in its front matter.
import { computed } from 'vue'
import { useData } from 'vitepress'

const { page, frontmatter } = useData()
const date = computed(() => {
  const t = page.value.lastUpdated
  if (!t || frontmatter.value.lastUpdated === false) return null
  const d = new Date(t)
  return {
    iso: d.toISOString(),
    text: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Hebron' }),
  }
})
</script>

<template>
  <p v-if="date" class="page-updated">Updated <time :datetime="date.iso">{{ date.text }}</time></p>
</template>

<style scoped>
.page-updated {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-2);
}
</style>
