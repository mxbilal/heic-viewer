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
- Full-window viewer with zoom, arrow-key navigation and a back button. Opening one
  photo brings the rest of its folder along, so next and previous work straight away
- **Details** for each photo: when it was taken, its size, the camera, lens and
  exposure, and where it was taken if the photo says
- **Edit**: rotate, flip, crop and adjust brightness, contrast and saturation, then
  save the result as a new JPG. The original file is never changed
- **Save as JPG** for one photo, **Save all as JPG** for every HEIC photo that is open,
  and **Save as MP4** for HEVC videos, so the files work everywhere else
- After installing on Windows, HEIC files offer **Open with > HEIC Viewer**, and
  File Explorer shows each HEIC photo as a thumbnail instead of an icon

## Download (Windows)

Go to the [Releases](../../releases/latest) page and download
`HEIC-Viewer-Setup-<version>.exe`, then run it.

The installer is not code-signed, so Windows shows a blue "Windows protected your PC"
box the first time. Choose **More info**, then **Run anyway**.

`HEIC-Viewer-Portable-<version>.exe` on the same page runs without installing, but
starts more slowly and adds neither the "Open with" entry nor the Explorer thumbnails.

If Explorer still shows icons for HEIC files after installing, switch the folder to a
view with thumbnails (**View > Large icons**), and check that **Always show icons, never
thumbnails** is off in Explorer's folder options.

## Keyboard

| Key | Action |
| --- | --- |
| `Ctrl+O` / `Cmd+O` | Open photos |
| `Ctrl+Shift+O` / `Cmd+Shift+O` | Open folder |
| `←` `→` | Previous / next |
| `+` `-` `0` | Zoom in / out / fit |
| `I` | Show or hide details |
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

The Explorer thumbnail extension is a small C++ DLL in `native/thumbnail`. The Windows
installer picks it up from `native/thumbnail/dist/HeicThumbnail.dll`, so build it
before packaging, with Visual Studio's C++ tools and vcpkg:

```bash
cmake -S native/thumbnail -B native/thumbnail/build -A x64 -DCMAKE_TOOLCHAIN_FILE=%VCPKG_ROOT%/scripts/buildsystems/vcpkg.cmake -DVCPKG_TARGET_TRIPLET=x64-windows-static
cmake --build native/thumbnail/build --config Release
```

Then copy `native/thumbnail/build/Release/HeicThumbnail.dll` into `native/thumbnail/dist/`.

## How it works

Electron and React. HEIC photos are decoded by libheif (as WebAssembly) on background
threads so the window stays responsive; videos are probed, thumbnailed and, when
needed, converted with a bundled ffmpeg. Decoded files are cached in the app's data
folder, capped at 2 GB.

Thumbnails in File Explorer come from a separate piece: a thumbnail provider DLL that
Explorer itself loads, which decodes the photo with libheif and libde265. The installer
registers it for the current user and the uninstaller removes it.

Saved JPG copies contain the picture only; camera details such as the date taken and
location are not copied across.

## Licence

MIT. The bundled ffmpeg build is GPL-licensed; see `node_modules/ffmpeg-static`. The
Explorer thumbnail DLL links libheif and libde265, both LGPL-3.0; it is built from the
sources in `native/thumbnail` by the workflow in `.github/workflows`.
