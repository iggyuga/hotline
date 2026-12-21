import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Root } from "react-dom/client";
import type { SlashCommand } from "../src/generated/contract";
import { argumentHint, matchCommands, slashQuery } from "../src/components/SlashMenu";
import { installDom } from "./dom";

// Fork-only: the slash menu and the predicted prompt in the message box.

Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } });

const COMMANDS: SlashCommand[] = [
	{ name: "review", description: "Review a pull request", hint: "PR number" },
	{ name: "compact", description: "Compact the conversation" },
	{ name: "pr-comments", description: "Read a PR's comments" },
];

describe("what the field asks of the menu", () => {
	test("a slash and a name with no space is a query, anything else is not", () => {
		expect(slashQuery("/")).toBe("");
		expect(slashQuery("/Rev")).toBe("rev");
		expect(slashQuery("/review 12")).toBeNull();
		expect(slashQuery("hello /review")).toBeNull();
	});

	test("names that start with the query come before names that contain it", () => {
		expect(matchCommands(COMMANDS, "pr").map((one) => one.name)).toEqual(["pr-comments"]);
		expect(matchCommands(COMMANDS, "co").map((one) => one.name)).toEqual(["compact", "pr-comments"]);
		expect(matchCommands(COMMANDS, "").length).toBe(3);
	});

	test("a picked command with an argument shows its hint until something follows", () => {
		expect(argumentHint("/review ", COMMANDS)).toBe("PR number");
		expect(argumentHint("/review 12", COMMANDS)).toBeNull();
		expect(argumentHint("/compact ", COMMANDS)).toBeNull();
	});
});

describe("the message box", () => {
	let act: typeof import("react").act;
	let root: Root;
	let container: HTMLDivElement;
	let teardown: () => Promise<void>;
	let dom: Window & typeof globalThis;

	beforeEach(async () => {
		({ teardown } = installDom());
		dom = window as unknown as Window & typeof globalThis;
		act = (await import("react")).act;
		const { createRoot } = await import("react-dom/client");
		container = document.createElement("div");
		document.body.append(container);
		root = createRoot(container);
	});

	afterEach(async () => {
		await act(async () => root.unmount());
		await teardown();
	});

	async function draw(sent: string[], suggestion?: string) {
		const { Composer } = await import("../src/components/Composer");
		await act(async () =>
			root.render(
				<Composer
					personaId={`slash-${Math.random()}`}
					name="Ada"
					state="ready"
					replyQuote={null}
					onSend={(text) => sent.push(text)}
					onCancel={() => {}}
					onClearReply={() => {}}
					commands={COMMANDS}
					suggestion={suggestion}
				/>,
			),
		);
		return container.querySelector("textarea")!;
	}

	async function type(field: HTMLTextAreaElement, text: string) {
		await act(async () => {
			Object.getOwnPropertyDescriptor(dom.HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
			field.dispatchEvent(new dom.Event("input", { bubbles: true }));
		});
	}

	async function press(field: HTMLTextAreaElement, key: string) {
		await act(async () => {
			field.dispatchEvent(new dom.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
		});
	}

	const rows = () => [...container.querySelectorAll(".slash-menu-row .slash-menu-name")].map((node) => node.textContent);

	test("a slash opens the commands, typing narrows them, Escape closes them", async () => {
		const field = await draw([]);
		await type(field, "/");
		expect(rows()).toEqual(["/review", "/compact", "/pr-comments"]);
		await type(field, "/co");
		expect(rows()).toEqual(["/compact", "/pr-comments"]);
		await press(field, "Escape");
		expect(rows()).toEqual([]);
	});

	test("Enter runs a command that takes nothing, and fills in one that takes an argument", async () => {
		const sent: string[] = [];
		const field = await draw(sent);
		await type(field, "/comp");
		await press(field, "Enter");
		expect(sent).toEqual(["/compact"]);

		await type(field, "/rev");
		await press(field, "Enter");
		expect(sent).toEqual(["/compact"]);
		expect(field.value).toBe("/review ");
		expect(container.querySelector(".slash-hint")?.textContent).toBe("PR number");
	});

	test("the arrows move the choice and Tab fills it in", async () => {
		const field = await draw([]);
		await type(field, "/");
		await press(field, "ArrowDown");
		expect(container.querySelector(".slash-menu-row[data-chosen] .slash-menu-name")?.textContent).toBe("/compact");
		await press(field, "Tab");
		expect(field.value).toBe("/compact ");
	});

	test("the predicted prompt is the empty field's placeholder, and Tab takes it", async () => {
		const field = await draw([], "run the tests");
		expect(field.placeholder).toBe("run the tests");
		await press(field, "Tab");
		expect(field.value).toBe("run the tests");
	});

	test("with no prediction the placeholder is the usual one", async () => {
		const field = await draw([]);
		expect(field.placeholder).toBe("Message");
	});
});
