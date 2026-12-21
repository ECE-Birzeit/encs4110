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
const src = `/simulator/welcome.html?theme=${theme()}`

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

<iframe ref="frame" :src="src" title="TM4C123 circuit simulator" class="sim-frame" @load="push" allow="fullscreen"></iframe>

<p class="sim-credit">Designed and developed by <a href="https://github.com/Khaledbaniodeh" target="_blank" rel="noopener">Khaled Bani Odeh</a>. Found a bug or have an idea? <a href="https://github.com/ECE-Birzeit/encs4110/issues" target="_blank" rel="noopener">Open an issue</a>.</p>

<style>
.sim-frame { display: block; width: 100%; height: calc(100vh - var(--vp-nav-height) - var(--vp-layout-top-height, 0px) - 36px); border: 0; }
.sim-credit { margin: 0; height: 36px; line-height: 36px; text-align: center; font-size: 13px; color: var(--vp-c-text-2); border-top: 1px solid var(--vp-c-divider); }
</style>
