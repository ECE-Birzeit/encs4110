// .vitepress/theme/index.ts
import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import 'virtual:group-icons.css'
import './custom.css'

import RegisterSW from './components/RegisterSW.vue'
import JumpToProcedure from './components/JumpToProcedure.vue'
import PageUpdated from './components/PageUpdated.vue'
import ContinueReading from './components/ContinueReading.vue'
import ExperimentIndex from './components/ExperimentIndex.vue'
import Screenshot from './components/Screenshot.vue'
import PinoutPanel from './components/PinoutPanel.vue'
import Checklist from './components/Checklist.vue'
import PrelabQuiz from './components/PrelabQuiz.vue'
import RegisterCard from './components/RegisterCard.vue'
import SiteFooter from './components/SiteFooter.vue'
import PageIndex from './components/PageIndex.vue'
import HomeSections from './components/HomeSections.vue'
import HomeNews from './components/HomeNews.vue'
import AnnouncementBar from './components/AnnouncementBar.vue'
import NewsList from './components/NewsList.vue'
import Feedback from './components/Feedback.vue'
import { useCodeTabSync } from './codeTabs'
import { useAnalytics } from './analytics'
import { data as pages } from './pages.data'

// Page feedback goes to a Google Apps Script web app (scripts/feedback/README.md). Empty: the
// widget is hidden on the live site.
const FEEDBACK_URL = 'https://script.google.com/macros/s/AKfycbxptwrcZ6OR1iJQV6WzGExUSvtdtPvP5-9GvVFuO7q0KmQzinaLeR6-JXx_1wvksS3tCw/exec'
// The lab-session experiments, which also ask about finishing, time and the hardest part
const LAB_PAGES = /^\/experiments\/exp([5-9]|10)-/

// The home page's section strip, counted from the pages, and the footer (home page only)
const count = (s: string) => pages.filter((p) => p.section === s).length
const sections = [
  { title: 'Experiments', meta: `${count('experiments')} experiments · ${count('extras')} extras`, text: 'Cortex-M4 assembly, GPIO, interrupts, timers, the LCD, ADC and UART.', href: '/experiments/' },
  { title: 'Training', meta: `${count('training')} assignments`, text: 'Exam-level projects, from a binary counter to Battleship over UART.', href: '/experiments/#training-assignments' },
  { title: 'Lab Notes', meta: `${count('notes')} notes`, text: 'Debouncing, state machines, C, bit operations and debugging in Keil.', href: '/experiments/#lab-notes' },
  { title: 'Setup', meta: 'Keil and the LaunchPad', text: 'Install Keil, create a project and check that the board runs.', href: '/setup/' },
]
const footer = {
  code: 'ENCS4110',
  name: 'Computer Design Laboratory',
  repo: 'ECE-Birzeit/encs4110',
  analytics: 'pages, searches, code copies',
  columns: [
    { title: 'Course', links: [
      { text: 'Experiments', href: '/experiments/' },
      { text: 'Setup guide', href: '/setup/' },
      { text: 'Board pinout', href: '/setup/pinout' },
    ] },
    { title: 'Downloads', links: [
      { text: 'Lab manual (PDF)', href: '/manual/encs4110_manual.pdf', ext: true },
      { text: 'TM4C123 datasheet (PDF)', href: '/datasheets/tm4c123gh6pm.pdf', ext: true },
    ] },
    { title: 'Project', links: [
      { text: 'All ECE labs', href: 'https://birzeit.me/', ext: true },
      { text: 'Source on GitHub', href: 'https://github.com/ECE-Birzeit/encs4110', ext: true },
      { text: 'Report a problem', href: 'https://github.com/ECE-Birzeit/encs4110/issues', ext: true },
    ] },
  ],
}

export default {
  extends: DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'home-hero-actions-after': () => h(ContinueReading, { lab: 'encs4110', mode: 'card' }),
      'home-features-after': () => [h(HomeNews), h(HomeSections, { items: sections })],
      'layout-top': () => h(AnnouncementBar),
      'doc-before': () => [h(PageUpdated), h(JumpToProcedure)],
      'doc-footer-before': () => h(Feedback, { endpoint: FEEDBACK_URL, site: 'encs4110', labPages: LAB_PAGES }),
      'layout-bottom': () => [h(RegisterSW), h(ContinueReading, { lab: 'encs4110', mode: 'track' }), h(PinoutPanel, { boards: [{ key: 'launchpad', label: 'LaunchPad' }], width: 2200 }), h(RegisterCard), h(SiteFooter, footer)],
    })
  },
  setup() {
    useCodeTabSync()
    useAnalytics()
  },
  enhanceApp({ app }) {
    app.component('ExperimentIndex', ExperimentIndex)
    app.component('Screenshot', Screenshot)
    app.component('Checklist', Checklist)
    app.component('PrelabQuiz', PrelabQuiz)
    app.component('PageIndex', PageIndex)
    app.component('NewsList', NewsList)
  },
}
