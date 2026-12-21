import { memo, useCallback, useRef } from "react";
import type { MediaItem, Prepared } from "../../../shared/types";
import { formatDuration } from "../format";
import { Alert, Play } from "./icons";

type Props = {
	items: MediaItem[];
	prepared: Record<string, Prepared>;
	/** Called when a tile comes near the viewport and needs its thumbnail. */
	onNeeded: (path: string) => void;
	onSelect: (path: string) => void;
};

export function Gallery({ items, prepared, onNeeded, onSelect }: Props): JSX.Element {
	const neededRef = useRef(onNeeded);
	neededRef.current = onNeeded;
	const observerRef = useRef<IntersectionObserver | null>(null);

	// One observer for every tile. Thumbnails are only made for tiles on or near the
	// screen, so a folder of thousands of photos opens at once and decodes as you scroll.
	const watch = useCallback((node: HTMLElement | null) => {
		if (!node) return;
		// The scrolling gallery has to be the observer's root: with the default root,
		// tiles scrolled out of the gallery count as hidden however large the margin is.
		observerRef.current ??= new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const path = (entry.target as HTMLElement).dataset.path;
					if (path) neededRef.current(path);
					observerRef.current?.unobserve(entry.target);
				}
			},
			{ root: node.closest(".gallery"), rootMargin: "600px 0px" },
		);
		observerRef.current.observe(node);
	}, []);

	return (
		<main className="gallery">
			{items.map((item, index) => (
				<Tile
					key={item.path}
					item={item}
					index={index}
					prepared={prepared[item.path]}
					watch={watch}
					onSelect={onSelect}
				/>
			))}
		</main>
	);
}

type TileProps = {
	item: MediaItem;
	index: number;
	prepared: Prepared | undefined;
	watch: (node: HTMLElement | null) => void;
	onSelect: (path: string) => void;
};

const Tile = memo(function Tile({ item, index, prepared, watch, onSelect }: TileProps): JSX.Element {
	const failed = prepared?.ok === false;
	const thumb = prepared?.ok ? prepared.thumbUrl : null;
	const duration = prepared?.ok ? prepared.video?.duration : null;
	const state = failed ? "failed" : prepared ? "ready" : "loading";

	return (
		<button
			type="button"
			ref={watch}
			data-path={item.path}
			data-index={index}
			className={`tile tile--${state}`}
			onClick={() => onSelect(item.path)}
			title={item.name}
		>
			<span className="tile__frame">
				{thumb && <img className="tile__img" src={thumb} alt="" draggable={false} />}
				{failed && (
					<span className="tile__note">
						<Alert size={20} />
						Can't open
					</span>
				)}
				{item.kind === "video" && !failed && (
					<span className="tile__play">
						<Play size={14} />
					</span>
				)}
				{item.isHeic && !failed && <span className="tag tile__tag">HEIC</span>}
				{item.kind === "video" && duration != null && (
					<span className="tag tile__tag">{formatDuration(duration)}</span>
				)}
			</span>
			<span className="tile__name">{item.name}</span>
		</button>
	);
});
