import fs from "node:fs/promises";
import exifr from "exifr";
import type { Details } from "../shared/types";
import { kindOf } from "./files";
import { probe } from "./video";

type Exif = {
	Make?: unknown;
	Model?: unknown;
	LensModel?: unknown;
	FNumber?: unknown;
	ExposureTime?: unknown;
	ISO?: unknown;
	FocalLength?: unknown;
	FocalLengthIn35mmFormat?: unknown;
	DateTimeOriginal?: unknown;
	CreateDate?: unknown;
	latitude?: unknown;
	longitude?: unknown;
};

const text = (value: unknown): string | undefined =>
	typeof value === "string" && value.trim() ? value.trim() : undefined;

const positive = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;

const coordinate = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** "2026:10:04 17:42:10", as cameras write it, to "2026-10-04T17:42:10". */
function exifDate(value: unknown): string | undefined {
	const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(text(value) ?? "");
	if (!match || match[1] === "0000") return undefined;
	return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`;
}

/** Maker and model as one name, without saying the maker twice ("Canon Canon EOS R5"). */
function cameraName(make: string | undefined, model: string | undefined): string | undefined {
	if (!make || !model) return model ?? make;
	return model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
}

/** File size and dates, plus what the camera recorded, for the details panel. */
export async function details(path: string): Promise<Details | null> {
	let stat: import("node:fs").Stats;
	try {
		stat = await fs.stat(path);
	} catch {
		return null;
	}
	const out: Details = { bytes: stat.size, modified: stat.mtimeMs };

	if (kindOf(path) === "video") {
		out.taken = (await probe(path).catch(() => null))?.created;
		return out;
	}

	try {
		// Values are left as the file has them: reviving dates would shift the
		// camera's clock into this computer's time zone.
		const exif = (await exifr.parse(path, { tiff: true, exif: true, gps: true, reviveValues: false })) as
			| Exif
			| undefined;
		if (exif) {
			out.taken = exifDate(exif.DateTimeOriginal) ?? exifDate(exif.CreateDate);
			out.camera = cameraName(text(exif.Make), text(exif.Model));
			out.lens = text(exif.LensModel);
			out.aperture = positive(exif.FNumber);
			out.exposure = positive(exif.ExposureTime);
			out.iso = positive(exif.ISO);
			out.focal = positive(exif.FocalLengthIn35mmFormat) ?? positive(exif.FocalLength);
			const latitude = coordinate(exif.latitude);
			const longitude = coordinate(exif.longitude);
			// 0, 0 is what a camera writes when it had no fix.
			if (latitude !== undefined && longitude !== undefined && (latitude !== 0 || longitude !== 0)) {
				out.latitude = latitude;
				out.longitude = longitude;
			}
		}
	} catch {
		// No readable camera data: the panel shows the file's own details.
	}
	return out;
}
