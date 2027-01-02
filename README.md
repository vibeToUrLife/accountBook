# Account Book

A personal finance tracker built with plain **HTML/CSS/JavaScript** and **Firebase**. Track expenses and income by category, set budgets, view statistics, and sync everything to the cloud. Installable as a PWA on phone and desktop.

🔗 **Live app: https://accbook.vercel.app/**

## Features

### Money tracking
- Add **expense** or **revenue** records: type the amount, tap a category, save. The form fits on a phone's screen without scrolling; tags and photos are folded away. A day picked for one record stays for ten minutes, to add several
- The pages used most are in a **bar at the bottom** on phones, the others in the menu; on a computer the menu stays beside the page
- **Records** are listed by day, one line each, with what each day came to. Tap one to change or delete it, or to see its photos. The search finds notes, categories, tags and amounts (`70.14`, `RM70.14` or `70`); `#work` finds only the tag
- Categories with a budget per category, on a **Monthly**, **Yearly**, or **Lifetime** period
- Category balance auto-updates within the budget period: `balance = budget + revenue - expense`
- The Budget page starts with what is left of all monthly budgets together and how much that is a day, then what is left of each one
- Tap a budget to see its records for the period (search, filter by date); tap a record to **edit** or **delete** it right there (delete asks first and offers Undo). The list and the budget's totals update straight away, and the list never scrolls sideways
- **Wallets** — cash, bank accounts, credit cards and e-wallets, each with what is left in it (on a card, what is owed), on a page of their own and on the Dashboard. You type what is in one now; from that day on its records change it, and if it ever differs from what is really there, you type the right amount. Add Record picks the wallet used last for the category; a recurring rule and a subscription have theirs on the card. Taking out cash, topping up an e-wallet or paying a card is a **transfer**: neither spending nor income. Without wallets none of this shows
- Amounts are typed like in a bank app (`1550` is 15.50) or with a decimal point (`15.5` is 15.50); pasted amounts work too
- Every save shows at once, also offline, and what you delete, pay or cancel can be undone for a few seconds
- A record you haven't finished stays in the form, with its photos, also when the phone closes the app in the background: it is kept on the device until it is recorded or you sign out (`js/features/draft.js`)
- **Tags** on records, plus auto-category suggestions and duplicate-record warnings
- **Quick templates** — save common records as one-tap chips
- **Recurring transactions** — auto-add monthly bills/income; months missed while the app was closed are added when it next opens, and a rule on the 31st uses the last day of shorter months
- **Subscriptions** tracking with renewal dates and billing cycles; a payment is recorded on its renewal date, also when you tap it days later
- **Debts & lending** — track who owes you and what you owe, paid back at once or bit by bit
- **Savings goals** with targets and deadlines; add deposits and withdrawals to each goal, see its history, and the amount needed per month to hit the deadline

