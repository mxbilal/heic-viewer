import fs from "node:fs/promises";
import { basename, join } from "node:path";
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

/**
 * Turns whatever the user opened or dropped — files, folders, or a mix — into the list
 * of photos and videos to show. Folders are searched for media; other files are counted
 * as skipped so the window can say so.
 */
export async function expand(paths: string[]): Promise<ExpandResult> {
	const found: string[] = [];
	let skipped = 0;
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
	return { items, skipped };
}
