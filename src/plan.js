const statusText = { pending: "Pending", in_progress: "In progress", completed: "Done", cancelled: "Cancelled", paused: "Paused" };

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
                since: status === "in_progress" ? now : null };
            rows.push(row);
            if (depth < 2 && Array.isArray(node.children)) walk(node.children, key, depth + 1);
        }
    }
    walk(tree, "", 0);
    return rows;
}

// Keep only plan events, never prompt text or unrelated tool results.
function record(msg) {
    const entry = { id: msg.id, type: msg.type, at: msg.time?.created, changes: [] };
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
                plan = { rows: [], prompts: [], carried: false, ended: false };
                plans.push(plan);
            }
            plan.prompts.push(msg.id);
            plan.carried = plan.rows.length > 0;
        } else if (plan && !plan.ended && msg.type === "idle") {
            plan.ended = true;
            for (const row of plan.rows) {
                if (row.since == null) continue;
                if (Number.isFinite(msg.at)) row.ms = elapsed(row, msg.at);
                row.since = null;
                row.status = "paused";
            }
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

module.exports = { statusText, span, elapsed, record, restore, summary };
