import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
	Details,
	ExpandResult,
	ExportProgressEvent,
	ExportResult,
	MenuCommand,
	Prepared,
	ProgressEvent,
	SaveResult,
	TranscodeResult,
} from "../shared/types";

/** Subscribes to a main-process event and returns the function that unsubscribes. */
function listen<T>(channel: string, handler: (payload: T) => void): () => void {
	const wrapped = (_event: Electron.IpcRendererEvent, payload: T) => handler(payload);
	ipcRenderer.on(channel, wrapped);
	return () => ipcRenderer.removeListener(channel, wrapped);
}

const api = {
	platform: process.platform,

	pickFiles: (): Promise<string[]> => ipcRenderer.invoke("pick-files"),
	pickFolder: (): Promise<string[]> => ipcRenderer.invoke("pick-folder"),
	initialPaths: (): Promise<string[]> => ipcRenderer.invoke("initial-paths"),
	/** The real path of a dropped file. Empty for things that are not files on disk. */
	pathForFile: (file: File): string => webUtils.getPathForFile(file),

	expandPaths: (paths: string[]): Promise<ExpandResult> => ipcRenderer.invoke("expand-paths", paths),
	prepare: (path: string, urgent = false): Promise<Prepared> =>
		ipcRenderer.invoke("prepare", path, urgent),

	details: (path: string): Promise<Details | null> => ipcRenderer.invoke("details", path),
	/** A photo as bytes the window can draw for editing. Null if it cannot be read. */
	readImage: (path: string): Promise<Uint8Array | null> => ipcRenderer.invoke("read-image", path),
	saveEdited: (path: string, jpeg: Uint8Array): Promise<SaveResult> =>
		ipcRenderer.invoke("save-edited", path, jpeg),

	saveAsJpg: (path: string): Promise<SaveResult> => ipcRenderer.invoke("save-as-jpg", path),
	exportJpgs: (paths: string[]): Promise<ExportResult> => ipcRenderer.invoke("export-jpgs", paths),
	saveAsMp4: (path: string): Promise<SaveResult> => ipcRenderer.invoke("save-as-mp4", path),
	showInFolder: (path: string): Promise<void> => ipcRenderer.invoke("show-in-folder", path),

	transcode: (path: string): Promise<TranscodeResult> => ipcRenderer.invoke("transcode", path),
	cancelTranscode: (path: string): Promise<void> => ipcRenderer.invoke("cancel-transcode", path),
	forceTranscode: (): Promise<boolean> => ipcRenderer.invoke("force-transcode"),

	onOpenPaths: (handler: (paths: string[]) => void) => listen("open-paths", handler),
	onMenu: (handler: (command: MenuCommand) => void) => listen("menu", handler),
	onTranscodeProgress: (handler: (event: ProgressEvent) => void) =>
		listen("transcode-progress", handler),
	onExportProgress: (handler: (event: ExportProgressEvent) => void) =>
		listen("export-progress", handler),
};

export type HeicViewerApi = typeof api;

contextBridge.exposeInMainWorld("api", api);
