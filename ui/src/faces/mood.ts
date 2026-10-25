import { useEffect, useState, useSyncExternalStore } from "react";
import type { Look, Mood, RosterEntry } from "../generated/contract";
import { useFacePrefs } from "./prefs";

/**
 * What an animated face shows, worked out from what the window already knows
 * about the teammate: its session state, whether it waits on you, and whether
 * you are typing to it. Nothing here reaches the desk; a mood is a reading of
 * the roster, not part of it.
 */
export type { Mood };

/** How long a finished turn shows its bounce before the face settles. */
const DONE_FOR = 2600;
/** How long after the last keystroke the face stops watching you type. */
const TYPING_FOR = 2500;
/** How long after the pointer last moved the face still looks at you. */
const POINTER_FOR = 2000;
/**
 * A face waiting on you, from the last thing that happened: at ease, then
 * arms crossed, then grumpy, then needy, then asleep. Each stage is about one
 * clip long, so every mood plays through before the next.
 */
const WAITING: readonly { until: number; mood: Mood }[] = [
	{ until: 10_000, mood: "idle" },
	{ until: 20_000, mood: "crossed-arms" },
	{ until: 30_000, mood: "grumpy" },
	{ until: 40_000, mood: "needy" },
];

type Seen = { state: RosterEntry["session"]["state"]; waiting: boolean; working: boolean };

const seen = new Map<string, Seen>();
/** Each teammate's look and picture, so a face anywhere on screen draws from the record without every caller passing it. */
const looks = new Map<string, { look: Look | undefined; hash: string | undefined }>();
const typing = new Map<string, { at: number; caret: number }>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
	version++;
	for (const listener of listeners) listener();
}

/** The window's roster, so every face on screen reads the same state. */
export function noteRoster(roster: readonly RosterEntry[]) {
	for (const entry of roster) {
		seen.set(entry.persona.id, { state: entry.session.state, waiting: entry.waiting, working: entry.activity !== undefined });
		looks.set(entry.persona.id, { look: entry.persona.look, hash: entry.persona.avatar?.hash });
	}
	changed();
}

/** A keystroke in the composer; `caret` is how far along the line it is, 0 to 1, for the eyes to follow. */
export function noteTyping(personaId: string, caret: number) {
	typing.set(personaId, { at: Date.now(), caret: Math.min(1, Math.max(0, caret)) });
	changed();
}

