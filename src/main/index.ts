import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, sep } from "node:path";
import {
	BrowserWindow,
	Menu,
	type MenuItemConstructorOptions,
	app,
	dialog,
	ipcMain,
	nativeImage,
	nativeTheme,
	protocol,
	shell,
} from "electron";
import type {
	Details,
	ExpandResult,
	ExportResult,
	MenuCommand,
	Prepared,
	SaveResult,
	TranscodeResult,
} from "../shared/types";
import { CACHE_DIR, cachePath, exists, pruneCache } from "./cache";
import { details } from "./details";
import { PHOTO_EXTENSIONS, VIDEO_EXTENSIONS, expand, isHeic, kindOf } from "./files";
import { decodeHeic, pendingFull } from "./heicPool";
import { Cancelled, cancelAllConversions, cancelConversion, poster, probe, toMp4 } from "./video";

const isMac = process.platform === "darwin";

/**
 * Paths the `media://` protocol is allowed to serve. The renderer can ask for any
 * URL, so without this an injected `media://` link could read an arbitrary file.
 * Only files the user actually opened go in here; the cache folder is always allowed.
 */
const servable = new Set<string>();

/** Files the window has listed. Requests to read or describe a file are limited to these. */
const listed = new Set<string>();

protocol.registerSchemesAsPrivileged([
	{
		scheme: "media",
		privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
	},
]);

function mediaUrl(absolutePath: string): string {
	servable.add(absolutePath);
	return `media://file/${Buffer.from(absolutePath).toString("base64url")}`;
}

const MIME: Record<string, string> = {
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".png": "image/png",
	".gif": "image/gif",
	".webp": "image/webp",
	".bmp": "image/bmp",
	".avif": "image/avif",
	// QuickTime files are served as MP4: the two containers are close enough for the
	// player to read, and it refuses the QuickTime type outright.
	".mov": "video/mp4",
	".mp4": "video/mp4",
	".m4v": "video/mp4",
};

/** Wraps a file stream for a Response, tolerating the reader going away mid-file. */
function webStream(path: string, range?: { start: number; end: number }): ReadableStream<Uint8Array> {
	const file = createReadStream(path, range);
	return new ReadableStream<Uint8Array>({
		start(controller) {
			file.on("data", (chunk) => {
				try {
					controller.enqueue(new Uint8Array(chunk as Buffer));
					if ((controller.desiredSize ?? 1) <= 0) file.pause();
				} catch {
					file.destroy(); // The player cancelled this request (a seek, or the view closed).
				}
			});
			file.on("end", () => {
				try {
					controller.close();
				} catch {
					// Already cancelled.
				}
			});
			file.on("error", (err) => {
				try {
					controller.error(err);
				} catch {
					// Already cancelled.
				}
			});
		},
		pull() {
			file.resume();
		},
		cancel() {
			file.destroy();
		},
	});
}

/** Serves a local file, honouring Range requests so videos can seek. */
async function serve(target: string, request: Request): Promise<Response> {
	// A photo opened while its full-size JPEG is still being written waits for it here.
	await pendingFull(target)?.catch(() => {});

	let size: number;
	try {
		size = (await fs.stat(target)).size;
	} catch {
		return new Response("not found", { status: 404 });
	}
	const headers: Record<string, string> = {
		"Content-Type": MIME[extname(target).toLowerCase()] ?? "application/octet-stream",
		"Accept-Ranges": "bytes",
	};

	const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
	if (range && (range[1] || range[2])) {
		// "bytes=-500" means the last 500 bytes.
		const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
		const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
		if (start > end || start >= size) {
			return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
		}
		return new Response(webStream(target, { start, end }), {
			status: 206,
			headers: {
				...headers,
				"Content-Range": `bytes ${start}-${end}/${size}`,
				"Content-Length": String(end - start + 1),
			},
		});
	}
	return new Response(webStream(target), {
		status: 200,
		headers: { ...headers, "Content-Length": String(size) },
	});
}

/** Limits how many ffmpeg poster jobs run at once, so a folder of clips stays light. */
let posterSlots = 2;
const posterWaiters: (() => void)[] = [];
async function withPosterSlot<T>(work: () => Promise<T>): Promise<T> {
	if (posterSlots === 0) await new Promise<void>((resolve) => posterWaiters.push(resolve));
	else posterSlots--;
	try {
		return await work();
	} finally {
		const next = posterWaiters.shift();
		if (next) next();
		else posterSlots++;
	}
}

