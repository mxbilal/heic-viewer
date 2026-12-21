import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import { basename, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import convert from "heic-convert";
import { BrowserWindow, app, dialog, ipcMain, net, protocol, shell } from "electron";

/**
 * Where decoded JPEGs are cached. HEIC decoding is the slow step, so each file is
 * decoded once per (path, size, mtime) and reused until it changes on disk.
 */
const CACHE_DIR = join(os.tmpdir(), "heic-viewer-cache");

/**
 * Paths the `media://` protocol is allowed to serve. The renderer can ask for any
 * URL, so without this an injected `media://` link could read an arbitrary file.
 * Only files the user actually opened, and the JPEGs we decode from them, go in here.
 */
const servable = new Set<string>();

const HEIC = /\.(heic|heif)$/i;
const PLAIN_IMAGE = /\.(jpe?g|png|gif|webp|bmp)$/i;
const VIDEO = /\.(mov|mp4|m4v|hevc)$/i;

type MediaKind = "image" | "video" | "unsupported";

type MediaItem = {
	path: string;
	name: string;
	kind: MediaKind;
	isHeic: boolean;
	/** A media:// URL the renderer can show, or null if it could not be prepared. */
	previewUrl: string | null;
	error?: string;
};

protocol.registerSchemesAsPrivileged([
	{
		scheme: "media",
		privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
	},
]);

function kindOf(path: string): MediaKind {
	if (HEIC.test(path) || PLAIN_IMAGE.test(path)) return "image";
	if (VIDEO.test(path)) return "video";
	return "unsupported";
}

function mediaUrl(absolutePath: string): string {
	servable.add(absolutePath);
	return `media://file/${Buffer.from(absolutePath).toString("base64url")}`;
}

async function cachedJpegFor(filePath: string): Promise<string> {
	await fs.mkdir(CACHE_DIR, { recursive: true });
	const stat = await fs.stat(filePath);
	const key = createHash("sha1")
		.update(`${filePath}:${stat.size}:${stat.mtimeMs}`)
		.digest("hex");
	const out = join(CACHE_DIR, `${key}.jpg`);
	try {
		await fs.access(out);
	} catch {
		const input = await fs.readFile(filePath);
		// heic-convert types want an ArrayBuffer; a Node Buffer works at runtime (it is a
		// Uint8Array), so pass it through the type the library annotates.
		const jpeg = await convert({
			buffer: input as unknown as ArrayBuffer,
			format: "JPEG",
			quality: 0.92,
		});
		await fs.writeFile(out, Buffer.from(jpeg));
	}
	return out;
}

async function prepare(filePath: string): Promise<MediaItem> {
	const name = basename(filePath);
	const kind = kindOf(filePath);
	const isHeic = HEIC.test(filePath);
	const base: MediaItem = { path: filePath, name, kind, isHeic, previewUrl: null };

	if (kind === "image") {
		try {
			const shown = isHeic ? await cachedJpegFor(filePath) : filePath;
			return { ...base, previewUrl: mediaUrl(shown) };
		} catch (err) {
			return { ...base, error: err instanceof Error ? err.message : String(err) };
		}
	}

	// Video playback (HEVC transcode) lands in the next step; list it for now so the
	// gallery shows the whole folder rather than silently dropping the clips.
	if (kind === "video") return base;
	return base;
}

function createWindow(): void {
	const win = new BrowserWindow({
		width: 1180,
		height: 820,
		minWidth: 720,
		minHeight: 520,
		show: false,
		backgroundColor: "#0e0f13",
		titleBarStyle: "hiddenInset",
		webPreferences: {
			preload: join(__dirname, "../preload/index.mjs"),
			sandbox: false,
		},
	});

	win.on("ready-to-show", () => win.show());

	win.webContents.setWindowOpenHandler(({ url }) => {
		shell.openExternal(url);
		return { action: "deny" };
	});

	if (process.env.ELECTRON_RENDERER_URL) {
		win.loadURL(process.env.ELECTRON_RENDERER_URL);
	} else {
		win.loadFile(join(__dirname, "../renderer/index.html"));
	}
}

app.whenReady().then(() => {
	protocol.handle("media", (request) => {
		const encoded = request.url.slice("media://file/".length).replace(/\/$/, "");
		let target: string;
		try {
			target = Buffer.from(encoded, "base64url").toString("utf8");
		} catch {
			return new Response("bad request", { status: 400 });
		}
		const insideCache = target.startsWith(CACHE_DIR);
		if (!servable.has(target) && !insideCache) {
			return new Response("forbidden", { status: 403 });
		}
		return net.fetch(pathToFileURL(target).toString());
	});

	ipcMain.handle("open-dialog", async () => {
		const result = await dialog.showOpenDialog({
			properties: ["openFile", "multiSelections"],
			filters: [
				{ name: "Photos & videos", extensions: ["heic", "heif", "jpg", "jpeg", "png", "mov", "mp4", "m4v"] },
			],
		});
		return result.canceled ? [] : result.filePaths;
	});

	ipcMain.handle("open-folder", async () => {
		const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
		if (result.canceled || !result.filePaths[0]) return [];
		const dir = result.filePaths[0];
		const entries = await fs.readdir(dir);
		return entries
			.filter((e) => kindOf(e) !== "unsupported")
			.map((e) => join(dir, e))
			.sort();
	});

	ipcMain.handle("load-media", async (_event, filePath: string) => prepare(filePath));

	/**
	 * Files the app was asked to open at launch: those passed on the command line
	 * (Windows "Open with"), and HV_OPEN, a comma-separated list used for testing.
	 */
	ipcMain.handle("initial-paths", () => {
		const fromEnv = (process.env.HV_OPEN ?? "").split(",").filter(Boolean);
		const fromArgv = process.argv
			.slice(1)
			.filter((a) => kindOf(a) !== "unsupported");
		return [...fromEnv, ...fromArgv];
	});

	ipcMain.handle("save-as-jpg", async (_event, filePath: string) => {
		const jpeg = await cachedJpegFor(filePath);
		const suggested = `${basename(filePath, extname(filePath))}.jpg`;
		const result = await dialog.showSaveDialog({ defaultPath: suggested });
		if (result.canceled || !result.filePath) return null;
		await fs.copyFile(jpeg, result.filePath);
		return result.filePath;
	});

	createWindow();

	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) createWindow();
	});
});

app.on("window-all-closed", () => {
	if (process.platform !== "darwin") app.quit();
});
