const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const caption = { size: 12, lineHeight: 18, color: "#d4be98", tabular: true };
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

function mark(status) {
    if (status === "completed") return ui.icon("check", { size: 14, color: "#a8b665" });
    if (status === "paused") return ui.icon("pause", { size: 12, color: "#b8ac94" });
    if (status === "cancelled") return ui.box({ w: 10, h: 2, fill: "#b8ac94" });
    const active = status === "in_progress";
    return ui.box({ w: 12, h: 12, radius: 6, center: true, borderWidth: 1.4,
        border: active ? "#d3869b" : "#b8ac94" }, active ? [ui.box({ w: 5, h: 5, radius: 3, fill: "#d3869b" })] : []);
}

function summary(rows, now) {
    const done = rows.filter(r => r.status === "completed").length;
    const total = rows.reduce((sum, r) => sum + elapsed(r, now), 0);
    return done + "/" + rows.length + (rows.some(r => r.timed) ? " · " + span(total) : "");
}

function card(rows, carried) {
    if (!rows.length) return null;
    const now = Date.now();
    const title = rows.some(r => r.status === "paused") ? "Plan paused" : carried ? "Plan from before your last message" : "Plan";
    const header = ui.row({ w: "full", gap: 8, align: "center" }, [
        ui.text(title, { ...caption, grow: 1, minW: 0, wrap: true }),
        ui.text(summary(rows, now), { ...caption, help: "Completed tasks and total time in progress" }),
    ]);
    const items = rows.map((row, i) => {
        const active = row.status === "in_progress";
        const duration = row.timed ? span(elapsed(row, now)) : "";
        return ui.row({ key: String(i), w: "full", align: "start", gap: 8, pl: row.depth * 16,
            role: "listitem", label: [statusText[row.status], row.content, duration].join(" ") }, [
            ui.box({ w: 14, h: 20, center: true, help: statusText[row.status] }, [mark(row.status)]),
            ui.text(row.content, { size: 13, lineHeight: 20, grow: 1, minW: 0, wrap: true,
                weight: active ? "medium" : "regular", color: active ? "#f1e9da" : "#d4be98" }),
            duration ? ui.text(duration, { ...caption, lineHeight: 20 }) : null,
        ]);
    });
    return ui.col({ w: "full", my: 8, pad: 12, gap: 6, radius: 10, fill: "#31302f", border: "#3c3836",
        borderWidth: 1, role: "list", label: title }, [header, ...items]);
}

