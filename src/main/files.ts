import fs from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { ExpandResult, MediaItem, MediaKind } from "../shared/types";

const HEIC = /\.(heic|heif)$/i;
const PLAIN_IMAGE = /\.(jpe?g|png|gif|webp|bmp|avif)$/i;
const VIDEO = /\.(mov|mp4|m4v)$/i;

export const PHOTO_EXTENSIONS = ["heic", "heif", "jpg", "jpeg", "png", "gif", "webp", "bmp", "avif"];
export const VIDEO_EXTENSIONS = ["mov", "mp4", "m4v"];

export function isHeic(path: string): boolean {
	return HEIC.test(path);
}

export function kindOf(path: string): MediaKind | null {
	if (HEIC.test(path) || PLAIN_IMAGE.test(path)) return "image";
	if (VIDEO.test(path)) return "video";
	return null;
}

// An iPhone's DCIM folder nests photos one level down (100APPLE, 101APPLE, ...);
// a few more levels covers exports sorted into year/month folders.
const MAX_DEPTH = 5;
const MAX_FILES = 20000;

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

async function walk(dir: string, depth: number, out: string[]): Promise<void> {
	let entries: import("node:fs").Dirent[];
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		return; // A folder we are not allowed to read is skipped, not fatal.
	}
	entries.sort((a, b) => byName.compare(a.name, b.name));
	for (const entry of entries) {
		if (out.length >= MAX_FILES) return;
		if (entry.name.startsWith(".")) continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (depth < MAX_DEPTH) await walk(path, depth + 1, out);
		} else if (kindOf(entry.name)) {
			out.push(path);
		}
	}
}

// Windows and macOS treat "IMG_1.HEIC" and "img_1.heic" as the same file.
const samePath =
	process.platform === "linux"
		? (a: string, b: string) => a === b
		: (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * One file opened on its own, as from a double-click in the file manager: the other
 * photos and videos in its folder are listed with it, so next and previous work.
 */
async function expandWithFolder(path: string): Promise<{ found: string[]; focus: string }> {
	const target = resolve(path);
	const found: string[] = [];
	// Only the folder itself, not the folders inside it.
	await walk(dirname(target), MAX_DEPTH, found);
	const match = found.find((candidate) => samePath(candidate, target));
	// A hidden file, or a folder too large to list in full, still shows the file asked for.
	if (!match) found.unshift(target);
	return { found, focus: match ?? target };
}

/**
 * Turns whatever the user opened or dropped — files, folders, or a mix — into the list
 * of photos and videos to show. Folders are searched for media; other files are counted
 * as skipped so the window can say so.
 */
export async function expand(paths: string[]): Promise<ExpandResult> {
	let found: string[] = [];
	let skipped = 0;
	let focus: string | undefined;
	if (paths.length === 1 && kindOf(paths[0])) {
		try {
			if ((await fs.stat(paths[0])).isFile()) {
				({ found, focus } = await expandWithFolder(paths[0]));
				paths = [];
			}
		} catch {
			// Falls through to the loop below, which counts it as skipped.
		}
	}
	for (const path of paths) {
		try {
			const stat = await fs.stat(path);
			if (stat.isDirectory()) await walk(path, 0, found);
			else if (kindOf(path)) found.push(path);
			else skipped++;
		} catch {
			skipped++;
		}
	}
	const seen = new Set<string>();
	const items: MediaItem[] = [];
	for (const path of found) {
		if (seen.has(path)) continue;
		seen.add(path);
		items.push({
			path,
			name: basename(path),
			kind: kindOf(path) as MediaKind,
			isHeic: isHeic(path),
		});
	}
	return { items, skipped, focus };
}
