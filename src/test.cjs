// Self-check for the plan card: no real timers, a fake window that answers like the app.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const node = {
    box: (props, children) => ({ kind: "box", props, children: children || [] }),
    row: (props, children) => ({ kind: "row", props, children: children || [] }),
    col: (props, children) => ({ kind: "col", props, children: children || [] }),
    frame: (props, children) => ({ kind: "frame", props, children: children || [] }),
    text: (content, props) => ({ kind: "text", content, props }),
    icon: (name, props) => ({ kind: "icon", name, props }),
};

function texts(tree) {
    const out = [];
    const walk = (item) => {
        if (item == null) return;
        if (item.kind === "text") out.push(String(item.content));
        for (const child of item.children || []) walk(child);
    };
    walk(tree);
    return out;
}

const mod = {}, jobs = [], signals = {};
let now = 100000, timer, pending, slot, pill, refreshes = 0, withdrawn = 0;
let session = { id: 's1', directory: '/a b', serverId: 'local' };
const turns = [{ role: 'user', messageId: 'u1', timestamp: 50000 }, { role: 'assistant', messageId: 'm1' }];
let tree = [{ content: 'Read', status: 'in_progress' }, { content: 'Ship', status: 'pending',
    children: [{ content: 'Tag', status: 'pending' }] }];
const snapshot = at => ({ id: 't' + at + '-' + tree.length, type: 'assistant', content: [{ type: 'tool', name: 'todo_tree', state: { status: 'completed',
    input: { tree: JSON.parse(JSON.stringify(tree)) } }, time: { completed: at } }] });
const history = [snapshot(90000), { id: 'u1', type: 'user' }];
const signal = name => ({ Connect(fn) { signals[name] = fn; } });
const service = {
    Server: {
        Connected: signal('connect'), OnEvent: signal, EncodeUri: encodeURIComponent,
        async RequestAsync(method, path, body, options) {
            assert.equal(method, 'GET');
            assert.equal(options.directory, '/a b');
            const offset = Number(path.split('cursor=')[1] || 0);
            const next = offset + 3 < history.length ? String(offset + 3) : null;
            return { ok: true, json: { data: history.slice(offset, offset + 3), cursor: { next } } };
        },
    },
    Sessions: { Routed: () => session, RoutedChanged: signal('route') },
    Timeline: { Turns: () => turns, Changed: signal('timeline') },
};
const contrib = { Refresh() { refreshes++; }, Withdraw() { withdrawn++; } };
vm.runInNewContext(fs.readFileSync(__dirname + '/init.js', 'utf8'), {
    module: mod, require: id => id === './plan' ? require(id) : id === '@opencode/ui' ? node : { defineWindow: setup => setup },
    task: { spawn: fn => jobs.push(fn()) }, Date: { now: () => now },
    setTimeout: fn => { pending = fn; return 2; }, clearTimeout: () => { pending = null; },
    setInterval: fn => { timer = fn; return 1; }, clearInterval: () => { timer = null; },
});
mod.exports({
    GetService: name => service[name], Disposing: signal('dispose'),
    AddSlot(spec) { slot = spec; return contrib; }, AddComposerPill(spec) { pill = spec; return contrib; },
});
const draw = (messageId = 'm1', sessionId = 's1') => slot.render({}, { sessionId, messageId });
const flush = () => { const fn = pending; pending = null; if (fn) fn(); return Promise.all(jobs.splice(0)); };
const change = async () => { history.unshift(snapshot(now)); signals['rpc.todo-tree.updated']({ data: { sessionID: 's1' } }); await flush(); };
(async () => {
    await flush();
    assert.equal(slot.at, 'session.message.footer');
    assert.deepEqual(texts(draw()), ['Plan', '0/3 · 10s', 'Read', '10s', 'Ship', 'Tag']);
    assert.equal(draw().children[3].props.pl, 16);
    assert.equal(draw('m1', 's2'), null);
    now += 85000;
    const last = refreshes;
    timer();
    assert.ok(refreshes > last);
    assert.equal(pill.show({ sessionId: 's1' }).label, 'Plan 0/3 · 1m 35s');
    assert.deepEqual(texts(pill.renderMenu({}, { sessionId: 's1' })), texts(draw()));
    tree[0].status = 'completed';
    tree[1].status = 'in_progress';
    await change();
    now += 5000;
    assert.deepEqual(texts(draw()), ['Plan', '1/3 · 1m 40s', 'Read', '1m 35s', 'Ship', '5s', 'Tag']);
    tree[1].status = 'pending';
    await change();
    assert.equal(timer, null);
    assert.equal(pill.show({ sessionId: 's1' }).label, 'Plan 1/3 · 1m 40s');
    now += 50000;
    tree[1].status = 'in_progress';
    await change();
    now += 1000;
    tree[1].status = tree[1].children[0].status = 'completed';
    await change();
    now += 40000;
    assert.deepEqual(texts(draw()), ['Plan', '3/3 · 1m 41s', 'Read', '1m 35s', 'Ship', '6s', 'Tag']);
    assert.equal(pill.show({ sessionId: 's1' }).label, 'Plan 3/3 · 1m 41s');
    assert.equal(pill.show({ sessionId: 's1' }).tone, 'success');
    assert.equal(pill.show({ sessionId: 's2' }), null);
    const prior = texts(draw());
    const addTurn = (role, messageId) => {
        turns.push({role, messageId, timestamp: now});
        history.unshift({type: role, id: messageId, time: {created: now}});
        signals.timeline();
    };
    const end = async () => {
        history.unshift({type: 'idle', id: 'idle' + now, time: {created: now}});
        turns[turns.length - 1].completed = true;
        signals.timeline();
        await flush();
    };
    await end();
    addTurn('user', 'u2');
    addTurn('assistant', 'm2');
    await flush();
    assert.deepEqual(texts(draw()), prior);
    assert.equal(draw('m2'), null);
    assert.equal(pill.show({ sessionId: 's1' }).label, 'Plan');
    assert.equal(texts(pill.renderMenu({}, { sessionId: 's1' }))[0], 'No tasks yet');
    tree = [{ content: 'Read', status: 'in_progress' }];
    await change();
    now += 3000;
    assert.deepEqual(texts(draw('m2')), ['Plan', '0/1 · 3s', 'Read', '3s']);
    addTurn('user', 'u3');
    addTurn('assistant', 'm3');
    await flush();
    assert.equal(draw('m2'), null);
    assert.equal(texts(draw('m3'))[0], 'Plan from before your last message');
    tree.push({content: 'Also test', status: 'pending'});
    await change();
    now += 2000;
    assert.deepEqual(texts(draw('m3')), ['Plan', '0/2 · 5s', 'Read', '5s', 'Also test']);
    tree[0].status = 'completed';
    tree[1].status = 'in_progress';
    await change();
    now += 1000;
    await end();
    now += 30000;
    assert.equal(timer, null);
    signals.route();
    await flush();
    assert.deepEqual(texts(draw('m3')), ['Plan paused', '1/2 · 6s', 'Read', '5s', 'Also test', '1s']);
    assert.deepEqual(texts(draw()), prior);
    addTurn('user', 'u4');
    addTurn('assistant', 'm4');
    tree = [];
    await change();
    assert.equal(draw('m4'), null);
    assert.equal(pill.show({ sessionId: 's1' }).label, 'Plan');
    assert.deepEqual(texts(draw()), prior);
    session = null;
    signals.route();
    assert.equal(pill.show({ sessionId: 's1' }), null);
    signals.dispose();
    assert.equal(withdrawn, 2);
    assert.equal(timer, null);
    console.log('plan-card checks passed');
})();
