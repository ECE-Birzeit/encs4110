// .vitepress/theme/index.ts
import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import 'virtual:group-icons.css'
import './custom.css'

import RegisterSW from './components/RegisterSW.vue'
import JumpToProcedure from './components/JumpToProcedure.vue'
import ContinueReading from './components/ContinueReading.vue'
import Screenshot from './components/Screenshot.vue'
import PinoutPanel from './components/PinoutPanel.vue'
import Checklist from './components/Checklist.vue'
import PrelabQuiz from './components/PrelabQuiz.vue'
import RegisterCard from './components/RegisterCard.vue'
import SiteFooter from './components/SiteFooter.vue'
import PageIndex from './components/PageIndex.vue'
import HomeSections from './components/HomeSections.vue'
import { useCodeTabSync } from './codeTabs'
import { useAnalytics } from './analytics'

export default {
  extends: DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'home-hero-actions-after': () => h(ContinueReading, { lab: 'encs4110', mode: 'card' }),
      'home-features-after': () => h(HomeSections),
      'doc-before': () => h(JumpToProcedure),
      'layout-bottom': () => [h(RegisterSW), h(ContinueReading, { lab: 'encs4110', mode: 'track' }), h(PinoutPanel, { boards: [{ key: 'launchpad', label: 'LaunchPad' }], width: 2200 }), h(RegisterCard), h(SiteFooter)],
    })
  },
  setup() {
    useCodeTabSync()
    useAnalytics()
  },
  enhanceApp({ app }) {
    app.component('Screenshot', Screenshot)
    app.component('Checklist', Checklist)
    app.component('PrelabQuiz', PrelabQuiz)
    app.component('PageIndex', PageIndex)
  },
}
