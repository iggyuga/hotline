import type { SlashCommand } from "../generated/contract";
import "./slash-menu.css";

/*
 * Fork-only: the teammate's slash commands and its guess at the next prompt,
 * offered in the message box the way Claude Code offers them. The agent
 * announces both over ACP; the desk keeps them on the session.
 */

/** The command name being typed: the text is a slash and a name with no space yet. Null otherwise. */
export function slashQuery(text: string): string | null {
	const typed = /^\/(\S*)$/.exec(text);
	return typed === null ? null : (typed[1] ?? "").toLowerCase();
}

/** The commands whose name starts with what is typed, then those that contain it. */
export function matchCommands(commands: SlashCommand[], query: string): SlashCommand[] {
	const named = (one: SlashCommand) => one.name.toLowerCase();
	const starts = commands.filter((one) => named(one).startsWith(query));
	const contains = commands.filter((one) => !named(one).startsWith(query) && named(one).includes(query));
	return [...starts, ...contains];
}

/** The hint for what follows a command just picked: "/review " with nothing after it yet. */
export function argumentHint(text: string, commands: SlashCommand[]): string | null {
	const picked = /^\/(\S+) $/.exec(text);
	if (picked === null) return null;
	const name = (picked[1] ?? "").toLowerCase();
	return commands.find((one) => one.name.toLowerCase() === name)?.hint ?? null;
}

/** The list over the message box, while a command name is being typed. */
export function SlashMenu({ matches, chosen, onPick, onHover }: { matches: SlashCommand[]; chosen: number; onPick(command: SlashCommand): void; onHover(index: number): void }) {
	if (matches.length === 0) return null;
	return (
		<div className="slash-menu" role="listbox" aria-label="Commands">
			{matches.map((command, index) => (
				<button
					key={command.name}
					type="button"
					role="option"
					aria-selected={index === chosen}
					className="slash-menu-row"
					data-chosen={index === chosen || undefined}
					// Keeps the field's focus: a press picks, it does not blur.
					onMouseDown={(event) => event.preventDefault()}
					onMouseEnter={() => onHover(index)}
					onClick={() => onPick(command)}
				>
					<span className="slash-menu-name">/{command.name}</span>
					{command.hint !== undefined && <span className="slash-menu-hint">{command.hint}</span>}
					{command.description !== undefined && <span className="slash-menu-about">{command.description}</span>}
				</button>
			))}
		</div>
	);
}
