# Taaza: context for this folder

Read `README.md` here first; it lists what is built, what is not, and what is unverified.

- Taaza is separate from HomeScan (the Kotlin app in the repository root). Do not mix the two.
- Stack decided with the owner: Angular + Capacitor for `mobile/`, Angular for `admin/`.
- The build plan is the source of truth for scope: https://claude.ai/artifact/CvrtzePX9BZrYUCdSj1Lj1
  Build the pilot scope first; the plan's "Pilot scope and success measures" section says what waits.
- WhatsApp: the app never uses any WhatsApp API or automation. The owner posts from their own
  WhatsApp through the Android share sheet. This was tested on the owner's phone: the admin's own
  channel appears as a share target and an image with a caption posts as one update.
- Screen text lives only in `mobile/src/app/core/i18n.ts`. Never hard-code text in a screen.
- Use logical CSS (`inset-inline-start`, `text-align: start`) so Urdu mirrors without extra code.
- Every card image must come from `CardRenderer`; do not draw cards anywhere else.
- Capacitor is pinned to version 8 because version 9 needs Node 24.
- The brand name "Taaza" is always written in English, as the logo, on every card and poster,
  whatever the card language. The logo shapes live in `mobile/src/app/core/logo.ts`; the app icon
  PNGs under `mobile/android/app/src/main/res/mipmap-*` were rendered from the same shapes.

## Activation and Firebase (added 0.1.14)

- The APK is handed out by hand, so the app opens only after a one-time activation code.
  Setup steps, the flow and its limits are in `firebase/README.md`; rules in `firebase/firestore.rules`.
- Mobile: `core/activation.ts` (claims a code in a Firestore transaction as an anonymous user),
  `screens/activate.ts`, route guards in `app.routes.ts`, `core/sync.ts` (shop summary to `shops/{uid}`).
- Admin: `core/firebase.ts` (Google sign-in, admin emails), `core/codes.ts` + `codes.ts` (create, send,
  revoke codes), `core/shops.ts` (live `shops` collection). Runs on localhost with `npm start`.
- The Firebase config is empty in both apps until Usman creates the project. While empty, the mobile
  app skips activation and the admin panel shows sample data. Nothing has run against a real Firebase
  project yet: the rules, the one-time claim, revoke and sync are untested.
