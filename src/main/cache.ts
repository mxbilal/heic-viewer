import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { join } from "node:path";
import { app } from "electron";

/** Decoded photos and converted videos are kept so each file is only processed once. */
export const CACHE_DIR = join(app.getPath("userData"), "media-cache");

/** Bump when the files written to the cache change shape, so old entries are ignored. */
const CACHE_VERSION = "2";
const CACHE_LIMIT_BYTES = 2 * 1024 ** 3;

/**
 * Cache file path for a source file. The key includes size and modified time, so an
 * edited or replaced file is decoded again rather than served stale.
 */
export async function cachePath(source: string, suffix: string): Promise<string> {
	const stat = await fs.stat(source);
	const key = createHash("sha1")
		.update(`${CACHE_VERSION}:${source}:${stat.size}:${stat.mtimeMs}`)
		.digest("hex");
	return join(CACHE_DIR, `${key}${suffix}`);
}

export async function exists(path: string): Promise<boolean> {
	try {
		await fs.access(path);
		return true;
	} catch {
		return false;
	}
}

/** Deletes the oldest cache files until the cache fits its size limit. Runs at launch. */
export async function pruneCache(): Promise<void> {
	await fs.mkdir(CACHE_DIR, { recursive: true });
	const names = await fs.readdir(CACHE_DIR);
	const files: { path: string; size: number; mtimeMs: number }[] = [];
	for (const name of names) {
		const path = join(CACHE_DIR, name);
		try {
			const stat = await fs.stat(path);
			if (name.includes(".part")) {
				// Leftovers from work interrupted by quitting the app. Recent ones are
				// left alone: they may be files being written right now.
				if (Date.now() - stat.mtimeMs > 60 * 60 * 1000) await fs.rm(path, { force: true });
			} else files.push({ path, size: stat.size, mtimeMs: stat.mtimeMs });
		} catch {
			// Removed by another instance between readdir and stat; nothing to do.
		}
	}
	files.sort((a, b) => b.mtimeMs - a.mtimeMs);
	let total = 0;
	for (const file of files) {
		total += file.size;
		if (total > CACHE_LIMIT_BYTES) await fs.rm(file.path, { force: true });
	}
}
