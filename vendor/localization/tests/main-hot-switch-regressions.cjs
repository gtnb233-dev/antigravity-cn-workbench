'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {
    patchMainEntryJs,
    patchMenuJs,
    patchTrayJs,
    patchUpdaterJs,
    patchLoadingOverlayJs,
    patchMainProcessModule,
    patchUtilsJs
} = require('../src/main_patches');

function createMockElectron({ dialogResult = null, noWindows = false } = {}) {
    const handlers = new Map();
    const sentMessages = [];
    const openedPaths = [];
    const appListeners = new Map();
    let quitCalled = false;
    let nextDialogResult = dialogResult;
    const windows = noWindows ? [] : [];
    windows.push({
        isDestroyed: () => false,
        webContents: {
            isDestroyed: () => false,
            send: (channel, payload) => sentMessages.push({ channel, payload })
        }
    });
    if (noWindows) windows.length = 0;

    const ipcMain = {
        handle(channel, fn) {
            handlers.set(channel, fn);
        }
    };
    const electron = {
        ipcMain,
        BrowserWindow: {
            getAllWindows: () => windows.slice()
        },
        shell: {
            openPath: async (p) => {
                openedPaths.push(p);
                return '';
            }
        },
        dialog: {
            showOpenDialog: async () => nextDialogResult || { canceled: true, filePaths: [] }
        },
        app: {
            quit: () => { quitCalled = true; },
            on: (event, fn) => {
                if (!appListeners.has(event)) appListeners.set(event, []);
                appListeners.get(event).push(fn);
            }
        }
    };
    return {
        electron,
        handlers,
        sentMessages,
        openedPaths,
        setDialogResult: (r) => { nextDialogResult = r; },
        getQuitCalled: () => quitCalled,
        emit: (event, ...args) => { for (const fn of (appListeners.get(event) || [])) fn(...args); },
        setWindows: (items) => { windows.splice(0, windows.length, ...items); }
    };
}

function bootMainStateInSandbox({ prefsPath, installDir, repoRoot, mockElectron, defaultUseTw = false, probationGraceMs, probationPollMs }) {
    const src = patchMainEntryJs("'use strict';\n", {
        defaultUseTw,
        defaultBrandTitle: 'english',
        packVersion: '2.38.0',
        repoRoot,
        nodePath: process.execPath
    });
    assert.doesNotThrow(() => new vm.Script(src, { filename: 'dist/main.js' }));

    const sandbox = {
        require,
        process,
        Buffer,
        console: { log() {}, warn() {}, error() {} },
        setTimeout,
        clearTimeout
    };
    sandbox.globalThis = sandbox;
    sandbox.__agCnPrefsPathOverride = prefsPath;
    sandbox.__agCnInstallDirOverride = installDir;
    sandbox.__agCnElectronOverride = mockElectron;
    if (probationGraceMs !== undefined) sandbox.__agCnProbationGraceMs = probationGraceMs;
    if (probationPollMs !== undefined) sandbox.__agCnProbationPollMs = probationPollMs;

    vm.runInNewContext(src, sandbox, { filename: 'dist/main.js' });
    return sandbox;
}

