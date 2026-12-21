const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const caption = { size: 12, lineHeight: 18, color: "#d4be98", tabular: true };
const { statusText, span, elapsed, pauseRows, update, record, restore, summary, describeAction, eventAction, addDetail } = require("./plan");

const DETAILS = ["normal", "advanced", "detailed"];
const DETAIL_LABEL = { normal: "Normal", advanced: "Advanced", detailed: "Detailed" };
const DETAIL_HINT = { normal: "Task list", advanced: "Short action", detailed: "Exact command" };

function mark(status) {
    if (status === "completed") return ui.icon("check", { size: 14, color: "#a8b665" });
    if (status === "paused") return ui.icon("pause", { size: 12, color: "#b8ac94" });
    if (status === "cancelled") return ui.box({ w: 10, h: 2, fill: "#b8ac94" });
    const active = status === "in_progress";
    return ui.box({ w: 12, h: 12, radius: 6, center: true, borderWidth: 1.4,
        border: active ? "#d3869b" : "#b8ac94" }, active ? [ui.box({ w: 5, h: 5, radius: 3, fill: "#d3869b" })] : []);
}

function card(rows, carried, mode, followups) {
    const now = Date.now();
    const title = rows.some(r => r.status === "paused") ? "Plan paused" : carried ? "Plan from before your last message" : "Plan";
    const summaryText = rows.length ? summary(rows, now) : "";
    const header = ui.row({ w: "full", gap: 8, align: "center" }, [
        ui.text(title, { ...caption, grow: 1, minW: 0, wrap: true }),
        summaryText ? ui.text(summaryText, { ...caption, help: "Completed tasks and total time in progress" }) : null,
    ]);
    const empty = !rows.length ? ui.col({ w: "full", gap: 2, pl: 2 }, [
        ui.text("No tasks yet", { size: 13, weight: "medium", color: "#f1e9da" }),
        ui.text("Steps appear when the agent starts a plan for this request.", { ...caption, wrap: true }),
    ]) : null;
    const notes = [];
    for (const item of Array.isArray(followups) ? followups : []) {
        const text = item && typeof item.text === "string" ? item.text.replace(/\s+/g, " ").trim() : "";
        if (text) notes.push(text);
    }
    const noteRows = (prefix, indent) => notes.map((text, n) => ui.row({ key: prefix + "-note-" + n,
        w: "full", align: "start", gap: 6, pl: indent, role: "listitem", label: "You: " + text }, [
        ui.box({ w: 8, h: 20, center: true }, [ui.box({ w: 4, h: 4, radius: 2, fill: "#e2a6b8" })]),
        ui.text("You: " + text, { size: 12, lineHeight: 18, grow: 1, minW: 0, wrap: true, color: "#d4be98" }),
    ]));
    const activeIndex = rows.findIndex(r => r.status === "in_progress");
    const noteAt = rows.length ? (activeIndex >= 0 ? activeIndex : rows.length - 1) : -1;
    const items = [];
    rows.forEach((row, i) => {
        const active = row.status === "in_progress";
        const duration = row.timed ? span(elapsed(row, now)) : "";
        items.push(ui.row({ key: String(i), w: "full", align: "start", gap: 8, pl: row.depth * 16,
            role: "listitem", label: [statusText[row.status], row.content, duration].join(" ") }, [
            ui.box({ w: 14, h: 20, center: true, help: statusText[row.status] }, [mark(row.status)]),
            ui.text(row.content, { size: 13, lineHeight: 20, grow: 1, minW: 0, wrap: true,
                weight: active ? "medium" : "regular", color: active ? "#f1e9da" : "#d4be98" }),
            duration ? ui.text(duration, { ...caption, lineHeight: 20 }) : null,
        ]));
        if (i === noteAt) items.push(...noteRows(String(i), row.depth * 16 + 26));
        if (mode === "normal") return;
        const details = Array.isArray(row.details) ? row.details : [];
        const seen = new Set();
        for (let j = 0; j < details.length; j++) {
            const text = describeAction(details[j], mode);
            if (!text || seen.has(text)) continue;
            seen.add(text);
            items.push(ui.row({ key: i + "-" + j, w: "full", align: "start", gap: 6, pl: row.depth * 16 + 26,
                role: "listitem", label: text }, [
                ui.box({ w: 8, h: 20, center: true }, [ui.box({ w: 4, h: 4, radius: 2, fill: "#7caea3" })]),
                ui.text(text, { size: 12, lineHeight: 18, grow: 1, minW: 0, wrap: true,
                    color: mode === "detailed" ? "#d4be98" : "#b8ac94" }),
            ]));
        }
    });
    if (!rows.length) items.push(...noteRows("empty", 26));
    return ui.col({ w: "full", my: 8, pad: 12, gap: 6, radius: 10, fill: "#31302f", border: "#3c3836",
        borderWidth: 1, maxH: 360, scrollY: true, role: "list", label: title }, [header, empty, ...items]);
}

