import { useEffect, useRef, useState } from "react";
import type { MediaItem, Prepared } from "../../../shared/types";
import { DetailsPanel } from "./DetailsPanel";
import { Editor } from "./Editor";
import { VideoPlayer } from "./VideoPlayer";
import { type ZoomControl, ZoomImage } from "./ZoomImage";
import { Alert, ArrowLeft, ChevronLeft, ChevronRight, Download, Folder, Info, Sliders } from "./icons";

type Props = {
	item: MediaItem;
	prepared: Prepared | undefined;
	position: number;
	total: number;
	onPrev?: () => void;
	onNext?: () => void;
	onBack: () => void;
	onToast: (message: string, revealPath?: string) => void;
	/** Whether the details panel is open. Kept by the window so it stays open from one photo to the next. */
	detailsOpen: boolean;
	onToggleDetails: () => void;
};

/** One photo or video, filling the window, with a way back to the gallery. */
export function Viewer({
	item,
	prepared,
	position,
	total,
	onPrev,
	onNext,
	onBack,
	onToast,
	detailsOpen,
	onToggleDetails,
}: Props): JSX.Element {
	const [size, setSize] = useState<{ width: number; height: number } | null>(null);
	const [editing, setEditing] = useState(false);
	const [broken, setBroken] = useState(false);
	const [saving, setSaving] = useState(false);
	const [convertPercent, setConvertPercent] = useState<number | null>(null);
	const zoom = useRef<ZoomControl | null>(null);
	const root = useRef<HTMLDivElement>(null);

	const ready = prepared?.ok ? prepared : null;
	const failure = prepared?.ok === false ? prepared : null;
	const isVideo = item.kind === "video";
	const isHevc = ready?.video?.codec === "hevc";

	useEffect(() => {
		if (!editing) root.current?.focus();
	}, [editing]);

	useEffect(() => {
		// The editor has its own keys while it is open.
		if (editing) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			// Arrow keys and space belong to the video while its controls have focus.
			const inVideo = e.target instanceof HTMLVideoElement;
			if (e.key === "Escape") {
				if (!zoom.current?.reset()) onBack();
			} else if (e.key === "ArrowRight" && !inVideo) onNext?.();
			else if (e.key === "ArrowLeft" && !inVideo) onPrev?.();
			else if (e.key === "+" || e.key === "=") zoom.current?.zoomBy(1.5);
			else if (e.key === "-") zoom.current?.zoomBy(1 / 1.5);
			else if (e.key === "0") zoom.current?.reset();
			else if (e.key.toLowerCase() === "i") onToggleDetails();
			else return;
			e.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [editing, onBack, onNext, onPrev, onToggleDetails]);

	useEffect(() => {
		if (convertPercent === null) return;
		return window.api.onTranscodeProgress((event) => {
			if (event.path === item.path) setConvertPercent(event.percent);
		});
	}, [convertPercent === null, item.path]);

	const save = async () => {
		setSaving(true);
		if (isVideo) setConvertPercent(0);
		try {
			const result = isVideo
				? await window.api.saveAsMp4(item.path)
				: await window.api.saveAsJpg(item.path);
			if (result.status === "saved") onToast(`Saved ${isVideo ? "MP4" : "JPG"} copy`, result.path);
			else if (result.status === "error") onToast(`Couldn't save: ${result.error}`);
		} finally {
			setSaving(false);
			setConvertPercent(null);
		}
	};

	const meta = [
		item.isHeic ? "HEIC" : isVideo && ready?.video?.codec ? ready.video.codec.toUpperCase() : null,
		size ? `${size.width.toLocaleString()} × ${size.height.toLocaleString()}` : null,
		total > 1 ? `${position.toLocaleString()} of ${total.toLocaleString()}` : null,
	].filter(Boolean);

	const canSave = ready && !broken && (item.isHeic || (isVideo && isHevc));
	const canEdit = ready && !broken && !isVideo;
	const saveLabel = isVideo
		? saving
			? `Converting ${Math.round(convertPercent ?? 0)}%`
			: "Save as MP4"
		: saving
			? "Saving"
			: "Save as JPG";

	if (editing && ready) {
		return <Editor item={item} fullUrl={ready.fullUrl} onClose={() => setEditing(false)} onToast={onToast} />;
	}

	return (
		<div className="viewer" ref={root} tabIndex={-1} role="dialog" aria-label={item.name}>
			<header className="viewer__bar">
				<div className="viewer__back-slot">
					<button type="button" className="btn btn--ghost viewer__back" onClick={onBack} title="Back (Esc)">
						<ArrowLeft />
						{total > 1 ? "All photos" : "Back"}
					</button>
				</div>

				<div className="viewer__title">
					<span className="viewer__name">{item.name}</span>
					{meta.length > 0 && <span className="viewer__meta">{meta.join("  ·  ")}</span>}
				</div>

				<div className="viewer__tools">
					<button
						type="button"
						className={`btn${detailsOpen ? " btn--on" : ""}`}
						onClick={onToggleDetails}
						aria-pressed={detailsOpen}
						title="Details (I)"
					>
						<Info />
						<span className="btn__label">Details</span>
					</button>
					{canEdit && (
						<button type="button" className="btn" onClick={() => setEditing(true)} title="Rotate, crop and adjust">
							<Sliders />
							<span className="btn__label">Edit</span>
						</button>
					)}
					<button
						type="button"
						className="btn"
						onClick={() => window.api.showInFolder(item.path)}
						title="Show this file in its folder"
					>
						<Folder />
						<span className="btn__label">Show in folder</span>
					</button>
					{canSave && (
						<button type="button" className="btn btn--primary" onClick={save} disabled={saving}>
							<Download />
							{saveLabel}
						</button>
					)}
				</div>
			</header>

			<div className="viewer__body">
				<div className="viewer__stage">
					{failure || broken ? (
						<div className="notice">
							<Alert size={24} className="notice__icon" />
							<p className="notice__title">This {isVideo ? "video" : "photo"} can't be opened</p>
							<p className="notice__text">
								{failure?.error ?? "The file could not be read as an image."}
							</p>
							{failure?.detail && <p className="notice__detail">{failure.detail}</p>}
						</div>
					) : !ready ? (
						<div className="notice" role="status">
							<span className="spinner" />
							<p className="notice__text">Opening</p>
						</div>
					) : isVideo ? (
						<VideoPlayer item={item} prepared={ready} />
					) : (
						<ZoomImage
							thumbUrl={ready.thumbUrl}
							fullUrl={ready.fullUrl}
							alt={item.name}
							control={zoom}
							onSize={(width, height) => setSize({ width, height })}
							onFail={() => setBroken(true)}
						/>
					)}

					{onPrev && (
						<button type="button" className="viewer__nav viewer__nav--prev" onClick={onPrev} aria-label="Previous" title="Previous (←)">
							<ChevronLeft size={20} />
						</button>
					)}
					{onNext && (
						<button type="button" className="viewer__nav viewer__nav--next" onClick={onNext} aria-label="Next" title="Next (→)">
							<ChevronRight size={20} />
						</button>
					)}
				</div>
				{detailsOpen && <DetailsPanel item={item} size={size} video={ready?.video} />}
			</div>
		</div>
	);
}