test('main state center registers all 8 IPC channels, switches __agCnPick live across 3 locales, broadcasts to windows & sidecars, and enforces open-path whitelist', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-main-hot-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const installDir = path.join(tmpRoot, 'Antigravity');
    const repoRoot = path.resolve(__dirname, '..');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    fs.mkdirSync(installDir, { recursive: true });

    const mock = createMockElectron();
    const sb = bootMainStateInSandbox({ prefsPath, installDir, repoRoot, mockElectron: mock.electron });

    // 验证 8 个受控 IPC 通道全部注册
    for (const ch of [
        'ag-cn:get-state',
        'ag-cn:set-prefs',
        'ag-cn:open-path',
        'ag-cn:check-update',
        'ag-cn:stage-update',
        'ag-cn:apply-restart',
        'ag-cn:rollback',
        'ag-cn:mark-healthy'
    ]) {
        assert.equal(mock.handlers.has(ch), true, `Missing IPC handler: ${ch}`);
    }

    // 注册模拟 Sidecar iframe
    const sidecarExecs = [];
    sb.__agCnSidecarFrames.add({
        isDestroyed: () => false,
        executeJavaScript: async (code) => { sidecarExecs.push(code); }
    });

    // 验证 __agCnPick 与动态 patchMainProcessModule 实时三语切换
    const dialogSrc = patchMainProcessModule('dist/main.js', [
        'function getQuitOpts() {',
        "    return { buttons: ['Cancel', 'Quit'], title: 'Confirm Quit', message: 'Are you sure you want to quit?', };",
        '}',
        'module.exports = getQuitOpts;'
    ].join('\n'), false);
    assert.doesNotThrow(() => new vm.Script(dialogSrc, { filename: 'dist/main-dialog.js' }));

    const dlgMod = { exports: null };
    vm.runInNewContext(dialogSrc, { module: dlgMod, globalThis: sb });

    assert.deepEqual(JSON.parse(JSON.stringify(dlgMod.exports())), {
        buttons: ['取消', '退出'],
        title: '确认退出',
        message: '确定要退出吗？'
    });

    // 切换至繁体中文
    const setTw = await mock.handlers.get('ag-cn:set-prefs')(null, { locale: 'zh-TW', brandTitle: 'hidden' });
    assert.equal(setTw.ok, true);
    assert.equal(setTw.state.locale, 'zh-TW');
    assert.equal(setTw.state.brandTitle, 'hidden');
    assert.deepEqual(JSON.parse(JSON.stringify(dlgMod.exports())), {
        buttons: ['取消', '結束'],
        title: '確認結束',
        message: '確定要結束嗎？'
    });
    assert.equal(mock.sentMessages.length, 1);
    assert.equal(mock.sentMessages[0].channel, 'ag-cn:prefs-changed');
    assert.equal(mock.sentMessages[0].payload.locale, 'zh-TW');
    assert.equal(sidecarExecs.length, 1);
    assert.match(sidecarExecs[0], /"locale":"zh-TW"/);

    // 切换至 English
    await mock.handlers.get('ag-cn:set-prefs')(null, { locale: 'en' });
    assert.deepEqual(JSON.parse(JSON.stringify(dlgMod.exports())), {
        buttons: ['Cancel', 'Quit'],
        title: 'Confirm Quit',
        message: 'Are you sure you want to quit?'
    });

    // 验证 open-path 严格白名单（拒绝非法路径）
    const bad1 = await mock.handlers.get('ag-cn:open-path')(null, { target: 'C:\\Windows\\System32' });
    const bad2 = await mock.handlers.get('ag-cn:open-path')(null, { target: '../secret' });
    assert.equal(bad1.ok, false);
    assert.equal(bad2.ok, false);
    assert.equal(mock.openedPaths.length, 0);

    const okRepo = await mock.handlers.get('ag-cn:open-path')(null, { target: 'repoRoot' });
    const okInstall = await mock.handlers.get('ag-cn:open-path')(null, { target: 'installDir' });
    assert.equal(okRepo.ok, true);
    assert.equal(okInstall.ok, true);
    assert.deepEqual(mock.openedPaths, [repoRoot, installDir]);

    // 验证主进程 get-state 能识别官方版本号_NNN 修订号（2.38.0_001 > 2.38.0）为待重启生效版本
    const mockNewerRepo = path.join(tmpRoot, 'newer-repo');
    fs.mkdirSync(mockNewerRepo, { recursive: true });
    fs.writeFileSync(path.join(mockNewerRepo, 'package.json'), JSON.stringify({ version: '2.38.0_001' }));
    fs.writeFileSync(path.join(mockNewerRepo, 'localization_engine.js'), '// mock engine\n');
    const mock2 = createMockElectron();
    bootMainStateInSandbox({ prefsPath: path.join(tmpRoot, 'prefs2', 'localization-prefs.json'), installDir, repoRoot: mockNewerRepo, mockElectron: mock2.electron });
    const stNewer = await mock2.handlers.get('ag-cn:get-state')();
    assert.equal(stNewer.runningVersion, '2.38.0');
    assert.equal(stNewer.repoVersion, '2.38.0_001');
    assert.equal(stNewer.stagedVersion, '2.38.0_001');

    // 验证 set-prefs 切换更新通道至 GitHub 加速镜像（ghfast.top）并校验非法地址
    const mirrorOk = await mock2.handlers.get('ag-cn:set-prefs')(null, { updateChannel: 'mirror', updateMirrorUrl: 'ghfast.top/' });
    assert.equal(mirrorOk.ok, true);
    assert.equal(mirrorOk.state.updateChannel, 'mirror');
    assert.equal(mirrorOk.state.updateMirrorUrl, 'https://ghfast.top/');
    assert.match(mirrorOk.state.transportSummary, /mirror \(https:\/\/ghfast\.top\/\)/);

    const mirrorBad = await mock2.handlers.get('ag-cn:set-prefs')(null, { updateMirrorUrl: 'ftp://invalid.host' });
    assert.equal(mirrorBad.ok, false);

    // 验证 ag-cn:pick-repo-root 校验目录有效性并持久化
    const badDir = path.join(tmpRoot, 'empty-dir');
    fs.mkdirSync(badDir, { recursive: true });
    mock2.setDialogResult({ canceled: false, filePaths: [badDir] });
    const pickBad = await mock2.handlers.get('ag-cn:pick-repo-root')();
    assert.equal(pickBad.ok, false);

    const altRepo = path.join(tmpRoot, 'alt-repo');
    fs.mkdirSync(altRepo, { recursive: true });
    fs.writeFileSync(path.join(altRepo, 'package.json'), JSON.stringify({ version: '2.38.0_002' }));
    fs.writeFileSync(path.join(altRepo, 'localization_engine.js'), '// mock alt\n');
    mock2.setDialogResult({ canceled: false, filePaths: [altRepo] });
    const pickOk = await mock2.handlers.get('ag-cn:pick-repo-root')();
    assert.equal(pickOk.ok, true);
    assert.equal(pickOk.state.repoRoot, altRepo);
    assert.equal(pickOk.state.stagedVersion, '2.38.0_002');
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('normal short-lived restarts and background starts without a renderer never trip probation', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-probation-normal-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
    const installDir = path.join(tmpRoot, 'Antigravity');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    const common = { prefsPath, installDir, repoRoot: tmpRoot, probationGraceMs: 30, probationPollMs: 5 };

    // 有窗口但用户在宽限期内正常退出：取消本次尝试，不计失败。
    for (let i = 0; i < 4; i++) {
        const mock = createMockElectron();
        const sb = bootMainStateInSandbox({ ...common, mockElectron: mock.electron });
        assert.equal(sb.__agCnMain.getState().safeMode, false);
        await wait(10);
        assert.equal(sb.__agCnMain._probationRuntime().deadline > 0, true);
        assert.equal(sb.__agCnMain._probationRuntime().failures, 0);
        mock.emit('before-quit');
        assert.equal(sb.__agCnMain._probationRuntime().pending, false);
        assert.equal(sb.__agCnMain._probationRuntime().failures, 0);
    }
    await wait(50);
    let saved = JSON.parse(fs.readFileSync(prefsPath, 'utf8'))[path.resolve(installDir).toLowerCase()];
    assert.equal(saved.safeMode, false);
    assert.deepEqual(saved.probation, { pending: false, failures: 0 });

    // 未创建任何渲染窗口的后台启动（即使很久没有握手）也不计失败。
    for (let i = 0; i < 4; i++) {
        const mock = createMockElectron({ noWindows: true });
        const sb = bootMainStateInSandbox({ ...common, mockElectron: mock.electron });
        await wait(60);
        assert.equal(sb.__agCnMain.getState().safeMode, false);
        assert.equal(sb.__agCnMain._probationRuntime().failures, 0);
        assert.equal(sb.__agCnMain._probationRuntime().deadline, 0);
        mock.emit('before-quit');
    }
    saved = JSON.parse(fs.readFileSync(prefsPath, 'utf8'))[path.resolve(installDir).toLowerCase()];
    assert.equal(saved.safeMode, false);
    assert.deepEqual(saved.probation, { pending: false, failures: 0 });
});

