@AGENTS.md

# This fork

AGENTS.md above is upstream's contract, written to its maintainer. This file
is only for this fork, `iggyuga/hotline`, and upstream never has it, so it
never conflicts on a merge. Ignacio is the person you are talking to here,
not George.

## Branches and remotes

- `origin` is the fork, `iggyuga/hotline`. `upstream` is `1broseidon/hotline`.
- `mine` is the build Ignacio runs every day: upstream plus the fork's own
  work. It lives on `origin/mine`.
- Commit or push only when asked.

## What is the fork's own

- **Teammate faces.** `ui/src/faces/` (moods, drawn faces, video clips,
  `FaceMark`, `FaceSection`), the `look.*` and `avatar.set` commands, and the
  `Look` and `LookStyle` types in the contract. The Persona record carries the
  look. `docs/wire.md` has the `look.*` rows and `docs/design.md` has the
  "Teammate looks" section. A merge must keep all of these.
- **Slash commands and prompt suggestions.** The ACP client advertises
  `session.promptSuggestions` (the crate's `unstable_prompt_suggestions`
  feature in `crates/hotline-core/Cargo.toml`), and
  `crates/hotline-core/src/driver/acp/commands.rs` keeps the agent's
  `available_commands_update` and `prompt_suggestions_update` on the
  session (`slashCommands`, and the fork's `promptSuggestion` on
  `SessionInfo` and `DriverInfo`). The message box offers them through
  `ui/src/components/SlashMenu.tsx`: `/` opens the commands, an empty field
  shows the predicted prompt, and Tab takes it. A merge must keep the
  `commands::heard` call at the top of `translate::receive`.
- **Updates come from the fork.** `crates/hotline-app/tauri.conf.json` points
  the updater at `iggyuga/hotline` releases, so an upstream release never
  installs over this build. The updater test in
  `crates/hotline-app/src/updater.rs` asserts that address, not upstream's.
  The Beta track's manifest (`BETA_MANIFEST`) still points at upstream:
  switching to Beta would install upstream builds over the fork, so stay on
  Stable.
- **No title bar toolbar on macOS.** Upstream's `lights.rs` gives each desk
  window an empty toolbar and swaps NSToolbarView's `hitTest:` so clicks
  pass through it. On macOS 26 a click at the strip's right end (the menu
  key) went through the whole window to the desktop behind it and crashed
  AppKit's title bar hit test. The fork drops the `lights::inset` call in
  `crates/hotline-app/src/lib.rs` and allows the dead code on `mod lights`.
  A merge must keep that call out until upstream fixes it.

## Bringing in an upstream release

1. `git fetch --all --tags`, then `git log --oneline mine..upstream/main` to
   see what is new. Releases are tagged `desktop-vX.Y.Z`.
2. `git merge --no-commit upstream/main` on `mine`. Conflicts usually land in
   `docs/wire.md`, `docs/design.md`, `ui/src/components/Teammate.tsx` and
   `ui/src/generated/contract.ts`: keep upstream's text and the fork's.
3. Regenerate the contract with an unfiltered `cargo test -p hotline-contract`.
   A filtered run writes a partial file.
4. `make check` with cmake on the PATH: `export PATH="$HOME/.local/bin:$PATH"`.
   New upstream fields or enum values often break the fork's code; past
   examples are `bubble` and `secrets` on Persona in
   `session/look/tests.rs`, and the `talking` activity phase needing a mood in
   `FaceMark.tsx`.
   Since 0.52 upstream has its own faces (DiceBear recipes, `make_face`,
   blinking `poses`); the fork's looks sit on top: a teammate with a look
   draws the fork's face, one without draws upstream's. The status mark now
   lives in `ui/src/components/StatusPill.tsx` (it takes `personaId` for
   `FaceMark`), and the teammate's settings are a menu page in `Teammate.tsx`
   (job title under the name, `FaceSection` above Permissions). Avatars
   sits in Settings' Teammates group after Computer;
   `ui/tests/settings-system.test.tsx` lists it in the rail's order.
   `make check` wants cargo-nextest at the version the Makefile pins. Its
   `scripts/` Python tests need Python 3.10+ (the Mac's 3.9 fails on
   `int | None`), and `bun audit` may stop on an upstream advisory; run
   fmt, clippy and `cargo nextest run --workspace` directly when it does.
5. Commit the merge, push `mine`.
6. `make build`, which writes `target/release/bundle/macos/Hotline.app`.
7. Install: quit the running app with
   `osascript -e 'tell application "Hotline" to quit'`, wait for its PID to
   exit, replace `/Applications/Hotline.app`, then `open` it. Quitting stops
   any teammate turn in progress.

Never kill Hotline, or any of its agents, by process name. Only kill a PID you
have looked up and checked.

## Known flaky test

`a_cli_that_never_answers_is_killed_when_its_time_is_up` (in
`crates/hotline-core/src/driver/acp/plan/claude_cli.rs`) fails under the load
of the full suite: its fake CLI is killed before it writes its pid file. It
passes run alone. When it is the only failure, rerun it alone from the built
binary in `target/debug/deps/hotline_core-*`, then run
`cargo test --workspace --no-fail-fast -- --skip a_cli_that_never_answers_is_killed_when_its_time_is_up`
for the rest. Running `cargo test -p hotline-core` by itself rebuilds
everything and takes over 20 minutes.

## Data

The app's data is in `~/Library/Application Support/Hotline`: `room.jsonl`
holds the roster, and the looks are its `"look"` records. Ignacio doesn't
want backup copies kept after an update.