/** A small JPEG of an ordinary image, made by the operating system. Null if it cannot. */
async function systemThumbnail(path: string): Promise<string | null> {
	try {
		const out = await cachePath(path, ".thumb.jpg");
		if (await exists(out)) return out;
		const image = await nativeImage.createThumbnailFromPath(path, { width: 640, height: 640 });
		if (image.isEmpty()) return null;
		await fs.writeFile(`${out}.part`, image.toJPEG(82));
		await fs.rename(`${out}.part`, out);
		return out;
	} catch {
		return null;
	}
}

const DAMAGED = "The file looks damaged or incomplete. Try copying it from the iPhone again.";

/** Gets one item ready to show: decodes a HEIC, or reads a video's details and poster. */
async function prepare(path: string, urgent: boolean): Promise<Prepared> {
	const detail = (err: unknown) => (err instanceof Error ? err.message : String(err));
	try {
		await fs.access(path);
	} catch {
		return { ok: false, error: "This file is no longer where it was. It may have been moved or deleted." };
	}

	if (kindOf(path) === "video") {
		try {
			const info = await probe(path);
			if (!info.codec) return { ok: false, error: DAMAGED, detail: "no video stream found" };
			const still = await withPosterSlot(() => poster(path));
			return {
				ok: true,
				thumbUrl: still ? mediaUrl(still) : null,
				fullUrl: mediaUrl(path),
				video: info,
			};
		} catch (err) {
			return { ok: false, error: DAMAGED, detail: detail(err) };
		}
	}

	if (isHeic(path)) {
		try {
			const handle = await decodeHeic(path, urgent);
			await handle.thumb;
			return { ok: true, thumbUrl: mediaUrl(handle.thumbPath), fullUrl: mediaUrl(handle.fullPath) };
		} catch (err) {
			return { ok: false, error: DAMAGED, detail: detail(err) };
		}
	}

	const thumb = await systemThumbnail(path);
	return { ok: true, thumbUrl: mediaUrl(thumb ?? path), fullUrl: mediaUrl(path) };
}

/** A path in `dir` for `name` that does not overwrite anything already there. */
async function freePath(dir: string, name: string): Promise<string> {
	const ext = extname(name);
	const stem = basename(name, ext);
	let candidate = join(dir, name);
	for (let n = 2; await exists(candidate); n++) candidate = join(dir, `${stem} (${n})${ext}`);
	return candidate;
}

let mainWindow: BrowserWindow | null = null;
/** True once the window has asked for its initial files; before that, opens are queued. */
let windowListening = false;
const queuedOpens: string[] = [];

/** Shows files the operating system asked us to open (double-click, "Open with", dock drop). */
function openPaths(paths: string[]): void {
	if (paths.length === 0) return;
	if (mainWindow && windowListening) {
		mainWindow.webContents.send("open-paths", paths);
		if (mainWindow.isMinimized()) mainWindow.restore();
		mainWindow.focus();
	} else {
		queuedOpens.push(...paths);
		if (app.isReady() && !mainWindow) createWindow();
	}
}

/** File arguments from a command line, ignoring Chromium/Electron switches. */
function pathsFromArgv(argv: string[]): string[] {
	// In development argv[1] is the project folder itself, not something to open.
	if (!app.isPackaged) return [];
	// Explorer always passes full paths; anything else is a switch or a stray argument.
	return argv.slice(1).filter((arg) => !arg.startsWith("-") && isAbsolute(arg));
}

function sendMenu(command: MenuCommand): void {
	mainWindow?.webContents.send("menu", command);
}

function buildMenu(): Menu | null {
	// Windows and Linux get no menu bar: the window's own buttons cover everything,
	// and the default Electron menu is noise in a photo viewer.
	if (!isMac) return null;
	const template: MenuItemConstructorOptions[] = [
		{ role: "appMenu" },
		{
			label: "File",
			submenu: [
				{ label: "Open Photos…", accelerator: "Cmd+O", click: () => sendMenu("open-files") },
				{ label: "Open Folder…", accelerator: "Shift+Cmd+O", click: () => sendMenu("open-folder") },
				{ type: "separator" },
				{ role: "close" },
			],
		},
		{ role: "editMenu" },
		{ label: "View", submenu: [{ role: "togglefullscreen" }] },
		{ role: "windowMenu" },
	];
	return Menu.buildFromTemplate(template);
}

function createWindow(): void {
	windowListening = false;
	const win = new BrowserWindow({
		width: 1180,
		height: 800,
		minWidth: 640,
		minHeight: 480,
		show: false,
		title: "HEIC Viewer",
		backgroundColor: "#141415",
		...(isMac ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 18, y: 21 } } : {}),
		webPreferences: {
			preload: join(__dirname, "../preload/index.mjs"),
			sandbox: false,
		},
	});
	mainWindow = win;

	win.on("ready-to-show", () => win.show());
	win.on("closed", () => {
		if (mainWindow === win) mainWindow = null;
	});

	win.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https?:/.test(url)) shell.openExternal(url);
		return { action: "deny" };
	});
	// A file dropped outside our drop handler must not replace the app with that file.
	win.webContents.on("will-navigate", (event) => event.preventDefault());

	if (process.env.ELECTRON_RENDERER_URL) {
		win.loadURL(process.env.ELECTRON_RENDERER_URL);
	} else {
		win.loadFile(join(__dirname, "../renderer/index.html"));
	}
}

