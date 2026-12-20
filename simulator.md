---
layout: page
title: "Circuit Simulator"
description: "A browser simulator for the TM4C123 LaunchPad: wire LEDs, buttons, resistors and a potentiometer on a breadboard, then run C or ARM code against them."
sidebar: false
aside: false
footer: false
---

<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useData } from 'vitepress'

const { isDark } = useData()
const frame = ref(null)
const theme = () => (isDark.value ? 'dark' : 'light')
const src = `/simulator/index.html?theme=${theme()}`

function push() {
  frame.value?.contentWindow?.postMessage({ tm4cTheme: theme() }, location.origin)
}
let stop
onMounted(() => {
  stop = new MutationObserver(push)
  stop.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})
onBeforeUnmount(() => stop?.disconnect())
</script>

<p class="sim-switch">Also try the <a href="/tm4c123-simulator">TM4C123 Simulator for Labs 5–10 →</a></p>

<iframe ref="frame" :src="src" title="TM4C123 circuit simulator" class="sim-frame" @load="push" allow="fullscreen"></iframe>

<p class="sim-credit">Simulator built by <a href="https://github.com/Raneemqadi" target="_blank" rel="noopener">Raneem Alqadi</a>. Found a bug or have an idea? <a href="https://github.com/ECE-Birzeit/encs4110/issues" target="_blank" rel="noopener">Open an issue</a>.</p>

<style>
.sim-frame { display: block; width: 100%; height: calc(100vh - var(--vp-nav-height) - var(--vp-layout-top-height, 0px) - 72px); border: 0; }
.sim-credit { margin: 0; height: 36px; line-height: 36px; text-align: center; font-size: 13px; color: var(--vp-c-text-2); border-top: 1px solid var(--vp-c-divider); }
.sim-switch { margin: 0; height: 36px; box-sizing: border-box; line-height: 35px; text-align: center; font-size: 13px; color: var(--vp-c-text-2); border-bottom: 1px solid var(--vp-c-divider); }
.sim-switch a { color: var(--vp-c-brand-1); font-weight: 500; }
</style>
