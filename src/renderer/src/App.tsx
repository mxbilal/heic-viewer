import { useCallback, useEffect, useMemo, useState } from "react";
import type { MediaItem } from "../../preload";
import { Gallery } from "./components/Gallery";
import { Lightbox } from "./components/Lightbox";
import { TopBar } from "./components/TopBar";

export function App(): JSX.Element {
	const [items, setItems] = useState<MediaItem[]>([]);
	const [busy, setBusy] = useState(0);
	const [selected, setSelected] = useState<number | null>(null);
	const [dragging, setDragging] = useState(false);

	const addPaths = useCallback(async (paths: string[]) => {
		if (paths.length === 0) return;
		setBusy((n) => n + paths.length);
		for (const path of paths) {
			try {
				const item = await window.api.loadMedia(path);
				setItems((prev) =>
					prev.some((p) => p.path === item.path) ? prev : [...prev, item],
				);
			} finally {
				setBusy((n) => n - 1);
			}
		}
	}, []);

	const openFiles = useCallback(async () => {
		addPaths(await window.api.openDialog());
	}, [addPaths]);

	const openFolder = useCallback(async () => {
		addPaths(await window.api.openFolder());
	}, [addPaths]);

	useEffect(() => {
		window.api.initialPaths().then((paths) => addPaths(paths));
	}, [addPaths]);

	const onDrop = useCallback(
		(event: React.DragEvent) => {
			event.preventDefault();
			setDragging(false);
			const paths = Array.from(event.dataTransfer.files)
				.map((file) => (file as File & { path?: string }).path)
				.filter((p): p is string => Boolean(p));
			addPaths(paths);
		},
		[addPaths],
	);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setSelected(null);
			if (selected === null) return;
			if (e.key === "ArrowRight") setSelected((i) => (i === null ? i : Math.min(items.length - 1, i + 1)));
			if (e.key === "ArrowLeft") setSelected((i) => (i === null ? i : Math.max(0, i - 1)));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [selected, items.length]);

	const heicCount = useMemo(() => items.filter((i) => i.isHeic).length, [items]);

	return (
		<div
			className="app"
			onDragOver={(e) => {
				e.preventDefault();
				setDragging(true);
			}}
			onDragLeave={() => setDragging(false)}
			onDrop={onDrop}
		>
			<TopBar
				count={items.length}
				heicCount={heicCount}
				busy={busy}
				onOpenFiles={openFiles}
				onOpenFolder={openFolder}
				onClear={items.length ? () => setItems([]) : undefined}
			/>

			{items.length === 0 ? (
				<EmptyState busy={busy} onOpenFiles={openFiles} />
			) : (
				<Gallery items={items} onSelect={setSelected} />
			)}

			{dragging && (
				<div className="drop-veil">
					<div className="drop-veil__card">Drop your photos to open them</div>
				</div>
			)}

			{selected !== null && items[selected] && (
				<Lightbox
					item={items[selected]}
					hasPrev={selected > 0}
					hasNext={selected < items.length - 1}
					onPrev={() => setSelected((i) => (i === null ? i : Math.max(0, i - 1)))}
					onNext={() => setSelected((i) => (i === null ? i : Math.min(items.length - 1, i + 1)))}
					onClose={() => setSelected(null)}
				/>
			)}
		</div>
	);
}

function EmptyState({
	busy,
	onOpenFiles,
}: {
	busy: number;
	onOpenFiles: () => void;
}): JSX.Element {
	return (
		<div className="empty">
			<div className="empty__art" aria-hidden>
				<div className="empty__photo empty__photo--back" />
				<div className="empty__photo empty__photo--mid" />
				<div className="empty__photo empty__photo--front">HEIC</div>
			</div>
			<h1 className="empty__title">Open your iPhone photos</h1>
			<p className="empty__sub">
				Drop HEIC photos and iPhone videos here, or choose them below.
				<br />
				Everything stays on this computer — nothing is uploaded.
			</p>
			<button type="button" className="btn btn--primary btn--lg" onClick={onOpenFiles}>
				{busy ? "Opening…" : "Open photos"}
			</button>
		</div>
	);
}
