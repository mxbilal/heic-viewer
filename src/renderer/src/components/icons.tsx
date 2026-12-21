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

/** Solid, unlike the rest: a play triangle reads as an outline only at large sizes. */
export const Play = ({ size = 16, className }: IconProps) => (
	<svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" />
	</svg>
);
