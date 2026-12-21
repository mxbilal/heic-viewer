/** 75 -> "1:15", 3723 -> "1:02:03". */
export function formatDuration(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = String(total % 60).padStart(2, "0");
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** 48_300 -> "47 KB", 2_500_000 -> "2.4 MB". */
export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} bytes`;
	const kb = bytes / 1024;
	if (kb < 1000) return `${Math.round(kb).toLocaleString()} KB`;
	const mb = kb / 1024;
	if (mb < 1000) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
	return `${(mb / 1024).toFixed(1)} GB`;
}

/** "4,032 × 3,024 · 12.2 MP". Megapixels are left off below one, where they say little. */
export function formatDimensions(width: number, height: number): string {
	const size = `${width.toLocaleString()} × ${height.toLocaleString()}`;
	const megapixels = (width * height) / 1_000_000;
	return megapixels >= 1 ? `${size} · ${megapixels.toFixed(1)} MP` : size;
}

const whenFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" });

/** A date and time in the computer's own style: "4 October 2026 at 17:42". */
export function formatWhen(value: string | number): string | null {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : whenFormat.format(date);
}

/** 0.008333 -> "1/120 s", 2 -> "2 s". */
export function formatShutter(seconds: number): string {
	if (seconds >= 1) return `${Number(seconds.toFixed(1))} s`;
	return `1/${Math.round(1 / seconds)} s`;
}

/** 33.694, 73.0479 -> "33.6940° N, 73.0479° E". */
export function formatCoordinates(latitude: number, longitude: number): string {
	const part = (value: number, positive: string, negative: string) =>
		`${Math.abs(value).toFixed(4)}° ${value >= 0 ? positive : negative}`;
	return `${part(latitude, "N", "S")}, ${part(longitude, "E", "W")}`;
}
