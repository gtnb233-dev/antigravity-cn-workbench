'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createDom, loadRuntime } = require('./helpers/runtime-loader.cjs');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('preload health probe still acknowledges when only the document root exists', async (t) => {
    const dom = createDom('<!doctype html><html><body><div id="app">Settings</div></body></html>');
    t.after(() => dom.window.close());
    const win = dom.window;
    // Model an early preload evaluation before body is available. The old probe
    // returned forever here while healthProbeScheduled remained true.
    win.document.body.remove();
    assert.equal(win.document.body, null);
    assert.ok(win.document.documentElement);
    const calls = [];
    win.require = () => ({
        ipcRenderer: {
            on() {},
            async invoke(channel) {
                if (channel === 'ag-cn:get-state') return { locale: 'zh-CN', brandTitle: 'english', safeMode: false };
                calls.push(channel);
                if (channel === 'ag-cn:mark-healthy') return { ok: true };
                return { ok: true };
            },
        },
    });
    win.eval(loadRuntime({ traditional: false }));
    await wait(1750);
    assert.deepEqual(calls.filter((c) => c === 'ag-cn:mark-healthy'), ['ag-cn:mark-healthy']);
    await wait(400);
    assert.equal(calls.filter((c) => c === 'ag-cn:mark-healthy').length, 1, 'acknowledged probe must not keep retrying');
});

test('preload health probe retries rejected and refused acknowledgements, then stops after success', async (t) => {
    const dom = createDom('<!doctype html><html><body><div id="app">Settings</div></body></html>');
    t.after(() => dom.window.close());
    const win = dom.window;
    let attempts = 0;
    win.require = () => ({
        ipcRenderer: {
            on() {},
            invoke(channel) {
                if (channel === 'ag-cn:get-state') return Promise.resolve({ locale: 'zh-CN', brandTitle: 'english', safeMode: false });
                if (channel === 'ag-cn:mark-healthy') {
                    attempts += 1;
                    if (attempts === 1) return Promise.reject(new Error('transient IPC failure'));
                    if (attempts === 2) return Promise.resolve({ ok: false });
                    return Promise.resolve({ ok: true });
                }
                return Promise.resolve({ ok: true });
            },
        },
    });
    win.eval(loadRuntime({ traditional: false }));
    await wait(1800);
    assert.ok(attempts >= 1, 'initial health probe should run');
    await wait(1300);
    assert.equal(attempts, 3, 'rejected and refused probes should each retry once before acknowledgement');
    await wait(450);
    assert.equal(attempts, 3, 'acknowledged probe must not keep retrying');
});

test('renderer leaving safe mode sends a fresh handshake and stops after acknowledgement', async (t) => {
    const dom = createDom('<!doctype html><html><body><div id="app">Settings</div></body></html>');
    t.after(() => dom.window.close());
    const win = dom.window;
    let mode = true;
    let attempts = 0;
    let onPrefs = null;
    win.require = () => ({
        ipcRenderer: {
            on(channel, fn) {
                if (channel === 'ag-cn:prefs-changed') onPrefs = fn;
            },
            invoke(channel, payload) {
                if (channel === 'ag-cn:get-state') return Promise.resolve({ locale: 'zh-CN', brandTitle: 'english', safeMode: mode });
                if (channel === 'ag-cn:mark-healthy') {
                    if (mode) return Promise.resolve({ ok: false, reason: 'safe-mode' });
                    attempts += 1;
                    return Promise.resolve({ ok: true });
                }
                return Promise.resolve({ ok: true });
            },
        },
    });
    win.eval(loadRuntime({ traditional: false }));
    assert.equal(typeof onPrefs, 'function', 'renderer must subscribe to live preference changes');
    await wait(50);
    // Renderer may already have sent an initial probe before the asynchronous
    // get-state told it that main was in safe mode. That probe is refused.
    if (typeof win.__agCnRuntimeStart === 'function') win.__agCnRuntimeStart();
    mode = false;
    onPrefs({}, { locale: 'zh-CN', brandTitle: 'english', safeMode: false });
    await wait(1750);
    assert.equal(attempts, 1, 're-enabled localization must acknowledge with a fresh probe despite safe-mode retries');
    await wait(500);
    assert.equal(attempts, 1, 'live re-enable acknowledgement must stop further retries');
});
