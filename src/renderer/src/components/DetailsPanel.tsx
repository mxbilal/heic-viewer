import { useEffect, useState } from "react";
import type { Details, MediaItem, VideoInfo } from "../../../shared/types";
import {
	formatBytes,
	formatCoordinates,
	formatDimensions,
	formatDuration,
	formatShutter,
	formatWhen,
} from "../format";

type Props = {
	item: MediaItem;
	/** Pixel size of the photo, once it has loaded. */
	size: { width: number; height: number } | null;
	video?: VideoInfo;
};

/** "C:\Photos\IMG_1.HEIC" -> "C:\Photos". Works for either kind of slash. */
function folderOf(path: string): string {
	const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
	return cut > 0 ? path.slice(0, cut) : path;
}

function Row({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
	return (
		<div className="details__row">
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	);
}

/** What is known about the file on screen: size, date, camera settings, place. */
export function DetailsPanel({ item, size, video }: Props): JSX.Element {
	const [details, setDetails] = useState<Details | null>(null);

	useEffect(() => {
		let current = true;
		setDetails(null);
		window.api.details(item.path).then((result) => {
			if (current) setDetails(result);
		});
		return () => {
			current = false;
		};
	}, [item.path]);

	const type = item.name.includes(".") ? item.name.slice(item.name.lastIndexOf(".") + 1).toUpperCase() : null;
	const frame = size ?? (video?.width && video.height ? { width: video.width, height: video.height } : null);
	const taken = details?.taken ? formatWhen(details.taken) : null;
	const modified = details ? formatWhen(details.modified) : null;

	const exposure = [
		details?.aperture ? `ƒ/${Number(details.aperture.toFixed(1))}` : null,
		details?.exposure ? formatShutter(details.exposure) : null,
		details?.iso ? `ISO ${Math.round(details.iso)}` : null,
		details?.focal ? `${Math.round(details.focal)} mm` : null,
	].filter(Boolean);

	const clip = [
		video?.duration != null ? formatDuration(video.duration) : null,
		video?.codec ? video.codec.toUpperCase() : null,
		video?.fps ? `${Number(video.fps.toFixed(2))} fps` : null,
		video?.hdr ? "HDR" : null,
	].filter(Boolean);

	return (
		<aside className="panel panel--details" aria-label="Details">
			<h2 className="panel__title">Details</h2>
			<dl className="details">
				<Row label="Name">{item.name}</Row>
				{taken ? (
					<Row label={item.kind === "video" ? "Recorded" : "Taken"}>{taken}</Row>
				) : (
					modified && <Row label="Modified">{modified}</Row>
				)}
				{frame && (
					<Row label="Size">
						<span className="details__figure">{formatDimensions(frame.width, frame.height)}</span>
					</Row>
				)}
				{details && (
					<Row label="File">
						<span className="details__figure">
							{[type, formatBytes(details.bytes)].filter(Boolean).join(" · ")}
						</span>
					</Row>
				)}
				{clip.length > 0 && (
					<Row label="Video">
						<span className="details__figure">{clip.join(" · ")}</span>
					</Row>
				)}
				{details?.camera && <Row label="Camera">{details.camera}</Row>}
				{details?.lens && <Row label="Lens">{details.lens}</Row>}
				{exposure.length > 0 && (
					<Row label="Exposure">
						<span className="details__figure">{exposure.join(" · ")}</span>
					</Row>
				)}
				{details?.latitude !== undefined && details.longitude !== undefined && (
					<Row label="Location">
						<span className="details__figure">
							{formatCoordinates(details.latitude, details.longitude)}
						</span>
					</Row>
				)}
				<Row label="Folder">
					<span className="details__path">{folderOf(item.path)}</span>
				</Row>
			</dl>
		</aside>
	);
}
