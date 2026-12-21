import type { MediaItem } from "../../../preload";

type Props = {
	items: MediaItem[];
	onSelect: (index: number) => void;
};

export function Gallery({ items, onSelect }: Props): JSX.Element {
	return (
		<div className="gallery">
			{items.map((item, index) => (
				<button
					type="button"
					key={item.path}
					className="thumb"
					onClick={() => onSelect(index)}
					title={item.name}
				>
					<div className="thumb__frame">
						{item.previewUrl ? (
							<img className="thumb__img" src={item.previewUrl} alt={item.name} loading="lazy" />
						) : (
							<div className={`thumb__placeholder thumb__placeholder--${item.kind}`}>
								{item.kind === "video" ? "▶" : "!"}
							</div>
						)}
						{item.isHeic && <span className="thumb__badge">HEIC</span>}
						{item.kind === "video" && <span className="thumb__badge thumb__badge--video">Video</span>}
					</div>
					<span className="thumb__name">{item.name}</span>
				</button>
			))}
		</div>
	);
}
