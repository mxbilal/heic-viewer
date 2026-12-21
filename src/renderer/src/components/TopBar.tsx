import { Logo } from "./Logo";
import { Download, Folder } from "./icons";

type Props = {
	photos: number;
	videos: number;
	heicCount: number;
	/** Set while JPG copies are being written. */
	exporting: { done: number; total: number } | null;
	onOpenFiles: () => void;
	onOpenFolder: () => void;
	onExportAll: () => void;
	onClear: () => void;
};

function plural(count: number, word: string): string {
	return `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;
}

export function TopBar({
	photos,
	videos,
	heicCount,
	exporting,
	onOpenFiles,
	onOpenFolder,
	onExportAll,
	onClear,
}: Props): JSX.Element {
	const hasItems = photos + videos > 0;
	const counts = [photos > 0 && plural(photos, "photo"), videos > 0 && plural(videos, "video")]
		.filter(Boolean)
		.join(" · ");

	return (
		<header className="topbar">
			<div className="topbar__brand">
				<Logo />
				<span className="topbar__name">HEIC Viewer</span>
			</div>

			<div className="topbar__meta" aria-live="polite">
				{exporting
					? `Saving JPG copies ${exporting.done.toLocaleString()} of ${exporting.total.toLocaleString()}`
					: counts}
			</div>

			{hasItems && (
				<div className="topbar__actions">
					<button
						type="button"
						className="btn btn--ghost"
						onClick={onClear}
						title="Close everything shown here. Your files are not deleted"
					>
						Close all
					</button>
					{heicCount > 0 && (
						<button
							type="button"
							className="btn"
							onClick={onExportAll}
							disabled={exporting !== null}
							title="Save a JPG copy of every HEIC photo to a folder you choose"
						>
							<Download />
							<span className="btn__label">Save all as JPG</span>
						</button>
					)}
					<button type="button" className="btn" onClick={onOpenFolder} title="Open folder">
						<Folder />
						<span className="btn__label">Open folder</span>
					</button>
					<button type="button" className="btn btn--primary" onClick={onOpenFiles}>
						Open photos
					</button>
				</div>
			)}

			{exporting && (
				<div
					className="topbar__progress"
					style={{ transform: `scaleX(${exporting.total ? exporting.done / exporting.total : 0})` }}
				/>
			)}
		</header>
	);
}
