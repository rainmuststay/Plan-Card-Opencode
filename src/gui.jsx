import { ComposerPill, Plugin, Style } from "@opencode/plugin/gui";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import plan from "./plan.js";
import css from "./plan.css?inline";

const { elapsed, record, restore, span, statusText, summary } = plan;

// Desktop can reopen a long request halfway through. Read only its missing start,
// without moving the user's scroll position or asking the timeline to load more.
async function missingStart(client, sessionID, first, signal) {
    const older = [];
    let cursor, found = false;
    do {
        const page = await client.message.list({ sessionID, limit: 50,
            ...(cursor ? { cursor } : { order: "desc" }) }, { signal });
        if (signal.aborted) return [];
        for (const msg of page.data) {
            if (!found) { found = msg.id === first; continue; }
            if (msg.type === "idle") return older.reverse();
            older.push(record(msg));
        }
        cursor = page.cursor.next;
    } while (cursor);
    return older.reverse();
}

function Card(props) {
    const rows = props.plan.rows;
    const title = rows.some(row => row.status === "paused") ? "Plan paused" :
        props.plan.carried ? "Plan from before your last message" : "Plan";
    return <section>
        <header><strong>{title}</strong><span>{summary(rows, props.now())}</span></header>
        <ul><For each={rows}>{row =>
            <li data-state={row.status} style={{ "padding-inline-start": `${row.depth * 14}px` }}>
                <i role="img" aria-label={statusText[row.status]} title={statusText[row.status]} />
                <span>{row.content}</span>
                <Show when={row.timed}><small>{span(elapsed(row, props.now()))}</small></Show>
            </li>
        }</For></ul>
    </section>;
}

export default Plugin.define({
    setup(ctx) {
        const session = () => ctx.sessions.current();
        const messages = () => {
            const s = session();
            return s ? s.server.data.session.message.list(s.id) : [];
        };
        const [prefix, setPrefix] = createSignal([]);
        const [error, setError] = createSignal(false);
        createEffect(() => {
            const s = session(), first = messages()[0];
            setPrefix([]);
            setError(false);
            if (!first || first.type === "idle" || !s.server.data.session.message.more(s.id)) return;
            const controller = new AbortController();
            onCleanup(() => controller.abort());
            missingStart(s.server.client, s.id, first.id, controller.signal).then(events => {
                if (!controller.signal.aborted) setPrefix(events);
            }).catch(() => { if (!controller.signal.aborted) setError(true); });
        });
        const plans = createMemo(() => restore(prefix().concat(messages().map(record))));
        const current = () => plans().at(-1);
        const older = createMemo(() => plans().slice(0, -1).filter(p => p.rows.length).reverse());
        const [now, setNow] = createSignal(Date.now());
        createEffect(() => {
            if (!current()?.rows.some(r => r.since != null)) return;
            setNow(Date.now());
            const timer = setInterval(() => setNow(Date.now()), 1000);
            onCleanup(() => clearInterval(timer));
        });

        ctx.add(Style, css);
        ctx.add(ComposerPill, {
            id: "plan",
            show(input) {
                if (input.session.key !== session()?.key) return;
                const rows = current()?.rows;
                return { icon: "checklist", title: "Plan", label: rows?.length ? "Plan " + summary(rows, now()) : "Plan" };
            },
            menu() {
                return <div class="oc-plan-card" tabIndex={0} role="region" aria-label="Request plans">
                    <Show when={error()}><p>Earlier messages unavailable. Timings may be incomplete.</p></Show>
                    <Show keyed when={current()?.rows.length && current()} fallback={<p>No tasks yet</p>}>
                        {item => <Card plan={item} now={now} />}
                    </Show>
                    <Show when={older().length}>
                        <details><summary>Earlier plans ({older().length})</summary>
                            <For each={older()}>{item => <Card plan={item} now={Date.now} />}</For>
                        </details>
                    </Show>
                </div>;
            },
        });
    },
});
