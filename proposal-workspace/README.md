# LATIF Proposal Workspace 2.0

A local workspace for authoring venue proposals with a Blender render pipeline. It exports one offline .lmf.html with the model, render gallery, panoramas and technical sections.

## Developer setup

Install Node.js 22+ and Blender 4.3+. Run npm ci, npm test, npm run build and npm start. Open http://127.0.0.1:3497. LATIF_PORT, LATIF_WORKSPACE and LATIF_BLENDER override the port, local project folder or Blender executable.

## Authoring

1. Import a trusted Blender project with packed textures and the correct active scene. Automatic script execution is disabled. Use Orbit or Walk, then save camera positions. Walk controls are drag to look, W/A/S/D to move and Q/E to change height. Walking does not enforce collision.
2. Select cameras and render stills or 2:1 equirectangular panoramas. The background CPU Cycles pipeline skips compositing, the sequencer and denoising. If your scene relies on those for final images, render in Blender and import the resulting files.
3. Add up to 160 JPEG, PNG or WebP images and panoramas. Organize captions, order and technical sections. PowerPoint import brings in embedded raster photos and editable slide text. Slide layout, animation and external assets are outside the import format.
4. Save the project locally. Download the presentation to embed the current scene, images and writing in one browser file. The total uploaded media in a presentation may be up to 300 MB. WebGL 2 enables the model and panoramas. The gallery and writing display independently.

## Windows

The portable distribution includes Node and opens the local editor with Start-LATIF.cmd. Install Blender separately. The app looks for standard Blender Foundation installations. If necessary, enter your full blender.exe path. Close the command window to stop the local server. Back up the data directory named LATIF Proposal Workspace in your local application data folder if needed. An optional confidential seed is bundled privately and never committed to Git.

## Android

The APK supports Android 11 and later with an up-to-date Android System WebView. It runs locally, uses Android's file picker for imports and downloads, and saves one active project on the device. Save a copy as an LMF to move the project to another installation. The app has its own package ID and can coexist with the original LATIF Proposal Studio.

- Choose **Open LMF proposal** to restore a Studio 2 `.lmf.html` with its venue, viewpoints, images and technical sections. The imported HTML is read as proposal data.
- To start a fresh proposal, use **Import venue GLB**. Export a self-contained GLB from Blender or use **Download GLB** in desktop Studio. Use desktop Blender or Studio for `.blend` processing and rendering. Import 2:1 equirectangular panoramas with **Import as 360° panoramas** selected.
- Use **Walk** and hold the direction buttons to move on a touchscreen. Drag the scene to look around. **Download presentation** opens Android's Save As picker to save the offline client file.
- Android accepts PowerPoint files up to 64 MB, GLB models up to 120 MB, images up to 24 MB each, and up to 140 MB of media in each exported proposal. Orbit and 360° viewing require WebGL 2 support.

To build from this directory, install JDK 17 and Android SDK Platform 35 with Build Tools 35.0.0. Run `npm ci`, `npm test`, `npm run build` and `../proposal-studio/android/gradlew -p android :app:assembleDebug`. For a release APK, use `:app:assembleRelease` with `LATIF_ANDROID_KEYSTORE`, `LATIF_ANDROID_KEYSTORE_PASSWORD`, `LATIF_ANDROID_KEY_ALIAS`, and `LATIF_ANDROID_KEY_PASSWORD` supplied outside the repository. Keep the release key consistent across updates.
