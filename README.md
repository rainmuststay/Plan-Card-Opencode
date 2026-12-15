# Plan Card for OpenCode Rune

See what the agent has finished, what it’s working on, and how long each step took. Plan Card turns [Todo Tree](https://github.com/JS-2006/opencode-todo-tree) updates into a live checklist in [OpenCode Rune](https://github.com/anomalyco/opencode-rune), with a compact **Plan** button above the message box.

[Download v1.3.0](https://github.com/Mayvhen/rune-plan-card/releases/download/v1.3.0/plan-card-v1.3.0.zip) · [Installation](#install-on-linux) · [Release notes](https://github.com/Mayvhen/rune-plan-card/releases/tag/v1.3.0)

![Rune showing a completed step at 48 seconds, an active step at 30 seconds, a pending step, and the Plan button showing 1 of 3 complete in 1 minute 18 seconds](docs/plan-card.png)

*Plan Card tracking its own release in Rune. The glasses button is a separate plugin.*

## One plan per request

Ask the agent to **“Use Todo Tree to inspect the project, run the tests, and summarize the results.”** Click **Plan** to see the steps without scrolling back through the conversation.

- **Change the request while it runs.** Send “Also check the README.” The existing plan stays visible as **Plan from before your last message** until the agent publishes its revision. Unchanged steps keep their times.
- **Start something new.** Once the agent goes idle, your next request starts fresh. Earlier plans stay with their replies. A reply without a task list doesn’t inherit the last one.
- **Read the timers.** The total adds up time marked in progress, not the entire chat duration. Timers stop when the run ends. Steps with no recorded start have no duration. Renaming a task or moving it under a different parent can reset its timer.

## Install on Linux

Requires OpenCode v2, a local Rune session with desktop plugin contract **1.15**, and the **opencode-todo-tree** server plugin. This is a desktop extension, not a TUI plugin.

1. Add `"opencode-todo-tree"` to the `plugins` array in `~/.config/opencode/opencode.json` if it isn’t already present. Keep your other plugins and settings. See [OpenCode plugins](https://opencode.ai/docs/build/plugins).
2. Download **[plan-card-v1.3.0.zip](https://github.com/Mayvhen/rune-plan-card/releases/download/v1.3.0/plan-card-v1.3.0.zip)** from the release assets. From your download directory, run:

   ```sh
   mkdir -p ~/.local/share/rune-opencode/plugins
   unzip plan-card-v1.3.0.zip -d ~/.local/share/rune-opencode/plugins/
   ```

3. Check that `~/.local/share/rune-opencode/plugins/plan-card/plugin.toml` exists. Reopen Rune, review the **Plan card** trust prompt, and approve it if you trust the files.
4. Open a local conversation and try the example above. If the button says **No tasks yet**, check that the agent actually called `todo_tree` rather than writing a Markdown checklist.

### Ask the agent to maintain plans automatically

Plan Card displays task updates. It doesn’t rewrite prompts or modify your agent settings. To request automatic planning, add this optional instruction to your project’s `AGENTS.md` or to `~/.config/opencode/AGENTS.md` for all projects:

> When `todo_tree` is available, start a fresh plan for each new work request after a final reply. Mark one step in progress at a time and update it when finished. If I change the request while work is running, revise the same complete tree before continuing. Preserve completed steps and unchanged task names, add new steps, and cancel superseded work.

## Development

Run `node src/test.cjs` from the repository root. It tests the plugin with a simulated Rune window and clock, including mid-run revisions, interruptions, and history replay. No build step is needed. The ZIP contains only `plugin.toml`, `init.js`, and `icons/plan-list.svg` under `plan-card/`.
