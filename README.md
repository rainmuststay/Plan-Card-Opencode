<div align="center">

<img src="docs/banner.svg" width="100%" alt="Plan Card for OpenCode Desktop"/>

</div>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center">

[![OpenCode Desktop](https://img.shields.io/badge/OpenCode-Desktop-d3869b?style=for-the-badge&logoColor=282828)](https://opencode.ai/)
[![Version](https://img.shields.io/badge/version-v1.7.0-7caea3?style=for-the-badge&logoColor=282828)](https://github.com/rainmuststay/Plan-Card-Opencode/releases/latest)
[![JavaScript](https://img.shields.io/badge/JavaScript-f1e9da?style=for-the-badge&logo=javascript&logoColor=282828)](https://github.com/rainmuststay/Plan-Card-Opencode)

</div>

**Plan Card** keeps a live checklist above the OpenCode Desktop message box. Follow the active task, check how long each step took, or switch the **Plan** pill to see individual actions. The checklist comes from [Todo Tree](https://github.com/JS-2006/opencode-todo-tree).

<div align="center">

<img src="docs/plan-card.png" width="780" alt="Plan Card above the composer showing completed steps, the active step with indented live action lines underneath, and the Plan pill set to Advanced"/>

<sub>Plan Card tracking its own release in Advanced mode. The neighboring pills belong to separate plugins.</sub>

</div>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<a name="features"></a>
<div align="center"><img src="docs/title-features.svg" alt="features"/></div>

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <h3>always visible</h3>
      <p>The card stays above the composer instead of hiding in a popover. Each prompt gets its own checklist and earlier plans stay in the conversation.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>detail levels</h3>
      <p>The Plan pill switches between Normal, Advanced, and Detailed. Indented action lines under the active task show what the agent is doing right now.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>live timers</h3>
      <p>Every task records active time while it is in progress, with a live total and per-step durations. Interrupted work is paused.</p>
    </td>
  </tr>
</table>

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<a name="usage"></a>
<div align="center"><img src="docs/title-usage.svg" alt="usage"/></div>

Try this prompt:

> Use Todo Tree to inspect the project, run the tests, and summarize the results.

The plan card appears above the message box and updates as the agent works.

- **Switch detail levels.** Click the **Plan** pill above the composer:
  - **Normal** shows the task list only.
  - **Advanced** adds short indented action lines under the task being worked on, such as "Running a command in the terminal" or "Reading a file". Repeated short lines are collapsed.
  - **Detailed** shows exact actions, such as `Running "npm test" in the terminal` or `Reading "src/init.js"`.

  The selected level is remembered globally. Action lines come from live tool calls, including nested tools wrapped by Code Mode, and show up to the newest 8 actions for the active task.

- **Change the request while it runs.** Send "Also check the README." The existing plan stays visible as **Plan from before your last message** until the agent publishes its revision. Unchanged steps keep their times.
- **Start something new.** Once the agent goes idle, your next request starts fresh. Previous checklists stay available in the conversation. A reply without a task list does not inherit the last one.
- **Read the timers.** The total adds up time marked in progress, not the entire chat duration. Timers stop when the run ends. Steps with no recorded start have no duration. Renaming a task or moving it under a different parent can reset its timer.
- **Nested tasks** show their hierarchy with indentation, and their action lines indent one level further.

If you see **No tasks yet**, confirm that the agent called `todo_tree` rather than writing a Markdown checklist, and that the `opencode-todo-tree` server plugin is enabled. Plan Card reads the current plan through Todo Tree's RPC, so the card still appears after a reload. After a reload, live action lines start fresh and the active timer restarts on the next update.

### Ask the agent to maintain plans automatically

Plan Card displays task updates. It does not rewrite prompts or modify your agent settings. To request automatic planning, add this optional instruction to your project's `AGENTS.md` or to `~/.config/opencode/AGENTS.md` for all projects:

> When `todo_tree` is available, you MUST use it. On EVERY user request, before replying or calling any other tool, call `todo_tree` with a complete plan tree for that request (statuses: pending, in_progress, completed, cancelled; exactly one node in_progress). Call `todo_tree` again whenever a step starts or finishes, or if the plan changes. Replace the previous session's tree on a new request, and keep completed steps and unchanged task names when revising mid-run. Never mark unfinished work done.

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<a name="install"></a>
<div align="center"><img src="docs/title-install.svg" alt="install"/></div>

Plan Card is a GUI plugin for **OpenCode Desktop**. It needs OpenCode v2 and the [`opencode-todo-tree`](https://github.com/JS-2006/opencode-todo-tree) server plugin. It is not a terminal plugin.

| Download | Version | Requirements |
| --- | --- | --- |
| [plan-card-opencode-v1.7.0.zip](https://github.com/rainmuststay/Plan-Card-Opencode/releases/download/v1.7.0/plan-card-opencode-v1.7.0.zip) | v1.7.0 | OpenCode Desktop, OpenCode v2, `opencode-todo-tree` |

1. Download the ZIP above, not GitHub's source archive.

2. Extract it into your global OpenCode plugins folder:

   ```sh
   mkdir -p ~/.config/opencode/plugins
   unzip plan-card-opencode-v1.7.0.zip -d ~/.config/opencode/plugins/
   ```

   The archive extracts a `plan-card/` folder containing `plugin.toml`, `init.js`, `plan.js`, and `icons/plan-list.svg`.

3. Make sure `"opencode-todo-tree"` is in the `plugins` array of your global `~/.config/opencode/opencode.json` or `opencode.jsonc`. Keep your existing entries.

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["opencode-todo-tree"]
   }
   ```

4. Open **Settings > Extensions > Plugins** and check that **Plan card** appears. Plan Card requests the `server-rpc` capability so it can read the current plan from Todo Tree. Review the plugin prompt if OpenCode asks for confirmation, then open a regular conversation. The card appears above the message box and the **Plan** pill switches between Normal, Advanced, and Detailed. After replacing plugin files, use **Reload** on the Plan card row.

If you prefer to configure the plugin path explicitly, add `"./plugins/plan-card"` to the same `plugins` array. Relative paths resolve from the config file that contains them.

<div align="center"><img src="docs/divider.svg" width="100%" alt=""/></div>

<div align="center"><img src="docs/footer.svg" alt="one request. one plan. every step timed."/></div>