module.exports = plugin.defineWindow(ctx => {
    const server = ctx.GetService("Server"), sessions = ctx.GetService("Sessions"), timeline = ctx.GetService("Timeline");
    const store = ctx.GetService("Store");
    const detailStore = store.Value("detail", "normal");
    const detailMode = () => DETAILS.includes(detailStore.Get()) ? detailStore.Get() : "normal";
    let session, history = [], plans = [], active, signature = "", request = 0, timer, pending;
    let epoch = 0, treeEpoch = 0, latestTree = null, latestTreeFresh = false, lastTreeJson = "", initialized = false, freshPlan = false;
    const cards = new Map();
    const known = new Map();
    const current = props => session && props.sessionId === session.id;
    const footer = ctx.AddSlot({
        id: "plan", at: "session.message.footer",
        render(view, props) {
            const plan = current(props) && cards.get(props.messageId);
            return plan && plan !== active ? card(plan.rows, plan.carried, detailMode(), plan.followups) : null;
        },
    });
    const composer = ctx.AddSlot({
        id: "active-plan", at: "composer.before",
        render(view, props) {
            if (!current(props) || props.draft) return null;
            return card(active?.rows || [], active?.carried || false, detailMode(), active?.followups || []);
        },
    });
    const pill = ctx.AddComposerPill({
        id: "progress", order: 10,
        show(props) {
            if (!current(props)) return null;
            const mode = detailMode();
            const rows = active?.rows || [];
            const done = rows.length > 0 && rows.every(r => r.status === "completed");
            const info = rows.length ? summary(rows, Date.now()) : "No tasks yet";
            return {
                label: "Plan · " + DETAIL_LABEL[mode],
                title: "Plan detail: " + DETAIL_LABEL[mode] + " · " + info,
                icon: done ? "circle-check" : "plan-list",
                tone: done ? "success" : "accent",
                rows: DETAILS.map(id => ({
                    id,
                    label: DETAIL_LABEL[id],
                    detail: DETAIL_HINT[id],
                    icon: id === mode ? "check" : undefined,
                    tone: id === mode ? "accent" : undefined,
                    run() {
                        detailStore.Set(id);
                        refresh();
                    },
                })),
            };
        },
    });

    function refresh() {
        footer.Refresh();
        composer.Refresh();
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

    function mergePlans(restored) {
        const merged = [];
        for (const rp of restored) {
            let plan = null;
            for (const id of rp.prompts) {
                if (known.has(id)) { plan = known.get(id); break; }
            }
            if (!plan) {
                plan = rp;
                freshPlan = true;
            } else {
                const oldPrompts = plan.prompts;
                const added = rp.prompts.some(id => !oldPrompts.includes(id));
                if (rp.rows.length && !plan.treeJson) {
                    plan.rows = rp.rows;
                    plan.carried = rp.carried;
                }
                plan.prompts = rp.prompts.slice();
                plan.followups = (rp.followups || []).slice();
                if (added) plan.carried = plan.rows.length > 0;
                else if (rp.rows.length && !plan.treeJson) plan.carried = rp.carried;
                if (rp.ended) {
                    if (!plan.ended) pauseRows(plan.rows, rp.endedAt);
                    plan.ended = true;
                    plan.endedAt = rp.endedAt;
                }
            }
            for (const id of plan.prompts) known.set(id, plan);
            merged.push(plan);
        }
        return merged;
    }

    function applyLatestTree() {
        if (!session || !latestTree || !active) return;
        const plan = active;
        if (plan.ended && plan.rows.length) { latestTreeFresh = false; return; }
        const json = JSON.stringify(latestTree);
        if (plan.treeJson === json && plan.rows.length) { latestTreeFresh = false; return; }
        plan.rows = update(plan.rows, latestTree, Date.now());
        plan.treeJson = json;
        lastTreeJson = json;
        plan.carried = false;
        latestTreeFresh = false;
        if (plan.ended) pauseRows(plan.rows, plan.endedAt);
        position(timeline.Turns(session.id));
    }

    function fetchTree(fromEvent = false) {
        if (!session) return;
        const id = session.id, token = ++treeEpoch, mine = epoch;
        const options = { server: "local", directory: session.directory, timeout: 5 };
        task.spawn(async () => {
            let res;
            try { res = await server.RpcAsync("todo-tree", "get", { sessionID: id }, options); }
            catch (_) { return; }
            if (mine !== epoch || token !== treeEpoch || !session || session.id !== id || !res || !res.ok) return;
            const body = res.json;
            const tree = body?.output?.tree !== undefined ? body.output.tree : body?.tree;
            if (!Array.isArray(tree)) return;
            latestTree = tree;
            latestTreeFresh = fromEvent;
            applyLatestTree();
        });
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
        freshPlan = false;
        plans = mergePlans(restore(history));
        position(timeline.Turns(session.id));
        if (initialized && freshPlan && active && !latestTreeFresh) {
            latestTree = null;
            ++treeEpoch;
        }
        initialized = true;
        applyLatestTree();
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
        ++epoch;
        clearTimeout(pending);
        session = next && next.serverId === "local" ? next : null;
        history = [];
        plans = [];
        signature = "";
        latestTree = null;
        latestTreeFresh = false;
        lastTreeJson = "";
        initialized = false;
        position([]);
        sync(true);
        if (session) fetchTree();
    }
    function eventBody(event) {
        const payload = event && event.data;
        return payload && payload.data && (payload.data.sessionID || payload.data.metadata) ? payload.data : payload;
    }
    server.OnEvent("rpc.todo-tree.updated", { server: "local" }).Connect(event => {
        const payload = eventBody(event);
        if (session && payload?.sessionID === session.id) {
            fetchTree(true);
            schedule(timeline.Turns(session.id).find(t => t.role === "user")?.messageId);
        }
    });
    server.OnEvent("session.tool.", { server: "local" }).Connect(event => {
        const payload = eventBody(event);
        if (!session || !payload || payload.sessionID !== session.id || !active || active.ended) return;
        const action = eventAction(payload);
        if (action && addDetail(active.rows, action)) refresh();
    });
    server.Connected.Connect(live => {
        if (!live) return;
        sync(true);
        if (session) fetchTree();
    });
    sessions.RoutedChanged.Connect(route);
    timeline.Changed.Connect(() => sync(false));
    ctx.Disposing.Connect(() => {
        session = null;
        ++request;
        ++epoch;
        clearTimeout(pending);
        if (timer != null) clearInterval(timer);
        footer.Withdraw();
        composer.Withdraw();
        pill.Withdraw();
    });
    route();
});
