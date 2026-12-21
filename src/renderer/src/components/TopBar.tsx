type Props = {
	count: number;
	heicCount: number;
	busy: number;
	onOpenFiles: () => void;
	onOpenFolder: () => void;
	onClear?: () => void;
};

export function TopBar({
	count,
	heicCount,
	busy,
	onOpenFiles,
	onOpenFolder,
	onClear,
}: Props): JSX.Element {
	return (
		<header className="topbar">
			<div className="topbar__brand">
				<span className="topbar__mark" aria-hidden>
					◆
				</span>
				<span className="topbar__name">HEIC&nbsp;Viewer</span>
			</div>

			<div className="topbar__meta">
				{busy > 0 && <span className="topbar__spinner" aria-label="Loading" />}
				{count > 0 && (
					<span className="topbar__count">
						{count} {count === 1 ? "item" : "items"}
						{heicCount > 0 && <span className="topbar__dot">· {heicCount} HEIC</span>}
					</span>
				)}
			</div>

			<div className="topbar__actions">
				{onClear && (
					<button type="button" className="btn btn--ghost" onClick={onClear}>
						Clear
					</button>
				)}
				<button type="button" className="btn" onClick={onOpenFolder}>
					Open folder
				</button>
				<button type="button" className="btn btn--primary" onClick={onOpenFiles}>
					Open photos
				</button>
			</div>
		</header>
	);
}
