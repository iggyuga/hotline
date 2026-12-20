import { useEffect, useRef, useState } from "react";
import { avatarUrl } from "../avatars";
import type { Clip, Look } from "../generated/contract";
import { wire } from "../wire";
import type { Mood } from "./mood";
import "./faces.css";

const readClip = (personaId: string, hash: string, offset: number) => wire.command("look.clip_read", { personaId, hash, offset });

/** How long a new mood waits before its clip takes over, so the face reacts rather than cuts. */
const TAKE_OVER_AFTER = 1200;
/** How long the next clip fades in over the one it replaces; faces.css says the same. */
const FADE = 450;

/**
 * A face made of a clip per mood; a mood with no clip of its own plays the
 * idle clip. A new mood's clip takes over a moment after the mood changes, or
 * when the clip on screen ends if that is sooner, fading in over it. A still
 * face holds the frame it is on and changes without fading.
 */
export function VideoFace({ personaId, clips, mood, still }: { personaId: string; clips: Look["clips"]; mood: Mood; still: boolean }) {
	const wanted: Clip | undefined = clips[mood] ?? clips.idle;
	const [shown, setShown] = useState<Clip | undefined>(wanted);
	const [coming, setComing] = useState<Clip | undefined>(undefined);
	const [fading, setFading] = useState(false);

	if (shown === undefined && wanted !== undefined) setShown(wanted);

	// The wanted clip takes over shortly, unless the mood goes back first. Keyed
	// on hashes: a roster update hands over equal clips as new objects, and
	// must not restart the wait.
	const latest = useRef(wanted);
	latest.current = wanted;
	const wantedHash = wanted?.hash;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the wanted clip is read from `latest`; its hash is what restarts the wait.
	useEffect(() => {
		const wanted = latest.current;
		if (wanted === undefined || wanted.hash === shown?.hash) {
			setComing(undefined);
			setFading(false);
			return;
		}
		if (still) {
			setShown(wanted);
			setComing(undefined);
			return;
		}
		const timer = setTimeout(() => setComing(wanted), TAKE_OVER_AFTER);
		return () => clearTimeout(timer);
	}, [wantedHash, shown, still]);

	// Once the next clip is playing and has faded in, it is the one on screen.
	useEffect(() => {
		if (!fading || coming === undefined) return;
		const timer = setTimeout(() => {
			setShown(coming);
			setComing(undefined);
			setFading(false);
		}, FADE);
		return () => clearTimeout(timer);
	}, [fading, coming]);

	if (shown === undefined) return null;
	const layers = coming !== undefined && coming.hash !== shown.hash ? [shown, coming] : [shown];
	return (
		<span className="face-clips">
			{layers.map((clip) => {
				const isComing = clip === coming;
				return (
					<ClipVideo
						key={clip.hash}
						personaId={personaId}
						clip={clip}
						still={still}
						className={isComing ? (fading ? "face-video face-coming face-in" : "face-video face-coming") : "face-video"}
						onStarted={() => {
							if (isComing) setFading(true);
						}}
						onEnded={(video) => {
							if (isComing) return;
							if (wanted !== undefined && wanted.hash !== clip.hash) {
								setComing(wanted);
								return;
							}
							void video.play().catch(() => {});
						}}
					/>
				);
			})}
		</span>
	);
}

/** One clip, loaded by hash, playing unless the face is still. */
function ClipVideo({
	personaId,
	clip,
	still,
	className,
	onStarted,
	onEnded,
}: {
	personaId: string;
	clip: Clip;
	still: boolean;
	className: string;
	onStarted(): void;
	onEnded(video: HTMLVideoElement): void;
}) {
	const [url, setUrl] = useState<string | undefined>(undefined);
	const video = useRef<HTMLVideoElement>(null);

	useEffect(() => {
		let gone = false;
		avatarUrl(personaId, clip.hash, readClip).then(
			(next) => {
				if (!gone) setUrl(next.url);
			},
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [personaId, clip.hash]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new url is a new video to start or hold.
	useEffect(() => {
		const element = video.current;
		if (element === null) return;
		if (still) element.pause();
		else void element.play().catch(() => {});
	}, [still, url]);

	if (url === undefined) return null;
	return (
		<video
			ref={video}
			className={className}
			src={url}
			autoPlay={!still}
			muted
			playsInline
			preload="auto"
			onPlaying={onStarted}
			onEnded={(event) => {
				if (!still) onEnded(event.currentTarget);
			}}
		/>
	);
}
