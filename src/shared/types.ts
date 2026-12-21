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
	/** Frame size as stored, when the file says. */
	width?: number;
	height?: number;
	fps?: number;
	/** When the clip was recorded, as an ISO date. */
	created?: string;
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
	/**
	 * Set when one file was opened on its own: the rest of its folder is listed with
	 * it, and this is the file to show first.
	 */
	focus?: string;
};

/** What the details panel shows about a file, beyond what the window already knows. */
export type Details = {
	bytes: number;
	/** Milliseconds since 1970. */
	modified: number;
	/**
	 * When it was taken. For a photo this is the camera's own clock with no time zone
	 * ("2026-10-04T17:42:10"); for a video it is an exact moment ("...Z").
	 */
	taken?: string;
	camera?: string;
	lens?: string;
	aperture?: number;
	/** Shutter time in seconds. */
	exposure?: number;
	iso?: number;
	/** Focal length in millimetres, as a full-frame equivalent when the file gives one. */
	focal?: number;
	latitude?: number;
	longitude?: number;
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
