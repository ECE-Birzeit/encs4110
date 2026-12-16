# Page feedback

Students rate a page with a thumbs up or down at its end, and can add a comment. On Exp5 to Exp10
they also say whether they finished in the lab, how long it took, and which part was hardest.
Answers go to a Google Sheet that only you can open. Nothing identifies a student: each browser
gets a random id, used only to stop one browser flooding the sheet and to let a student change
their own answer.

The widget is `.vitepress/theme/components/Feedback.vue`. It stays hidden on the live site until
`FEEDBACK_URL` in `.vitepress/theme/index.ts` is set. In `npm run dev` it always shows, and with
no URL it logs what it would send to the browser console instead.

## Setup (about 5 minutes)

1. Make a new Google Sheet, for example "ENCS4110 feedback".
2. In the sheet: **Extensions > Apps Script**. Delete what is in `Code.gs` and paste in the
   contents of `scripts/feedback/Code.gs`. Save.
3. In the editor's function menu pick **setup** and press **Run**. Google asks you to authorize
   the script: allow it. A "Feedback" tab with headers appears in the sheet.
4. **Deploy > New deployment**. Type: **Web app**. Execute as: **Me**. Who has access:
   **Anyone**. Deploy, and copy the web app URL (it ends in `/exec`).
5. Put the URL in `.vitepress/theme/index.ts`:

   ```ts
   const FEEDBACK_URL = 'https://script.google.com/macros/s/.../exec'
   ```

   Commit and push; the widget appears on the next deploy.

"Anyone" lets the pages post to the script. It does not share the sheet: only your account can
open it.

## Changing the script later

Edit it in the Apps Script editor, then **Deploy > Manage deployments**, edit the deployment and
pick **New version**. That keeps the same URL. A **New deployment** would give a new URL.

## Reading the answers

One row per answer: time, site, page, title, rating, the three lab questions, comment, browser id
and answer id. A filter on Page, or a pivot table of Rating by Page, shows which pages need work.
A page can turn the widget off with `feedback: false` in its front matter.
