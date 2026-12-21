const statusText = { pending: "Pending", in_progress: "In progress", completed: "Done", cancelled: "Cancelled", paused: "Paused" };
const MAX_DETAILS = 8;

function span(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000);
    if (seconds < 60) return seconds + "s";
    const minutes = Math.floor(seconds / 60);
    const two = n => String(n % 60).padStart(2, "0");
    return minutes < 60 ? minutes + "m " + two(seconds) + "s" : Math.floor(minutes / 60) + "h " + two(minutes) + "m";
}

function elapsed(row, now) {
    return row.ms + (row.since == null ? 0 : Math.max(0, now - row.since));
}

function pauseRows(rows, at) {
    for (const row of rows) {
        if (row.since == null) continue;
        if (Number.isFinite(at)) row.ms = elapsed(row, at);
        row.since = null;
        row.status = "paused";
    }
}

// Todo Tree has no IDs. Match by parent, text and occurrence, not position in the list.
function update(previous, tree, now) {
    const old = new Map(previous.map(row => [row.key, row]));
    const rows = [];
    function walk(nodes, parent, depth) {
        const counts = new Map();
        for (const node of nodes) {
            if (!node || typeof node.content !== "string" || !Object.prototype.hasOwnProperty.call(statusText, node.status)) continue;
            const { content, status } = node;
            const n = counts.get(content) || 0;
            counts.set(content, n + 1);
            const key = parent + JSON.stringify([content, n]);
            const prior = old.get(key);
            const row = { key, content, status, depth, ms: prior ? elapsed(prior, now) : 0,
                timed: status === "in_progress" || !!(prior && prior.timed),
                since: status === "in_progress" ? now : null,
                details: prior && Array.isArray(prior.details) ? prior.details.slice() : [] };
            rows.push(row);
            if (depth < 2 && Array.isArray(node.children)) walk(node.children, key, depth + 1);
        }
    }
    walk(tree, "", 0);
    return rows;
}

function textField(input, key) {
    return input && typeof input[key] === "string" ? input[key] : "";
}

// Keep only the small fields needed to describe what a tool call is doing.
function toolAction(name, status, input) {
    if (typeof name !== "string" || (status !== "running" && status !== "completed" && status !== "error")) return null;
    if (!input || typeof input !== "object") input = {};
    const action = { name, status };
    if (name === "shell") action.command = textField(input, "command");
    else if (name === "read" || name === "edit" || name === "write") action.path = textField(input, "path");
    else if (name === "grep" || name === "glob") {
        action.path = textField(input, "path");
        action.pattern = textField(input, "pattern");
    } else if (name === "execute") action.code = textField(input, "code");
    else if (name === "subagent") {
        action.agent = textField(input, "agent");
        action.description = textField(input, "description");
    } else if (name === "websearch") action.query = textField(input, "query");
    else if (name === "webfetch") action.url = textField(input, "url");
    else if (name === "skill") action.id = textField(input, "id");
    return action;
}

// Session tool events carry the real nested tool call even when Code Mode wraps it in execute.
function eventAction(data) {
    const body = data && data.data && data.data.metadata ? data.data : data;
    const calls = body && body.metadata && body.metadata.toolCalls;
    if (!Array.isArray(calls) || !calls.length) return null;
    let call = null;
    for (let i = calls.length - 1; i >= 0; i--) {
        if (calls[i] && calls[i].status === "running") { call = calls[i]; break; }
    }
    if (!call) call = calls[calls.length - 1];
    if (!call || typeof call.tool !== "string") return null;
    return toolAction(call.tool, call.status || "completed", call.input);
}

function actionKey(action) {
    return JSON.stringify([action.name, action.command, action.path, action.pattern, action.code,
        action.agent, action.description, action.query, action.url, action.id]);
}

// Attach a tool action under the task currently being worked on.
function addDetail(rows, action) {
    if (!action) return false;
    const row = rows.find(r => r.status === "in_progress") || rows.find(r => r.status === "pending");
    if (!row) return false;
    if (!Array.isArray(row.details)) row.details = [];
    const last = row.details[row.details.length - 1];
    if (last && actionKey(last) === actionKey(action)) row.details[row.details.length - 1] = action;
    else {
        row.details.push(action);
        // Keep the newest action lines so a long task does not grow the card forever.
        if (row.details.length > MAX_DETAILS) row.details.splice(0, row.details.length - MAX_DETAILS);
    }
    return true;
}

function userText(msg) {
    if (typeof msg.text === "string") return msg.text;
    if (!Array.isArray(msg.content)) return "";
    return msg.content.filter(part => part?.type === "text" && typeof part.text === "string")
        .map(part => part.text).join(" ");
}

