<div align="center">

<img src="docs/banner.svg" width="100%" alt="Plan Card for OpenCode Desktop"/>

</div>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center">

[![OpenCode Desktop](https://img.shields.io/badge/OpenCode-Desktop-d3869b?style=for-the-badge&logoColor=282828)](https://opencode.ai/)
[![Version](https://img.shields.io/badge/version-v1.5.0-7caea3?style=for-the-badge&logoColor=282828)](https://github.com/rainmuststay/Plan-Card-Opencode/releases/latest)
[![JavaScript](https://img.shields.io/badge/JavaScript-f1e9da?style=for-the-badge&logo=javascript&logoColor=282828)](https://github.com/rainmuststay/Plan-Card-Opencode)

</div>

See what the agent has finished, what it is working on, and how long each step took. Plan Card turns [Todo Tree](https://github.com/JS-2006/opencode-todo-tree) updates into a live checklist with a **Plan** button above the message box.

<div align="center">

<img src="docs/plan-card.png" width="780" alt="Plan Card showing one completed step, one running step, one pending step, and the Plan button with elapsed time"/>

<sub>Plan Card tracking its own release. The neighboring pill belongs to a separate plugin.</sub>

</div>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center"><img src="docs/title-features.svg" alt="features"/></div>

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <h3>per request</h3>
      <p>Each prompt gets its own checklist. Earlier plans stay available in the conversation instead of leaving one endless list.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>live timers</h3>
      <p>Every task records active time while it is in progress, with a live total and per-step durations. Interrupted work is paused.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>revisions</h3>
      <p>Changing your request mid-run revises the same plan. Completed steps and unchanged task timings are preserved.</p>
    </td>
  </tr>
</table>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center"><img src="docs/title-usage.svg" alt="usage"/></div>

Ask the agent to **"Use Todo Tree to inspect the project, run the tests, and summarize the results."** Click **Plan** to see the steps without scrolling back through the conversation.

- **Change the request while it runs.** Send "Also check the README." The existing plan stays visible as **Plan from before your last message** until the agent publishes its revision. Unchanged steps keep their times.
- **Start something new.** Once the agent goes idle, your next request starts fresh. Previous checklists stay available in the conversation. A reply without a task list does not inherit the last one.
- **Read the timers.** The total adds up time marked in progress, not the entire chat duration. Timers stop when the run ends. Steps with no recorded start have no duration. Renaming a task or moving it under a different parent can reset its timer.
- **Nested tasks** show their hierarchy with indentation, so larger plans stay readable.

If you see **No tasks yet**, confirm that the agent called `todo_tree` rather than writing a Markdown checklist.

### Ask the agent to maintain plans automatically

Plan Card displays task updates. It does not rewrite prompts or modify your agent settings. To request automatic planning, add this optional instruction to your project's `AGENTS.md` or to `~/.config/opencode/AGENTS.md` for all projects:

> When `todo_tree` is available, you MUST use it. On EVERY user request, before replying or calling any other tool, call `todo_tree` with a complete plan tree for that request (statuses: pending, in_progress, completed, cancelled; exactly one node in_progress). Call `todo_tree` again whenever a step starts or finishes, or if the plan changes. Replace the previous session's tree on a new request, and keep completed steps and unchanged task names when revising mid-run. Never mark unfinished work done.

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center"><img src="docs/title-install.svg" alt="install"/></div>

Plan Card is a GUI plugin for **OpenCode Desktop**. It needs OpenCode v2 and the [`opencode-todo-tree`](https://github.com/JS-2006/opencode-todo-tree) server plugin. It is not a terminal plugin.

| Download | Version | Requirements |
| --- | --- | --- |
| [plan-card-opencode-v1.5.0.zip](https://github.com/rainmuststay/Plan-Card-Opencode/releases/download/v1.5.0/plan-card-opencode-v1.5.0.zip) | v1.5.0 | OpenCode Desktop, OpenCode v2, `opencode-todo-tree` |

1. Download the ZIP above, not GitHub's source archive.

2. Extract it into your global OpenCode plugins folder:

   ```sh
   mkdir -p ~/.config/opencode/plugins
   unzip plan-card-opencode-v1.5.0.zip -d ~/.config/opencode/plugins/
   ```

   The archive extracts a `plan-card/` folder containing `plugin.toml`, `init.js`, `plan.js`, and an icon.

3. Make sure `"opencode-todo-tree"` is in the `plugins` array of your global `~/.config/opencode/opencode.json` or `opencode.jsonc`. Keep your existing entries.

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["opencode-todo-tree"]
   }
   ```

4. Open **Settings > Extensions > Plugins** (or reload plugins) and check that **Plan card** appears. Review the plugin prompt if OpenCode asks for confirmation, then open a regular conversation and click **Plan**.

If you prefer to configure the plugin path explicitly, add `"./plugins/plan-card"` to the same `plugins` array. Relative paths resolve from the config file that contains them.

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center"><img src="docs/footer.svg" width="100%" alt="one request. one plan. every step timed."/></div>
