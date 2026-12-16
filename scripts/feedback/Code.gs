// Page feedback for the lab sites, the receiving half. The Feedback widget on each page
// (.vitepress/theme/components/Feedback.vue) posts here, and each answer becomes a row in the
// sheet this script is bound to. A student who adds a comment after tapping a rating, or changes
// their answer later, updates their own row (same id) instead of adding one.
//
// Setup: see README.md next to this file. Deploy as a web app that runs as you and that anyone can
// reach; the sheet itself stays private to you.

const SHEET = 'Feedback'
const HEADERS = ['Time', 'Site', 'Page', 'Title', 'Rating', 'Finished', 'Time taken', 'Hardest part', 'Comment', 'Browser', 'Id']
const MAX_PER_HOUR = 30 // per browser, to stop a script flooding the sheet

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    if (d.website) return reply('ok') // the hidden field only bots fill in
    const row = clean(d)
    if (!row) return reply('bad request')
    if (tooMany(row.browser)) return reply('slow down')

    const lock = LockService.getScriptLock()
    lock.waitLock(10000)
    try {
      const sheet = getSheet()
      const values = [new Date(), row.site, row.page, row.title, row.rating, row.finished, row.time, row.hardest, row.comment, row.browser, row.id]
      const found = sheet.getRange('K:K').createTextFinder(row.id).matchEntireCell(true).findNext()
      // A row can only be updated by the browser that wrote it
      if (found && found.getRow() > 1 && sheet.getRange(found.getRow(), 10).getValue() === row.browser) {
        sheet.getRange(found.getRow(), 1, 1, values.length).setValues([values])
      } else {
        sheet.appendRow(values)
      }
    } finally {
      lock.releaseLock()
    }
    return reply('ok')
  } catch (err) {
    return reply('error')
  }
}

// Only the fields the widget sends, each a short string; anything else is refused
function clean(d) {
  const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '')
  const pick = (v, list) => (list.indexOf(v) >= 0 ? v : '')
  const row = {
    id: str(d.id, 40),
    browser: str(d.browser, 40),
    site: str(d.site, 40),
    page: str(d.page, 200),
    title: str(d.title, 200),
    rating: pick(d.rating, ['up', 'down']),
    finished: pick(d.finished, ['', 'Yes', 'Partly', 'No']),
    time: pick(d.time, ['', 'Under 1 hour', '1 to 2 hours', '2 to 3 hours', 'More than 3 hours']),
    hardest: str(d.hardest, 200),
    comment: str(d.comment, 2000),
  }
  if (!/^[\w-]{8,40}$/.test(row.id) || !/^[\w-]{8,40}$/.test(row.browser) || row.page.charAt(0) !== '/' || !row.rating) return null
  // A formula in a cell would run when the sheet opens: keep text as text
  for (const k in row) if (/^[=+\-@]/.test(row[k])) row[k] = "'" + row[k]
  return row
}

function tooMany(browser) {
  const cache = CacheService.getScriptCache()
  const key = 'n:' + browser
  const n = Number(cache.get(key) || 0) + 1
  cache.put(key, String(n), 3600)
  return n > MAX_PER_HOUR
}

function getSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = book.getSheetByName(SHEET)
  if (!sheet) {
    sheet = book.insertSheet(SHEET)
    sheet.appendRow(HEADERS)
    sheet.setFrozenRows(1)
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold')
  }
  return sheet
}

function reply(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT)
}

// Run once from the editor (Run > setup) to make the sheet and grant the script its permissions
function setup() {
  getSheet()
}
