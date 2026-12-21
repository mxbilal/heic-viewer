import fs from "node:fs/promises";
import decode from "heic-decode";
import jpeg from "jpeg-js";

/**
 * Decodes HEIC files in a helper process (an Electron utility process). Decoding a
 * 12-megapixel iPhone photo takes over a second of pure CPU work, which would freeze
 * the window if it ran in the main process.
 *
 * A separate process rather than a worker thread: inside Electron's main process,
 * worker threads intermittently stop receiving messages, which left photos waiting
 * forever. A process also means a decode that runs out of memory cannot take the
 * app down with it.
 *
 * The small thumbnail is written and announced first so the gallery fills in quickly;
 * the full-size JPEG follows.
 */

export type HeicJob = { id: number; input: string; thumbOut: string; fullOut: string };
export type HeicReply =
	| { type: "ready" }
	| { id: number; type: "thumb" }
	| { id: number; type: "done" }
	| { id: number; type: "error"; message: string };

const THUMB_EDGE = 640;

type Pixels = { data: Uint8ClampedArray | Buffer; width: number; height: number };

/** Shrinks RGBA pixels so the longest edge is `edge`, averaging a few samples per pixel. */
function downscale(src: Pixels, edge: number): Pixels {
	const scale = Math.min(1, edge / Math.max(src.width, src.height));
	if (scale === 1) return src;
	const width = Math.max(1, Math.round(src.width * scale));
	const height = Math.max(1, Math.round(src.height * scale));
	const out = Buffer.alloc(width * height * 4);
	for (let y = 0; y < height; y++) {
		const y0 = Math.floor((y * src.height) / height);
		const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * src.height) / height));
		const stepY = Math.max(1, Math.ceil((y1 - y0) / 3));
		for (let x = 0; x < width; x++) {
			const x0 = Math.floor((x * src.width) / width);
			const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * src.width) / width));
			const stepX = Math.max(1, Math.ceil((x1 - x0) / 3));
			let r = 0;
			let g = 0;
			let b = 0;
			let n = 0;
			for (let sy = y0; sy < y1; sy += stepY) {
				for (let sx = x0; sx < x1; sx += stepX) {
					const i = (sy * src.width + sx) * 4;
					r += src.data[i];
					g += src.data[i + 1];
					b += src.data[i + 2];
					n++;
				}
			}
			const o = (y * width + x) * 4;
			out[o] = r / n;
			out[o + 1] = g / n;
			out[o + 2] = b / n;
			out[o + 3] = 255;
		}
	}
	return { data: out, width, height };
}

/** Writes via a temporary name so a half-written file is never mistaken for a finished one. */
async function writeAtomic(path: string, data: Uint8Array): Promise<void> {
	const part = `${path}.part`;
	await fs.writeFile(part, data);
	await fs.rename(part, path);
}

async function run(job: HeicJob): Promise<void> {
	const input = await fs.readFile(job.input);
	const image = await decode({ buffer: input });
	const thumb = downscale(image, THUMB_EDGE);
	await writeAtomic(job.thumbOut, jpeg.encode(thumb, 82).data);
	process.parentPort.postMessage({ id: job.id, type: "thumb" } satisfies HeicReply);
	await writeAtomic(job.fullOut, jpeg.encode(image, 92).data);
	process.parentPort.postMessage({ id: job.id, type: "done" } satisfies HeicReply);
}

process.parentPort.on("message", (event) => {
	const job = event.data as HeicJob;
	run(job).catch((err: unknown) => {
		const message = err instanceof Error ? err.message : String(err);
		process.parentPort.postMessage({ id: job.id, type: "error", message } satisfies HeicReply);
	});
});

// The pool waits for this before sending work, so nothing is posted to a process
// that is still starting up.
process.parentPort.postMessage({ type: "ready" } satisfies HeicReply);
