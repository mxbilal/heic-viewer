import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaItem, Prepared } from "../../../shared/types";

type Props = {
	item: MediaItem;
	prepared: Extract<Prepared, { ok: true }>;
};

type Phase =
	| { name: "checking" }
	| { name: "playing"; url: string; converted: boolean }
	| { name: "converting" }
	| { name: "failed"; error: string };

/** Whether this computer can play HEVC by itself (it needs hardware that decodes it). */
function playsHevc(): boolean {
	return document.createElement("video").canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') !== "";
}

/**
 * Plays a clip. iPhone videos are HEVC, which many Windows PCs cannot play without
 * a paid extension: when the clip will not play as it is, it is converted once to
 * H.264 (kept for next time) and that copy is played instead.
 */
export function VideoPlayer({ item, prepared }: Props): JSX.Element {
	const [phase, setPhase] = useState<Phase>({ name: "checking" });
	const [percent, setPercent] = useState(0);
	const alive = useRef(true);

	const convert = useCallback(async () => {
		setPercent(0);
		setPhase({ name: "converting" });
		const result = await window.api.transcode(item.path);
		if (!alive.current || result.status === "cancelled") return;
		if (result.status === "ready") setPhase({ name: "playing", url: result.url, converted: true });
		else setPhase({ name: "failed", error: result.error });
	}, [item.path]);

	useEffect(() => {
		alive.current = true;
		const stopListening = window.api.onTranscodeProgress((event) => {
			if (event.path === item.path) setPercent(event.percent);
		});
		window.api.forceTranscode().then((force) => {
			if (!alive.current) return;
			const hevc = prepared.video?.codec === "hevc";
			if (!force && (!hevc || playsHevc())) {
				setPhase({ name: "playing", url: prepared.fullUrl, converted: false });
			} else {
				convert();
			}
		});
		return () => {
			alive.current = false;
			stopListening();
			window.api.cancelTranscode(item.path);
		};
	}, [item.path, prepared.fullUrl, prepared.video?.codec, convert]);

	if (phase.name === "playing") {
		// The original failing to play is expected on some PCs and leads to a conversion;
		// the converted copy failing is a real error.
		const giveUp = () => {
			if (phase.converted) setPhase({ name: "failed", error: "The converted video would not play." });
			else convert();
		};
		return (
			// biome-ignore lint/a11y/useMediaCaption: personal clips have no caption track
			<video
				key={phase.url}
				className="video"
				src={phase.url}
				poster={prepared.thumbUrl ?? undefined}
				controls
				autoPlay
				onError={giveUp}
				onLoadedMetadata={(e) => {
					// Sound but no picture: the player skipped a video track it cannot decode.
					if (e.currentTarget.videoWidth === 0) giveUp();
				}}
			/>
		);
	}

	if (phase.name === "failed") {
		return (
			<div className="notice">
				<p className="notice__title">This video can't be played</p>
				<p className="notice__text">{phase.error}</p>
			</div>
		);
	}

	return (
		<div className="converting">
			{prepared.thumbUrl && <img className="converting__poster" src={prepared.thumbUrl} alt="" />}
			<div className="converting__panel" role="status">
				<p className="notice__title">
					{phase.name === "converting" ? "Getting this video ready to play" : "Opening video"}
				</p>
				{phase.name === "converting" && (
					<>
						<p className="notice__text">
							This PC can't play the iPhone's video format directly, so it is being converted. It
							only happens once per video.
						</p>
						<div className="progress" aria-hidden="true">
							<div className="progress__fill" style={{ transform: `scaleX(${percent / 100})` }} />
						</div>
						<p className="converting__percent">{Math.round(percent)}%</p>
					</>
				)}
			</div>
		</div>
	);
}
