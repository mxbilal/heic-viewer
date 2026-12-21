import { useEffect, useRef, useState } from "react";
import type { MediaItem } from "../../../shared/types";
import { Close, Download, Flip, RotateLeft, RotateRight } from "./icons";

type Props = {
	item: MediaItem;
	/** The photo as the viewer shows it. */
	fullUrl: string;
	onClose: () => void;
	onToast: (message: string, revealPath?: string) => void;
};

/** A rectangle in fractions of the photo as it is shown: 0 is the left or top edge, 1 the far one. */
type Rect = { x: number; y: number; w: number; h: number };

type Edits = {
	/** Quarter turns clockwise, 0 to 3, applied before the flip. */
	turns: number;
	flip: boolean;
	crop: Rect;
	/** Each from -100 to 100, 0 leaving the photo as it is. */
	brightness: number;
	contrast: number;
	saturation: number;
};

const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };
const UNTOUCHED: Edits = { turns: 0, flip: false, crop: WHOLE, brightness: 0, contrast: 0, saturation: 0 };

/** The smallest crop, as a fraction of the photo's side. */
const MIN_CROP = 0.05;
/** Space kept clear around the photo, so the corner handles are easy to grab. */
const MARGIN = 32;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The same CSS filter is used on screen and when saving, so the copy matches the preview. */
function filterOf(edits: Edits): string {
	return [
		`brightness(${1 + edits.brightness / 200})`,
		`contrast(${1 + edits.contrast / 200})`,
		`saturate(${1 + edits.saturation / 100})`,
	].join(" ");
}

/** Moves the crop, or one of its corners or edges, by a drag measured in fractions of the photo. */
function dragged(from: Rect, handle: string, dx: number, dy: number): Rect {
	if (handle === "move") {
		return { ...from, x: clamp(from.x + dx, 0, 1 - from.w), y: clamp(from.y + dy, 0, 1 - from.h) };
	}
	let left = from.x;
	let top = from.y;
	let right = from.x + from.w;
	let bottom = from.y + from.h;
	if (handle.includes("w")) left = clamp(left + dx, 0, right - MIN_CROP);
	if (handle.includes("e")) right = clamp(right + dx, left + MIN_CROP, 1);
	if (handle.includes("n")) top = clamp(top + dy, 0, bottom - MIN_CROP);
	if (handle.includes("s")) bottom = clamp(bottom + dy, top + MIN_CROP, 1);
	return { x: left, y: top, w: right - left, h: bottom - top };
}

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * Rotate, flip, crop and adjust a photo, then save the result as a new JPG. The file
 * that was opened is never changed.
 */
