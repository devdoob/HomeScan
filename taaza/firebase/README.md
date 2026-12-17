# Taaza: Firebase setup (activation codes)

The app is given to shopkeepers by hand, so it only runs after a one-time activation code.
Codes live in Firestore; the rules in `firestore.rules` make each code usable once.

## One-time setup

1. Firebase console: create a project (free Spark plan is enough).
2. Build > Authentication > Sign-in method: enable **Anonymous** and **Google**.
3. Build > Firestore Database: create the database (production mode).
4. Firestore > Rules: paste `firestore.rules` and publish
   (or `firebase deploy --only firestore:rules` from this folder).
   Admin accounts are listed by email inside the rules file.
5. Project settings > Your apps > add a **Web app**, copy its config into both
   `mobile/src/app/core/firebase-config.ts` and `admin/src/app/core/firebase.ts`.
   This config is not a secret; the rules are what protect the data.
6. Authentication > Settings > Authorized domains: add the domain the admin panel is served
   from (`localhost` is there by default).

While the config is empty the mobile app skips activation (development only) and the admin
panel shows a "not connected" note.

## How a code works

- Admin panel > Activation codes > Create: an 8-character code, valid for 7 days until used.
- First launch of the app asks for the code. The app signs in anonymously and, in one
  transaction, flips the code from `new` to `used` with its sign-in id, time and phone model.
- A used, expired or revoked code is refused. A second phone can never claim the same code.
- Revoking a used code in the admin panel locks that phone the next time it is online.
- Reinstall, cleared app data or a new phone needs a new code.

## Limits

- First activation needs internet; afterwards the app works offline.
- A skilled person can modify an APK to skip the check. This stops casual copying, not that.
- App Check is not set up (it leans on Play Store distribution).
