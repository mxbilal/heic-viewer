import { contextBridge, ipcRenderer } from "electron";

export type MediaKind = "image" | "video" | "unsupported";

export type MediaItem = {
	path: string;
	name: string;
	kind: MediaKind;
	isHeic: boolean;
	previewUrl: string | null;
	error?: string;
};

const api = {
	openDialog: (): Promise<string[]> => ipcRenderer.invoke("open-dialog"),
	openFolder: (): Promise<string[]> => ipcRenderer.invoke("open-folder"),
	loadMedia: (path: string): Promise<MediaItem> => ipcRenderer.invoke("load-media", path),
	saveAsJpg: (path: string): Promise<string | null> => ipcRenderer.invoke("save-as-jpg", path),
	initialPaths: (): Promise<string[]> => ipcRenderer.invoke("initial-paths"),
};

export type HeicViewerApi = typeof api;

contextBridge.exposeInMainWorld("api", api);