test('forced termination leaves pending but does not increment failures on the next boot', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-probation-kill-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
    const installDir = path.join(tmpRoot, 'Antigravity');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    const common = { prefsPath, installDir, repoRoot: tmpRoot, probationGraceMs: 500, probationPollMs: 10 };
    // 第一次进程在宽限期内被强制结束（不走 before-quit）。
    const first = createMockElectron();
    const sb1 = bootMainStateInSandbox({ ...common, mockElectron: first.electron });
    await wait(20);
    first.setWindows([]);
    const savedAfterKill = JSON.parse(fs.readFileSync(prefsPath, 'utf8'))[path.resolve(installDir).toLowerCase()];
    assert.equal(savedAfterKill.probation.pending, true);
    assert.equal(savedAfterKill.probation.failures, 0);
    // 第二次正常启动并回报健康：旧 pending 不被当作一次失败。
    const second = createMockElectron();
    const sb2 = bootMainStateInSandbox({ ...common, mockElectron: second.electron });
    assert.equal(sb2.__agCnMain.getState().safeMode, false);
    assert.equal(sb2.__agCnMain._probationRuntime().failures, 0);
    sb2.__agCnMain.markHealthy();
    second.emit('before-quit');
});

test('two real renderer grace-period timeouts still enter safeMode after a fresh build, without touching ASAR files', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-probation-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const installDir = path.join(tmpRoot, 'Antigravity');
    const resourcesDir = path.join(installDir, 'resources');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    fs.mkdirSync(resourcesDir, { recursive: true });

    const asarPath = path.join(resourcesDir, 'app.asar');
    const bakPath = path.join(resourcesDir, 'app.asar.bak');
    fs.writeFileSync(asarPath, 'LIVE_ASAR_BYTES');
    fs.writeFileSync(bakPath, 'BAK_ASAR_BYTES');
    const common = { prefsPath, installDir, repoRoot: tmpRoot, probationGraceMs: 30, probationPollMs: 5 };

    // 第一次真实运行：窗口存活超过宽限期仍无健康握手 -> failures=1，尚未熔断。
    const mock1 = createMockElectron();
    const sb1 = bootMainStateInSandbox({ ...common, mockElectron: mock1.electron });
    assert.equal(sb1.__agCnMain.getState().safeMode, false);
    await wait(75);
    assert.equal(sb1.__agCnMain._probationRuntime().failures, 1);
    assert.equal(sb1.__agCnMain.getState().safeMode, false);
    mock1.emit('before-quit');

    // 第二次：仍无握手 -> failures=2，进入安全模式，原文可用。
    const mock2 = createMockElectron();
    const sb2 = bootMainStateInSandbox({ ...common, mockElectron: mock2.electron });
    await wait(75);
    assert.equal(sb2.__agCnMain.getState().safeMode, true);
    assert.equal(sb2.__agCnMain.getLocale(), 'en');
    assert.equal(sb2.__agCnPick('Quit', '退出', '結束'), 'Quit');
    assert.equal(fs.readFileSync(asarPath, 'utf8'), 'LIVE_ASAR_BYTES');
    assert.equal(fs.readFileSync(bakPath, 'utf8'), 'BAK_ASAR_BYTES');
    mock2.emit('before-quit');

    // 手动退出安全模式并回报健康后，probation 清零且不会迟发误熔断。
    sb2.__agCnMain.setPrefs({ safeMode: false });
    assert.equal(sb2.__agCnMain.getState().safeMode, false);
    sb2.__agCnMain.markHealthy();
    await wait(50);
    assert.equal(sb2.__agCnMain.getState().safeMode, false);
    assert.deepEqual(sb2.__agCnMain._probationRuntime().failures, 0);
    assert.equal(sb2.__agCnMain._probationRuntime().pending, false);
});