// Keep plan changes from the transcript for per-request history; live actions come from events.
function record(msg) {
    const entry = { id: msg.id, type: msg.type, at: msg.time?.created, changes: [] };
    if (msg.type === "user") {
        entry.text = userText(msg);
        return entry;
    }
    if (msg.type !== "assistant" || !Array.isArray(msg.content)) return entry;
    for (const part of msg.content) {
        if (part?.type !== "tool" || part.name !== "todo_tree" || part.state?.status !== "completed") continue;
        const tree = part.state.input?.tree, at = part.time?.completed;
        if (Array.isArray(tree) && Number.isFinite(at)) entry.changes.push({ tree, at });
    }
    return entry;
}

// An idle marker ends a run. User messages before it steer the same plan.
function restore(history) {
    const plans = [];
    let plan;
    for (const msg of history) {
        if (msg.type === "user") {
            if (!plan || plan.ended) {
                plan = { rows: [], prompts: [], followups: [], carried: false, ended: false, endedAt: null };
                plans.push(plan);
            } else if (plan.prompts.length) {
                const text = typeof msg.text === "string" ? msg.text.replace(/\s+/g, " ").trim() : "";
                if (text) plan.followups.push({ id: msg.id, text, at: msg.at });
            }
            plan.prompts.push(msg.id);
            plan.carried = plan.rows.length > 0;
        } else if (plan && !plan.ended && msg.type === "idle") {
            plan.ended = true;
            plan.endedAt = Number.isFinite(msg.at) ? msg.at : null;
            pauseRows(plan.rows, plan.endedAt);
        } else if (plan && !plan.ended) {
            for (const change of msg.changes) {
                plan.rows = update(plan.rows, change.tree, change.at);
                plan.carried = false;
            }
        }
    }
    return plans;
}

function summary(rows, now) {
    const done = rows.filter(r => r.status === "completed").length;
    const total = rows.reduce((sum, r) => sum + elapsed(r, now), 0);
    return done + "/" + rows.length + (rows.some(r => r.timed) ? " · " + span(total) : "");
}

function clipText(value, max) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (text.length <= max) return text;
    return max > 3 ? text.slice(0, max - 3) + "..." : text.slice(0, max);
}

function quote(value, max) {
    return '"' + clipText(value, max).replace(/"/g, "'") + '"';
}

function describeAction(action, mode) {
    if (!action || (mode !== "advanced" && mode !== "detailed")) return "";
    const detailed = mode === "detailed";
    const name = action.name;
    if (name === "shell") {
        const command = clipText(action.command, 120);
        return detailed && command ? "Running " + quote(command, 120) + " in the terminal" : "Running a command in the terminal";
    }
    if (name === "read" || name === "edit" || name === "write") {
        const verb = name === "read" ? "Reading" : name === "edit" ? "Editing" : "Writing";
        const path = clipText(action.path, 100);
        return detailed && path ? verb + " " + quote(path, 100) : (name === "read" ? "Reading a file" : name === "edit" ? "Editing a file" : "Writing a file");
    }
    if (name === "grep") {
        if (!detailed) return "Searching the project";
        const pattern = clipText(action.pattern, 80), path = clipText(action.path, 80);
        if (pattern && path) return "Searching " + quote(path, 80) + " for " + quote(pattern, 80);
        if (pattern) return "Searching for " + quote(pattern, 80);
        return "Searching the project";
    }
    if (name === "glob") {
        if (!detailed) return "Looking for files";
        const pattern = clipText(action.pattern, 80), path = clipText(action.path, 80);
        if (pattern && path) return "Finding files matching " + quote(pattern, 80) + " in " + quote(path, 80);
        if (pattern) return "Finding files matching " + quote(pattern, 80);
        return "Looking for files";
    }
    if (name === "execute") {
        if (!detailed) return "Running a code action";
        const code = clipText(action.code, 120);
        return code ? "Running " + quote(code, 120) + " in the code tool" : "Running a code action";
    }
    if (name === "subagent") {
        if (!detailed) return "Asking a subagent for help";
        const agent = clipText(action.agent, 30) || "subagent";
        const description = clipText(action.description, 90);
        return description ? "Starting the " + agent + " subagent for " + quote(description, 90) : "Starting a " + agent + " subagent";
    }
    if (name === "websearch") {
        if (!detailed) return "Searching the web";
        const query = clipText(action.query, 90);
        return query ? "Searching the web for " + quote(query, 90) : "Searching the web";
    }
    if (name === "webfetch") {
        if (!detailed) return "Fetching a web page";
        const url = clipText(action.url, 100);
        return url ? "Fetching " + quote(url, 100) : "Fetching a web page";
    }
    if (name === "skill") {
        if (!detailed) return "Loading a skill";
        const id = clipText(action.id, 60);
        return id ? "Loading the " + quote(id, 60) + " skill" : "Loading a skill";
    }
    if (name === "question") return "Waiting for your answer";
    return "Using " + name;
}

module.exports = { statusText, span, elapsed, pauseRows, update, record, restore, summary, describeAction, eventAction, addDetail };
