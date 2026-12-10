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

<iframe ref="frame" :src="src" title="TM4C123 circuit simulator" class="sim-frame" @load="push" allow="fullscreen"></iframe>

<style>
.sim-frame { display: block; width: 100%; height: calc(100vh - var(--vp-nav-height)); border: 0; }
</style>
