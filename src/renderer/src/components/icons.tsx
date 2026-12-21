import type { ReactNode } from "react";

/**
 * The line icons used across the window. Paths follow the Lucide set (ISC licence),
 * drawn at one size and stroke so they sit evenly next to text.
 */

type IconProps = { size?: number; className?: string };

function Icon({ size = 16, className, children }: IconProps & { children: ReactNode }): JSX.Element {
	return (
		<svg
			className={className}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{children}
		</svg>
	);
}

export const ArrowLeft = (p: IconProps) => (
	<Icon {...p}>
		<path d="M19 12H5" />
		<path d="m12 19-7-7 7-7" />
	</Icon>
);

export const ChevronLeft = (p: IconProps) => (
	<Icon {...p}>
		<path d="m15 18-6-6 6-6" />
	</Icon>
);

export const ChevronRight = (p: IconProps) => (
	<Icon {...p}>
		<path d="m9 18 6-6-6-6" />
	</Icon>
);

export const Folder = (p: IconProps) => (
	<Icon {...p}>
		<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
	</Icon>
);

export const Download = (p: IconProps) => (
	<Icon {...p}>
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
		<path d="m7 10 5 5 5-5" />
		<path d="M12 15V3" />
	</Icon>
);

export const Close = (p: IconProps) => (
	<Icon {...p}>
		<path d="M18 6 6 18" />
		<path d="m6 6 12 12" />
	</Icon>
);

export const Plus = (p: IconProps) => (
	<Icon {...p}>
		<path d="M5 12h14" />
		<path d="M12 5v14" />
	</Icon>
);

export const Minus = (p: IconProps) => (
	<Icon {...p}>
		<path d="M5 12h14" />
	</Icon>
);

export const Alert = (p: IconProps) => (
	<Icon {...p}>
		<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
		<path d="M12 9v4" />
		<path d="M12 17h.01" />
	</Icon>
);

export const Info = (p: IconProps) => (
	<Icon {...p}>
		<circle cx="12" cy="12" r="10" />
		<path d="M12 16v-4" />
		<path d="M12 8h.01" />
	</Icon>
);

export const Sliders = (p: IconProps) => (
	<Icon {...p}>
		<path d="M21 4h-7" />
		<path d="M10 4H3" />
		<path d="M21 12h-9" />
		<path d="M8 12H3" />
		<path d="M21 20h-5" />
		<path d="M12 20H3" />
		<path d="M14 2v4" />
		<path d="M8 10v4" />
		<path d="M16 18v4" />
	</Icon>
);

export const RotateLeft = (p: IconProps) => (
	<Icon {...p}>
		<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
		<path d="M3 3v5h5" />
	</Icon>
);

export const RotateRight = (p: IconProps) => (
	<Icon {...p}>
		<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
		<path d="M21 3v5h-5" />
	</Icon>
);

export const Flip = (p: IconProps) => (
	<Icon {...p}>
		<path d="m3 7 5 5-5 5V7" />
		<path d="m21 7-5 5 5 5V7" />
		<path d="M12 20v2" />
		<path d="M12 14v2" />
		<path d="M12 8v2" />
		<path d="M12 2v2" />
	</Icon>
);

/** Solid, unlike the rest: a play triangle reads as an outline only at large sizes. */
export const Play = ({ size = 16, className }: IconProps) => (
	<svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" />
	</svg>
);
