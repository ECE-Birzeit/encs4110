---
# Home page: the hero here; below it HomeSections.vue (what is on the site, counted from the
# pages) and SiteFooter.vue, both placed by theme/index.ts. The board picture is drawn by
# scripts/draw-hero-board.mjs. The lab manual link is in the footer and on /experiments/.
layout: home

hero:
  name: "ENCS4110"
  text: "Computer Design Laboratory"
  tagline: "ARM Cortex-M4 assembly and the TM4C123 LaunchPad, from registers to interrupt-driven programs."
  image:
    src: /images/launchpad-hero.svg
    alt: The EK-TM4C123GXL LaunchPad

  actions:
    - theme: brand
      text: "Start the experiments"
      link: /experiments/
    - theme: alt
      text: "Setup guide"
      link: /setup/
---
