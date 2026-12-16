# Taaza

A free Android app that lets a small food shop post "what is fresh today" to its own WhatsApp
channel in about 30 seconds, plus an admin panel to see which shops are using it.

Full build plan (screens, data model, pilot scope, safeguards):
https://claude.ai/artifact/CvrtzePX9BZrYUCdSj1Lj1
Screen designs: https://claude.ai/artifact/7pB9HgGwA3F3gw9TFFa6wB

Taaza is a separate product from HomeScan. It lives in this repository only for convenience and
shares no code with the Kotlin app in the repository root.

## Layout

| Folder | What it is |
| --- | --- |
| `mobile/` | The shop owner's app: Angular + Capacitor (Android). |
| `admin/` | The admin panel: Angular web app. Shows sample data until the server exists. |

## mobile

Needs Node 22 or later.

```
cd taaza/mobile
npm install
npm start                 # run in a browser at http://localhost:4200
npm run android:sync      # build the web code and copy it into android/
npm run android:apk       # same, then build android/app/build/outputs/apk/debug/app-debug.apk
```

Building the APK also needs JDK 21 and the Android SDK (platform 36). Opening `mobile/android` in
Android Studio installs what is missing.

What works today (checked in a desktop browser, in English and Urdu):

- Onboarding: language, business type (12 types with suggested items), shop details, items, guide.
- Today's items: tap to select, "Same as yesterday", add item, camera button on every item.
- Photo replace: "only for today's post" or "keep as this item's photo".
- Card: 1080 x 1080 image drawn on a canvas, six colours, card language and caption language set
  separately, 1080 x 1920 version for Status.
- Share through the Android share sheet, then a "Posted / Not yet" question.
- Channel link with validation, and a QR poster that points at the channel.
- Daily reminder as a local notification.
- Optional prices: asked once during onboarding; each item gets a price and a unit (piece, kg,
  250 g, dozen, litre, plate, pack) from the home screen, shown on the card and in the caption.
- Android back button: closes an open sheet, else goes home, and asks before closing the app.
- Animated in-app splash with the version number; Menu has an About sheet with developer details
  (`src/app/core/about.ts`).
- All data in one JSON document on the phone (`schemaVersion` 1); usage events are queued locally.

Not built yet: Google sign-in, sending events to a server, Drive backup, Hindi, the card designer
beyond colour, Quick update, Night deal, the QR page.

Not yet verified on a phone: camera, file storage, the share sheet from the native app, and
notifications. These use Capacitor plugins that only run on a device.

### Code map

- `src/app/core/models.ts` — stored data shape and the "today" rule.
- `src/app/core/store.ts` — the single state store; every change goes through `update()`.
- `src/app/core/seed.ts` — business types and suggested items in English and Urdu.
- `src/app/core/i18n.ts` — all screen text. Add a language by adding a dictionary here.
- `src/app/core/card.ts` — the card renderer. Every card on every screen comes from here.
- `src/app/core/photos.ts`, `share.ts` — camera/gallery and the share sheet.
- `src/app/screens/` — one file per group of screens.

## admin

```
cd taaza/admin
npm install
npm start                 # http://localhost:4200
```

One page: counts per status, and a sortable, searchable shops table with CSV export. The rows come
from `src/app/core/shops.ts`, which returns made-up sample shops. When the Firebase project exists,
replace `ShopsSource.load()` with a Firestore query; nothing else needs to change.
