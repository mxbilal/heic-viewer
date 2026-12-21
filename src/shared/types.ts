export type MediaKind = "image" | "video";

/** A file the user opened. Listing these is instant; decoding happens later, per item. */
export type MediaItem = {
	path: string;
	name: string;
	kind: MediaKind;
	isHeic: boolean;
};

export type VideoInfo = {
	/** Seconds, or null when the container does not say. */
	duration: number | null;
	/** Codec name as ffmpeg reports it, e.g. "hevc" or "h264". */
	codec: string | null;
	hdr: boolean;
};

export type Prepared =
	| {
			ok: true;
			/** Small image for the gallery tile. */
			thumbUrl: string | null;
			/** What the viewer shows: the decoded photo, or the video file itself. */
			fullUrl: string;
			video?: VideoInfo;
	  }
	| { ok: false; error: string; detail?: string };

export type ExpandResult = {
	items: MediaItem[];
	/** How many of the given files were not photos or videos this app can open. */
	skipped: number;
};

export type SaveResult =
	| { status: "saved"; path: string }
	| { status: "cancelled" }
	| { status: "error"; error: string };

export type ExportResult =
	| { status: "saved"; dir: string; saved: number; failed: number }
	| { status: "cancelled" };

export type TranscodeResult =
	| { status: "ready"; url: string }
	| { status: "cancelled" }
	| { status: "error"; error: string };

export type ProgressEvent = { path: string; percent: number };
export type ExportProgressEvent = { done: number; total: number };
export type MenuCommand = "open-files" | "open-folder";
