# LATIF Proposal Studio

LATIF Proposal Studio authors interactive event proposals using a portable **.venueproj** document. The dashboard configures the event copy, accent, uploaded logo, seating rows and chairs. Preview the orbitable 3D floor plan, four 360° viewpoints, and animated branding. Download the interactive proposal as one LMF HTML document or export a client ZIP with a PDF and HTML experience.

## Web and desktop

Install Node.js 22 or later. From this directory:

```sh
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:3460. Production web files are in `dist/`; they can be served by any static HTTPS host. The repository's Pages workflows publish landing and dashboard at `/LATIF-NI/proposal/`. The same source has a non-root Docker build.

```sh
docker build -t latif-proposal-studio .
docker run --rm -p 127.0.0.1:3460:3460 latif-proposal-studio
```

The interactive scene needs WebGL 2. PDF export uses standard PDF fonts and accepts Western European text. The current room template supports 2–4 dining rows, 2–4 tables in each row, and 4–8 seats per table. It includes a stage, arrival arch and lounge.

## Start a proposal and deliver it

1. Choose **New project** or open a saved `.venueproj` file. Update the company, client, venue, copy, seating and accent. Add a PNG, JPEG or WebP logo if available. The studio converts the logo to an embedded PNG at up to 512 pixels per side.
2. Choose **Update preview** and walk through the proposal. The 3D view supports dragging, zoom, arrow keys and reset. Branding includes a motion toggle and alternate lighting.
3. Choose **Save .venueproj** for a portable source file. The current draft stays in the browser or Android app when local storage is available. Clearing that storage removes the draft.
4. Choose **Download LMF** to save one `.lmf.html` file with the proposal, 3D model, four walkthrough viewpoints and animated branding. Open it in a WebGL 2 browser. It works offline without a server. If a phone shows a static file preview, open the file in a browser. The compiled sample is `dist/Afterlight.lmf.html`.
5. Choose **Export client kit** for the PDF delivery workflow. Include the editable file only when required by the client handoff. Extract the resulting ZIP on a separate device before sending it.

| Output | Opens with |
| --- | --- |
| Project-name.lmf.html | A WebGL 2 browser. One self-contained document. |
| Proposal.pdf | Standard PDF readers. Some expose the included HTML through Attachments. |
| Experience.html | A WebGL 2 browser. Works offline after extracting the ZIP. |
| Editable.venueproj | The web dashboard or Android app. Included on request. |

For one-click PDF access, set the optional HTTPS experience URL before exporting, then publish `Experience.html` and `Proposal.pdf` together at the intended address.

## Android

Install JDK 17, Android SDK Platform 35, Build Tools 35.0.0 and Platform Tools. Set `ANDROID_HOME` to the SDK directory. Build the web first with `npm ci && npm run build`. Use the checked-in Gradle wrapper.

```sh
android/gradlew -p android :app:lintRelease :app:assembleDebug :app:assembleRelease :app:bundleRelease
```

On Windows use `android\gradlew.bat -p android` with the same tasks. The debug APK is installable for development on Android 11 and newer. The Android app bundles the entire dashboard. It starts offline and exports files through the system save picker.

For the release build, set `LATIF_ANDROID_KEYSTORE`, `LATIF_ANDROID_KEYSTORE_PASSWORD`, `LATIF_ANDROID_KEY_ALIAS`, and `LATIF_ANDROID_KEY_PASSWORD` via your private secret store before running Gradle. Keep the same signing identity for direct-distribution updates. Google Play has its own publishing and upload-key requirements. Capture and check the signing fingerprint with:

```sh
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --print-certs android/app/build/outputs/apk/release/app-release.apk
```

## Source and security

- Browser app and file format in `src/`. Original renderer, scene and viewer template in `viewer/`.
- Landing page and dashboard structure in `web/`. Android package in `android/`.
- [Format specification](docs/PROJECT-FORMAT.md), [security guide](docs/SECURITY.md), and [commercial guide](docs/COMMERCIAL.md).
- GitHub Actions builds the site and Android artifacts, checks the wrapper and APK signature, and runs the project tests, npm audit and Android lint.

## Windows installer

Install Node.js 22 or later and NSIS 3.11 on the build machine. Run `npm ci` and `npm run build:windows` from this directory. Set `MAKENSIS` to the compiler’s full path when it is outside PATH. The setup executable is generated in `windows/build/`.

Setup installs for the current Windows user and adds Start menu shortcuts for the offline studio, the Afterlight interactive LMF, and its PDF. Open the studio shortcut with a WebGL 2 browser such as Microsoft Edge. The setup build is unsigned and the installed studio runs locally in the default browser. The PDF contains an HTML attachment. Open the LMF shortcut to use the walkthrough, 3D controls, and animated branding. Remove the installation through Windows Settings under **Apps → Installed apps**.