### Insights & reporting
- **Statistics** for any week, month or year: the totals beside the period before, the latest six periods side by side, and where the money went; tap a category to see it in the periods before and its records. For a month also a calendar of what each day cost (its shades are measured against a usual day, so the day the rent is paid doesn't make all others pale), and for the current one where it is heading (daily average, projected total, days left)
- **Dashboard** — this month at a glance: spent, income and what is left of the budgets; the budgets that are nearly used up, over or heading there; **upcoming** items for the next 14 days (subscription renewals, debt due dates, recurring bills and income, with overdue flags); the latest records
- Search and **filters** (date range, type, category, wallet, amount range, tag; in a shared book also who added it)

### Convenience
- **Shared book** — keep one book together with your family, your partner or your housemates. An invitation (Settings → Shared Book) is a link, and a code for the app on the home screen; it works once, for three days. Whoever joins, with an account of their own, sees everything in the book and can add, change and delete it, and each record shows who added it. Everybody keeps a book of their own, too, and changes between them in the menu. The owner can remove somebody (which needs a connection, so that it counts at once) and a member can leave at any time; what was recorded stays (`js/features/sharing.js`)
- **Bank statements** — import the statement of a bank, a card or an e-wallet as PDF (also with a password), CSV or Excel, from Settings or from a wallet. It is read on the device and sent nowhere. You see everything in it first: what is recorded already is left out, the others have the category that such records or shops usually have, money that only moved to another wallet becomes a transfer, and the balances in the statement check the amounts and the wallet. Lines without a date below the last one, which may be sums or purchases, are named. A record that you typed yourself is found by its amount, its day and its words, and gets the wallet that the statement is from. Importing the same file twice adds nothing twice, and a purchase like one in another statement is still a new one. PDFs are read by [pdf.js](https://github.com/mozilla/pdf.js), which is loaded from `vendor/` at the first one
- **Receipt scanning** — capture/upload a receipt and auto-extract the total and the shop's name (`js/receipt-text.js`). The text is read on the device by [Tesseract.js](https://github.com/naptha/tesseract.js), loaded from cdn.jsdelivr.net at the first scan, which therefore needs a connection
- **Receipt photos** — attach photos to a record (a JPEG of at most 1000 px each) and open them from the records list
- **Smart assistant** — add records by voice or text in English, Chinese or a mix ("昨天午餐12块5，grab 8"), several in one message, and ask about them ("how much on petrol last month", "除了房租这个月花了多少"). It knows your wallets: "kopi 3.50 TNG", "withdraw 200, reload tng 50", "TNG 还剩多少", "how much do I owe". The words are read on the device (`js/assistant-parser.js`, `js/assistant-words.js`, `js/assistant-wallets.js`); only speech goes to the browser's own recognition service
- **Budget alerts** — a notification when a monthly, yearly or lifetime budget reaches 80%, and another when it is over
- **Due reminders** — a notification in the morning about the subscriptions and debts that are due, in all of one's books: one or three days before, and again on the day. The server sends them, so the app needn't be open. On an iPhone they need the app on the home screen and iOS 16.4 or newer. The app only offers them once the server is set up: see [Reminders](#reminders)
- **Help & Guide** view explaining every feature in plain words, a "?" beside the title of each screen that opens its part of it, and a first-run tip for new users
- **English / 简体中文** interface: switch with the EN / 中文 button in the header; the choice is remembered, and a Chinese browser gets Chinese by default
- Light / **dark mode**, in black and gold
- Custom currency symbol
- **Export** to CSV, JSON, and monthly PDF reports; **import** from JSON backup (restores records with their original ids, so links to categories survive and importing the same file twice doesn't duplicate anything, and money put into a savings goal since the backup stays; the file says whose book it is from, so restored in somebody else's the records still show who added them; receipt photos are not part of the backup). In the iPhone home-screen app the files go to the share sheet ("Save to Files"), because a download there opens over the app without a way back; the monthly report too, as a PDF the app makes itself (`js/report-pdf.js`), because `window.print()` does nothing there
- Installable **PWA** that works offline: the service worker caches the app shell and Firestore keeps a local copy of your data, so records load without a connection and changes made offline sync when you are back online (an "Offline" badge shows in the header). On a phone that has no copy yet, every list says "Loading…" until the server has answered: never that it is empty, and until then there is no backup to export either. If the device's storage fails under the app, it says so and offers to reload
- Cloud sync via Firebase (Email/Password or Google sign-in + Firestore). "Forgot password?" mails a link to choose a new one (Firebase's own mail and page). Signing out loads the page anew, so nothing of one account is left for the next. The sign-in session is kept in localStorage rather than IndexedDB: on iPhone, IndexedDB can be closed under Firebase's first read when the page is hidden while it loads, and sign-in then never answers ([firebase-js-sdk #10311](https://github.com/firebase/firebase-js-sdk/issues/10311)). In the iPhone home-screen app, Google's sign-in page opens in the app itself and the app signs in with the token it gets back; see [Google sign-in in the iPhone home-screen app](#google-sign-in-in-the-iphone-home-screen-app)
- **Launch screen**: opening the app shows its logo full screen until the first screen is drawn (on screen at least 0.8 s), then fades into the app. It doesn't wait for the records: with thousands of them those take a moment longer, and "Loading your records…" shows until they are there. (They are read without `orderBy` and sorted in the app, which is about 8 times faster: with it, Firestore looks up every record one by one in its local copy.) After 4 s it goes as soon as the app shows anything, but it never uncovers a page with only the header: if nothing has appeared after 15 s it says loading is taking longer than usual, with a Reload button and where start-up is (it still goes by itself if the app then shows up) (e.g. `stuck at: sign-in check`, or a script that failed to load). On an iPhone home-screen app, iOS shows a white frame between its launch image and the page's first paint ([WebKit bug 311569](https://bugs.webkit.org/show_bug.cgi?id=311569)), so there the launch image (`icons/splash/`, plain white, one per iPhone screen size) and the page's first frame are white and the colours and logo fade in after it. iOS fetches the launch image when the app is added to the home screen, so re-add the app to pick up a new one

## Firebase setup
1. Create a project at https://console.firebase.google.com/
2. Build → Authentication → Get started → enable **Email/Password**
3. (Optional) Also enable **Google** provider
4. Build → Firestore Database → Create database
5. Project settings → Your apps → Web app → copy the config
6. Copy `firebase-config.example.js` to `firebase-config.js` and fill in the values.

### Fix "This domain is not authorized" on deploy
If the deployed site shows "This domain is not authorized in Firebase Auth.", add your deployed domain in:

- Firebase Console → Authentication → Settings → Authorized domains → Add domain

Examples:
- Vercel: add `accbook.vercel.app` (and any preview/custom domains)
- GitHub Pages: add `YOUR_USERNAME.github.io`
- Custom domain: add your domain (no path)

Then redeploy and refresh.

### Google sign-in in the iPhone home-screen app
A popup can't hand its result back to a home-screen app on iPhone, and Firebase's redirect needs its helper frame (`/__/auth/iframe` and Google's gapi script) to talk to the app when it comes back, which on iPhone never completed (Firebase waited 15 s, gave up and showed the sign-in form again). So the home-screen app signs in without Firebase's helper (`js/google-signin.js`):

- It goes to Google itself and asks for an ID token (OpenID Connect, `response_type=id_token`, with a `state` and a `nonce`), using Firebase's own web OAuth client (`googleWebClientId` in `firebase-config.js`).
- Google sends the token back to `https://accbook.vercel.app/__/auth/handler` (`__/auth/handler.html`), which hands it to the app; the app checks `state` and `nonce` and signs in with `signInWithCredential`. The token stays in the URL fragment, so it never reaches the server; the service worker leaves `/__/` alone.
- Only on the hosts in `googleRedirectHosts` (`firebase-config.js`). Browsers keep Firebase's popup.
- There the app doesn't give Firebase its popup/redirect helper (`browserPopupRedirectResolver`) at all. Given it when Auth starts, Firebase loads it right away on iPhones and in Safari and holds back "signed in or out" until it answers, for up to 5 s; in the home-screen app it never answers, so every launch sat on the launch screen for 5 s. Browsers still get it when Auth starts (Safari would otherwise block the popup), and the popup and redirect calls pass it themselves.
- One-time setup for each such host, in Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs → "Web client (auto created by Google Service)" (ID starting with the project number) → Authorized redirect URIs: add `https://accbook.vercel.app/__/auth/handler` and save. Without it, Google answers with "Error 400: redirect_uri_mismatch".

### Deploy note (important)
This app loads Firebase settings from `./firebase-config.js` at runtime.

If it works locally but shows "Missing Firebase config" after deploy, it usually means `firebase-config.js` was not uploaded/published with your site (common when it was ignored by git or excluded from the hosting "public" folder).

- GitHub Pages / Netlify / Vercel (deploy-from-git): make sure `firebase-config.js` is committed and pushed.
- Firebase Hosting: make sure `firebase-config.js` is inside the folder you deploy (usually `public/`).

Note: Firebase Web config values (like `apiKey`, `authDomain`, etc.) are not secrets; security comes from Auth + Firestore Rules.

If you want extra protection against quota abuse, you can restrict the API key to your site domain in Google Cloud Console (APIs & Services → Credentials → API key restrictions), and/or enable Firebase App Check.

## Reminders
Vercel calls `api/remind.mjs` once a day (`crons` in `vercel.json`: some time between 01:00 and 02:00 UTC, which is 9 to 10 in the morning in Malaysia). It looks up in Firestore which phones want reminders and what is due in their books, and sends each phone one message, through the push service of its browser's maker (Apple, Google, Mozilla or Microsoft) and encrypted so that only the phone can read it. The code for this is in `server/` and needs no packages.

- A phone hears of everything twice: as early as was picked in the app's settings, and on the day. What it has heard of is kept with it (`told`), so what it missed, because the job didn't run or the push service refused, is made up for the next time, up to a week later. A subscription is reminded of every month or year, whether it is recorded as paid or not.
- A request that fails for a reason that passes is made again, up to three times. If the job can't be done at all, the next call may try again; otherwise it runs once a day (UTC).
- `api/push.mjs` tells the app the key by which phones know this server, and sends the message that shows up when reminders are switched on. If something is missing for them (the variable below, the role, or the service account belongs to another project), the app's settings say what.
- A phone that can't be reached any more is deleted from the list after eight days. If only its address has changed, the app registers it again when it is opened or comes back to the screen, and the phone hears nothing twice. Signing out gives the address up.
- One account is reminded on the ten phones it used last, and of up to 20 books of others. Nothing that somebody stores in their book or their list of phones keeps the others from their reminders.

One-time setup:
1. Google Cloud console → IAM & Admin → Service Accounts → **Create service account**, e.g. `reminders`. Check that the project picker shows the ID `accountbook-6e296`. Give it one role: **Cloud Datastore User** (to read and write the database).
2. Open the service account → **Keys** → Add key → Create new key → **JSON** (a file downloads).
3. Vercel → the project → Settings → **Environment Variables**: name `FIREBASE_SERVICE_ACCOUNT`, value = the whole content of that JSON file, for Production. Then delete the downloaded file.
4. Vercel → Deployments → the latest one → **Redeploy**: a variable only counts for deployments made after it.
5. In the app: Settings → Due Reminders → **Turn on reminders**. A first message arrives within seconds.

The GitHub secret for deploying the rules has the same name, but belongs to another service account, so that each can only do what it is for. The key that phones know the server by is made from this one: there is nothing else to set, and if the service account gets a new key, the phones follow when the app is used the next day. Optional: with a variable `CRON_SECRET` (any long random text) only Vercel can start the daily run. Without it anybody could, but only at the hour it is planned for, and only the first call does anything.

What it did is in Vercel → the project → Logs, one line a day: `Reminders {"phones":2,"sent":1,"gone":0,"failed":0}`.

## Run locally
Because this uses ES modules, you should run with a local server (not double-click the HTML file).

### Option A: VS Code Live Server
Install the "Live Server" extension, then open `index.html` and click "Go Live".

### Option B: Python simple server
From this folder run:
- `python -m http.server 5500`

Then open: http://localhost:5500

## Tests
Pure logic (what is in each wallet, upcoming-items date math, recurring catch-up, subscription renewal dates, money rounding and per-month budgets, totals per period and the month-end forecast, searching for an amount, savings-goal progress, backup parsing, what the assistant makes of a message, with wallets in it too, the total on a receipt, whom to remind of what and when, the encryption of push messages, the transactions in a bank statement and which of them are recorded already, the code of an invitation in a pasted message, what the pages make of a book in which somebody stored nonsense, the translation layer and its dictionary coverage, the service worker's offline copies) has unit tests that run on Node 22+ with no dependencies:

- `node --test`

Browser checks drive the real app in Chromium on a phone-sized screen (UTC+8, fixed clock) with an in-memory stand-in for Firebase, which can also be offline, have no copy of the data yet, refuse a write, answer late or play a second device: adding, editing and deleting records (`saving.spec.mjs`), recurring catch-up, subscriptions, budgets, photos, backup import, the launch screen and launch (`app.spec.mjs`), wallets and transfers (`wallets.spec.mjs`), importing a bank statement (`import.spec.mjs`, with files made by `files.mjs`), the assistant's chat and voice input (`assistant.spec.mjs`), signing in and out (`accounts.spec.mjs`), a book for several people: inviting, joining, changing between books, leaving, and one that somebody has filled with traps (`sharing.spec.mjs`), what is worked out from the records: budgets and their alerts, statistics, the Dashboard and the monthly report (`reports.spec.mjs`), and how it looks and reads: nothing wider than a phone, held either way, every button within reach, every text easy to read, both languages (`layout.spec.mjs`), scanning a receipt (`scan.spec.mjs`, with a stand-in for Tesseract.js and a fake camera), the switch for reminders (`reminders.spec.mjs`), and files from and into the app: the JSON backup, restoring it, the CSV export (`backup.spec.mjs`):

- `cd browser-tests && npm ci && npx playwright install chromium && npm test`

The same checks in WebKit, the engine of every browser on an iPhone, which lays out and handles some things differently:

- `npx playwright install webkit && BROWSER=webkit npm test`

## Releasing a change
The service worker saves each release as one set (`PRECACHE` in `sw.js`): the page and every file it loads, so the app always starts offline with files that belong together. A file named with `?v=` is never fetched again once saved, so when you change one:

1. raise its `?v=` everywhere it is referenced (`index.html`, the `import` lines, `PRECACHE` in `sw.js`), and the `?v=` of the files that import it, up to `app.js`;
2. raise `CACHE_NAME` in `sw.js`, also when only `index.html` changed.

`tests/sw.test.mjs` fails if `PRECACHE` misses a file the app loads or has a different `?v=`.

## Continuous integration
- **App tests** (`.github/workflows/ci.yml`): every push to `master` and every pull request runs the unit tests and the browser checks, in Chromium and in WebKit. Results show as ✓ / ✗ next to each commit and under the repository's Actions tab.
- **Firestore rules** (`.github/workflows/firestore-rules.yml`): tests and deploys `firestore.rules` (see below). A change in `server/` is tested there, too.
- **Website**: Vercel deploys `master` to https://accbook.vercel.app/ on every push (and usually gives other branches a preview URL). Vercel does not wait for the tests; to make sure only tested code reaches `master`, protect the branch: Settings → Rules → Rulesets → New branch ruleset for `master`, with "Require a pull request before merging" and "Require status checks to pass" (Unit tests, Browser checks).

## Project structure
- `index.html` — app shell and all views; the launch screen (`#splash`) and its styles and timing are at the top
- `app.js` — main application logic
- `firebase.js` / `firebase-config.js` — Firebase init and config
- `utils.js` — shared helpers
- `js/i18n.js` / `js/i18n.zh.js` — translation layer and the Simplified Chinese dictionary (English text is the key)
- `js/report-pdf.js` — the monthly report as a PDF file, for the iPhone home-screen app
- `js/backup.js` — reads backup files for import (validates every field, keeps record ids)
- `js/follow-records.js` — for an account with 1,000 records or more: reads all of them once, then only what changed
- `js/receipt-text.js` — finds the total and a note in the text read off a receipt
- `js/boot.js` — applies the saved language before the rest of the app (and the Firebase SDK) has loaded
- `js/google-signin.js` / `__/auth/handler.html` — Google sign-in for the iPhone home-screen app (goes to Google directly; the page Google sends the token back to)
- `js/totals.js` — adding up records per period, and the month-end forecast
- `js/clean.js` — brings what comes from the database into the form the pages expect, as others can write into a shared book
- `js/wallets.js` — what is in each wallet, the wallet a new record most likely goes to, and what moved through one
- `js/statement.js` — bank statements: the transactions in a file, whatever the bank's layout. It takes them from the rows of a table (`js/statement-rows.js`) or from the pages of a PDF (`js/statement-pages.js`), by the words that statements use (`js/statement-words.js`), and checks them against the balances printed there (`js/statement-check.js`). `js/statement-file.js` opens the file (PDF, CSV, `.xlsx`, or what some banks name `.xls`: a web page or an XML Spreadsheet), and `js/statement-records.js` tells which of the transactions are recorded already, and the category or the other wallet of the rest
- `js/choice.js` — radio buttons drawn as buttons to pick from, which the rest of the app uses like a `<select>`
- `js/features/` — feature modules: the pages made of the records (`records-page.js`, `budgets.js`, `statistics.js`, `overview.js` for the Dashboard) and the list of records they share (`record-list.js`), the categories to tap (`category-picker.js`), wallets and transfers, importing a bank statement, goals, upcoming, recurring, debts, subscriptions, templates, receipts, the unfinished record, the assistant, the monthly report, the switch for reminders, the shared book
- `vendor/` — [pdf.js](https://github.com/mozilla/pdf.js) 5.4.624 (`pdfjs-dist`, legacy build, unchanged, Apache License 2.0), and in `cmaps/` the character maps from the same package for Chinese fonts that aren't in the file itself (Adobe, see `cmaps/LICENSE`). Not in `PRECACHE`: it is larger than the whole app, and is only fetched when a PDF is opened
- `api/` — the server's functions, run by Vercel: `remind.mjs`, once a day, and `push.mjs`, which the app asks when reminders are switched on
- `server/` — what they are made of: `reminders.mjs` (whom to tell what), `webpush.mjs` (encrypting a message and handing it to a push service), `firestore.mjs` (reading and writing the database)
- `tests/` — unit tests for the pure feature logic
- `styles.css` — styling (light/dark theme)
- `manifest.json` / `sw.js` — PWA manifest and service worker
- `vercel.json` — Vercel SPA fallback, cache headers and the daily run of the reminders
- `firestore.rules`, `firebase.json`, `.firebaserc` — Firestore security rules and the Firebase CLI config used to deploy them
- `browser-tests/` — browser checks of the app (Playwright; own `package.json`; its phones have a keyboard that covers what is below, as an iPhone's); `npm run splash` there writes the iPhone launch images in `icons/splash/` (plain white, one per screen size in its list)
- `.github/workflows/ci.yml` — runs the unit tests and browser checks
- `firestore-tests/` — emulator tests for the rules and for the server's part of the reminders (own `package.json`, kept out of the repository root so Vercel keeps serving the site as plain files)
- `.github/workflows/firestore-rules.yml` — tests and deploys the rules

## Firestore data layout
- `users/{uid}/categories/{categoryId}`
- `users/{uid}/transactions/{txId}`
- `users/{uid}/wallets/{id}`: `kind` (cash, bank, card, ewallet), and `opening`, what was in it on the day `since` (below zero: owed on a card), after the records and transfers of that day whose ids are in `counted` (which also has those of the week before, should their date be corrected). A record says which one it belongs to in `walletId` (`""`: none, picked so; not there: nobody said)
- `users/{uid}/transfers/{id}`: `amount` from `fromId` to `toId`. In a collection of their own, so that no sum of spending or income has them
- A record that came from a bank statement has a `bankKey`, a code made of the row it was, so that the same row isn't added again. A record that was typed and then found in a statement has that code as `matchKey`, so that it isn't taken for a row of the next one, too. A transfer has one for the statement of each wallet: `fromKey` and `toKey`
- A record that somebody else than the book's owner added says who, in `by` (the id of their account) and `byName`
- `users/{uid}/members/{their uid}`: who else uses this book: the `name` they want to have there, and the `code` that let them in
- `users/{uid}/books/{owner's uid}`: the books of others that this account uses, each with its owner's `name`
- `invites/{code}`: an invitation that nobody has used yet: to which `book`, and `from` whom
- (plus collections for goals, recurring rules, debts, subscriptions and templates under `users/{uid}`)
- `users/{uid}/deleted/{id}`: a note, with the time, for each item that was deleted (see the rules below)
- `devices/{id}`: a phone that wants reminders: whose it is (`uid`, and the same in `book`), its address and keys for push messages, language, time zone, how many `days` early, `since` when it wants them, and what it was `told` already (which only the server writes). One that can't be reached any more keeps that for eight days, with an empty address: it may come back with another one
- `server/reminders`: when they last went out. Only the server can read or write it

The app shows one book at a time. In the code, `ctx.uid` is whose book that is and `ctx.me` who is signed in; opening another book loads the page anew, as signing out does.

Whatever writes a record sets its `createdAt` (new) or `updatedAt` (changed, its number of photos too) to the server's time, and whatever deletes one leaves the note. Keep it that way: with 1,000 records or more, a phone doesn't read them all each time it is opened (Firebase counts every one of them, and the free plan has 50,000 reads a day), but asks only for what happened since the last time, by these times (`js/follow-records.js`). It then compares the number of records and their sum with the server's and, if they differ, reads all of them again; once a week it does so anyway.

## Firestore security rules
The rules are in `firestore.rules`. Each signed-in user can read and write only their own `users/{uid}/...` data, and that of a book they were let into (below); a record must have a positive number amount, a known type and a `YYYY-MM-DD` date (a change to one that another device deleted fails as "not found" and doesn't bring it back); a receipt photo must be a JPEG data URL; the currency label is at most 5 characters; everything else is denied. A new item is accepted once: when the connection drops before the phone hears that a write has arrived, Firebase sends it again later, and by then it could undo another device's change or bring back what was deleted there (that is what the notes in `deleted` are for). The rules look up such a note for every item that has the server's time as its `createdAt`, and Firestore allows 20 lookups for one batch of writes. So when many items are added together (`addItems()` in `app.js`), only the last one of each batch has it: sent again, the whole batch is refused because of that one.

A book can be shared. Its owner writes `invites/{code}` (ten letters and digits, good for three days); whoever is told the code comes in with one batch that adds `users/{owner}/members/{own uid}` and deletes the invitation, so that a code works once. From then on the rules treat the member like the owner in everything the book holds. The owner can take a member out, a member can leave, and neither can put somebody else in. `users/{uid}/books`, the books of others somebody uses, stays private, and so does `devices/{id}`, where to send a phone its reminders.

- **Tests:** `cd firestore-tests && npm ci && npm test` runs `rules.spec.mjs` against the Firestore emulator (needs Java 11+). It covers the app's own write patterns and checks that other users and signed-out visitors get nothing. `remind.spec.mjs` runs the server's part of the [reminders](#reminders) there, up to the message that a phone would decrypt.
- **Deploy:** `.github/workflows/firestore-rules.yml` runs those tests on every change to the rules or in `server/` and, on `master`, deploys the rules to Firebase once the tests pass.

One-time setup for the automatic deploy:
1. Google Cloud console → IAM & Admin → Service Accounts → **Create service account**, e.g. `github-firestore-rules`. Check that the project picker shows the ID `accountbook-6e296` (the Firebase project), not another project that is also called "accountbook".
2. Give it two roles: **Firebase Rules Admin** (to publish rules) and **Service Usage Consumer** (the CLI checks that the Firestore API is enabled).
3. Open the service account → **Keys** → Add key → Create new key → **JSON** (a file downloads). Its `project_id` must be `accountbook-6e296`.
4. GitHub repository → Settings → Secrets and variables → Actions → **New repository secret**: name `FIREBASE_SERVICE_ACCOUNT`, value = the whole content of that JSON file. Then delete the downloaded file.
5. GitHub → Actions → **Firestore rules** → Run workflow (later runs start by themselves when `firestore.rules` changes on `master`).

If the deploy step still reports a missing permission, give the service account the role it names and run the workflow again (new roles can take a few minutes to apply).
