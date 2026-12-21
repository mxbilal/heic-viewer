import os from "node:os";
import { type UtilityProcess, utilityProcess } from "electron";
import { cachePath, exists } from "./cache";
import type { HeicJob, HeicReply } from "./heicWorker";
import workerPath from "./heicWorker?modulePath";

/**
 * Runs HEIC decodes on a small pool of helper processes (see heicWorker.ts).
 *
 * Each decode has two results: the thumbnail (early) and the full-size JPEG (later).
 * Requests for the same file share one decode.
 */

export type HeicHandle = {
	thumbPath: string;
	fullPath: string;
	/** Settles when the thumbnail file exists. */
	thumb: Promise<void>;
	/** Settles when the full-size JPEG exists. */
	full: Promise<void>;
};

type Task = {
	job: HeicJob;
	thumbDone: () => void;
	fullDone: () => void;
	fail: (err: Error) => void;
};

// Leave one core for the window itself; more than four workers costs too much memory
// (each decode holds a full uncompressed photo).
const POOL_SIZE = Math.max(1, Math.min(4, os.availableParallelism() - 1));
/** Idle workers are shut down after this long, so a quiet app holds no spare processes. */
const IDLE_MS = 60_000;

type Worker = UtilityProcess;

const idle: Worker[] = [];
const idleTimers = new Map<Worker, NodeJS.Timeout>();
const running = new Map<Worker, Task>();
const queue: Task[] = [];
const handles = new Map<string, HeicHandle>();
/** Every live worker: starting, idle or running. */
let workerCount = 0;
/** Workers that have been started but have not yet said they are ready. */
let starting = 0;
let nextId = 1;

function rest(worker: Worker): void {
	idle.push(worker);
	idleTimers.set(
		worker,
		setTimeout(() => worker.kill(), IDLE_MS),
	);
}

function spawn(): void {
	const worker = utilityProcess.fork(workerPath, [], { serviceName: "HEIC decoder" });
	workerCount++;
	starting++;
	let ready = false;
	worker.on("message", (reply: HeicReply) => {
		if (reply.type === "ready") {
			ready = true;
			starting--;
			rest(worker);
			pump();
			return;
		}
		const task = running.get(worker);
		if (!task || task.job.id !== reply.id) return;
		if (reply.type === "thumb") {
			task.thumbDone();
			return;
		}
		if (reply.type === "done") task.fullDone();
		else task.fail(new Error(reply.message));
		running.delete(worker);
		rest(worker);
		pump();
	});
	// A worker that dies mid-decode (out of memory on a huge image, say) fails its job
	// and is replaced. Exit is also how an idle worker we shut down ourselves ends.
	worker.on("exit", (code) => {
		running.get(worker)?.fail(new Error(`decoder stopped unexpectedly (${code})`));
		running.delete(worker);
		clearTimeout(idleTimers.get(worker));
		idleTimers.delete(worker);
		const at = idle.indexOf(worker);
		if (at >= 0) idle.splice(at, 1);
		workerCount--;
		if (!ready) {
			starting--;
			// It never started. Do not respawn straight away, which could loop; with
			// no other worker left, fail what is waiting instead of leaving it hanging.
			if (workerCount === 0) {
				for (const task of queue.splice(0)) task.fail(new Error("the photo decoder could not start"));
			}
			return;
		}
		pump();
	});
}

function pump(): void {
	while (queue.length > 0 && idle.length > 0) {
		const worker = idle.pop() as Worker;
		clearTimeout(idleTimers.get(worker));
		idleTimers.delete(worker);
		const task = queue.shift() as Task;
		running.set(worker, task);
		worker.postMessage(task.job);
	}
	// Start more workers only for work that those already starting will not absorb.
	while (queue.length > starting && workerCount < POOL_SIZE) spawn();
}

/**
 * Starts (or joins) the decode of a HEIC file. With `urgent`, a decode that is still
 * waiting moves to the front of the queue — used for the photo the user just opened.
 */
export async function decodeHeic(source: string, urgent = false): Promise<HeicHandle> {
	const thumbPath = await cachePath(source, ".thumb.jpg");
	const fullPath = await cachePath(source, ".jpg");

	const existing = handles.get(fullPath);
	if (existing) {
		if (urgent) {
			const at = queue.findIndex((t) => t.job.fullOut === fullPath);
			if (at > 0) queue.unshift(...queue.splice(at, 1));
		}
		return existing;
	}

	if ((await exists(thumbPath)) && (await exists(fullPath))) {
		const done = Promise.resolve();
		return { thumbPath, fullPath, thumb: done, full: done };
	}

	let thumbDone!: () => void;
	let fullDone!: () => void;
	let thumbFail!: (err: Error) => void;
	let fullFail!: (err: Error) => void;
	const thumb = new Promise<void>((resolve, reject) => {
		thumbDone = resolve;
		thumbFail = reject;
	});
	const full = new Promise<void>((resolve, reject) => {
		fullDone = resolve;
		fullFail = reject;
	});
	// Callers may only wait on one of the two; the other must not surface as an
	// unhandled rejection when a decode fails.
	thumb.catch(() => {});
	full.catch(() => {});

	const handle: HeicHandle = { thumbPath, fullPath, thumb, full };
	handles.set(fullPath, handle);
	const task: Task = {
		job: { id: nextId++, input: source, thumbOut: thumbPath, fullOut: fullPath },
		thumbDone,
		fullDone: () => {
			fullDone();
			handles.delete(fullPath);
		},
		fail: (err) => {
			thumbFail(err);
			fullFail(err);
			handles.delete(fullPath);
		},
	};
	if (urgent) queue.unshift(task);
	else queue.push(task);
	pump();
	return handle;
}

/** The full-size JPEG still being written for this cache path, if any. */
export function pendingFull(fullPath: string): Promise<void> | undefined {
	return handles.get(fullPath)?.full;
}