test('a current-pack safeMode latch is recoverable, while an old-pack latch auto-recovers after runtime upgrade', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-probation-upgrade-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
    const installDir = path.join(tmpRoot, 'Antigravity');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    const common = { prefsPath, installDir, repoRoot: tmpRoot, probationGraceMs: 30, probationPollMs: 5 };
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    const key = path.resolve(installDir).toLowerCase();
    const writePref = (packVersion, safeMode, failures) => fs.writeFileSync(prefsPath, JSON.stringify({
        [key]: { locale: 'zh-CN', brandTitle: 'english', packVersion, safeMode, probation: { pending: false, failures }, updatedAt: new Date().toISOString() }
    }, null, 2));
    // 当前包版本产生的熔断仍然有效，不会每次启动自动绕过。
    writePref('2.38.0', true, 2);
    const mockCurrent = createMockElectron();
    const sbCurrent = bootMainStateInSandbox({ ...common, mockElectron: mockCurrent.electron });
    assert.equal(sbCurrent.__agCnMain.getState().safeMode, true);
    assert.equal(sbCurrent.__agCnMain.getLocale(), 'en');
    assert.equal(sbCurrent.__agCnMain._probationRuntime().timerActive, false);
    const refused = sbCurrent.__agCnMain.markHealthy();
    assert.equal(refused.ok, false, 'a renderer must not acknowledge a pack that is still disabled in safe mode');
    assert.equal(sbCurrent.__agCnMain.getState().safeMode, true);
    assert.equal(sbCurrent.__agCnMain._probationRuntime().failures, 2);
    mockCurrent.emit('before-quit');
    // 升级后的包版本 _003：旧包 _002 的错误熔断不再继承，首次启动即恢复中文候选。
    writePref('2.41.3_002', true, 2);
    const mockNew = createMockElectron();
    const sbNew = bootMainStateInSandbox({ ...common, mockElectron: mockNew.electron });
    assert.equal(sbNew.__agCnMain.getState().safeMode, false);
    assert.equal(sbNew.__agCnMain.getLocale(), 'zh-CN');
    assert.equal(sbNew.__agCnPick('Quit', '退出', '結束'), '退出');
    assert.equal(sbNew.__agCnMain._probationRuntime().failures, 0);
    sbNew.__agCnMain.markHealthy();
    const saved = JSON.parse(fs.readFileSync(prefsPath, 'utf8'))[key];
    assert.equal(saved.packVersion, '2.38.0');
    assert.equal(saved.safeMode, false);
    assert.deepEqual(saved.probation, { pending: false, failures: 0 });
});