// The installed app keeps one window: opening another photo from Explorer adds it to
// the window that is already there instead of starting a second copy.
const primary = !app.isPackaged || app.requestSingleInstanceLock();
if (!primary) {
	app.quit();
} else {
	app.on("second-instance", (_event, argv) => {
		openPaths(pathsFromArgv(argv));
		if (mainWindow) {
			if (mainWindow.isMinimized()) mainWindow.restore();
			mainWindow.focus();
		}
	});
}

// macOS delivers files through this event rather than the command line, and may do so
// before the app is ready.
app.on("open-file", (event, path) => {
	event.preventDefault();
	openPaths([path]);
});

app.whenReady().then(() => {
	if (!primary) return;
	nativeTheme.themeSource = "dark";
	Menu.setApplicationMenu(buildMenu());
	pruneCache().catch(() => {});

	protocol.handle("media", (request) => {
		const encoded = new URL(request.url).pathname.replace(/^\/+|\/+$/g, "");
		const target = Buffer.from(encoded, "base64url").toString("utf8");
		if (!servable.has(target) && !target.startsWith(CACHE_DIR + sep)) {
			return new Response("forbidden", { status: 403 });
		}
		return serve(target, request);
	});

	const parentOf = (event: Electron.IpcMainInvokeEvent) =>
		BrowserWindow.fromWebContents(event.sender) ?? undefined;

	ipcMain.handle("pick-files", async (event): Promise<string[]> => {
		const options: Electron.OpenDialogOptions = {
			title: "Open photos",
			properties: ["openFile", "multiSelections"],
			filters: [
				{ name: "Photos and videos", extensions: [...PHOTO_EXTENSIONS, ...VIDEO_EXTENSIONS] },
				{ name: "All files", extensions: ["*"] },
			],
		};
		const parent = parentOf(event);
		const result = parent
			? await dialog.showOpenDialog(parent, options)
			: await dialog.showOpenDialog(options);
		return result.canceled ? [] : result.filePaths;
	});

	ipcMain.handle("pick-folder", async (event): Promise<string[]> => {
		const options: Electron.OpenDialogOptions = { title: "Open folder", properties: ["openDirectory"] };
		const parent = parentOf(event);
		const result = parent
			? await dialog.showOpenDialog(parent, options)
			: await dialog.showOpenDialog(options);
		return result.canceled ? [] : result.filePaths;
	});

	ipcMain.handle("expand-paths", async (_event, paths: string[]): Promise<ExpandResult> => {
		const result = await expand(paths);
		for (const item of result.items) listed.add(item.path);
		return result;
	});

	ipcMain.handle("details", (_event, path: string): Promise<Details | null> =>
		listed.has(path) ? details(path) : Promise.resolve(null),
	);

	/**
	 * The bytes of a photo in a form the window can draw onto a canvas for editing:
	 * the decoded JPEG for a HEIC, the file itself for anything else.
	 */
	ipcMain.handle("read-image", async (_event, path: string): Promise<Uint8Array | null> => {
		if (!listed.has(path) || kindOf(path) !== "image") return null;
		try {
			if (!isHeic(path)) return await fs.readFile(path);
			const handle = await decodeHeic(path, true);
			await handle.full;
			return await fs.readFile(handle.fullPath);
		} catch {
			return null;
		}
	});

	/** Saves an edited photo as a new JPG. The original is never written to. */
	ipcMain.handle("save-edited", async (event, path: string, jpeg: Uint8Array): Promise<SaveResult> => {
		const options: Electron.SaveDialogOptions = {
			title: "Save edited copy",
			defaultPath: await freePath(dirname(path), `${basename(path, extname(path))} (edited).jpg`),
			filters: [{ name: "JPEG image", extensions: ["jpg"] }],
		};
		const parent = parentOf(event);
		const result = parent
			? await dialog.showSaveDialog(parent, options)
			: await dialog.showSaveDialog(options);
		if (result.canceled || !result.filePath) return { status: "cancelled" };
		try {
			await fs.writeFile(result.filePath, jpeg);
			return { status: "saved", path: result.filePath };
		} catch (err) {
			return { status: "error", error: err instanceof Error ? err.message : String(err) };
		}
	});

	ipcMain.handle("prepare", (_event, path: string, urgent: boolean): Promise<Prepared> =>
		prepare(path, urgent),
	);

	/**
	 * Files to show at launch: those passed on the command line (Windows "Open with"),
	 * anything the system asked for while starting, and HV_OPEN, a comma-separated list
	 * used by the automated checks.
	 */
	ipcMain.handle("initial-paths", (): string[] => {
		windowListening = true;
		const fromEnv = (process.env.HV_OPEN ?? "").split(",").filter(Boolean);
		return [...fromEnv, ...pathsFromArgv(process.argv), ...queuedOpens.splice(0)];
	});

	ipcMain.handle("save-as-jpg", async (event, path: string): Promise<SaveResult> => {
		const options: Electron.SaveDialogOptions = {
			title: "Save as JPG",
			defaultPath: join(dirname(path), `${basename(path, extname(path))}.jpg`),
			filters: [{ name: "JPEG image", extensions: ["jpg"] }],
		};
		const parent = parentOf(event);
		const result = parent
			? await dialog.showSaveDialog(parent, options)
			: await dialog.showSaveDialog(options);
		if (result.canceled || !result.filePath) return { status: "cancelled" };
		try {
			const handle = await decodeHeic(path, true);
			await handle.full;
			await fs.copyFile(handle.fullPath, result.filePath);
			return { status: "saved", path: result.filePath };
		} catch (err) {
			return { status: "error", error: err instanceof Error ? err.message : String(err) };
		}
	});

	ipcMain.handle("export-jpgs", async (event, paths: string[]): Promise<ExportResult> => {
		const options: Electron.OpenDialogOptions = {
			title: "Choose where to save the JPG copies",
			buttonLabel: "Save here",
			properties: ["openDirectory", "createDirectory"],
		};
		const parent = parentOf(event);
		const result = parent
			? await dialog.showOpenDialog(parent, options)
			: await dialog.showOpenDialog(options);
		const dir = result.filePaths[0];
		if (result.canceled || !dir) return { status: "cancelled" };

		// Queue every decode up front so the worker pool runs them side by side.
		const jobs = paths.map((path) => ({ path, handle: decodeHeic(path) }));
		let saved = 0;
		let failed = 0;
		for (const job of jobs) {
			try {
				const handle = await job.handle;
				await handle.full;
				const name = `${basename(job.path, extname(job.path))}.jpg`;
				await fs.copyFile(handle.fullPath, await freePath(dir, name));
				saved++;
			} catch {
				failed++;
			}
			event.sender.send("export-progress", { done: saved + failed, total: jobs.length });
		}
		return { status: "saved", dir, saved, failed };
	});

	ipcMain.handle("transcode", async (event, path: string): Promise<TranscodeResult> => {
		try {
			const out = await toMp4(path, (percent) => {
				if (!event.sender.isDestroyed()) event.sender.send("transcode-progress", { path, percent });
			});
			return { status: "ready", url: mediaUrl(out) };
		} catch (err) {
			if (err instanceof Cancelled) return { status: "cancelled" };
			return { status: "error", error: err instanceof Error ? err.message : String(err) };
		}
	});

	ipcMain.handle("cancel-transcode", (_event, path: string) => cancelConversion(path));

	ipcMain.handle("save-as-mp4", async (event, path: string): Promise<SaveResult> => {
		const options: Electron.SaveDialogOptions = {
			title: "Save as MP4",
			defaultPath: join(dirname(path), `${basename(path, extname(path))}.mp4`),
			filters: [{ name: "MP4 video", extensions: ["mp4"] }],
		};
		const parent = parentOf(event);
		const result = parent
			? await dialog.showSaveDialog(parent, options)
			: await dialog.showSaveDialog(options);
		if (result.canceled || !result.filePath) return { status: "cancelled" };
		try {
			const out = await toMp4(path, (percent) => {
				if (!event.sender.isDestroyed()) event.sender.send("transcode-progress", { path, percent });
			});
			await fs.copyFile(out, result.filePath);
			return { status: "saved", path: result.filePath };
		} catch (err) {
			if (err instanceof Cancelled) return { status: "cancelled" };
			return { status: "error", error: err instanceof Error ? err.message : String(err) };
		}
	});

	/** True when HV_FORCE_TRANSCODE is set: skips native playback so the conversion path can be exercised. */
	ipcMain.handle("force-transcode", (): boolean => Boolean(process.env.HV_FORCE_TRANSCODE));

	ipcMain.handle("show-in-folder", (_event, path: string) => shell.showItemInFolder(path));

	createWindow();

	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) createWindow();
	});
});

app.on("before-quit", () => cancelAllConversions());

app.on("window-all-closed", () => {
	if (!isMac) app.quit();
});