export function Editor({ item, fullUrl, onClose, onToast }: Props): JSX.Element {
	const [edits, setEdits] = useState<Edits>(UNTOUCHED);
	const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
	const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
	const [saving, setSaving] = useState(false);
	const stage = useRef<HTMLDivElement>(null);
	const root = useRef<HTMLDivElement>(null);
	const drag = useRef<{ handle: string; x: number; y: number; from: Rect } | null>(null);

	useEffect(() => {
		root.current?.focus();
	}, []);

	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		const measure = () => setRoom({ width: el.clientWidth, height: el.clientHeight });
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const sideways = edits.turns % 2 === 1;
	const changed = JSON.stringify(edits) !== JSON.stringify(UNTOUCHED);
	const filter = filterOf(edits);

	// The photo as shown, after turning: fitted into the stage with a margin around it.
	let shown: { width: number; height: number } | null = null;
	if (natural && room) {
		const width = sideways ? natural.height : natural.width;
		const height = sideways ? natural.width : natural.height;
		const scale = Math.min((room.width - MARGIN * 2) / width, (room.height - MARGIN * 2) / height);
		if (scale > 0) shown = { width: Math.round(width * scale), height: Math.round(height * scale) };
	}

	// The crop is kept in terms of what is on screen, so turning the photo turns it too.
	// With the photo mirrored, a turn on screen is the opposite turn of the photo itself.
	const turn = (clockwise: boolean) =>
		setEdits((e) => {
			const c = e.crop;
			const crop = clockwise
				? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w }
				: { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w };
			const step = clockwise !== e.flip ? 1 : 3;
			return { ...e, turns: (e.turns + step) % 4, crop };
		});

	const flip = () =>
		setEdits((e) => ({ ...e, flip: !e.flip, crop: { ...e.crop, x: 1 - e.crop.x - e.crop.w } }));

	const outputSize = natural
		? {
				width: Math.max(1, Math.round(edits.crop.w * (sideways ? natural.height : natural.width))),
				height: Math.max(1, Math.round(edits.crop.h * (sideways ? natural.width : natural.height))),
			}
		: null;

	const save = async () => {
		setSaving(true);
		try {
			const bytes = await window.api.readImage(item.path);
			if (!bytes) throw new Error("the photo could not be read");
			const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
			const fullWidth = sideways ? bitmap.height : bitmap.width;
			const fullHeight = sideways ? bitmap.width : bitmap.height;
			const left = Math.round(edits.crop.x * fullWidth);
			const top = Math.round(edits.crop.y * fullHeight);
			const canvas = document.createElement("canvas");
			canvas.width = clamp(Math.round(edits.crop.w * fullWidth), 1, fullWidth - left);
			canvas.height = clamp(Math.round(edits.crop.h * fullHeight), 1, fullHeight - top);
			const ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("the photo is too large to edit");
			// JPG has no transparency; see-through areas become white, not black.
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.filter = filter;
			ctx.translate(-left, -top);
			ctx.translate(fullWidth / 2, fullHeight / 2);
			if (edits.flip) ctx.scale(-1, 1);
			ctx.rotate((edits.turns * Math.PI) / 2);
			ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
			bitmap.close();
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
			if (!blob) throw new Error("the edited photo could not be encoded");
			const result = await window.api.saveEdited(item.path, new Uint8Array(await blob.arrayBuffer()));
			if (result.status === "saved") {
				onToast("Saved edited copy", result.path);
				onClose();
			} else if (result.status === "error") {
				onToast(`Couldn't save: ${result.error}`);
			}
		} catch (err) {
			onToast(`Couldn't save: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			setSaving(false);
		}
	};

	const startDrag = (handle: string) => (e: React.PointerEvent<HTMLElement>) => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		drag.current = { handle, x: e.clientX, y: e.clientY, from: edits.crop };
	};

	const moveDrag = (e: React.PointerEvent) => {
		const from = drag.current;
		if (!from || !shown) return;
		const dx = (e.clientX - from.x) / shown.width;
		const dy = (e.clientY - from.y) / shown.height;
		setEdits((current) => ({ ...current, crop: dragged(from.from, from.handle, dx, dy) }));
	};

	const endDrag = () => {
		drag.current = null;
	};

	const slider = (label: string, key: "brightness" | "contrast" | "saturation") => (
		<label className="slider">
			<span className="slider__label">{label}</span>
			<span className="slider__value">{edits[key] > 0 ? `+${edits[key]}` : edits[key]}</span>
			<input
				type="range"
				min={-100}
				max={100}
				step={1}
				value={edits[key]}
				onChange={(e) => {
					const value = Number(e.currentTarget.value);
					setEdits((current) => ({ ...current, [key]: value }));
				}}
				onDoubleClick={() => setEdits((current) => ({ ...current, [key]: 0 }))}
				title="Double-click to reset"
			/>
		</label>
	);

	return (
		<div className="viewer" ref={root} tabIndex={-1} role="dialog" aria-label={`Edit ${item.name}`}>
			<header className="viewer__bar">
				<div className="viewer__back-slot">
					<button type="button" className="btn btn--ghost viewer__back" onClick={onClose} title="Cancel (Esc)">
						<Close />
						Cancel
					</button>
				</div>

				<div className="viewer__title">
					<span className="viewer__name">{item.name}</span>
					<span className="viewer__meta">Editing a copy</span>
				</div>

				<div className="viewer__tools">
					<button type="button" className="btn" onClick={() => setEdits(UNTOUCHED)} disabled={!changed || saving}>
						Reset
					</button>
					<button type="button" className="btn btn--primary" onClick={save} disabled={saving || !natural}>
						<Download />
						{saving ? "Saving" : "Save a copy"}
					</button>
				</div>
			</header>

			<div className="viewer__body">
				<div className="viewer__stage" ref={stage}>
					{!shown && (
						<div className="notice" role="status">
							<span className="spinner" />
						</div>
					)}
					<div
						className="edit"
						style={shown ? { width: shown.width, height: shown.height } : { width: 0, height: 0 }}
					>
						<img
							className="edit__img"
							src={fullUrl}
							alt={item.name}
							draggable={false}
							onLoad={(e) =>
								setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
							}
							style={
								shown
									? {
											width: sideways ? shown.height : shown.width,
											height: sideways ? shown.width : shown.height,
											transform: `translate(-50%, -50%) scaleX(${edits.flip ? -1 : 1}) rotate(${edits.turns * 90}deg)`,
											filter,
										}
									: undefined
							}
						/>
						{shown && (
							<div
								className="crop"
								style={{
									left: `${edits.crop.x * 100}%`,
									top: `${edits.crop.y * 100}%`,
									width: `${edits.crop.w * 100}%`,
									height: `${edits.crop.h * 100}%`,
								}}
								onPointerDown={startDrag("move")}
								onPointerMove={moveDrag}
								onPointerUp={endDrag}
								onPointerCancel={endDrag}
							>
								{HANDLES.map((handle) => (
									<span
										key={handle}
										className={`crop__handle crop__handle--${handle}`}
										onPointerDown={startDrag(handle)}
									/>
								))}
							</div>
						)}
					</div>
				</div>

				<aside className="panel" aria-label="Editing tools">
					<section className="panel__section">
						<h2 className="panel__title">Rotate and flip</h2>
						<div className="panel__buttons">
							<button type="button" className="btn" onClick={() => turn(false)} title="Rotate left">
								<RotateLeft />
								Left
							</button>
							<button type="button" className="btn" onClick={() => turn(true)} title="Rotate right">
								<RotateRight />
								Right
							</button>
							<button type="button" className="btn" onClick={flip} title="Flip sideways" aria-pressed={edits.flip}>
								<Flip />
								Flip
							</button>
						</div>
					</section>

					<section className="panel__section">
						<h2 className="panel__title">Crop</h2>
						<p className="panel__hint">Drag the corners or edges of the frame on the photo</p>
						{outputSize && (
							<p className="panel__figure">
								{outputSize.width.toLocaleString()} × {outputSize.height.toLocaleString()}
							</p>
						)}
					</section>

					<section className="panel__section">
						<h2 className="panel__title">Light and colour</h2>
						{slider("Brightness", "brightness")}
						{slider("Contrast", "contrast")}
						{slider("Saturation", "saturation")}
					</section>
				</aside>
			</div>
		</div>
	);
}
