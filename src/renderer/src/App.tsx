import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "./components/EmptyState";
import { Gallery } from "./components/Gallery";
import { TopBar } from "./components/TopBar";
import { Viewer } from "./components/Viewer";
import { useLibrary } from "./useLibrary";

type Toast = { id: number; message: string; revealPath?: string };

export function App(): JSX.Element {
	const { items, prepared, opening, add, need, clear } = useLibrary();
	const [viewing, setViewing] = useState<string | null>(null);
	const [dragDepth, setDragDepth] = useState(0);
	const [toast, setToast] = useState<Toast | null>(null);
	const [exporting, setExporting] = useState<{ done: number; total: number } | null>(null);
	const [detailsOpen, setDetailsOpen] = useState(() => localStorage.getItem("details-open") === "1");
	const toastId = useRef(0);
	const galleryWrap = useRef<HTMLDivElement>(null);

	const showToast = useCallback((message: string, revealPath?: string) => {
		setToast({ id: ++toastId.current, message, revealPath });
	}, []);

	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast((t) => (t?.id === toast.id ? null : t)), 6000);
		return () => clearTimeout(timer);
	}, [toast]);

	/** Opens files or folders, however they arrived, and reports anything left out. */
	const open = useCallback(
		async (paths: string[]) => {
			if (paths.length === 0) return;
			const result = await add(paths);
			if (result.items.length === 0) {
				showToast(
					result.skipped > 0
						? "Nothing to open there. HEIC Viewer opens photos (HEIC, JPG, PNG) and videos (MOV, MP4)"
						: "No photos or videos found in that folder",
				);
			} else if (result.skipped > 0) {
				showToast(`${result.skipped} ${result.skipped === 1 ? "file was" : "files were"} skipped: not a photo or video`);
			}
			// A single file, as from a double-click in the file manager, opens straight away,
			// with the rest of its folder listed behind it for next and previous.
			if (result.focus) setViewing(result.focus);
			else if (result.items.length === 1) setViewing(result.items[0].path);
		},
		[add, showToast],
	);

	const openFiles = useCallback(async () => open(await window.api.pickFiles()), [open]);
	const openFolder = useCallback(async () => open(await window.api.pickFolder()), [open]);

	useEffect(() => {
		window.api.initialPaths().then(open);
		const offOpen = window.api.onOpenPaths(open);
		const offMenu = window.api.onMenu((command) => {
			if (command === "open-files") openFiles();
			else openFolder();
		});
		return () => {
			offOpen();
			offMenu();
		};
	}, [open, openFiles, openFolder]);

	// Ctrl+O on Windows, where there is no menu bar to carry the shortcut.
	useEffect(() => {
		if (window.api.platform === "darwin") return;
		const onKey = (e: KeyboardEvent) => {
			if (!e.ctrlKey || e.key.toLowerCase() !== "o") return;
			e.preventDefault();
			if (e.shiftKey) openFolder();
			else openFiles();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [openFiles, openFolder]);

	const index = viewing === null ? -1 : items.findIndex((item) => item.path === viewing);
	const current = index >= 0 ? items[index] : null;

	// The item on screen jumps the decode queue; its neighbours follow, so the arrow
	// keys land on photos that are already there.
	useEffect(() => {
		if (!current) return;
		need(current.path, true);
		if (items[index + 1]) need(items[index + 1].path);
		if (items[index - 1]) need(items[index - 1].path);
	}, [current, index, items, need]);

	useEffect(() => {
		document.title = current ? `${current.name} - HEIC Viewer` : "HEIC Viewer";
	}, [current]);

	// While a photo is open the gallery behind it must not take focus or clicks.
	useEffect(() => {
		const el = galleryWrap.current;
		if (!el) return;
		if (current) el.setAttribute("inert", "");
		else el.removeAttribute("inert");
	}, [current]);

	const back = useCallback(() => {
		const at = index;
		setViewing(null);
		// Put focus back on the tile that was open, so the keyboard carries on from there.
		requestAnimationFrame(() => {
			const tile = document.querySelector<HTMLElement>(`.tile[data-index="${at}"]`);
			tile?.focus({ preventScroll: true });
			tile?.scrollIntoView({ block: "nearest" });
		});
	}, [index]);

	const goPrev = useMemo(
		() => (index > 0 ? () => setViewing(items[index - 1].path) : undefined),
		[index, items],
	);
	const goNext = useMemo(
		() => (index >= 0 && index < items.length - 1 ? () => setViewing(items[index + 1].path) : undefined),
		[index, items],
	);

	const toggleDetails = useCallback(() => {
		setDetailsOpen((open) => {
			localStorage.setItem("details-open", open ? "0" : "1");
			return !open;
		});
	}, []);

	const heicPaths = useMemo(() => items.filter((i) => i.isHeic).map((i) => i.path), [items]);
	const videos = useMemo(() => items.filter((i) => i.kind === "video").length, [items]);

	const exportAll = useCallback(async () => {
		setExporting({ done: 0, total: heicPaths.length });
		const stop = window.api.onExportProgress(setExporting);
		try {
			const result = await window.api.exportJpgs(heicPaths);
			if (result.status !== "saved") return;
			const saved = `Saved ${result.saved.toLocaleString()} JPG ${result.saved === 1 ? "copy" : "copies"}`;
			showToast(result.failed ? `${saved}, ${result.failed} could not be converted` : saved, result.dir);
		} finally {
			stop();
			setExporting(null);
		}
	}, [heicPaths, showToast]);

	const onDrop = useCallback(
		(event: React.DragEvent) => {
			event.preventDefault();
			setDragDepth(0);
			const paths = Array.from(event.dataTransfer.files)
				.map((file) => window.api.pathForFile(file))
				.filter(Boolean);
			open(paths);
		},
		[open],
	);

	const isFileDrag = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");

	return (
		<div
			className={`app app--${window.api.platform}`}
			onDragEnter={(e) => {
				if (!isFileDrag(e)) return;
				e.preventDefault();
				// Enter and leave fire for every element crossed; counting them is how to
				// know when the drag has really left the window.
				setDragDepth((d) => d + 1);
			}}
			onDragOver={(e) => {
				if (isFileDrag(e)) e.preventDefault();
			}}
			onDragLeave={(e) => {
				if (isFileDrag(e)) setDragDepth((d) => Math.max(0, d - 1));
			}}
			onDrop={onDrop}
		>
			<div className="app__main" ref={galleryWrap}>
				<TopBar
					photos={items.length - videos}
					videos={videos}
					heicCount={heicPaths.length}
					exporting={exporting}
					onOpenFiles={openFiles}
					onOpenFolder={openFolder}
					onExportAll={exportAll}
					onClear={clear}
				/>
				{items.length === 0 ? (
					<EmptyState opening={opening} onOpenFiles={openFiles} onOpenFolder={openFolder} />
				) : (
					<Gallery
						items={items}
						prepared={prepared}
						onNeeded={need}
						onSelect={setViewing}
					/>
				)}
			</div>

			{current && (
				<Viewer
					key={current.path}
					item={current}
					prepared={prepared[current.path]}
					position={index + 1}
					total={items.length}
					onPrev={goPrev}
					onNext={goNext}
					onBack={back}
					onToast={showToast}
					detailsOpen={detailsOpen}
					onToggleDetails={toggleDetails}
				/>
			)}

			{toast && (
				<div className="toast" role="status" key={toast.id}>
					<span>{toast.message}</span>
					{toast.revealPath && (
						<button
							type="button"
							className="toast__action"
							onClick={() => window.api.showInFolder(toast.revealPath as string)}
						>
							Show in folder
						</button>
					)}
				</div>
			)}

			{dragDepth > 0 && (
				<div className="drop">
					<div className="drop__frame">Drop to open</div>
				</div>
			)}
		</div>
	);
}