test('patchMenuJs, patchTrayJs, patchUpdaterJs, patchLoadingOverlayJs, and patchUtilsJs pass syntax check and hot-refresh across locales', () => {
    // 1. patchMenuJs 热刷新 + Help 子菜单 + 安全模式入口
    const menuSrc = [
        'const template = [',
        "  { label: 'File', submenu: [{ label: 'New Window' }, { label: 'Quit' }] },",
        "  { label: 'Help', role: 'help', submenu: [{ label: 'Docs' }] }",
        '];',
        'const menu = electron_1.Menu.buildFromTemplate(template);',
        'electron_1.Menu.setApplicationMenu(menu);'
    ].join('\n');
    const patchedMenu = patchMenuJs(menuSrc, false);
    assert.doesNotThrow(() => new vm.Script(patchedMenu, { filename: 'dist/menu.js' }));

    let activeLocale = 'zh-CN';
    let safeMode = false;
    let appliedMenu = null;
    const toMenuObj = (tpl) => ({
        items: tpl.map((it) => ({
            ...it,
            submenu: Array.isArray(it.submenu) ? toMenuObj(it.submenu) : it.submenu
        }))
    });
    const menuCtx = {
        electron_1: {
            Menu: {
                buildFromTemplate: (tpl) => toMenuObj(tpl),
                setApplicationMenu: (m) => { appliedMenu = m; }
            }
        },
        console: { log() {}, warn() {} }
    };
    menuCtx.globalThis = menuCtx;
    menuCtx.__agCnMain = {
        getLocale: () => (safeMode ? 'en' : activeLocale),
        getLivePrefs: () => ({ locale: activeLocale, safeMode }),
        setPrefs: (p) => { if (p.locale) activeLocale = p.locale; if (typeof p.safeMode === 'boolean') safeMode = p.safeMode; }
    };
    vm.runInNewContext(patchedMenu, menuCtx);

    assert.equal(appliedMenu.items[0].label, '文件');
    assert.equal(appliedMenu.items[1].label, '帮助');
    const helpSubSc = appliedMenu.items[1].submenu.items.find((i) => i._agCnSubmenu && i.submenu);
    assert.ok(helpSubSc, 'Help menu should contain Antigravity CN submenu');
    assert.equal(helpSubSc.label, '汉化与语言 (Antigravity CN)');
    assert.equal(helpSubSc.submenu.items.some((i) => i.label === '退出安全模式'), false);

    // 切到繁体并刷新菜单
    activeLocale = 'zh-TW';
    assert.equal(menuCtx.__agCnRefreshMenu(), true);
    assert.equal(appliedMenu.items[0].label, '檔案');
    assert.equal(appliedMenu.items[1].label, '說明');
    assert.equal(appliedMenu.items[0].submenu.items[1].label, '結束');

    // 进入安全模式并刷新菜单 -> 显示原文且 Help 子菜单出现 Exit Safe Mode
    safeMode = true;
    assert.equal(menuCtx.__agCnRefreshMenu(), true);
    assert.equal(appliedMenu.items[0].label, 'File');
    assert.equal(appliedMenu.items[1].label, 'Help');
    const helpSubSafe = appliedMenu.items[1].submenu.items.find((i) => i._agCnSubmenu && i.submenu);
    assert.ok(helpSubSafe.submenu.items.some((i) => i.label === 'Exit Safe Mode'));

    // 2. patchTrayJs 热刷新
    const traySrc = [
        'let lastTrayMenu = null;',
        'const tray = { setContextMenu(m) { lastTrayMenu = m; }, on() {} };',
        'function createTray(actions) {',
        "  const countItem = { label: '' };",
        "  const count = 2;",
        "  countItem.label = (count > 0 ? count + ' agents' : 'No agents') + ' running';",
        '  const contextMenu = electron_1.Menu.buildFromTemplate(actions);',
        '  tray.setContextMenu(contextMenu);',
        '  return { actions, countItem };',
        '}',
        'function insertTrayMenuItem(position, options) { return options; }',
        'module.exports = { createTray, getLast: () => lastTrayMenu };'
    ].join('\n');
    const patchedTray = patchTrayJs(traySrc, false);
    assert.doesNotThrow(() => new vm.Script(patchedTray, { filename: 'dist/tray.js' }));

    let trayLocale = 'zh-CN';
    const trayMod = { exports: {} };
    const trayCtx = {
        module: trayMod,
        electron_1: { Menu: { buildFromTemplate: (list) => list.map((x) => ({ ...x })) } },
        console: { log() {}, warn() {} }
    };
    trayCtx.globalThis = trayCtx;
    trayCtx.__agCnMain = { getLocale: () => trayLocale };
    trayCtx.__agCnPick = (en, sc, tc) => (trayLocale === 'en' ? en : (trayLocale === 'zh-TW' ? tc : sc));
    vm.runInNewContext(patchedTray, trayCtx);

    const created = trayMod.exports.createTray([{ label: 'Open Antigravity', click() {} }, { label: 'Quit', click() {} }]);
    assert.equal(created.actions[0].label, '打开 Antigravity');
    assert.equal(created.actions[1].label, '退出');
    assert.equal(created.countItem.label, '2 个智能体运行中');

    trayLocale = 'zh-TW';
    assert.equal(trayCtx.__agCnRefreshTray(), true);
    assert.equal(trayMod.exports.getLast()[0].label, '開啟 Antigravity');
    assert.equal(trayMod.exports.getLast()[1].label, '結束');

    trayLocale = 'en';
    assert.equal(trayCtx.__agCnRefreshTray(), true);
    assert.equal(trayMod.exports.getLast()[0].label, 'Open Antigravity');
    assert.equal(trayMod.exports.getLast()[1].label, 'Quit');

    // 3. patchUpdaterJs / patchLoadingOverlayJs / patchUtilsJs 语法校验
    const updaterSample = [
        'const MenuUpdateStep = {};',
        'MenuUpdateStep["CheckForUpdates"] = "Check for Updates";',
        'const dlg = {',
        "                title: 'Check for Updates',",
        "                message: 'No updates available',",
        "                buttons: ['OK'],",
        '};'
    ].join('\n');
    assert.doesNotThrow(() => new vm.Script(patchUpdaterJs(updaterSample, false), { filename: 'dist/updater.js' }));
    assert.doesNotThrow(() => new vm.Script(patchLoadingOverlayJs('const html = `<div class="text">Loading Antigravity</div>`;', false), { filename: 'dist/loadingOverlay.js' }));
    assert.doesNotThrow(() => new vm.Script(patchUtilsJs("hubContents.on('will-navigate', guardExternalNavigation);", '/*S*/', '/*E*/'), { filename: 'dist/utils.js' }));
});

