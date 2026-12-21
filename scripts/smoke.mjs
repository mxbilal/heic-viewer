/**
 * End-to-end check of the real app: launches it, opens the fixture folder, and makes
 * sure a HEIC photo decodes, a damaged file is reported, and an HEVC video plays
 * both as the machine would naturally play it and through the H.264 conversion. Then
 * opens one photo on its own and checks its folder, its details and the editor.
 *
 *   node scripts/smoke.mjs                   the development build in ./out
 *   node scripts/smoke.mjs --app <path>      a packaged app's executable
 *
 * Exits non-zero on the first failure. Used by CI on Windows, where it is the only
 * proof the packaged app works on a machine without HEVC support.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = path.join(root, "test", "fixtures");
const appFlag = process.argv.indexOf("--app");
const executablePath = appFlag > 0 ? path.resolve(process.argv[appFlag + 1]) : undefined;

/** Polls a page-side condition. (The app's content policy forbids Playwright's own waitForFunction.) */
async function until(win, what, condition, timeout = 60_000) {
	const deadline = Date.now() + timeout;
	for (;;) {
		if (await win.evaluate(condition)) return;
		if (Date.now() > deadline) throw new Error(`timed out waiting for: ${what}`);
		await win.waitForTimeout(150);
	}
}

async function launch(extraEnv) {
	// A fresh profile, so the run never passes thanks to a cache from an earlier one.
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), "heic-viewer-smoke-"));
	const app = await electron.launch({
		executablePath,
		args: [...(executablePath ? [] : [root]), `--user-data-dir=${profile}`],
		env: { ...process.env, HV_OPEN: fixtures, ...extraEnv },
	});
	const win = await app.firstWindow();
	const errors = [];
	win.on("pageerror", (err) => errors.push(err.message));
	return { app, win, errors };
}

async function playVideo(win, label) {
	await win.locator(".tile", { hasText: "clip.mov" }).click();
	await until(win, `${label}: video playing with a picture`, () => {
		const video = document.querySelector("video.video");
		return Boolean(video && video.readyState >= 2 && video.videoWidth > 0);
	}, 120_000);
	const info = await win.evaluate(() => {
		const video = document.querySelector("video.video");
		return `${video.videoWidth}x${video.videoHeight}, ${video.duration.toFixed(1)}s`;
	});
	console.log(`ok  ${label}: ${info}`);
}

