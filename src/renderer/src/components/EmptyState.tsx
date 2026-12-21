import { Folder } from "./icons";

type Props = {
	opening: boolean;
	onOpenFiles: () => void;
	onOpenFolder: () => void;
};

const FORMATS = ["HEIC", "HEIF", "JPG", "PNG", "MOV", "MP4"];

export function EmptyState({ opening, onOpenFiles, onOpenFolder }: Props): JSX.Element {
	return (
		<main className="empty">
			<Prints />
			<h1 className="empty__title">Open your iPhone photos</h1>
			<p className="empty__sub">
				Drop photos, videos or a whole folder anywhere in this window. Everything stays on this
				computer, nothing is uploaded.
			</p>
			<div className="empty__actions">
				<button type="button" className="btn btn--primary btn--lg" onClick={onOpenFiles} disabled={opening}>
					{opening ? "Opening" : "Open photos"}
				</button>
				<button type="button" className="btn btn--lg" onClick={onOpenFolder} disabled={opening}>
					<Folder />
					Open folder
				</button>
			</div>
			<ul className="empty__formats" aria-label="Supported formats">
				{FORMATS.map((format) => (
					<li key={format} className="tag">
						{format}
					</li>
				))}
			</ul>
		</main>
	);
}

/** Three prints on the table; the front one is the landscape from the app mark. */
function Prints(): JSX.Element {
	return (
		<svg className="empty__art" width="280" height="188" viewBox="0 0 280 188" aria-hidden="true">
			<defs>
				<linearGradient id="print-sky" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#f8bf63" />
					<stop offset="1" stopColor="#ee9628" />
				</linearGradient>
				<clipPath id="print-front">
					<rect x="76" y="26" width="128" height="128" rx="14" />
				</clipPath>
			</defs>
			<g transform="rotate(-13 92 100)">
				<rect x="34" y="42" width="116" height="116" rx="13" fill="#1e1e20" stroke="rgba(237,237,237,0.1)" />
			</g>
			<g transform="rotate(10 190 100)">
				<rect x="132" y="40" width="116" height="116" rx="13" fill="#262628" stroke="rgba(237,237,237,0.1)" />
			</g>
			<g transform="rotate(-2 140 90)">
				<rect x="76" y="26" width="128" height="128" rx="14" fill="url(#print-sky)" />
				<g clipPath="url(#print-front)">
					<circle cx="170" cy="62" r="13" fill="#fff3d6" />
					<path d="M60 160 L60 118 L98 84 Q104 79 110 85 L134 110 L150 96 Q156 91 162 97 L220 150 L220 160 Z" fill="#a8641d" />
					<path d="M60 160 L60 140 L112 108 Q118 104 124 109 L146 128 L170 114 Q176 111 181 116 L220 148 L220 160 Z" fill="#141415" />
				</g>
			</g>
		</svg>
	);
}
