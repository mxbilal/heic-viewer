# HEIC Viewer

Opens iPhone photos (HEIC) and videos (HEVC) on a Windows PC or a Mac, without buying
or installing anything from the Microsoft Store. Everything is decoded on your own
computer; nothing is uploaded.

## What it does

- Opens HEIC and HEIF photos, plus ordinary JPG, PNG, GIF, WebP and BMP
- Plays iPhone MOV and MP4 videos. If the computer cannot play the iPhone's HEVC format
  itself, the video is converted once and kept, so it opens instantly next time
- Open single files, many files, or a whole folder (an iPhone `DCIM` folder works,
  including its subfolders). Drag and drop works too
- Full-window viewer with zoom, arrow-key navigation and a back button
- **Save as JPG** for one photo, **Save all as JPG** for every HEIC photo that is open,
  and **Save as MP4** for HEVC videos, so the files work everywhere else
- After installing on Windows, HEIC files offer **Open with > HEIC Viewer**

## Download (Windows)

Go to the [Releases](../../releases/latest) page and download
`HEIC-Viewer-Setup-<version>.exe`, then run it.

The installer is not code-signed, so Windows shows a blue "Windows protected your PC"
box the first time. Choose **More info**, then **Run anyway**.

`HEIC-Viewer-Portable-<version>.exe` on the same page runs without installing, but
starts more slowly and does not add the "Open with" entry.

## Keyboard

| Key | Action |
| --- | --- |
| `Ctrl+O` / `Cmd+O` | Open photos |
| `Ctrl+Shift+O` / `Cmd+Shift+O` | Open folder |
| `←` `→` | Previous / next |
| `+` `-` `0` | Zoom in / out / fit |
| `Esc` | Back to the gallery |

## Build it yourself

Needs Node.js 22 or newer.

```bash
npm install
npm run dev            # run from source
npm run smoke          # after `npm run build`: end-to-end check of the real app
npm run package:win    # Windows installer, on a Windows machine
npm run package:mac    # macOS app
```

Installers land in `release/`. The Windows installer must be built on Windows, because
the bundled ffmpeg is downloaded for the machine doing the build. Pushing a tag such as
`v1.0.0` makes GitHub Actions build it and attach it to a release.

## How it works

Electron and React. HEIC photos are decoded by libheif (as WebAssembly) on background
threads so the window stays responsive; videos are probed, thumbnailed and, when
needed, converted with a bundled ffmpeg. Decoded files are cached in the app's data
folder, capped at 2 GB.

Saved JPG copies contain the picture only; camera details such as the date taken and
location are not copied across.

## Licence

MIT. The bundled ffmpeg build is GPL-licensed; see `node_modules/ffmpeg-static`.