module.exports = plugin.defineWindow(ctx => {
    const server = ctx.GetService("Server"), sessions = ctx.GetService("Sessions"), timeline = ctx.GetService("Timeline");
    let session, history = [], plans = [], active, signature = "", request = 0, timer, pending;
    const cards = new Map();
    const current = props => session && props.sessionId === session.id;
    const footer = ctx.AddSlot({
        id: "plan", at: "session.message.footer",
        render(view, props) {
            const plan = current(props) && cards.get(props.messageId);
            return plan ? card(plan.rows, plan.carried) : null;
        },
    });
    // Rune can defer the assistant footer until the reply finishes.
    const pill = ctx.AddComposerPill({
        id: "progress", order: 10,
        show(props) {
            if (!current(props)) return null;
            const rows = active?.rows || [];
            const done = rows.length > 0 && rows.every(r => r.status === "completed");
            const label = rows.length ? "Plan " + summary(rows, Date.now()) : "Plan";
            return { label, title: label, icon: done ? "circle-check" : "plan-list", tone: done ? "success" : "accent" };
        },
        renderMenu(view, props) {
            if (!current(props)) return null;
            if (!active?.rows.length) return ui.col({ w: "full", pad: 12, gap: 6 }, [
                ui.text("No tasks yet", { size: 13, weight: "medium", color: "#f1e9da" }),
                ui.text("Steps appear when the agent starts a plan for this request.", { ...caption, wrap: true }),
            ]);
            return ui.col({ w: "full", maxH: 360, scrollY: true }, [card(active.rows, active.carried)]);
        },
    });

    function refresh() {
        footer.Refresh();
        pill.Refresh();
    }
    function position(turns) {
        cards.clear();
        const byPrompt = new Map();
        for (const plan of plans) {
            for (const id of plan.prompts) byPrompt.set(id, plan);
        }
        const anchors = new Map();
        active = null;
        for (const turn of turns) {
            if (turn.role === "user") active = byPrompt.get(turn.messageId);
            else if (active) anchors.set(active, turn.messageId);
        }
        for (const [plan, message] of anchors) cards.set(message, plan);
        if (timer != null) clearInterval(timer);
        timer = active?.rows.some(r => r.since != null) ? setInterval(refresh, 1000) : null;
        refresh();
    }

    // Read back to the first visible run, reusing unchanged messages on live updates.
    async function read(ticket, first) {
        const path = "/api/session/" + server.EncodeUri(session.id) + "/message?limit=24&";
        const options = { server: "local", directory: session.directory, timeout: 8 };
        const head = [];
        let cursor, prefix = 0, found = false;
        pages: do {
            const query = cursor ? "cursor=" + server.EncodeUri(cursor) : "order=desc";
            const res = await server.RequestAsync("GET", path + query, null, options);
            if (ticket !== request || !res.ok || !Array.isArray(res.json?.data)) return;
            for (const msg of res.json.data) {
                if (!msg?.id) continue;
                if (msg.id === first) found = true;
                if (found && msg.type === "idle") break pages;
                head.push(record(msg));
                // The last assistant message can still acquire tool results. Replace it too.
                if (history.length && msg.id === history[history.length - 1].id) {
                    prefix = history.length - 1;
                    break pages;
                }
            }
            const next = res.json.cursor?.next;
            if (!next || next === cursor || !res.json.data.length) break;
            cursor = next;
        } while (cursor);
        history = history.slice(0, prefix).concat(head.reverse());
        plans = restore(history);
        position(timeline.Turns(session.id));
    }

    function schedule(first, retry = true) {
        if (!session || !first) return;
        const ticket = ++request;
        clearTimeout(pending);
        // Todo Tree emits its event just before the completed tool part is persisted.
        pending = setTimeout(() => task.spawn(async () => {
            if (ticket !== request) return;
            try { await read(ticket, first); }
            catch (_) { if (retry && ticket === request) schedule(first, false); }
        }), retry ? 150 : 800);
    }
    function sync(force) {
        if (!session) return;
        const turns = timeline.Turns(session.id);
        const first = turns.find(t => t.role === "user")?.messageId;
        const last = turns[turns.length - 1];
        const next = [first, turns.length, last?.messageId, last?.completed, sessions.Routed()?.busy].join(":");
        if (!force && signature === next) return;
        if (force || !signature.startsWith((first || "") + ":")) history = [];
        signature = next;
        position(turns);
        if (first) schedule(first);
        else ++request;
    }
    function route() {
        const next = sessions.Routed();
        ++request;
        clearTimeout(pending);
        session = next && next.serverId === "local" ? next : null;
        history = [];
        plans = [];
        signature = "";
        position([]);
        sync(true);
    }
    server.OnEvent("rpc.todo-tree.updated", { server: "local" }).Connect(event => {
        const payload = event.data;
        if (session && (payload?.sessionID || payload?.data?.sessionID) === session.id) {
            schedule(timeline.Turns(session.id).find(t => t.role === "user")?.messageId);
        }
    });
    server.Connected.Connect(live => { if (live) sync(true); });
    sessions.RoutedChanged.Connect(route);
    timeline.Changed.Connect(() => sync(false));
    ctx.Disposing.Connect(() => {
        session = null;
        ++request;
        clearTimeout(pending);
        if (timer != null) clearInterval(timer);
        footer.Withdraw();
        pill.Withdraw();
    });
    route();
});
