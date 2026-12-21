import { type ChildProcess, execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import ffmpegStatic from "ffmpeg-static";
import type { VideoInfo } from "../shared/types";
import { cachePath, exists } from "./cache";

/**
 * Video support through the bundled ffmpeg: reading what a clip is, grabbing a poster
 * frame, and converting HEVC to H.264 for computers that cannot play HEVC themselves.
 */

// In a packaged app the binary is unpacked next to the archive; a program inside
// app.asar cannot be executed.
const FFMPEG = (ffmpegStatic as unknown as string).replace("app.asar", "app.asar.unpacked");

/** Runs ffmpeg to completion. File details and errors arrive on stderr, listings on stdout. */
function ffmpeg(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
	return new Promise((resolve) => {
		execFile(
			FFMPEG,
			["-hide_banner", ...args],
			{ maxBuffer: 16 * 1024 * 1024, windowsHide: true },
			(err, stdout, stderr) => {
				const code = err ? (typeof err.code === "number" ? err.code : 1) : 0;
				resolve({ code, stdout: String(stdout), stderr: String(stderr) });
			},
		);
	});
}

const probes = new Map<string, Promise<VideoInfo>>();

/** Duration, codec and HDR flag, parsed from ffmpeg's description of the file. */
export function probe(path: string): Promise<VideoInfo> {
	let pending = probes.get(path);
	if (!pending) {
		pending = ffmpeg(["-i", path]).then(({ stderr }) => {
			const time = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
			const video = /Stream #[^\n]*Video: (\w+)([^\n]*)/.exec(stderr);
			const frame = video ? /, (\d{2,5})x(\d{2,5})[ ,\[]/.exec(video[2]) : null;
			const fps = video ? /([\d.]+) fps/.exec(video[2]) : null;
			const created = /creation_time\s*:\s*(\S+)/.exec(stderr);
			return {
				duration: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : null,
				codec: video ? video[1] : null,
				// iPhone HDR clips are HLG (arib-std-b67); PQ (smpte2084) covers other cameras.
				hdr: video ? /arib-std-b67|smpte2084/.test(video[2]) : false,
				width: frame ? Number(frame[1]) : undefined,
				height: frame ? Number(frame[2]) : undefined,
				fps: fps ? Number(fps[1]) : undefined,
				created: created && !Number.isNaN(Date.parse(created[1])) ? created[1] : undefined,
			};
		});
		probes.set(path, pending);
	}
	return pending;
}

/** A still frame from near the start of the clip, as a cached JPEG. Null if none could be read. */
export async function poster(path: string): Promise<string | null> {
	const out = await cachePath(path, ".poster.jpg");
	if (await exists(out)) return out;
	const info = await probe(path);
	// The very first frame of a phone clip is often black or blurred.
	const at = info.duration ? Math.min(1, info.duration / 3) : 0;
	const part = `${out}.part.jpg`;
	const { code } = await ffmpeg([
		"-y",
		"-ss",
		at.toFixed(2),
		"-i",
		path,
		"-frames:v",
		"1",
		"-vf",
		"scale=640:640:force_original_aspect_ratio=decrease",
		"-q:v",
		"4",
		part,
	]);
	if (code !== 0 || !(await exists(part))) {
		await fs.rm(part, { force: true });
		return null;
	}
	await fs.rename(part, out);
	return out;
}

let tonemapSupport: Promise<boolean> | undefined;

/** Whether this ffmpeg build can turn HDR into normal colours (needs the zscale filter). */
function canTonemap(): Promise<boolean> {
	tonemapSupport ??= ffmpeg(["-filters"]).then(
		({ stdout }) => /\bzscale\b/.test(stdout) && /\btonemap\b/.test(stdout),
	);
	return tonemapSupport;
}

const TONEMAP =
	"zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";

type Running = { child: ChildProcess | null; cancelled: boolean; result: Promise<string> };
const conversions = new Map<string, Running>();
const listeners = new Map<string, Set<(percent: number) => void>>();

export class Cancelled extends Error {}

function runConversion(
	path: string,
	out: string,
	info: VideoInfo,
	tonemap: boolean,
	state: Running,
): Promise<void> {
	// Full HD is plenty for viewing and keeps the conversion of 4K clips bearable.
	const filters = ["scale='min(1920,iw)':-2"];
	if (tonemap) filters.push(TONEMAP);
	filters.push("format=yuv420p");
	const args = [
		"-hide_banner",
		"-y",
		"-i",
		path,
		"-map",
		"0:v:0",
		"-map",
		"0:a:0?",
		"-vf",
		filters.join(","),
		"-c:v",
		"libx264",
		"-preset",
		"veryfast",
		"-crf",
		"21",
		"-c:a",
		"aac",
		"-b:a",
		"160k",
		"-movflags",
		"+faststart",
		"-f",
		"mp4",
		"-progress",
		"pipe:1",
		"-nostats",
		out,
	];
	return new Promise((resolve, reject) => {
		const child = spawn(FFMPEG, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
		state.child = child;
		let log = "";
		child.stderr?.on("data", (chunk: Buffer) => {
			log = (log + chunk.toString()).slice(-4000);
		});
		child.stdout?.on("data", (chunk: Buffer) => {
			// Despite the name, out_time_ms is in microseconds.
			const match = /out_time_ms=(\d+)/.exec(chunk.toString());
			if (!match || !info.duration) return;
			const percent = Math.min(99, (Number(match[1]) / 1e6 / info.duration) * 100);
			for (const notify of listeners.get(path) ?? []) notify(percent);
		});
		child.on("error", reject);
		child.on("close", (code) => {
			if (state.cancelled) reject(new Cancelled());
			else if (code === 0) resolve();
			else reject(new Error(log.trim().split("\n").pop() || `ffmpeg exited with ${code}`));
		});
	});
}

/**
 * Converts a clip to H.264 MP4, which every computer can play, and returns the cached
 * file. Concurrent requests for the same clip share one conversion.
 */
export async function toMp4(path: string, onProgress?: (percent: number) => void): Promise<string> {
	const out = await cachePath(path, ".mp4");
	if (await exists(out)) return out;

	if (onProgress) {
		const set = listeners.get(path) ?? new Set();
		set.add(onProgress);
		listeners.set(path, set);
	}

	let running = conversions.get(path);
	if (!running) {
		const state: Running = { child: null, cancelled: false, result: Promise.resolve("") };
		state.result = (async () => {
			const part = `${out}.part`;
			try {
				const info = await probe(path);
				const tonemap = info.hdr && (await canTonemap());
				try {
					await runConversion(path, part, info, tonemap, state);
				} catch (err) {
					// The colour conversion is the fragile part; a plain conversion with
					// slightly flat colours beats no video at all.
					if (!tonemap || err instanceof Cancelled) throw err;
					await runConversion(path, part, info, false, state);
				}
				await fs.rename(part, out);
				return out;
			} finally {
				await fs.rm(part, { force: true });
				conversions.delete(path);
				listeners.delete(path);
			}
		})();
		running = state;
		conversions.set(path, state);
	}
	return running.result;
}

/** Stops a conversion in progress; its `toMp4` promise rejects with `Cancelled`. */
export function cancelConversion(path: string): void {
	const running = conversions.get(path);
	if (!running) return;
	running.cancelled = true;
	running.child?.kill();
}

/** Stops everything, for when the app quits. */
export function cancelAllConversions(): void {
	for (const path of conversions.keys()) cancelConversion(path);
}
