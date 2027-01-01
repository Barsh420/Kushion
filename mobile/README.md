# Kushion for Android and LG webOS

Both apps use the same pages and server code as Kushion for Windows. The server code runs inside the app, so no PC is needed.

- `src/` shared parts: the small replacements for Node, remote control keys, device styles.
- `android/` the Android app (Android 7 or newer). `webos/` the LG TV app (webOS 5, 2020, or newer).
- `build.js` builds both into `output/`. Run `npm install`, then `node build.js` (or `node build.js android` / `node build.js webos`).

`android/kushion.keystore` (password `kushion`) signs the APK. Android only accepts an update signed with the same key, so keep the file, and do not publish it.

Not in these versions: hosting a Watch Party, sounds from Windows, and ad blocking on LG TVs.

To put the LG version on a TV from Windows, keep `webos/Transfer to my TV.bat` in the same folder as the .ipk and double-click it.
