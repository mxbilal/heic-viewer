/**
 * The app mark: two prints, the front one a small landscape. Same drawing as the app
 * icon (scripts/make-icons.cjs), minus the tile behind it.
 */
export function Logo({ size = 22 }: { size?: number }): JSX.Element {
	return (
		<svg width={size} height={size} viewBox="196 216 640 640" aria-hidden="true">
			<g transform="rotate(-11 440 462)">
				<rect x="236" y="258" width="408" height="408" rx="76" fill="var(--accent-dim)" />
			</g>
			<g transform="rotate(5 556 556)">
				<clipPath id="logo-front">
					<rect x="332" y="332" width="448" height="448" rx="84" />
				</clipPath>
				<rect x="332" y="332" width="448" height="448" rx="84" fill="var(--accent)" />
				<g clipPath="url(#logo-front)" fill="var(--bg)">
					<circle cx="668" cy="452" r="46" />
					<path d="M300 800 L300 700 L452 520 Q470 500 488 520 L572 622 L620 568 Q638 548 656 568 L812 760 L812 800 Z" />
				</g>
			</g>
		</svg>
	);
}
