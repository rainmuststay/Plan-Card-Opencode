// Mount the distributed GUI with the SDK registries and a simulated desktop session.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<main></main>');
global.document = window.document;
global.window = window;
const { createSignal } = require('solid-js');
const { render } = require('solid-js/web');

(async () => {
    const sdk = await import('@opencode/plugin/gui');
    const bundle = fs.readFileSync(__dirname + '/../dist/gui-experimental.cjs', 'utf8');
    let timer, now = 10000;
    const api = {};
    vm.runInNewContext(bundle, {
        exports: api, require: name => name === '@opencode/plugin/gui' ? sdk : require(name),
        Date: { now: () => now }, AbortController,
        setInterval(fn, ms) { assert.equal(ms, 1000); assert.equal(timer, undefined); return timer = fn; },
        clearInterval(fn) { assert.equal(fn, timer); timer = undefined; },
    });
    const [messages, set] = createSignal([]);
    const session = { key: 'local/1', id: '1', server: {
        data: { session: { message: { list: messages, more: () => false } } },
    } };
    const [current, switchTo] = createSignal(session);
    const add = msg => set(list => [...list, msg]);
    const user = { type: 'user', id: 'u' };
    const snapshot = (at, tree) => ({ type: 'assistant', id: 'a' + at, content: [
        { type: 'tool', name: 'todo_tree', time: { completed: at }, state: { status: 'completed', input: { tree } } },
    ] });
    const root = document.querySelector('main');
    const entries = new Map();
    const dispose = render(() => {
        api.default.setup({ sessions: { current }, add: (key, value) => entries.set(key, value) });
        return entries.get(sdk.ComposerPill).menu();
    }, root);
    const pill = entries.get(sdk.ComposerPill);
    const label = () => pill.show({ session: current() }).label;
    assert.match(entries.get(sdk.Style), /oc-plan-card/);
    assert.equal(label(), 'Plan');
    assert.equal(root.textContent, 'No tasks yet');
    add(user);
    const task = { content: 'Read', status: 'in_progress' };
    add(snapshot(8000, [task]));
    assert.equal(label(), 'Plan 0/1 · 2s');
    now += 1000;
    timer();
    assert.equal(root.querySelector('small').textContent, '3s');
    add({ ...user, id: 'u2' });
    assert.match(root.textContent, /Plan from before your last message/);
    add(snapshot(now, [{ ...task, children: [{ content: 'Ship', status: 'pending' }] }]));
    assert.equal(label(), 'Plan 0/2 · 3s');
    assert.equal(root.querySelector('strong').textContent, 'Plan');
    assert.equal(root.querySelectorAll('li').length, 2);
    add({ type: 'idle', time: { created: now + 1000 } });
    assert.equal(timer, undefined);
    assert.match(root.textContent, /Plan paused/);
    add({ ...user, id: 'u3' });
    assert.equal(label(), 'Plan');
    root.querySelector('summary').click();
    assert.ok(root.querySelector('details').open);
    assert.equal(root.querySelector('small').textContent, '4s');
    const last = snapshot(now, [task]);
    const page = { key: 'local/2', id: '2', server: {
        data: { session: { message: { list: () => [last], more: () => true } } },
        client: { message: { list: async ({ cursor }) => cursor ? { data: [user], cursor: {} } :
            { data: [last, snapshot(6000, [task])], cursor: { next: 'older' } } } },
    } };
    switchTo(page);
    await new Promise(setImmediate);
    assert.equal(label(), 'Plan 0/1 · 5s');
    assert.equal(pill.show({ session }), undefined);
    switchTo(undefined);
    assert.equal(timer, undefined);
    assert.equal(root.textContent, 'No tasks yet');
    switchTo(page);
    switchTo(session);
    await new Promise(setImmediate);
    assert.equal(label(), 'Plan');
    add(last);
    assert.ok(timer);
    dispose();
    assert.equal(timer, undefined);
    console.log('Desktop checks passed');
})();
