/**
 * Renders the app icon from one SVG definition to the PNGs electron-builder needs.
 * Run with: npx electron scripts/make-icons.cjs
 *
 *   build/icon.png      1024px, tile inset with margins (macOS dock convention)
 *   build/icon-win.png  1024px, tile edge to edge (Windows taskbar convention)
 *   build/icon.svg      the edge-to-edge source, kept for reference
 */
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const AMBER = "#f5a83a";
const AMBER_DIM = "#8a6226";
const TILE_TOP = "#262628";
const TILE_BOTTOM = "#151516";

/** The two-print mark on a 1024 grid, without the tile behind it. */
const mark = `
	<g transform="rotate(-11 440 462)">
		<rect x="236" y="258" width="408" height="408" rx="76" fill="${AMBER_DIM}"/>
	</g>
	<g transform="rotate(5 556 556)">
		<clipPath id="front"><rect x="332" y="332" width="448" height="448" rx="84"/></clipPath>
		<rect x="332" y="332" width="448" height="448" rx="84" fill="${AMBER}"/>
		<g clip-path="url(#front)" fill="${TILE_BOTTOM}">
			<circle cx="668" cy="452" r="46"/>
			<path d="M300 800 L300 700 L452 520 Q470 500 488 520 L572 622 L620 568 Q638 548 656 568 L812 760 L812 800 Z"/>
		</g>
	</g>`;

function svg({ inset }) {
	const size = 1024 - inset * 2;
	const radius = Math.round(size * 0.2237);
	const scale = size / 1024;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
	<defs>
		<linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="${TILE_TOP}"/>
			<stop offset="1" stop-color="${TILE_BOTTOM}"/>
		</linearGradient>
	</defs>
	<rect x="${inset}" y="${inset}" width="${size}" height="${size}" rx="${radius}" fill="url(#tile)"/>
	<rect x="${inset + 3}" y="${inset + 3}" width="${size - 6}" height="${size - 6}" rx="${radius - 3}" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="6"/>
	<g transform="translate(${inset} ${inset}) scale(${scale})">
		<g transform="translate(512 512) scale(1.16) translate(-508 -520)">${mark}
		</g>
	</g>
</svg>`;
}

async function render(markup, outFile) {
	const win = new BrowserWindow({
		width: 1024,
		height: 1024,
		show: false,
		frame: false,
		transparent: true,
		useContentSize: true,
		webPreferences: { offscreen: true },
	});
	const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${markup}</body></html>`;
	await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
	await new Promise((r) => setTimeout(r, 300));
	const image = await win.webContents.capturePage();
	fs.writeFileSync(outFile, image.resize({ width: 1024, height: 1024, quality: "best" }).toPNG());
	win.destroy();
}

// Each render closes its window; without this Electron would quit after the first one.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
	const out = path.join(__dirname, "..", "build");
	fs.mkdirSync(out, { recursive: true });
	fs.writeFileSync(path.join(out, "icon.svg"), svg({ inset: 0 }));
	await render(svg({ inset: 100 }), path.join(out, "icon.png"));
	await render(svg({ inset: 0 }), path.join(out, "icon-win.png"));
	console.log("icons written to build/");
	app.quit();
});