function subscribe(listener: () => void) {
	watchFocus();
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** A teammate's look as the roster last had it. */
export function useLook(personaId: string): Look | undefined {
	useSyncExternalStore(subscribe, () => version, () => version);
	return looks.get(personaId)?.look;
}

/** Where the eyes look while you type, or null when you are not. */
function typingCaret(personaId: string): number | null {
	const typed = typing.get(personaId);
	return typed !== undefined && Date.now() - typed.at < TYPING_FOR ? typed.caret : null;
}

/** Whether the window is the one in front, so a face can doze while you are elsewhere. */
let focused = true;
let focusedAt = 0;
let watchingFocus = false;
/** When the pointer last moved over the window, and when you last did anything in it at all. */
let pointerAt = 0;
let activeAt = Date.now();

/** Listens for the window's focus from the first face on, so importing this module touches nothing. */
function watchFocus() {
	if (watchingFocus || typeof window.addEventListener !== "function") return;
	watchingFocus = true;
	focused = typeof document.hasFocus !== "function" || document.hasFocus();
	window.addEventListener("focus", () => {
		focused = true;
		focusedAt = Date.now();
		activeAt = focusedAt;
		changed();
	});
	window.addEventListener("blur", () => {
		focused = false;
		changed();
	});
	// A webview does not always say focus when its app comes back to the front;
	// a touch or a key in the window says it as surely.
	for (const kind of ["pointerdown", "pointermove", "keydown"] as const) window.addEventListener(kind, back, { capture: true, passive: true });
	window.addEventListener("pointermove", moved, { capture: true, passive: true });
	window.addEventListener("keydown", () => (activeAt = Date.now()), { capture: true, passive: true });
}

/** The pointer moving: the face looks up. Only its start re-renders; the faces' own tick ends it. */
function moved() {
	const now = Date.now();
	const was = now - pointerAt < POINTER_FOR;
	pointerAt = now;
	activeAt = now;
	if (!was) changed();
}

function back() {
	if (focused) return;
	focused = true;
	focusedAt = Date.now();
	activeAt = focusedAt;
	changed();
}

/**
 * Whether the window is in front. A face in a window in the background
 * stands still, since no one is watching it move and moving costs power.
 */
export function useWindowFocused(): boolean {
	useEffect(watchFocus, []);
	useSyncExternalStore(subscribe, () => version, () => version);
	return focused;
}

/** Back in front: he stays asleep this long, then wakes. */
const WAKING_AFTER = 1000;

/**
 * The mood a teammate's face should show now. What the teammate is doing
 * comes first: waiting on you, an error, thinking, a turn just done. Then
 * you: typing is work, the window in the background is sleep, the pointer
 * moving is attention. Otherwise it is waiting on you, and the longer it
 * waits the less patient it gets (WAITING), until it falls asleep.
 * Re-renders when any of that changes, and twice a second for the timers.
 */
export function useMood(personaId: string): Mood {
	useSyncExternalStore(subscribe, () => version, () => version);
	const { doze } = useFacePrefs();
	const state = seen.get(personaId);
	const working = state?.state === "thinking";
	const [doneUntil, setDoneUntil] = useState(0);
	const [restingSince, setRestingSince] = useState(() => Date.now());
	const [now, setNow] = useState(() => Date.now());

	// A turn that ends is the bounce; anything that happens wakes the face.
	const [wasWorking, setWasWorking] = useState(working);
	if (wasWorking !== working) {
		setWasWorking(working);
		if (!working) setDoneUntil(Date.now() + DONE_FOR);
		setRestingSince(Date.now());
	}
	const caret = typingCaret(personaId);
	if (caret !== null && now - restingSince > 1000) setRestingSince(now);

	// The timers: a bounce ending, typing ending, waking, the pointer resting, the wait wearing on.
	useEffect(() => {
		const timer = setInterval(() => {
			if (!focused && document.hasFocus()) back();
			setNow(Date.now());
		}, 500);
		return () => clearInterval(timer);
	}, []);

	if (state === undefined) return "idle";
	if (state.waiting) return "needy";
	if (state.state === "error") return "grumpy";
	if (working || state.state === "starting") return "think";
	if (now < doneUntil) return "done";
	// Typing to him is him typing along: the working paws, eyes on your caret.
	if (caret !== null) return "work";
	if (doze) {
		if (!focused) return "sleep";
		if (now - focusedAt < WAKING_AFTER) return "sleep";
	}
	if (now - pointerAt < POINTER_FOR) return "attentive";
	const waited = now - Math.max(activeAt, restingSince, doneUntil);
	return WAITING.find((stage) => waited < stage.until)?.mood ?? "sleep";
}

/** The least time a mood stays on the face once it starts, so a quick turn still plays its whole animation. */
const HOLD: Partial<Record<Mood, number>> = { done: DONE_FOR, think: 1800, work: 1800, needy: 2500, "crossed-arms": 2500, grumpy: 2000 };

/** `wanted`, but never cutting the mood on screen short of its HOLD. */
export function useHeldMood(wanted: Mood): Mood {
	const [shown, setShown] = useState<{ mood: Mood; since: number }>(() => ({ mood: wanted, since: Date.now() }));
	const [, wake] = useState(0);
	const left = shown.since + (HOLD[shown.mood] ?? 0) - Date.now();
	if (wanted !== shown.mood && left <= 0) setShown({ mood: wanted, since: Date.now() });
	useEffect(() => {
		if (wanted === shown.mood || left <= 0) return;
		const timer = setTimeout(() => wake((tick) => tick + 1), left);
		return () => clearTimeout(timer);
	}, [wanted, shown, left]);
	return shown.mood;
}