test('ag-cn:stage-update forwards state.nodePath to scripts/self_update.js stageAndApplyUpdate', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-main-stage-node-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const installDir = path.join(tmpRoot, 'Antigravity');
    const repoRoot = path.join(tmpRoot, 'fake-repo');
    const prefsPath = path.join(tmpRoot, 'prefs', 'localization-prefs.json');
    fs.mkdirSync(installDir, { recursive: true });
    fs.mkdirSync(path.join(repoRoot, 'scripts'), { recursive: true });

    const captureFile = path.join(tmpRoot, 'captured.json');
    fs.writeFileSync(
        path.join(repoRoot, 'scripts', 'self_update.js'),
        `const fs = require('fs');
module.exports = {
    async stageAndApplyUpdate(opts) {
        fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({ nodePath: opts.nodePath, repoRoot: opts.repoRoot }));
        return { ok: true, updated: true, alreadyLatest: false, version: '2.39.0_004', transport: 'direct' };
    }
};
`,
        'utf8'
    );

    const mock = createMockElectron();
    bootMainStateInSandbox({ prefsPath, installDir, repoRoot, mockElectron: mock.electron });

    const stageHandler = mock.handlers.get('ag-cn:stage-update');
    const res = await stageHandler();
    assert.equal(res.ok, true);
    assert.equal(res.version, '2.39.0_004');
    const captured = JSON.parse(fs.readFileSync(captureFile, 'utf8'));
    assert.equal(captured.nodePath, process.execPath);
    assert.equal(captured.repoRoot, repoRoot);
});
