# FeedDesk Web SDK (`@feeddesk/web`)

Adds a feedback widget to your app: bug reports, feature requests, rated reviews, screenshots with annotation, and automatic context (device, URL, recent console/network logs). Depending on the features enabled in your project, the widget also shows tabs: **Requests** (voting board), **Roadmap**, **What's new** (changelog) and **Message us** (live chat).

## Installation

### Single-line script

```html
<script src="https://api.feeddesk.app/widget/v1/feeddesk.js" data-key="pk_..." async></script>
```

Optional `data-*` attributes: `data-api`, `data-position` (`bottom-right` | `bottom-left`), `data-theme` (`light` | `dark` | `auto`), `data-language`, `data-color` (`#RRGGBB`), `data-launcher="false"`, `data-app-version`.

To make calls before the script has loaded, add the queue snippet before the script:

```html
<script>
  window.FeedDesk=window.FeedDesk||function(){(FeedDesk.q=FeedDesk.q||[]).push(arguments)};
  FeedDesk('identify', 'user-42', { email: 'alex@example.com', name: 'Alex' });
  FeedDesk('on', 'submit', function (e) { console.log('Submitted', e.number); });
</script>
<script src="https://api.feeddesk.app/widget/v1/feeddesk.js" data-key="pk_..." async></script>
```

If the queue contains `init`, it runs first and automatic initialization via `data-key` is skipped. After loading, both `FeedDesk('show')` and `FeedDesk.show()` work.

### npm

```bash
npm install @feeddesk/web
```

```ts
import { FeedDesk } from '@feeddesk/web';

FeedDesk.init({ key: 'pk_...' });
FeedDesk.identify('user-42', { email: 'alex@example.com' });
```

The package ships ESM and CommonJS builds along with TypeScript types. In the ESM build, the screenshot module and language files are separate chunks that load only when needed.

## API

