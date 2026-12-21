import type { HeicViewerApi } from "../../preload";

declare global {
	interface Window {
		api: HeicViewerApi;
	}
}
