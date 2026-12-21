import { useCallback, useRef, useState } from "react";
import type { ExpandResult, MediaItem, Prepared } from "../../shared/types";

/**
 * The photos and videos open in the window, and what is known about each.
 *
 * Adding files only lists them; `need` is what actually decodes one, and is called for
 * the tiles on screen and the item being viewed.
 */
export function useLibrary() {
	const [items, setItems] = useState<MediaItem[]>([]);
	const [prepared, setPrepared] = useState<Record<string, Prepared>>({});
	const [opening, setOpening] = useState(false);
	const asked = useRef(new Set<string>());
	const finished = useRef(new Set<string>());
	/** Bumped by `clear`, so results for a cleared list are dropped when they arrive. */
	const generation = useRef(0);

	const add = useCallback(async (paths: string[]): Promise<ExpandResult> => {
		if (paths.length === 0) return { items: [], skipped: 0 };
		setOpening(true);
		try {
			const result = await window.api.expandPaths(paths);
			setItems((prev) => {
				const known = new Set(prev.map((item) => item.path));
				const fresh = result.items.filter((item) => !known.has(item.path));
				return fresh.length ? [...prev, ...fresh] : prev;
			});
			return result;
		} finally {
			setOpening(false);
		}
	}, []);

	/** Asks for an item to be made ready. `urgent` moves a waiting decode to the front. */
	const need = useCallback((path: string, urgent = false) => {
		if (finished.current.has(path)) return;
		if (asked.current.has(path) && !urgent) return;
		asked.current.add(path);
		const startedIn = generation.current;
		window.api.prepare(path, urgent).then((result) => {
			if (generation.current !== startedIn) return;
			finished.current.add(path);
			setPrepared((prev) => (prev[path] ? prev : { ...prev, [path]: result }));
		});
	}, []);

	const clear = useCallback(() => {
		generation.current++;
		asked.current.clear();
		finished.current.clear();
		setItems([]);
		setPrepared({});
	}, []);

	return { items, prepared, opening, add, need, clear };
}