async function main() {
	console.log(`app: ${executablePath ?? "development build"}`);

	let { app, win, errors } = await launch({});
	try {
		await until(win, "three tiles listed", () => document.querySelectorAll(".tile").length === 3);
		await until(win, "every tile settled", () => document.querySelectorAll(".tile--loading").length === 0);
		console.log("ok  folder opened, 3 items listed");

		await until(win, "HEIC thumbnail decoded", () => {
			const tile = [...document.querySelectorAll(".tile")].find((t) => t.title === "photo.heic");
			const img = tile?.querySelector("img");
			return Boolean(img && img.complete && img.naturalWidth > 0);
		});
		console.log("ok  HEIC thumbnail decoded");

		// A stylesheet that failed to load or lost rules still passes every check above,
		// so measure the thumbnail as it is drawn.
		const thumb = await win.evaluate(() => {
			const tile = [...document.querySelectorAll(".tile")].find((t) => t.title === "photo.heic");
			const box = tile.querySelector("img").getBoundingClientRect();
			return { width: Math.round(box.width), height: Math.round(box.height) };
		});
		if (thumb.width < 120 || Math.abs(thumb.width - thumb.height) > 2) {
			throw new Error(`gallery layout is broken: thumbnail drawn at ${thumb.width}x${thumb.height}`);
		}
		console.log(`ok  gallery laid out, thumbnails ${thumb.width}px square`);

		const failed = await win.locator(".tile--failed").evaluateAll((tiles) => tiles.map((t) => t.title));
		if (failed.join() !== "broken.heic") throw new Error(`expected only broken.heic to fail, got: ${failed}`);
		console.log("ok  damaged file reported, nothing else failed");

		await until(win, "video poster made", () => {
			const tile = [...document.querySelectorAll(".tile")].find((t) => t.title === "clip.mov");
			const img = tile?.querySelector("img");
			return Boolean(img && img.complete && img.naturalWidth > 0);
		});
		console.log("ok  video poster frame extracted (bundled ffmpeg runs)");

		await win.locator(".tile", { hasText: "photo.heic" }).click();
		await until(win, "full-size photo shown", () => {
			const img = document.querySelector(".zoom__img:not(.zoom__img--preview)");
			return Boolean(img && img.complete && img.naturalWidth > 0);
		});
		console.log(`ok  photo opened full size: ${await win.locator(".viewer__meta").innerText()}`);

		const shown = await win.evaluate(() => {
			const photo = document.querySelector(".zoom__img:not(.zoom__img--preview)").getBoundingClientRect();
			const bar = document.querySelector(".viewer__bar").getBoundingClientRect();
			const controls = document.querySelector(".zoom__controls").getBoundingClientRect();
			return {
				height: Math.round(photo.height),
				belowBar: photo.top >= bar.bottom,
				clearOfControls: photo.bottom <= controls.top,
				controlsOnScreen: controls.bottom <= window.innerHeight,
			};
		});
		if (shown.height < 200 || !shown.belowBar || !shown.clearOfControls || !shown.controlsOnScreen) {
			throw new Error(`viewer layout is broken: ${JSON.stringify(shown)}`);
		}
		await win.locator('button[aria-label="Zoom in"]').click();
		await until(win, "photo zoomed in", () => document.querySelector(".zoom__level").textContent === "1.5×");
		await win.keyboard.press("Escape");
		await until(win, "zoom reset by Esc", () => document.querySelector(".zoom__level").textContent === "Fit");
		console.log(`ok  viewer laid out, photo ${shown.height}px tall, zoom works`);
		await win.keyboard.press("Escape");
		await until(win, "viewer closed", () => !document.querySelector(".viewer"));

		await playVideo(win, "HEVC video, as this machine plays it");
		if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
	} finally {
		await app.close();
	}

	({ app, win, errors } = await launch({ HV_FORCE_TRANSCODE: "1" }));
	try {
		await until(win, "tiles listed", () => document.querySelectorAll(".tile").length === 3);
		await playVideo(win, "HEVC video, converted to H.264");
		if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
	} finally {
		await app.close();
	}

	// One photo opened on its own, as a double-click in the file manager does: the rest of
	// its folder comes with it, and its details and the editor work.
	const photo = path.join(fixtures, "photo.heic");
	const edited = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "heic-viewer-edit-")), "edited.jpg");
	({ app, win, errors } = await launch({ HV_OPEN: photo }));
	try {
		await until(win, "the opened photo shown full size", () => {
			const img = document.querySelector(".zoom__img:not(.zoom__img--preview)");
			return Boolean(img && img.complete && img.naturalWidth > 0);
		});
		const meta = await win.locator(".viewer__meta").innerText();
		if (!/3 of 3/.test(meta)) throw new Error(`the folder was not listed with the photo: "${meta}"`);
		if ((await win.locator(".viewer__nav--prev").count()) !== 1) throw new Error("no previous arrow");
		await win.locator(".viewer__nav--prev").click();
		await until(win, "previous arrow moved to the clip", () => document.querySelector(".viewer__name").textContent === "clip.mov");
		await win.keyboard.press("ArrowRight");
		await until(win, "right arrow key moved back", () => document.querySelector(".viewer__name").textContent === "photo.heic");
		console.log(`ok  one photo opened with its folder: ${meta.replace(/\s+/g, " ")}`);

		await win.keyboard.press("i");
		await until(win, "details listed", () => /File/.test(document.querySelector(".panel--details")?.textContent ?? ""));
		const details = (await win.locator(".panel--details").innerText()).replace(/\n/g, " | ");
		if (!details.includes("1,600 × 1,200") || !details.includes(fixtures)) {
			throw new Error(`details are incomplete: ${details}`);
		}
		console.log("ok  details show the photo's size, file and folder");
		await win.keyboard.press("i");

		await until(win, "photo shown again", () => {
			const img = document.querySelector(".zoom__img:not(.zoom__img--preview)");
			return Boolean(img && img.complete && img.naturalWidth > 0);
		});
		await win.locator('button[title="Rotate, crop and adjust"]').click();
		await until(win, "editor open", () => Boolean(document.querySelector(".crop")));
		await win.locator('button[title="Rotate right"]').click();
		await until(win, "photo turned", () => document.querySelector(".panel__figure").textContent === "1,200 × 1,600");
		await app.evaluate(({ dialog }, target) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
		}, edited);
		await win.locator("button", { hasText: "Save a copy" }).click();
		await until(win, "edited copy saved", () => /Saved edited copy/.test(document.querySelector(".toast")?.textContent ?? ""));
		// A JPEG says its size in the frame header: FF C0 or FF C2, then height and width.
		const jpeg = fs.readFileSync(edited);
		let size = "unknown";
		for (let i = 2; i < jpeg.length - 9; ) {
			if (jpeg[i] !== 0xff) break;
			const marker = jpeg[i + 1];
			if (marker === 0xc0 || marker === 0xc2) {
				size = `${jpeg.readUInt16BE(i + 7)}x${jpeg.readUInt16BE(i + 5)}`;
				break;
			}
			i += 2 + jpeg.readUInt16BE(i + 2);
		}
		if (size !== "1200x1600") throw new Error(`the edited copy is ${size}, expected 1200x1600`);
		console.log(`ok  edited copy saved, turned to ${size}`);
		if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
	} finally {
		await app.close();
	}

	console.log("smoke test passed");
}

main().catch((err) => {
	console.error(`FAILED: ${err.message}`);
	process.exit(1);
});
