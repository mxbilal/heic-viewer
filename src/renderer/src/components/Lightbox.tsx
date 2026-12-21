import { useState } from "react";
import type { MediaItem } from "../../../preload";

type Props = {
	item: MediaItem;
	hasPrev: boolean;
	hasNext: boolean;
	onPrev: () => void;
	onNext: () => void;
	onClose: () => void;
};

export function Lightbox({ item, hasPrev, hasNext, onPrev, onNext, onClose }: Props): JSX.Element {
	const [dims, setDims] = useState<string | null>(null);
	const [saved, setSaved] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const save = async () => {
		setSaving(true);
		try {
			const out = await window.api.saveAsJpg(item.path);
			if (out) setSaved("Saved");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="lightbox" onClick={onClose}>
			<div className="lightbox__stage" onClick={(e) => e.stopPropagation()}>
				{item.kind === "video" ? (
					<div className="lightbox__soon">
						<p>Video playback is coming next.</p>
						<p className="lightbox__soon-sub">{item.name}</p>
					</div>
				) : item.previewUrl ? (
					<img
						className="lightbox__img"
						src={item.previewUrl}
						alt={item.name}
						onLoad={(e) => setDims(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)}
					/>
				) : (
					<div className="lightbox__soon">
						<p>This file could not be opened.</p>
						{item.error && <p className="lightbox__soon-sub">{item.error}</p>}
					</div>
				)}

				{hasPrev && (
					<button type="button" className="lightbox__nav lightbox__nav--prev" onClick={onPrev}>
						‹
					</button>
				)}
				{hasNext && (
					<button type="button" className="lightbox__nav lightbox__nav--next" onClick={onNext}>
						›
					</button>
				)}
			</div>

			<div className="lightbox__bar" onClick={(e) => e.stopPropagation()}>
				<div className="lightbox__info">
					<span className="lightbox__title">{item.name}</span>
					<span className="lightbox__meta">
						{item.isHeic && <span className="pill">HEIC</span>}
						{dims && <span>{dims}</span>}
					</span>
				</div>
				<div className="lightbox__tools">
					{item.kind === "image" && (
						<button type="button" className="btn btn--primary" onClick={save} disabled={saving}>
							{saving ? "Saving…" : saved ? "Saved ✓" : "Save as JPG"}
						</button>
					)}
					<button type="button" className="btn btn--ghost" onClick={onClose}>
						Close
					</button>
				</div>
			</div>
		</div>
	);
}
