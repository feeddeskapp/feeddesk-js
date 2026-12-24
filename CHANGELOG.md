## 0.3.0

- Feedback forms have a "Choose photo" button next to "Add screenshot" (PNG, JPEG or WebP up to 10 MB).
- Live chat messages carry the same masked logs as feedback (`logs` in `POST /sdk/v1/chat/messages`), so your team sees errors in the conversation and in feedback created from it.

## 0.2.0

- AI chat assistant support: the SDK declares the `ai-sender` feature (`X-FeedDesk-Features` header and socket `auth.features`), AI replies (`sender: 'ai'`) show the assistant name with an always-visible "AI" badge, AI typing shows the assistant name, and a "Talk to a human" button (`POST /sdk/v1/chat/handoff`) appears while the AI is answering. `ChatStatus.ai` (`ChatAiStatus`) carries `enabled` and `personaName`; a short notice tells users replies may come from an AI assistant.
- **Breaking:** retention offers are removed for now; the cancellation survey stays. Removed: the `onOfferTapped` and `onOfferResult` init options, the `OfferPayload` and `OfferResult` types, offer cards in the survey, in-app inbox and chat, the `feeddesk://offer` deep link, the `offer` inbox kind and offer event tracking (`POST /sdk/v1/offers/:impressionId/event`). The survey answer is now `{ next: 'bug_report' | 'feature_request' | 'thanks', feedbackId }`. Older `offer` chat messages are shown as ordinary team messages with their text.

## 0.1.3

- Chat reopens at the latest message (the log was left at the top when the widget showed an already loaded thread) and stays at the bottom while images load.

## 0.1.2

- Chat is a single continuous thread: no conversation list or "New chat" button, the composer is always visible, and a date divider marks where a new conversation starts. The SDK uses `GET/POST /sdk/v1/chat/messages` and `POST /sdk/v1/chat/read`; the `Conversation` type is no longer exported and the client `typing` event has an empty payload.
- The widget and support section apply the remote `widget.appearance` from the project config (light/dark palettes, corner radius, font family); the `color` and `theme` init options still win, invalid values are ignored and an empty appearance looks as before. New exported types `WidgetAppearance` and `AppearancePalette`.
- Team chat messages can carry section buttons (`payload.actions`, targets `feedback`, `bug`, `feature`, `board`, `roadmap`, `changelog`); the chat thread shows one localized button per enabled section and tapping it opens that part of the widget like `show(target)`.
- `show(tab, { exclusive: true })` and `show({ tabs: [...] })` open the widget with only the requested tabs (in the requested order); the tab bar hides and the header shows the tab name when one tab is left. Falls back to all visible tabs with a console warning when none of them is enabled.
- `mountSupportSection(target, options?)` renders a ready-made "Support" list (icon, title, description, chat unread badge) for settings pages; options `tabs`, `title`, `showTitle`, `showDescriptions`. Loaded lazily from `feeddesk-support.js`.

## 0.1.0

- Initial public release of `@feeddesk/web`.
- One-line script tag or npm install, bug reports, feature requests and rated comments.
- Screenshots with annotation (arrows, text, blur), automatic context, logs and breadcrumbs, on-device PII masking.
- Requests board with voting, roadmap, changelog and live chat tabs, unread badge and notifications.
- Subscription recovery survey and offer cards, marketing opt-in preferences.
- Default API: `https://api.feeddesk.app`.
