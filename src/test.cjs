// Self-check for the plan card: no real timers, a fake window that answers like the app.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const plan = require("./plan");
assert.equal(
    plan.describeAction({ name: "shell", command: "grep y logs.txt" }, "advanced"),
    "Running a command in the terminal",
);
assert.equal(
    plan.describeAction({ name: "shell", command: "grep y logs.txt" }, "detailed"),
    'Running "grep y logs.txt" in the terminal',
);
assert.equal(plan.record({ id: "u1", type: "user", text: "check symlink", time: { created: 1 } }).text, "check symlink");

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

const mod = {}, jobs = [], signals = {}, slots = {}, stored = {};
let now = 100000, timer, pending, pill, refreshes = 0, withdrawn = 0;
let session = { id: 's1', directory: '/a b', serverId: 'local' };
const turns = [{ role: 'user', messageId: 'u1', timestamp: 50000 }, { role: 'assistant', messageId: 'm1' }];
let tree = [{ content: 'Read', status: 'in_progress' }, { content: 'Ship', status: 'pending',
    children: [{ content: 'Tag', status: 'pending' }] }];
const toolPart = (name, input, status = 'running') => ({ type: 'tool', name, state: { status, input } });
const snapshot = (at, extra = []) => ({ id: 't' + at + '-' + tree.length, type: 'assistant', content: [
    { type: 'tool', name: 'todo_tree', state: { status: 'completed',
        input: { tree: JSON.parse(JSON.stringify(tree)) } }, time: { completed: at } },
    ...extra,
] });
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
        async RpcAsync(id, method, input, options) {
            assert.equal(id, 'todo-tree');
            assert.equal(method, 'get');
            assert.equal(input.sessionID, 's1');
            assert.equal(options.server, 'local');
            assert.equal(options.directory, '/a b');
            return { ok: true, json: { output: { tree: JSON.parse(JSON.stringify(tree)) } } };
        },
    },
    Sessions: { Routed: () => session, RoutedChanged: signal('route') },
    Timeline: { Turns: () => turns, Changed: signal('timeline') },
    Store: {
        Value(name, initial) {
            return { Get: () => Object.prototype.hasOwnProperty.call(stored, name) ? stored[name] : initial,
                Set: value => { stored[name] = value; } };
        },
    },
};
const contrib = () => ({ Refresh() { refreshes++; }, Withdraw() { withdrawn++; } });
vm.runInNewContext(fs.readFileSync(__dirname + '/init.js', 'utf8'), {
    module: mod, require: id => id === './plan' ? require(id) : id === '@opencode/ui' ? node : { defineWindow: setup => setup },
    task: { spawn: fn => jobs.push(fn()) }, Date: { now: () => now },
    setTimeout: fn => { pending = fn; return 2; }, clearTimeout: () => { pending = null; },
    setInterval: fn => { timer = fn; return 1; }, clearInterval: () => { timer = null; },
});
mod.exports({
    GetService: name => service[name], Disposing: signal('dispose'),
    AddSlot(spec) { slots[spec.id] = spec; return contrib(); },
    AddComposerPill(spec) { pill = spec; return contrib(); },
});
const draw = (messageId = 'm1', sessionId = 's1') => slots.plan.render({}, { sessionId, messageId });
const activeCard = (sessionId = 's1', draft = false) => slots['active-plan'].render({}, { sessionId, draft });
const pillInfo = (sessionId = 's1') => pill.show({ sessionId });
const selectDetail = id => {
    const row = pillInfo().rows.find(item => item.id === id);
    assert.ok(row, 'missing detail option ' + id);
    row.run();
};
const flush = () => { const fn = pending; pending = null; if (fn) fn(); return Promise.all(jobs.splice(0)); };
const change = async extra => {
    history.unshift(snapshot(now, extra || []));
    signals['rpc.todo-tree.updated']({ data: { sessionID: 's1' } });
    await flush();
};
(async () => {
    assert.equal(slots.plan.at, 'session.message.footer');
    assert.equal(slots['active-plan'].at, 'composer.before');
    assert.deepEqual(texts(activeCard()), ['Plan', 'No tasks yet', 'Steps appear when the agent starts a plan for this request.']);
    assert.equal(draw(), null);
    await flush();
    assert.deepEqual(texts(activeCard()), ['Plan', '0/3 · 10s', 'Read', '10s', 'Ship', 'Tag']);
    assert.ok(activeCard().children.some(child => child && child.props && child.props.pl === 16));
    assert.equal(draw('m1', 's2'), null);
    assert.equal(activeCard('s2'), null);
    assert.equal(activeCard('s1', true), null);
    assert.deepEqual(Array.from(pillInfo().rows, item => item.label), ['Normal', 'Advanced', 'Detailed']);
    assert.equal(pillInfo().label, 'Plan · Normal');
    await change();
    signals['session.tool.']({ data: { sessionID: 's1', metadata: { toolCalls: [
        { tool: 'shell', status: 'running', input: { command: 'git status' } },
    ] } } });
    selectDetail('advanced');
    assert.equal(pillInfo().label, 'Plan · Advanced');
    assert.ok(texts(activeCard()).includes('Running a command in the terminal'));
    selectDetail('detailed');
    assert.equal(pillInfo().label, 'Plan · Detailed');
    assert.ok(texts(activeCard()).includes('Running "git status" in the terminal'));
    assert.equal(stored.detail, 'detailed');
    signals['session.tool.']({ data: { sessionID: 's1', metadata: { toolCalls: [
        { tool: 'shell', status: 'completed', input: { command: 'git status' } },
    ] } } });
    assert.equal(texts(activeCard()).filter(text => text === 'Running "git status" in the terminal').length, 1);
    signals['session.tool.']({ data: { sessionID: 's1', metadata: { toolCalls: [
        { tool: 'read', status: 'running', input: { path: 'src/a.js' } },
    ] } } });
    assert.ok(texts(activeCard()).includes('Reading "src/a.js"'));
    const nested = texts(activeCard());
    assert.ok(nested.indexOf('Running "git status" in the terminal') > nested.indexOf('Read'));
    assert.ok(nested.indexOf('Reading "src/a.js"') < nested.indexOf('Ship'));
    selectDetail('normal');
    assert.equal(pillInfo().label, 'Plan · Normal');
    assert.ok(!texts(activeCard()).some(text => text.includes('terminal')));
    assert.ok(!texts(activeCard()).includes('Reading "src/a.js"'));
    now += 85000;
    const last = refreshes;
    timer();
    assert.ok(refreshes > last);
    assert.ok(pillInfo().title.includes('0/3 · 1m 35s'));
    tree[0].status = 'completed';
    tree[1].status = 'in_progress';
    await change();
    now += 5000;
    assert.deepEqual(texts(activeCard()), ['Plan', '1/3 · 1m 40s', 'Read', '1m 35s', 'Ship', '5s', 'Tag']);
    signals['session.tool.']({ data: { sessionID: 's1', metadata: { toolCalls: [
        { tool: 'shell', status: 'running', input: { command: 'npm test' } },
    ] } } });
    selectDetail('detailed');
    const twoTasks = texts(activeCard());
    assert.ok(twoTasks.indexOf('Reading "src/a.js"') > twoTasks.indexOf('Read'));
    assert.ok(twoTasks.indexOf('Reading "src/a.js"') < twoTasks.indexOf('Ship'));
    assert.ok(twoTasks.indexOf('Running "npm test" in the terminal') > twoTasks.indexOf('Ship'));
    assert.ok(twoTasks.indexOf('Running "npm test" in the terminal') < twoTasks.indexOf('Tag'));
    selectDetail('normal');
    tree[1].status = 'pending';
    await change();
    assert.equal(timer, null);
    assert.ok(pillInfo().title.includes('1/3 · 1m 40s'));
    now += 50000;
    tree[1].status = 'in_progress';
    await change();
    now += 1000;
    tree[1].status = tree[1].children[0].status = 'completed';
    await change();
    now += 40000;
    assert.deepEqual(texts(activeCard()), ['Plan', '3/3 · 1m 41s', 'Read', '1m 35s', 'Ship', '6s', 'Tag']);
    assert.ok(pillInfo().title.includes('3/3 · 1m 41s'));
    assert.equal(pillInfo().tone, 'success');
    assert.equal(pillInfo('s2'), null);
    const prior = texts(activeCard());
    const addTurn = (role, messageId, text) => {
        turns.push({role, messageId, timestamp: now});
        history.unshift({type: role, id: messageId, text, time: {created: now}});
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
    assert.deepEqual(texts(draw('m1')), prior);
    assert.equal(draw('m2'), null);
    assert.equal(pillInfo().label, 'Plan · Normal');
    assert.ok(pillInfo().title.includes('No tasks yet'));
    assert.deepEqual(texts(activeCard()), ['Plan', 'No tasks yet', 'Steps appear when the agent starts a plan for this request.']);
    tree = [{ content: 'Read', status: 'in_progress' }];
    await change();
    now += 3000;
    assert.deepEqual(texts(activeCard()), ['Plan', '0/1 · 3s', 'Read', '3s']);
    addTurn('user', 'u3', 'Make it work for more than one platform');
    addTurn('assistant', 'm3');
    await flush();
    assert.equal(draw('m2'), null);
    assert.equal(texts(activeCard())[0], 'Plan from before your last message');
    assert.ok(texts(activeCard()).includes('You: Make it work for more than one platform'));
    tree.push({content: 'Also test', status: 'pending'});
    await change();
    now += 2000;
    assert.deepEqual(texts(activeCard()), ['Plan', '0/2 · 5s', 'Read', '5s', 'You: Make it work for more than one platform', 'Also test']);
    tree[0].status = 'completed';
    tree[1].status = 'in_progress';
    await change();
    now += 1000;
    await end();
    now += 30000;
    assert.equal(timer, null);
    signals.route();
    await flush();
    assert.deepEqual(texts(activeCard()), ['Plan paused', '1/2 · 6s', 'Read', '5s', 'Also test', '1s', 'You: Make it work for more than one platform']);
    assert.deepEqual(texts(draw('m1')), prior);
    addTurn('user', 'u4');
    addTurn('assistant', 'm4');
    tree = [];
    await change();
    assert.deepEqual(texts(activeCard()), ['Plan', 'No tasks yet', 'Steps appear when the agent starts a plan for this request.']);
    assert.equal(pillInfo().label, 'Plan · Normal');
    assert.ok(pillInfo().title.includes('No tasks yet'));
    assert.deepEqual(texts(draw('m1')), prior);
    addTurn('user', 'u5', 'Just confirm if the symlink exists');
    addTurn('assistant', 'm5');
    await flush();
    assert.deepEqual(texts(activeCard()), ['Plan', 'No tasks yet', 'Steps appear when the agent starts a plan for this request.', 'You: Just confirm if the symlink exists']);
    tree = [{ content: 'Live task', status: 'in_progress' }];
    signals['rpc.todo-tree.updated']({ data: { sessionID: 's1' } });
    await flush();
    assert.ok(texts(activeCard()).includes('Live task'));
    assert.ok(texts(activeCard()).includes('You: Just confirm if the symlink exists'));
    session = null;
    signals.route();
    assert.equal(pillInfo(), null);
    assert.equal(activeCard(), null);
    signals.dispose();
    assert.equal(withdrawn, 3);
    assert.equal(timer, null);
    console.log('plan-card checks passed');
})();
