# Plan Card Opencode

See what the agent has finished, what it’s working on, and how long each step took. Plan Card turns [Todo Tree](https://github.com/JS-2006/opencode-todo-tree) updates into a live checklist with a **Plan** button above the message box.

| App | Where to find your plans | Download v1.4.0 | Install |
| --- | --- | --- | --- |
| OpenCode Desktop | Click **Plan** for the current checklist. Expand **Earlier plans** for previous requests in the loaded conversation. | [Desktop ZIP](https://github.com/Mayvhen/Plan-Card-Opencode/releases/download/v1.4.0/plan-card-opencode-v1.4.0.zip) | [Desktop guide](#opencode-desktop) |
| OpenCode Rune | Click **Plan** or read the cards inline under the agent’s replies. | [Rune ZIP](https://github.com/Mayvhen/Plan-Card-Opencode/releases/download/v1.4.0/plan-card-rune-v1.4.0.zip) | [Rune guide](#opencode-rune) |

![Rune showing one completed step, one running step, one pending step, and the Plan button with elapsed time](docs/plan-card.png)

*The Rune edition tracking its own release. The glasses button is a separate plugin. Standard Desktop shows the checklist in a popover rather than under replies.*

## Install on Linux

Choose the ZIP for your app, not GitHub’s source archive. Both editions need OpenCode v2 and the `opencode-todo-tree` server plugin. Neither ZIP is a terminal plugin. The examples below assume you’re in your download directory and use the default config paths.

### OpenCode Desktop

For the standard desktop app with [GUI plugin support](https://opencode.ai/docs/build/plugins/gui). Built with `@opencode/plugin` 2.5.1. The GUI API is experimental.

1. Extract the **Desktop ZIP**:

   ```sh
   mkdir -p ~/.config/opencode/extensions
   unzip plan-card-opencode-v1.4.0.zip -d ~/.config/opencode/extensions/
   ```

2. In your global `~/.config/opencode/opencode.json` or `opencode.jsonc`, merge these entries into `plugins`. Keep your existing settings and don’t duplicate Todo Tree. The relative path points to the extracted directory containing `package.json`.

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["opencode-todo-tree", "./extensions/opencode-plan-card"]
   }
   ```

3. Check **Settings → Extensions → Plugins** to make sure the GUI is enabled. Open a regular conversation and click **Plan**. No build or npm install is needed.

### OpenCode Rune

For [Rune](https://github.com/anomalyco/opencode-rune) with plugin contract **1.15** and a local session.

1. Add `"opencode-todo-tree"` to the `plugins` array in `~/.config/opencode/opencode.json` or `opencode.jsonc` if it isn’t already there. Do **not** add the Rune folder to this array.
2. Extract the **Rune ZIP**:

   ```sh
   mkdir -p ~/.local/share/rune-opencode/plugins
   unzip plan-card-rune-v1.4.0.zip -d ~/.local/share/rune-opencode/plugins/
   ```

3. Check that `~/.local/share/rune-opencode/plugins/plan-card/plugin.toml` exists. Reload Rune’s plugins and review the **Plan card** trust prompt before approving. When upgrading, replace the whole plugin, including the new `plan.js` file.

## One plan per request

Ask the agent to **“Use Todo Tree to inspect the project, run the tests, and summarize the results.”** Click **Plan** to see the steps without scrolling back through the conversation.

- **Change the request while it runs.** Send “Also check the README.” The existing plan stays visible as **Plan from before your last message** until the agent publishes its revision. Unchanged steps keep their times.
- **Start something new.** Once the agent goes idle, your next request starts fresh. Previous checklists stay available in the conversation. A reply without a task list doesn’t inherit the last one.
- **Read the timers.** The total adds up time marked in progress, not the entire chat duration. Timers stop when the run ends. Steps with no recorded start have no duration. Renaming a task or moving it under a different parent can reset its timer.

If you see **No tasks yet**, confirm that the agent called `todo_tree` rather than writing a Markdown checklist.

### Ask the agent to maintain plans automatically

Plan Card displays task updates. It doesn’t rewrite prompts or modify your agent settings. To request automatic planning, add this optional instruction to your project’s `AGENTS.md` or to `~/.config/opencode/AGENTS.md` for all projects:

> When `todo_tree` is available, start a fresh plan for each new work request after a final reply. Mark one step in progress at a time and update it when finished. If I change the request while work is running, revise the same complete tree before continuing. Preserve completed steps and unchanged task names, add new steps, and cancel superseded work.

## Development

Run `npm ci` and `npm test` with Node.js 22.12+ from the repository root. This checks the Rune window, builds the Desktop bundle, and mounts the bundle in a simulated session. Both editions use `src/plan.js` for request boundaries, progress, and elapsed time.