| Method | Description |
|---|---|
| `init(options)` | Initializes the SDK. Only stores the settings; makes no network call. |
| `identify(userId, traits?)` | Identifies the user. `traits`: `email`, `name`, `revenueCatAppUserId` and up to 50 custom keys. |
| `reset()` | Clears the session for a user who signs out and generates a new anonymous identity. |
| `show(target?)` | Opens the widget. Tab: `'feedback'`, `'board'`, `'roadmap'`, `'changelog'`, `'chat'`; or a form directly: `'bug'`, `'feature'`, `'general'`. If omitted, the first tab opens. |
| `show(target, { exclusive: true })` | Opens the widget with only that tab (a form type restricts to `'feedback'`). The tab bar is hidden and the header shows the tab's name. |
| `show({ tabs, tab?, type?, exclusive? })` | `show({ tabs: ['chat', 'feedback'] })` opens with only those tabs, in that order, first one selected. Tabs disabled for the project are dropped; if none is left, all visible tabs are shown and a console warning is logged. The restriction lasts until the widget closes; a new `show()` replaces it, and push/inbox opens, deep links and `openChat()` are unrestricted. |
| `openChat()` | Opens the "Message us" tab (`show('chat')`). |
| `handleDeepLink(url)` | Opens a `feeddesk://<type>/<id>` link (`chat`, `roadmap`, `feedback`, `changelog`). Returns `false` for an unrecognized link. The related in-app message is marked as seen. |
| `hide()` | Closes the widget. |
| `log(message, level?)` | Adds a log entry as a breadcrumb. `level`: `log`, `info`, `warn`, `error`, `debug` (default `info`). |
| `track(event, data?)` | Adds an event breadcrumb. |
| `setScreen(name)` | Sets the current screen name (`context.screen`). If omitted, `location.pathname` is used. |
| `setMarketingOptIn(bool)` | Records the user's consent to offer/campaign notifications (`PATCH /sdk/v1/preferences`; Apple 4.5.4). |
| `mountSupportSection(target, options?)` | Renders a ready-made "Support" list into `target` (an element or CSS selector) for your settings page and returns an unmount function. See [Support section](#support-section). |
| `on(event, cb)` | Listens for the `'open'`, `'close'`, `'submit'` and `'unread'` (unread count) events. Returns a function that removes the subscription. |

### `init` options

| Option | Default | Description |
|---|---|---|
| `key` | required | The project's publishable key (`pk_...`). |
| `apiUrl` | `https://api.feeddesk.app` | API address. |
| `language` | browser language | Widget language. Falls back to `en`, then `tr`. |
| `theme` | server setting, otherwise `auto` | `light`, `dark`, `auto`. |
| `color` | brand color from the server, otherwise `#14213D` | Brand color. |
| `position` | `bottom-right` | `bottom-right`, `bottom-left`. |
| `showLauncher` | `true` | If `false`, the widget opens only via `show()`. |
| `appVersion`, `buildNumber` | — | Added to the `context` field of reports. |
| `privacy.maskPII` | `true` | Client-side PII masking. |
| `capture` | `{ console: true, network: true, navigation: true, clicks: false }` | Which records to keep. |
| `inbox` | `true` | If `false`, the in-app message inbox (`/sdk/v1/inbox`) is not checked on startup. |
| `onOfferTapped(offeringId, offer)` | — | Called when "View offer" is tapped on a recovery offer card. There is no RevenueCat paywall on the web; your app opens the payment screen. If not provided, the card shows "The offer can't be opened right now." Direct-purchase offers (`offer.purchaseMode === 'direct'`, with `offer.packageId`) cannot be bought on the web either: they go to this callback so your app can run its own checkout, otherwise the card shows the same notice. |
| `onOfferResult(offer, result)` | — | Called with `'purchased'`, `'cancelled'` or `'unavailable'` after an offer tap. `onOfferTapped` may return a promise of one of these values to forward it (`'purchased'` also sends the `purchased` event); if it returns nothing, `onOfferResult` is not called. Without `onOfferTapped` the result is `'unavailable'`. Listener errors are ignored. |

### Support section

A ready-made list for your own settings or help page: one row per tab enabled for the project (icon, title, short description), with the chat unread badge on "Message us". Tapping a row opens the widget restricted to that tab (`show(tab, { exclusive: true })`).

```html
<div id="support"></div>
<script>
  const unmount = FeedDesk.mountSupportSection('#support', { tabs: ['chat', 'feedback', 'board'] });
</script>
```

| Option | Default | Description |
|---|---|---|
| `tabs` | all visible tabs | Rows to show, in this order; tabs disabled for the project are dropped. If none is left, nothing is rendered. |
| `title` | localized "Support" | Header text. |
| `showTitle` | `true` | `false` hides the header (the list keeps it as its accessible label). |
| `showDescriptions` | `true` | `false` hides the row descriptions. |

Until the project config is known (cached or fetched), only the feedback row is shown. The list follows the widget's theme, brand color, language and right-to-left layout, uses `rem` sizes so it scales with the browser's font size, and lives in a Shadow DOM. Its code is in the `feeddesk-support.js` chunk, loaded only when a section is mounted.

### Appearance

Colors, corner radius and font come from the server: set them in the panel (Project settings → Widget appearance) or with the MCP tool `update_widget_appearance`. Changes apply on the next config refresh, no new release needed.

- Separate light and dark palettes (`primary`, `onPrimary`, `accent`, `background`, `surface`, `text`, `mutedText`, `border`); the palette of the active mode is used, and `auto` follows the system setting live.
- `cornerRadius` (0–28, default 12) scales every corner of the widget and support section; round elements stay round.
- `fontFamily` is applied with a system font fallback. The widget does not download fonts: load the font on your site (for example with a Google Fonts `<link>`).
- The `color` and `theme` init options (`data-color`, `data-theme`) win over the server settings.
- Invalid values are ignored, and without an appearance the widget looks exactly as before.

## How it works

- **Startup cost:** `init` only stores the settings, adds the launcher button and installs the console/fetch/XHR/history hooks. No network call is made while the page loads. `identify` runs in the background on first open, on first submission, or when `identify()` is called explicitly.
- **Session:** The anonymous identity is stored in `localStorage` as `feeddesk:anon`, and the SDK session token under `feeddesk:session:<key-digest>`. If the token expires (401 `SDK_SESSION_EXPIRED`), the SDK silently calls `identify` again and retries the request once.
- **Language:** Turkish strings are bundled in the package. Other languages load from `dist/i18n/<code>.json` files, from the same address as the script and only for the active language. The interface runs right-to-left for Arabic, Urdu and Hebrew.
- **Screenshot:** The `feeddesk-screenshot.js` chunk loads when the "Add screenshot" button is pressed. The widget is hidden during capture, the image is scaled down so its longest side is 1600 px, and it is uploaded as WebP (JPEG if unsupported). Annotation tools: draw, arrow, text, blur (pixelate), undo.
- **Accessibility:** The widget opens as a `dialog`, focus stays inside, `Esc` closes it (on the annotation screen it returns to the form), and on close focus returns to the previous element. All buttons have labels; rating can be used with the arrow keys.
- **Style isolation:** The UI runs inside a Shadow DOM; the page's CSS does not affect the widget and the widget's CSS does not affect the page. On narrow screens (≤ 520 px) it opens full screen.

## Tabs, chat and notifications

- **Tabs** come from `config.features`; the tab for a disabled feature is not shown, and the tab bar is hidden when only feedback is enabled. Tabs can be navigated with the arrow keys and `Home`/`End` (arrows are reversed in right-to-left languages).
- **Requests:** sorting (most votes / newest), search, load-on-scroll, optimistic voting (the author cannot withdraw their own vote), a detail screen with team replies, and a "New request" form (`type=feature`).
- **What's new:** Markdown is rendered safely (HTML is escaped; headings, lists, bold/italic, code and only `http(s)`/`mailto` links). If the latest `publishedAt` is newer than the last seen value in `localStorage`, a dot appears on the tab.
- **Message us:** The `feeddesk-chat.js` chunk (including the socket.io client) loads only when chat is opened or when there is an unread chat reply. The user sees one continuous chat thread with the composer always visible; the server decides which conversation a new message belongs to, and a small date divider marks where a new conversation starts. `feeddesk://chat/<id>` links open this thread. It supports real-time messages, typing indicator, read receipts, image/PDF attachments, and notices for closed and converted-to-feedback chats. If the connection drops, it reconnects with exponential backoff; if the session expires, it silently calls `identify` again.
- **In-app messages:** In browsers that were previously signed in (or where `identify` was called), `GET /sdk/v1/inbox` is called while idle about 1.5 s after the page loads. A small notification with "Open" / "Dismiss" options appears for roadmap releases, feedback replies and chat replies; an unread badge shows on the launcher.

## Subscription recovery and preferences

- **Survey:** If `features.retention` is enabled and the user has been identified with `identify`, `GET /sdk/v1/surveys/pending` is checked on startup. A pending survey (or `feeddesk://survey/<id>`, or an in-app `survey` message) opens the cancellation reason screen. Depending on the answer, it shows an offer card, a choice between a bug report and live chat, a "What was missing?" feature form, or a thank-you screen. The screens live in the `feeddesk-retention.js` chunk, loaded only when needed.
- **Offer card:** comes from the survey, from an in-app `offer` message, or from a `kind: 'offer'` message in chat. The `shown`, `tapped` and `dismissed` events are sent once each via `POST /sdk/v1/offers/:impressionId/event`.
- **Offer result:** return the checkout outcome from `onOfferTapped` to get it in `onOfferResult`, e.g. to grant credits right away:

  ```js
  FeedDesk.init({
    publishableKey,
    onOfferTapped: async (offeringId, offer) => ((await checkout(offer.packageId ?? offeringId)) ? 'purchased' : 'cancelled'),
    onOfferResult: (offer, result) => {
      if (result === 'purchased') credits.refresh();
    },
  });
  ```

  This is a UI hint only; keep the RevenueCat `CustomerInfo` listener or your backend RevenueCat webhook as the reliable source for granting purchases.
- **Notification preference:** identified users see an "Offer and campaign notifications" switch at the bottom of the Feedback tab (`GET`/`PATCH /sdk/v1/preferences`, Apple 4.5.4).
- **My feedback:** users with a session see their own submissions and team replies in the same tab; `feeddesk://feedback/<id>` opens this detail screen.
- The `identify` request sends the widget's active language as `locale`; push and in-app texts are generated in this language.

## Privacy and PII masking

- Network records keep only the method, URL, status code, duration and error. Request and response bodies are never read. Requests to the FeedDesk API are not recorded.
- All query values in URLs are always replaced with `[redacted]`.
- Values of keys like `password`, `token`, `secret`, `apiKey`, `authorization`, `cvv`, as well as `Bearer` tokens, are always masked.
- With PII masking on (the default), email addresses, phone numbers and card-number-like patterns (Luhn-validated) in console, network, breadcrumb and context text become `[redacted]`. In messages and titles, only card-number-like patterns are masked.
- It can be turned off with `privacy: { maskPII: false }`; however, if `privacy.piiMasking` is enabled in the server configuration, masking is always applied.
- Phone detection does not mask dates, version numbers, IP addresses or long numeric IDs without separators (e.g. timestamps). 10-digit numbers without separators that do not start with `0` or `+` are not masked.
- A screenshot includes everything visible on the user's screen; you can hide sensitive fields with the blur tool before sending.

## Size budget

| File | gzip |
|---|---|
| `feeddesk.js` (core, including Turkish strings) | ~34.9 KB (budget 40 KB) |
| `feeddesk-screenshot.js` (loaded only for screenshots) | ~11.9 KB |
| `feeddesk-chat.js` (loaded only for chat) | ~23 KB |
| `feeddesk-retention.js` (loaded only for surveys/offers) | ~2.6 KB |
| `feeddesk-support.js` (loaded only for the support section) | ~3.7 KB |
| `i18n/<code>.json` (active language only) | ~1–2 KB |
| Total | ~79 KB (budget 100 KB) |

`npm run build` prints the sizes and fails if the budget is exceeded.

## Development

```bash
npm install
npm run build      # dist/ output + size report
npm test           # vitest + jsdom
npm run typecheck
npm run example    # http://localhost:5180/example/?key=pk_...&api=http://localhost:17430
```

The example page also accepts the `?language=en`, `?theme=dark`, `?position=bottom-left`, `?color=%23FF6B4A` and `?launcher=false` parameters.

Language files live under `i18n/<code>.json` (kept in sync with `sdk/shared/i18n` in the main FeedDesk repository; the source is `tr.json`). When a new language file is added, `npm run build` automatically includes it in the package and in the `dist/i18n/` folder.
