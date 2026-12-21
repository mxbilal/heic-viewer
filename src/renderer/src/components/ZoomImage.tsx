import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus } from "./icons";

export type ZoomControl = {
	/** Returns to the fitted view. False if it was already fitted. */
	reset: () => boolean;
	zoomBy: (factor: number) => void;
};

type Props = {
	thumbUrl: string | null;
	fullUrl: string;
	alt: string;
	control: MutableRefObject<ZoomControl | null>;
	onSize: (width: number, height: number) => void;
	onFail: () => void;
};

type View = { scale: number; x: number; y: number };

const FIT: View = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 8;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * A photo fitted to the stage that can be zoomed with the wheel, a pinch, a double
 * click or the buttons, and dragged around once zoomed.
 *
 * The thumbnail is shown underneath until the full-size photo arrives, so opening a
 * photo that is still decoding shows something straight away.
 */
export function ZoomImage({ thumbUrl, fullUrl, alt, control, onSize, onFail }: Props): JSX.Element {
	const stage = useRef<HTMLDivElement>(null);
	const [view, setView] = useState<View>(FIT);
	const [loaded, setLoaded] = useState(false);
	const [dragging, setDragging] = useState(false);
	const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);

	/** Keeps the photo from being dragged off the stage. */
	const bounded = useCallback((scale: number, x: number, y: number): View => {
		const el = stage.current;
		if (!el || scale <= 1) return FIT;
		const maxX = (el.clientWidth * (scale - 1)) / 2;
		const maxY = (el.clientHeight * (scale - 1)) / 2;
		return { scale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
	}, []);

	/** Zooms by `factor`, keeping the point under the cursor (or the centre) in place. */
	const zoomAt = useCallback(
		(factor: number, clientX?: number, clientY?: number) => {
			const el = stage.current;
			if (!el) return;
			const rect = el.getBoundingClientRect();
			const px = clientX === undefined ? 0 : clientX - (rect.left + rect.width / 2);
			const py = clientY === undefined ? 0 : clientY - (rect.top + rect.height / 2);
			setView((v) => {
				const scale = clamp(v.scale * factor, 1, MAX_SCALE);
				const k = scale / v.scale;
				return bounded(scale, px - (px - v.x) * k, py - (py - v.y) * k);
			});
		},
		[bounded],
	);

	const zoomed = view.scale > 1;
	const zoomedRef = useRef(zoomed);
	zoomedRef.current = zoomed;

	useEffect(() => {
		control.current = {
			reset: () => {
				const was = zoomedRef.current;
				setView(FIT);
				return was;
			},
			zoomBy: (factor) => zoomAt(factor),
		};
		return () => {
			control.current = null;
		};
	}, [control, zoomAt]);

	// React attaches wheel listeners as passive, which cannot stop the page from
	// scrolling or pinch-zooming, so this one is attached by hand.
	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			// A trackpad pinch arrives as a wheel event with ctrlKey and small deltas.
			const speed = e.ctrlKey ? 0.012 : 0.0018;
			zoomAt(Math.exp(-e.deltaY * speed), e.clientX, e.clientY);
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [zoomAt]);

	return (
		<div
			ref={stage}
			className={`zoom${zoomed ? " zoom--zoomed" : ""}${dragging ? " zoom--dragging" : ""}`}
			onDoubleClick={(e) => (zoomed ? setView(FIT) : zoomAt(2.5, e.clientX, e.clientY))}
			onPointerDown={(e) => {
				if (!zoomed || e.button !== 0) return;
				e.currentTarget.setPointerCapture(e.pointerId);
				drag.current = { pointerX: e.clientX, pointerY: e.clientY, x: view.x, y: view.y };
				setDragging(true);
			}}
			onPointerMove={(e) => {
				const from = drag.current;
				if (!from) return;
				setView((v) =>
					bounded(v.scale, from.x + e.clientX - from.pointerX, from.y + e.clientY - from.pointerY),
				);
			}}
			onPointerUp={() => {
				drag.current = null;
				setDragging(false);
			}}
			onPointerCancel={() => {
				drag.current = null;
				setDragging(false);
			}}
		>
			<div
				className="zoom__layer"
				style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
			>
				{thumbUrl && !loaded && <img className="zoom__img zoom__img--preview" src={thumbUrl} alt="" draggable={false} />}
				<img
					className="zoom__img"
					src={fullUrl}
					alt={alt}
					draggable={false}
					style={{ opacity: loaded ? 1 : 0 }}
					onLoad={(e) => {
						setLoaded(true);
						onSize(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
					}}
					onError={onFail}
				/>
			</div>

			<div className="zoom__controls" onDoubleClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
				<button type="button" className="iconbtn" onClick={() => zoomAt(1 / 1.5)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out (−)">
					<Minus />
				</button>
				<button
					type="button"
					className="zoom__level"
					onClick={() => setView(FIT)}
					disabled={!zoomed}
					title="Fit to window (0)"
				>
					{zoomed ? `${view.scale.toFixed(1)}×` : "Fit"}
				</button>
				<button type="button" className="iconbtn" onClick={() => zoomAt(1.5)} disabled={view.scale >= MAX_SCALE} aria-label="Zoom in" title="Zoom in (+)">
					<Plus />
				</button>
			</div>
		</div>
	);
}
