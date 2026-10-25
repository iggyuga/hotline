import { setFacePrefs, useFacePrefs } from "../../faces/prefs";
import { Chips } from "../../ui/Chips";
import { SwitchRow } from "../teammate/rows";

/**
 * Teammate faces, for this window only. Off draws every teammate as it always
 * has: its picture or its initial. Which face a teammate has is chosen on the
 * teammate's own pane, and kept on the desk.
 */
export function AvatarsSection() {
	const faces = useFacePrefs();
	return (
		<section>
			<h3 className="group-title">Teammate faces</h3>
			<div className="grouped">
				<div className="group-row">
					<span className="group-row-text">
						<span className="group-row-title">Animated avatars</span>
						<span className="group-row-detail">Each face is chosen on its teammate's pane</span>
					</span>
					<Chips
						value={faces.on ? "on" : "off"}
						choices={[
							{ id: "off", name: "Off" },
							{ id: "on", name: "On" },
						]}
						label="Teammate faces"
						onChange={(id) => setFacePrefs({ on: id === "on" })}
					/>
				</div>
				{faces.on && (
					<>
						<SwitchRow title="Big face above a conversation" checked={faces.stage} disabled={false} onChange={(stage) => setFacePrefs({ stage })} />
						<SwitchRow title="Face as the activity mark" checked={faces.mark} disabled={false} onChange={(mark) => setFacePrefs({ mark })} />
						<SwitchRow
							title="Doze in the background"
							about="Asleep while the window is not in front, awake a second after it is back."
							checked={faces.doze}
							disabled={false}
							onChange={(doze) => setFacePrefs({ doze })}
						/>
					</>
				)}
			</div>
		</section>
	);
}
