// ==UserScript==
// @name         Copter.io Automation Suite - Sami
// @namespace    http://tampermonkey.net/
// @version      01.30.04
// @description  Sami's Copter.io Power Suite with guarded automation, main toggles, hidden automated sub-controls, and renderer-loss failsafe
// @author       Sami
// @match        *://*.copter.io/*
// @match        *://copter.io/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    const CONFIG = {
        autoUpgrade: false,
        autoRespawn: false,
        autoSelect: false,
        coreAutomation: false,
        zoomOut: false,
        autoShoot: false,
        autoMove: false,
        autoAim: false,
        autoFollow: false,
        autoDodge: false,
        kingHunt: false,
        upgradeKeys: ['1', '2', '3', '4', '5', '6', '7', '8'],
        moveKeys: ['w', 'a', 's', 'd'],
        preferredCards: [
            'penta-gun',
            'homing tri-gun',
            'penta gun',
            'penta',
            'tri-gun',
            'tri gun',
            'trigun',
            'bonus upgrades',
            'bonus upgrade',
            'laser beam',
            'fast-gun',
            'sniper',
            'armored',
        ],
        evo1Slot: 4,
        evo2Slot: 1,
        abilitySlot: 6,
        moveIntervalMs: 900,
        upgradeIntervalMs: 120,
        respawnIntervalMs: 250,
        selectIntervalMs: 250,
        shootIntervalMs: 250,
        zoomOutScale: 0.72,
        minZoomOutScale: 0.45,
        maxZoomOutScale: 0.95,
        worldMinScale: 2,
        maxSkillLevel: 10,
        targetIntervalMs: 60,
        enemyLayerIndex: null,
        selfRadius: 45,
        selfSearchRadius: 120,
        maxTargetRange: 1400,
        leadMs: 180,
        manualOverrideMs: 600,
        followDist: 260,
        dodgeRange: 360,
        followBackoff: true,
        predictiveFollow: false,
        adaptiveDodge: false,
        attackPlayers: true,
        attackTanks: true,
        attackDrones: true,
        targetPriority: 'type',
        attackWhen: 'always',
        rendererStallMs: 3000,
        attackRange: 950,
        targetLockMs: 0,
        aimSmoothing: 0,
        noTargetMove: 'random',
        idlePanelMode: 'fade',
        idlePanelDelaySec: 12,
        panelPos: null,
        panelOpen: true,
        powerPreset: 'custom',
    };

    const STORAGE_KEY = 'copterSuite.settings.v1';
    const PERSIST = {
        autoUpgrade: 'bool',
        autoRespawn: 'bool',
        autoSelect: 'bool',
        coreAutomation: 'bool',
        zoomOut: 'bool',
        autoShoot: 'bool',
        autoMove: 'bool',
        autoAim: 'bool',
        autoFollow: 'bool',
        autoDodge: 'bool',
        kingHunt: 'bool',
        followBackoff: 'bool',
        predictiveFollow: 'bool',
        adaptiveDodge: 'bool',
        attackPlayers: 'bool',
        attackTanks: 'bool',
        attackDrones: 'bool',
        targetPriority: 'str',
        attackWhen: 'str',
        noTargetMove: 'str',
        idlePanelMode: 'str',
        idlePanelDelaySec: 'num',
        enemyLayerIndex: 'intOrNull',
        zoomOutScale: 'num',
        manualOverrideMs: 'num',
        followDist: 'num',
        dodgeRange: 'num',
        leadMs: 'num',
        maxTargetRange: 'num',
        attackRange: 'num',
        targetLockMs: 'num',
        aimSmoothing: 'num',
        panelPos: 'posOrNull',
        panelOpen: 'bool',
        powerPreset: 'str',
    };

    const CORE_AUTOMATION_KEYS = [
        'autoUpgrade',
        'autoRespawn',
        'autoSelect',
        'autoShoot',
        'autoAim',
        'autoDodge',
        'autoFollow',
        'autoMove',
    ];

    const AUTOMATED_FEATURE_KEYS = new Set([
        'autoUpgrade',
        'autoRespawn',
        'autoSelect',
        'autoShoot',
        'autoMove',
        'autoAim',
        'autoFollow',
        'autoDodge',
        'kingHunt',
        'predictiveFollow',
        'adaptiveDodge',
    ]);

    const VALID_STRINGS = {
        targetPriority: ['type', 'nearest', 'weakest', 'king'],
        attackWhen: ['always', 'hasTarget', 'inRange', 'aimed'],
        noTargetMove: ['stop', 'random', 'lastKeys'],
        idlePanelMode: ['off', 'fade', 'minimize'],
        powerPreset: ['custom', 'balanced', 'power', 'overdrive', 'manual'],
    };

    function clampConfigValues() {
        const minZ = Number.isFinite(Number(CONFIG.minZoomOutScale))
            ? Math.max(0.35, Math.min(1, Number(CONFIG.minZoomOutScale)))
            : 0.45;
        const maxZ = Number.isFinite(Number(CONFIG.maxZoomOutScale))
            ? Math.max(minZ, Math.min(1, Number(CONFIG.maxZoomOutScale)))
            : 0.95;
        CONFIG.zoomOutScale = Math.max(minZ, Math.min(maxZ, CONFIG.zoomOutScale));
        CONFIG.manualOverrideMs = Math.max(0, Math.min(10000, Number(CONFIG.manualOverrideMs) || 0));
        CONFIG.leadMs = Math.max(0, Math.min(1000, Number(CONFIG.leadMs) || 0));
        CONFIG.followDist = Math.max(40, Math.min(2000, Number(CONFIG.followDist) || 260));
        CONFIG.dodgeRange = Math.max(100, Math.min(1200, Number(CONFIG.dodgeRange) || 360));
        CONFIG.maxTargetRange = Math.max(100, Math.min(5000, Number(CONFIG.maxTargetRange) || 1400));
        CONFIG.attackRange = Math.max(150, Math.min(2500, Number(CONFIG.attackRange) || 950));
        CONFIG.targetLockMs = Math.max(0, Math.min(3000, Number(CONFIG.targetLockMs) || 0));
        CONFIG.aimSmoothing = Math.max(0, Math.min(85, Number(CONFIG.aimSmoothing) || 0));
        CONFIG.idlePanelDelaySec = Math.max(5, Math.min(60, Number(CONFIG.idlePanelDelaySec) || 12));
        if (CONFIG.enemyLayerIndex !== null && CONFIG.enemyLayerIndex < 0) {
            CONFIG.enemyLayerIndex = null;
        }
        for (const [k, allowed] of Object.entries(VALID_STRINGS)) {
            if (!allowed.includes(CONFIG[k])) CONFIG[k] = allowed[0];
        }
    }

    function loadSettings() {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const saved = JSON.parse(raw);
            if (!saved || typeof saved !== 'object') return;
            for (const [key, kind] of Object.entries(PERSIST)) {
                if (!(key in saved)) continue;
                const v = saved[key];
                if (kind === 'bool' && typeof v === 'boolean') CONFIG[key] = v;
                else if (kind === 'num' && typeof v === 'number' && Number.isFinite(v)) CONFIG[key] = v;
                else if (kind === 'intOrNull' && (v === null || Number.isInteger(v))) CONFIG[key] = v;
                else if (
                    kind === 'posOrNull' &&
                    (v === null ||
                        (v && typeof v === 'object' && Number.isFinite(v.left) && Number.isFinite(v.top)))
                ) {
                    CONFIG[key] = v;
                } else if (kind === 'str' && typeof v === 'string' && VALID_STRINGS[key].includes(v)) {
                    CONFIG[key] = v;
                }
            }
            const hasSavedCoreAutomation = typeof saved.coreAutomation === 'boolean';
            if (hasSavedCoreAutomation && CONFIG.coreAutomation) {
                for (const key of CORE_AUTOMATION_KEYS) CONFIG[key] = true;
            } else if (!hasSavedCoreAutomation) {
                for (const key of CORE_AUTOMATION_KEYS) CONFIG[key] = false;
            }
            clampConfigValues();
        } catch (err) {
            console.warn('[Copter suite] could not load settings', err);
        }
    }

    let saveTimer = null;
    function saveSettings() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            saveTimer = null;
            try {
                const out = {};
                for (const key of Object.keys(PERSIST)) out[key] = CONFIG[key];
                window.localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
            } catch (err) {
                /* ignore */
            }
        }, 250);
    }

    function clearSavedSettings() {
        if (saveTimer !== null) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch (err) {
            /* ignore */
        }
    }

    loadSettings();

    const state = {
        intervals: new Map(),
        timeouts: new Set(),
        patchedRenderers: [],
        globalListeners: [],
        uiCleanups: [],
        lastUpgradeAt: 0,
        lastUpgradePoints: -1,
        worldSeenAt: 0,
        lastSelectClickAt: 0,
        lastRespawnClickAt: 0,
        lastManualAimAt: 0,
        panelOpen: CONFIG.panelOpen !== false,
        advOpen: false,
        panelPos: CONFIG.panelPos || null,
        uiObserver: null,
        worldStage: null,
        renderer: null,
        renderZoom: 1,
        followEngaged: false,
        aimEngaged: false,
        lastMoveKeys: [],
        lastRoamAt: 0,
        lastDodgeAt: 0,
        dodgeDirection: 1,
        lastTargetErrorAt: 0,
        targetState: { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: 0 },
        lockedTarget: null,
        targetLockUntil: 0,
        aimPoint: null,
        statusEl: null,
        opponentInfoEl: null,
        opponents: [],
        opponentsAt: 0,
        powerPreset: CONFIG.powerPreset,
        pageFocused: true,
    };

    let _cachedCanvas = null;
    function getGameCanvas() {
        const cached = _cachedCanvas;
        if (cached && cached.isConnected) {
            const rect = cached.getBoundingClientRect();
            if (rect.width > 100 && rect.height > 100) return cached;
        }
        _cachedCanvas = null;
        const canvases = Array.from(document.querySelectorAll('canvas'));
        let best = null;
        let bestArea = 0;
        for (const c of canvases) {
            const rect = c.getBoundingClientRect();
            const area = rect.width * rect.height;
            if (rect.width > 100 && rect.height > 100 && area > bestArea) {
                bestArea = area;
                best = c;
            }
        }
        _cachedCanvas = best || canvases[0] || null;
        return _cachedCanvas;
    }

    function isVisibleElement(el) {
        if (!el || !el.isConnected) return false;
        for (let node = el; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) {
            if (node.hidden || node.inert || node.getAttribute('aria-hidden') === 'true') return false;
            const style = window.getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
                return false;
            }
            const opacity = Number.parseFloat(style.opacity || '1');
            if (Number.isFinite(opacity) && opacity <= 0.01) return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function isRespawnVisible() {
        return isVisibleElement(document.getElementById('respawn')) ||
            isVisibleElement(document.getElementById('respawn-gm2'));
    }

    function isPagePaused() {
        return document.hidden || !state.pageFocused;
    }

    function isRendererStalled() {
        return Boolean(state.worldSeenAt && Date.now() - state.worldSeenAt > CONFIG.rendererStallMs);
    }

    function isTypingInInput() {
        const active = document.activeElement;
        if (!active) return false;
        if (active.id === 'chat-input') return true;
        const tag = active.tagName;
        if (tag === 'INPUT') {
            const type = (active.type || 'text').toLowerCase();
            return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color'].includes(type);
        }
        return tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable;
    }

    function normalizeText(text) {
        return (text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function scheduleTimeout(fn, delay) {
        const id = setTimeout(() => {
            state.timeouts.delete(id);
            fn();
        }, delay);
        state.timeouts.add(id);
        return id;
    }

    function clearAllTimeouts() {
        for (const id of state.timeouts) clearTimeout(id);
        state.timeouts.clear();
    }

    function setIntervalNamed(name, fn, delay) {
        clearIntervalNamed(name);
        const id = setInterval(fn, delay);
        state.intervals.set(name, id);
    }

    function clearIntervalNamed(name) {
        const id = state.intervals.get(name);
        if (id !== undefined) {
            clearInterval(id);
            state.intervals.delete(name);
        }
    }

    function resolveKeyCode(key) {
        if (key.length === 1) return key.toUpperCase().charCodeAt(0);
        const map = {
            Enter: 13, Escape: 27, Space: 32, ' ': 32,
            ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
        };
        return map[key] || 0;
    }

    function dispatchKey(key, isDown) {
        if (typeof key !== 'string' || key.length === 0) return;
        const upper = key.toUpperCase();
        const code = /^[A-Z]$/.test(upper) ? `Key${upper}` : /^[0-9]$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key;
        const keyCode = resolveKeyCode(key);
        const type = isDown ? 'keydown' : 'keyup';
        const target = getGameCanvas() || document;
        const evt = new KeyboardEvent(type, {
            key, code, bubbles: true, cancelable: true, composed: true, view: window,
        });
        try { Object.defineProperty(evt, 'keyCode', { get: () => keyCode, configurable: true }); } catch (err) {}
        try { Object.defineProperty(evt, 'which', { get: () => keyCode, configurable: true }); } catch (err) {}
        target.dispatchEvent(evt);
    }

    const input = {
        owners: new Map(),
        down: new Set(),
        stats: { keyDown: 0, keyUp: 0, aim: 0 },
        hold(owner, keys) {
            if (keys && keys.length > 0) this.owners.set(owner, new Set(keys));
            else this.owners.delete(owner);
            this.sync();
        },
        release(owner) { this.hold(owner, []); },
        holds(owner) {
            const set = this.owners.get(owner);
            return Boolean(set && set.size > 0);
        },
        releaseAll() {
            this.owners.clear();
            this.sync();
        },
        sync() {
            const want = new Set();
            for (const set of this.owners.values()) {
                for (const k of set) want.add(k);
            }
            for (const k of Array.from(this.down)) {
                if (!want.has(k)) {
                    this.down.delete(k);
                    this.stats.keyUp++;
                    dispatchKey(k, false);
                }
            }
            for (const k of want) {
                if (!this.down.has(k)) {
                    this.down.add(k);
                    this.stats.keyDown++;
                    dispatchKey(k, true);
                }
            }
        },
        aimTo(clientX, clientY, canvas) {
            this.stats.aim++;
            const target = canvas || getGameCanvas() || document;
            target.dispatchEvent(new MouseEvent('mousemove', {
                clientX, clientY, screenX: clientX, screenY: clientY,
                button: 0, buttons: 0, which: 0, bubbles: true, cancelable: true, composed: true, view: window,
            }));
            if (typeof PointerEvent === 'function') {
                target.dispatchEvent(new PointerEvent('pointermove', {
                    clientX, clientY, pointerType: 'mouse', bubbles: true, cancelable: true, composed: true,
                }));
            }
        },
    };

    function triggerDomClick(el) {
        if (!el || !isVisibleElement(el)) return false;
        if (
            el.matches('button:disabled, input:disabled, select:disabled, textarea:disabled') ||
            el.getAttribute('aria-disabled') === 'true' ||
            el.closest('[inert], [aria-hidden="true"]')
        ) return false;
        if (typeof el.click === 'function') { el.click(); return true; }
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window }));
        return true;
    }

    function addManagedListener(list, target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        list.push(() => target.removeEventListener(type, fn, opts));
    }

    function runCleanupList(list) {
        while (list.length > 0) {
            const fn = list.pop();
            try { fn(); } catch (err) {}
        }
    }

    function isInsideBotUi(target) {
        const root = document.getElementById('copter-mobile-root');
        return Boolean(root && target instanceof Node && root.contains(target));
    }

    function trackRealInput() {
        const markManual = (e) => {
            if (e && e.isTrusted && !isInsideBotUi(e.target)) {
                state.lastManualAimAt = Date.now();
            }
        };
        addManagedListener(state.globalListeners, window, 'touchstart', markManual, { passive: true, capture: true });
        addManagedListener(state.globalListeners, window, 'touchmove', markManual, { passive: true, capture: true });
        addManagedListener(state.globalListeners, window, 'pointermove', markManual, { passive: true, capture: true });
    }

    function stopGameTouchLeak(el) {
        const events = [
            'touchstart', 'touchmove', 'touchend', 'touchcancel',
            'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click',
        ];
        for (const evt of events) el.addEventListener(evt, (e) => e.stopPropagation());
    }

    function getZoomScale() {
        const minScale = Number.isFinite(Number(CONFIG.minZoomOutScale))
            ? Math.max(0.35, Math.min(1, Number(CONFIG.minZoomOutScale))) : 0.45;
        const maxScale = Number.isFinite(Number(CONFIG.maxZoomOutScale))
            ? Math.max(minScale, Math.min(1, Number(CONFIG.maxZoomOutScale))) : 0.95;
        const configured = Number(CONFIG.zoomOutScale);
        const target = Number.isFinite(configured) && configured > 0 ? configured : 0.72;
        return Math.max(minScale, Math.min(maxScale, target));
    }

    function wrapRendererPrototype(proto) {
        if (!proto || typeof proto.render !== 'function' || proto.render.__copterZoomWrapped) return;
        const origRender = proto.render;
        const wrappedRender = function (displayObject, arg2, arg3) {
            let renderTexture, clear;
            if (arg2 && typeof arg2 === 'object' && !arg2.baseTexture) {
                renderTexture = arg2.renderTexture;
                clear = arg2.clear;
            } else {
                renderTexture = arg2;
                clear = arg3;
            }
            const looksLikeWorld =
                !renderTexture && clear !== false && displayObject &&
                displayObject.scale && typeof displayObject.scale.set === 'function' &&
                Number.isFinite(displayObject.scale.x) && Number.isFinite(displayObject.scale.y) &&
                displayObject.position && typeof displayObject.position.set === 'function' &&
                Number.isFinite(displayObject.position.x) && Number.isFinite(displayObject.position.y) &&
                Array.isArray(displayObject.children) && displayObject.children.length >= 10 &&
                displayObject.scale.x > CONFIG.worldMinScale && displayObject.scale.y > CONFIG.worldMinScale;

            if (looksLikeWorld) {
                if (state.worldStage !== displayObject) {
                    targeting.layerIdx = null;
                    targeting.layerAt = 0;
                    targeting.self = null;
                }
                state.worldStage = displayObject;
                state.renderer = this;
                state.worldSeenAt = Date.now();
            }
            if (!looksLikeWorld || !CONFIG.zoomOut) {
                if (looksLikeWorld) state.renderZoom = 1;
                return origRender.apply(this, arguments);
            }
            const zoom = getZoomScale();
            if (zoom >= 0.999) {
                state.renderZoom = 1;
                return origRender.apply(this, arguments);
            }
            state.renderZoom = zoom;
            const origSx = displayObject.scale.x, origSy = displayObject.scale.y;
            const origPx = displayObject.position.x, origPy = displayObject.position.y;
            const screen = this && this.screen;
            const cx = (screen && screen.width ? screen.width : window.innerWidth) / 2;
            const cy = (screen && screen.height ? screen.height : window.innerHeight) / 2;
            displayObject.scale.set(origSx * zoom, origSy * zoom);
            displayObject.position.set(cx + (origPx - cx) * zoom, cy + (origPy - cy) * zoom);
            try {
                return origRender.apply(this, arguments);
            } finally {
                displayObject.scale.set(origSx, origSy);
                displayObject.position.set(origPx, origPy);
            }
        };
        wrappedRender.__copterZoomWrapped = true;
        proto.render = wrappedRender;
        state.patchedRenderers.push({ proto, origRender });
    }

    function installPixiZoomHook() {
        const pixi = pageWindow.PIXI;
        if (!pixi) return false;
        if (pixi.WebGLRenderer && pixi.WebGLRenderer.prototype) wrapRendererPrototype(pixi.WebGLRenderer.prototype);
        if (pixi.CanvasRenderer && pixi.CanvasRenderer.prototype) wrapRendererPrototype(pixi.CanvasRenderer.prototype);
        if (pixi.Renderer && pixi.Renderer.prototype) wrapRendererPrototype(pixi.Renderer.prototype);
        return state.patchedRenderers.length > 0;
    }

    function ensurePixiZoomHook() {
        clearIntervalNamed('pixiWait');
        if (installPixiZoomHook()) return;
        let attempts = 0;
        setIntervalNamed('pixiWait', () => {
            attempts++;
            if (installPixiZoomHook() || attempts >= 240) clearIntervalNamed('pixiWait');
        }, 250);
    }

    function restorePixiRenderers() {
        clearIntervalNamed('pixiWait');
        while (state.patchedRenderers.length > 0) {
            const { proto, origRender } = state.patchedRenderers.pop();
            if (proto && proto.render && proto.render.__copterZoomWrapped) proto.render = origRender;
        }
    }

    function releaseShootKey() { input.release('shoot'); }

    function shouldShootNow() {
        if (!CONFIG.autoShoot || isTypingInInput() || isPagePaused() || isRendererStalled()) return false;
        if (isRespawnVisible()) return false;
        if (CONFIG.attackWhen === 'always') return true;
        const ts = state.targetState;
        if (!state.worldStage || !ts || Date.now() - ts.updatedAt > 500 || !ts.hasTarget) return false;
        if (CONFIG.attackWhen === 'hasTarget') return true;
        if (CONFIG.attackWhen === 'inRange') return ts.minDist <= CONFIG.attackRange;
        if (CONFIG.attackWhen === 'aimed') return ts.minDist <= CONFIG.attackRange && ts.aimed;
        return false;
    }

    function syncShoot() {
        if (shouldShootNow()) input.hold('shoot', ['ArrowUp']);
        else releaseShootKey();
    }

    function setAutoShoot(enabled) {
        clearIntervalNamed('shoot');
        releaseShootKey();
        if (!enabled || !CONFIG.autoShoot) {
            updateTargetingLoop();
            return;
        }
        updateTargetingLoop();
        syncShoot();
        setIntervalNamed('shoot', syncShoot, CONFIG.shootIntervalMs);
    }

    function pickRandomMoveKeys() {
        const primary = CONFIG.moveKeys[Math.floor(Math.random() * CONFIG.moveKeys.length)];
        const chosen = [primary];
        if (Math.random() < 0.45) {
            const strafePool = ['w', 's'].includes(primary) ? ['a', 'd'] : ['w', 's'];
            chosen.push(strafePool[Math.floor(Math.random() * strafePool.length)]);
        }
        return chosen;
    }

    function recordLastMoveKeys(keys) {
        if (!Array.isArray(keys) || keys.length === 0) return;
        const valid = keys.filter((k) => CONFIG.moveKeys.includes(k)).slice(-2);
        if (valid.length > 0) state.lastMoveKeys = valid;
    }

    function releaseMoveKeys() { input.release('move'); }
    function releaseRoamKeys() { input.release('roam'); }

    function setAutoMove(enabled) {
        clearIntervalNamed('move');
        releaseMoveKeys();
        if (!enabled || !CONFIG.autoMove) return;

        const stepMove = () => {
            if (!CONFIG.autoMove || isTypingInInput() || isPagePaused() || isRendererStalled() || isRespawnVisible()) {
                releaseMoveKeys();
                return;
            }
            const dodgeOwnsMovement =
                CONFIG.autoDodge && state.targetState.hasTarget && state.targetState.minDist <= CONFIG.dodgeRange;
            const targetingOwnsMovement =
                CONFIG.autoFollow || CONFIG.kingHunt || state.followEngaged || dodgeOwnsMovement ||
                input.holds('roam') || input.holds('follow') || input.holds('dodge');
            if (targetingOwnsMovement) {
                releaseMoveKeys();
                return;
            }
            const chosen = pickRandomMoveKeys();
            recordLastMoveKeys(chosen);
            input.hold('move', chosen);

            const userRecentlyAimed = Date.now() - state.lastManualAimAt < Math.max(CONFIG.manualOverrideMs, 1800);
            const canvas = getGameCanvas();
            if (canvas && !userRecentlyAimed && !state.aimEngaged && Date.now() - state.lastSelectClickAt >= 600) {
                const rect = canvas.getBoundingClientRect();
                input.aimTo(rect.left + rect.width * (0.25 + Math.random() * 0.5), rect.top + rect.height * (0.25 + Math.random() * 0.5), canvas);
            }
        };

        stepMove();
        setIntervalNamed('move', stepMove, CONFIG.moveIntervalMs);
    }

    const TYPE_PRIORITY = { player: 0, tank: 1, drone: 2 };
    const targeting = { layerIdx: null, layerAt: 0, self: null, hist: new WeakMap(), meta: new WeakMap() };

    function hasNameText(o, depth = 0) {
        if (!o || depth > 2 || !Array.isArray(o.children)) return false;
        for (const c of o.children) {
            if (!c) continue;
            if (typeof c.text === 'string') {
                const t = c.text.trim();
                if (t.length > 0 && !/^\d+(\.\d+)?%?$/.test(t)) return true;
            }
            if (Array.isArray(c.children) && c.children.length > 0 && hasNameText(c, depth + 1)) return true;
        }
        return false;
    }

    function getEntityText(o, depth = 0, output = []) {
        if (!o || depth > 3 || !Array.isArray(o.children) || output.length >= 12) return output;
        for (const child of o.children) {
            if (!child) continue;
            if (typeof child.text === 'string') {
                const text = child.text.trim();
                if (text && output.length < 12) output.push(text.slice(0, 80));
            }
            if (Array.isArray(child.children) && child.children.length > 0) getEntityText(child, depth + 1, output);
            if (output.length >= 12) break;
        }
        return output;
    }

    function getEntityBodySize(o) {
        if (!o) return 0;
        let maxBody = 0;
        try {
            if (Array.isArray(o.children) && o.children.length > 0) {
                for (const c of o.children) {
                    if (!c || typeof c.text === 'string') continue;
                    if (typeof c.getLocalBounds === 'function') {
                        const b = c.getLocalBounds();
                        if (b && Number.isFinite(b.width) && Number.isFinite(b.height)) {
                            const s = Math.max(Math.abs(b.width), Math.abs(b.height));
                            if (s > maxBody) maxBody = s;
                        }
                    } else if (Number.isFinite(c.width) && Number.isFinite(c.height)) {
                        const s = Math.max(Math.abs(c.width), Math.abs(c.height));
                        if (s > maxBody) maxBody = s;
                    }
                }
            }
            if (maxBody === 0 && typeof o.getLocalBounds === 'function') {
                const b = o.getLocalBounds();
                if (b && Number.isFinite(b.width) && Number.isFinite(b.height)) {
                    maxBody = hasNameText(o) ? Math.min(Math.abs(b.width), Math.abs(b.height)) : Math.max(Math.abs(b.width), Math.abs(b.height));
                }
            }
        } catch (err) { maxBody = 0; }
        const scale = o.scale ? Math.max(Math.abs(o.scale.x || 1), Math.abs(o.scale.y || 1)) : 1;
        return maxBody * scale;
    }

    function getEntityCombatInfo(root) {
        const nodes = [{ value: root, depth: 0 }];
        const seen = new Set();
        let currentHealth = null, maxHealth = null, healthPercent = null;
        const evolutionLabels = new Set(), attackLabels = new Set();
        const evolutionPattern = /\b(penta(?:-?gun)?|tri(?:-?gun)?|sniper|armou?red|fast(?:-?gun)?|homing(?:\s+tri(?:-?gun)?)?|laser(?:\s+beam)?|drone|rocket|missile|shotgun|machine(?:\s+gun)?)\b/i;
        const healthKey = /^(?:hp|health|currenthp|currenthealth|healthpoints|life)$/i;
        const maxHealthKey = /^(?:maxhp|maxhealth|maximumhp|maximumhealth|healthmax)$/i;
        const percentKey = /^(?:hppercent|healthpercent)$/i;
        const ratioKey = /^(?:hpratio|healthratio)$/i;
        const evoKey = /(?:evo|evolution|upgrade|class|copter|tank)$/i;
        const attackKey = /^(?:attack|weapon|projectile|gun|shots|fired)$/i;

        while (nodes.length && seen.size < 80) {
            const { value: node, depth } = nodes.pop();
            if (!node || typeof node !== 'object' || seen.has(node)) continue;
            seen.add(node);
            if (typeof node.text === 'string') {
                const match = node.text.match(evolutionPattern);
                if (match) evolutionLabels.add(match[0].trim());
            }
            if (Array.isArray(node.children) && depth < 4) {
                for (const child of node.children) {
                    if (child && typeof child === 'object') nodes.push({ value: child, depth: depth + 1 });
                }
            }
            let keys;
            try { keys = Object.keys(node); } catch (err) { continue; }
            for (const key of keys) {
                if (key === 'children') continue;
                let value;
                try { value = node[key]; } catch (err) { continue; }
                if (value && typeof value === 'object' && depth < 4 && /(?:health|stats|player|entity|data|state|weapon|attack|evo)/i.test(key)) {
                    nodes.push({ value, depth: depth + 1 });
                }
                if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
                    if (healthKey.test(key) && value <= 1000000) currentHealth = value;
                    else if (maxHealthKey.test(key) && value > 0 && value <= 1000000) maxHealth = value;
                    else if (percentKey.test(key) && value <= 100) healthPercent = value;
                    else if (ratioKey.test(key) && value <= 1) healthPercent = value * 100;
                } else if (typeof value === 'string' && value.trim()) {
                    const label = value.trim().replace(/\s+/g, ' ').slice(0, 36);
                    if (evoKey.test(key)) evolutionLabels.add(label);
                    if (attackKey.test(key)) attackLabels.add(label);
                    const match = label.match(evolutionPattern);
                    if (match) evolutionLabels.add(match[0].trim());
                }
            }
        }

        let health = 'not exposed';
        if (currentHealth !== null && maxHealth !== null) {
            const pct = Math.max(0, Math.min(100, Math.round((currentHealth / maxHealth) * 100)));
            health = `${pct}% (${Math.round(currentHealth)}/${Math.round(maxHealth)})`;
        } else if (healthPercent !== null) {
            health = `${Math.round(Math.max(0, Math.min(100, healthPercent)))}%`;
        } else if (currentHealth !== null) {
            health = `${Math.round(currentHealth)} (max unknown)`;
        }
        return {
            health,
            healthPercent: currentHealth !== null && maxHealth !== null
                ? Math.max(0, Math.min(100, (currentHealth / maxHealth) * 100))
                : healthPercent !== null ? Math.max(0, Math.min(100, healthPercent)) : null,
            evolution: Array.from(evolutionLabels).slice(0, 2).join(', ') || 'not exposed',
            attack: Array.from(attackLabels).slice(0, 2).join(', ') || 'not exposed',
        };
    }

    function getEntityMeta(o, now) {
        const cached = targeting.meta.get(o);
        if (cached && now - cached.t < 500) return cached;
        const meta = {
            t: now, hasText: hasNameText(o), size: getEntityBodySize(o),
            children: Array.isArray(o.children) ? o.children.length : 0,
        };
        Object.assign(meta, getEntityCombatInfo(o));
        meta.nameText = getEntityText(o).join(' ').toLowerCase();
        meta.kingMarked = /\b(king|crown|leader|top player)\b|(?:#\s*1|rank\s*1|1st)/i.test(meta.nameText);
        targeting.meta.set(o, meta);
        return meta;
    }

    function classifyEntity(o, me, meMeta, now) {
        const meta = getEntityMeta(o, now);
        if (me && meMeta) {
            if (meta.hasText && (o.constructor === me.constructor || meMeta.size <= 0 || meta.size >= meMeta.size * 0.6)) {
                return { type: 'player', meta };
            }
            if (!meMeta.hasText && o.constructor === me.constructor && meta.children >= Math.max(1, meMeta.children - 1) && (meMeta.size <= 0 || meta.size >= meMeta.size * 0.65)) {
                return { type: 'player', meta };
            }
            if (meta.size > 0 && meMeta.size > 0 && meta.size < meMeta.size * 0.62) return { type: 'drone', meta };
            if (meta.children >= 2 || (meMeta.size > 0 && meta.size >= meMeta.size * 0.62)) return { type: 'tank', meta };
            return { type: 'drone', meta };
        }
        if (meta.hasText) return { type: 'player', meta };
        if (meta.size > 0 && meta.size < 35) return { type: 'drone', meta };
        return { type: meta.children >= 2 ? 'tank' : 'drone', meta };
    }

    function isTargetTypeAllowed(type) {
        if (type === 'player') return Boolean(CONFIG.attackPlayers);
        if (type === 'tank') return Boolean(CONFIG.attackTanks);
        if (type === 'drone') return Boolean(CONFIG.attackDrones);
        return false;
    }

    function isLive(o) {
        return Boolean(
            o && o.worldTransform && Number.isFinite(o.worldTransform.tx) && Number.isFinite(o.worldTransform.ty) &&
            o.visible !== false && o.worldVisible !== false && (o.worldAlpha !== undefined ? o.worldAlpha : o.alpha) > 0.05
        );
    }

    function getScreenMetrics() {
        const scr = state.renderer && state.renderer.screen;
        const sw = scr && scr.width ? scr.width : window.innerWidth;
        const sh = scr && scr.height ? scr.height : window.innerHeight;
        return { sw, sh, cx: sw / 2, cy: sh / 2 };
    }

    function getActiveRenderZoom() {
        return Number.isFinite(state.renderZoom) && state.renderZoom > 0 ? state.renderZoom : 1;
    }

    function detectPlayersLayer(stage, m) {
        const zoom = getActiveRenderZoom();
        const candidates = [];
        stage.children.forEach((layer, i) => {
            if (!layer || !Array.isArray(layer.children) || layer.children.length === 0) return;
            let minD = Infinity, liveCount = 0;
            for (const o of layer.children) {
                if (!isLive(o) || !Array.isArray(o.children) || o.children.length < 1) continue;
                liveCount++;
                const d = Math.hypot(o.worldTransform.tx - m.cx, o.worldTransform.ty - m.cy) / zoom;
                if (d < minD) minD = d;
            }
            if (minD < CONFIG.selfSearchRadius) candidates.push({ index: i, d: minD, liveCount });
        });
        if (candidates.length === 0) return null;
        candidates.sort((a, b) => (a.d < 25 && b.d < 25 && a.liveCount !== b.liveCount ? b.liveCount - a.liveCount : a.d - b.d));
        return candidates[0].index;
    }

    function getPlayersLayerIndex(stage, m) {
        if (Number.isInteger(CONFIG.enemyLayerIndex)) {
            return CONFIG.enemyLayerIndex >= 0 && CONFIG.enemyLayerIndex < stage.children.length ? CONFIG.enemyLayerIndex : null;
        }
        const now = Date.now();
        if (targeting.layerIdx !== null && now - targeting.layerAt < 500) return targeting.layerIdx;
        targeting.layerIdx = detectPlayersLayer(stage, m);
        targeting.layerAt = now;
        return targeting.layerIdx;
    }

    function resolveSelf(layer, m) {
        const zoom = getActiveRenderZoom();
        const cur = targeting.self;
        if (cur && isLive(cur) && layer.children.includes(cur)) {
            const curD = Math.hypot(cur.worldTransform.tx - m.cx, cur.worldTransform.ty - m.cy) / zoom;
            if (curD < CONFIG.selfSearchRadius * 1.5) return cur;
        }
        let best = null, bestD = CONFIG.selfSearchRadius;
        for (const o of layer.children) {
            if (!isLive(o) || !Array.isArray(o.children) || o.children.length < 1) continue;
            const d = Math.hypot(o.worldTransform.tx - m.cx, o.worldTransform.ty - m.cy) / zoom;
            if (d < bestD) { bestD = d; best = o; }
        }
        targeting.self = best;
        return best;
    }

    function getEnemies() {
        const stage = state.worldStage;
        if (!stage || !Array.isArray(stage.children)) return { list: [], opponents: [], m: null, layer: null, selfFound: false };
        const m = getScreenMetrics();
        const idx = getPlayersLayerIndex(stage, m);
        const layer = idx !== null ? stage.children[idx] : null;
        if (!layer || !Array.isArray(layer.children)) return { list: [], opponents: [], m, layer: idx, selfFound: false };

        const zoom = getActiveRenderZoom();
        const me = resolveSelf(layer, m);
        const now = performance.now();
        const meMeta = me ? getEntityMeta(me, now) : null;
        const counts = { player: 0, tank: 0, drone: 0 };
        const list = [], opponents = [];

        for (const o of layer.children) {
            if (!isLive(o) || !Array.isArray(o.children) || o.children.length < 1) continue;
            const x = o.worldTransform.tx, y = o.worldTransform.ty;
            const d = Math.hypot(x - m.cx, y - m.cy) / zoom;

            let vx = 0, vy = 0;
            const prev = targeting.hist.get(o);
            const dt = prev ? now - prev.t : 0;
            if (prev && dt >= 15 && dt < 250 && prev.zoom === zoom) {
                vx = (x - prev.x) / dt;
                vy = (y - prev.y) / dt;
                const speed = Math.hypot(vx, vy);
                if (speed > 3) { vx = (vx / speed) * 3; vy = (vy / speed) * 3; }
            }
            targeting.hist.set(o, { x, y, t: now, zoom });

            if (me) { if (o === me) continue; }
            else if (d < CONFIG.selfRadius) continue;
            if (d > CONFIG.maxTargetRange) continue;

            const { type, meta } = classifyEntity(o, me, meMeta, now);
            if (me && meMeta && meMeta.size > 0 && meta.size > 0) {
                if (meta.size < meMeta.size * 0.22 || meta.size > meMeta.size * 4.5) continue;
            }
            counts[type]++;
            if (type === 'player') {
                opponents.push({ d, health: meta.health, evolution: meta.evolution, attack: meta.attack, healthPercent: meta.healthPercent });
            }
            if (!isTargetTypeAllowed(type)) continue;
            list.push({ obj: o, x, y, d, vx, vy, type, kingMarked: Boolean(meta.kingMarked), rankValue: meta.size, healthPercent: meta.healthPercent });
        }
        opponents.sort((a, b) => a.d - b.d);
        const trimmedOpponents = opponents.slice(0, 3);
        state.opponents = trimmedOpponents;
        state.opponentsAt = Date.now();
        return { list, opponents: trimmedOpponents, counts, m, layer: idx, selfFound: Boolean(me) };
    }

    function pickTarget(list) {
        const now = Date.now();
        let candidates = list;
        const kingMode = CONFIG.kingHunt || CONFIG.targetPriority === 'king';
        if (kingMode) {
            candidates = list.filter((entry) => entry.type === 'player');
            if (candidates.length === 0) {
                state.lockedTarget = null;
                state.targetLockUntil = 0;
                return null;
            }
            const marked = candidates.filter((entry) => entry.kingMarked);
            if (marked.length > 0) candidates = marked;
        }
        if (CONFIG.targetLockMs > 0 && state.lockedTarget && now < state.targetLockUntil) {
            const locked = candidates.find((entry) => entry.obj === state.lockedTarget);
            if (locked) return locked;
        }
        let best = null;
        const byType = CONFIG.targetPriority === 'type';
        const byWeakest = CONFIG.targetPriority === 'weakest';
        for (const e of candidates) {
            if (!best) { best = e; continue; }
            if (kingMode) {
                if (e.rankValue > best.rankValue || (e.rankValue === best.rankValue && e.d < best.d)) best = e;
            } else if (byType) {
                const pA = TYPE_PRIORITY[e.type] ?? 9, pB = TYPE_PRIORITY[best.type] ?? 9;
                if (pA < pB || (pA === pB && e.d < best.d)) best = e;
            } else if (byWeakest) {
                const a = Number.isFinite(e.healthPercent) ? e.healthPercent : 101;
                const b = Number.isFinite(best.healthPercent) ? best.healthPercent : 101;
                if (a < b || (a === b && e.d < best.d)) best = e;
            } else if (e.d < best.d) best = e;
        }
        state.lockedTarget = best ? best.obj : null;
        state.targetLockUntil = best ? now + CONFIG.targetLockMs : 0;
        return best;
    }

    function aimAt(t, m) {
        const canvas = getGameCanvas();
        if (!canvas) return false;
        const lead = Math.max(0, CONFIG.leadMs);
        const sx = t.x + t.vx * lead, sy = t.y + t.vy * lead;
        const r = canvas.getBoundingClientRect();
        const rawX = r.left + (sx * r.width) / m.sw, rawY = r.top + (sy * r.height) / m.sh;
        const retained = Math.max(0, Math.min(0.85, CONFIG.aimSmoothing / 100));
        const alpha = 1 - retained;
        const previous = state.aimPoint;
        const cx = previous && previous.canvas === canvas ? previous.x + (rawX - previous.x) * alpha : rawX;
        const cy = previous && previous.canvas === canvas ? previous.y + (rawY - previous.y) * alpha : rawY;
        state.aimPoint = { x: cx, y: cy, canvas };
        input.aimTo(cx, cy, canvas);
        return true;
    }

    function setFollowKeys(want) {
        if (want && want.length > 0) recordLastMoveKeys(want);
        input.hold('follow', want);
    }

    function releaseFollowKeys() { input.release('follow'); }

    function applyNoTargetMove() {
        const mode = CONFIG.noTargetMove;
        if (mode === 'stop') { releaseRoamKeys(); return 'stopped'; }
        if (mode === 'lastKeys') {
            if (state.lastMoveKeys.length === 0) recordLastMoveKeys(pickRandomMoveKeys());
            input.hold('roam', state.lastMoveKeys.slice(0, 2));
            return `last (${state.lastMoveKeys.join('+')})`;
        }
        const now = Date.now();
        if (!input.holds('roam') || now - state.lastRoamAt >= CONFIG.moveIntervalMs) {
            state.lastRoamAt = now;
            const chosen = pickRandomMoveKeys();
            recordLastMoveKeys(chosen);
            input.hold('roam', chosen);
            const userRecentlyAimed = now - state.lastManualAimAt < Math.max(CONFIG.manualOverrideMs, 1800);
            const canvas = getGameCanvas();
            if (canvas && !userRecentlyAimed && !state.aimEngaged && now - state.lastSelectClickAt >= 600) {
                const rect = canvas.getBoundingClientRect();
                input.aimTo(rect.left + rect.width * (0.25 + Math.random() * 0.5), rect.top + rect.height * (0.25 + Math.random() * 0.5), canvas);
            }
        }
        return `roam (${Array.from(input.owners.get('roam') || []).join('+') || '-'})`;
    }

    function followTarget(t, m) {
        const zoom = getActiveRenderZoom();
        const predictionMs = CONFIG.predictiveFollow ? Math.min(400, Math.max(0, CONFIG.leadMs)) : 0;
        const targetX = t.x + (Number.isFinite(t.vx) ? t.vx : 0) * predictionMs;
        const targetY = t.y + (Number.isFinite(t.vy) ? t.vy : 0) * predictionMs;
        const dx = (targetX - m.cx) / zoom, dy = (targetY - m.cy) / zoom;
        const dist = Math.hypot(dx, dy);
        const axisDeadband = Math.max(12, CONFIG.followDist * 0.1);
        let sign = 0;
        if (dist > CONFIG.followDist) sign = 1;
        else if (CONFIG.followBackoff && dist < CONFIG.followDist * 0.5) sign = -1;
        if (sign === 0) { releaseFollowKeys(); return; }
        const want = [];
        const ax = dx * sign, ay = dy * sign;
        if (ax > axisDeadband) want.push('d'); else if (ax < -axisDeadband) want.push('a');
        if (ay > axisDeadband) want.push('s'); else if (ay < -axisDeadband) want.push('w');
        setFollowKeys(want.filter((k) => CONFIG.moveKeys.includes(k)));
    }

    function releaseDodgeKeys() { input.release('dodge'); }

    function applyDodge(t, m) {
        if (!CONFIG.autoDodge || !t || !m || t.d > CONFIG.dodgeRange) {
            releaseDodgeKeys();
            return;
        }
        releaseMoveKeys();
        const now = Date.now();
        const switchEveryMs = CONFIG.adaptiveDodge
            ? Math.round(260 + Math.min(1, t.d / Math.max(1, CONFIG.dodgeRange)) * 440)
            : 450;
        if (now - state.lastDodgeAt >= switchEveryMs) {
            state.lastDodgeAt = now;
            state.dodgeDirection *= -1;
        }
        const zoom = getActiveRenderZoom();
        const dx = (t.x - m.cx) / zoom, dy = (t.y - m.cy) / zoom;
        const sideX = -dy * state.dodgeDirection, sideY = dx * state.dodgeDirection;
        const key = Math.abs(sideX) >= Math.abs(sideY) ? (sideX >= 0 ? 'd' : 'a') : (sideY >= 0 ? 's' : 'w');
        if (CONFIG.autoFollow || CONFIG.kingHunt) {
            const opposite = { a: 'd', d: 'a', w: 's', s: 'w' }[key];
            const followKeys = Array.from(input.owners.get('follow') || []).filter((k) => k !== opposite);
            input.hold('follow', followKeys);
        }
        input.hold('dodge', CONFIG.moveKeys.includes(key) ? [key] : []);
    }

    function getDiagnosticsText() {
        const yn = (v) => (v ? 'yes' : 'NO');
        const canvas = getGameCanvas();
        const rect = canvas ? canvas.getBoundingClientRect() : null;
        const lines = [
            `Canvas: ${canvas ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'NO'}`,
            `PIXI global: ${yn(pageWindow.PIXI)} | hooks: ${state.patchedRenderers.length}`,
        ];
        const seenAgo = state.worldSeenAt ? Math.round((Date.now() - state.worldSeenAt) / 1000) : null;
        lines.push(`World stage: ${state.worldStage ? `yes (${state.worldStage.children.length} layers, seen ${seenAgo}s ago)` : 'NO'}`);
        if (state.worldStage) {
            const info = getEnemies();
            const mode = Number.isInteger(CONFIG.enemyLayerIndex) ? 'manual' : 'auto';
            lines.push(`Copter layer: ${info.layer === null ? 'NOT FOUND' : info.layer} (${mode})`);
            const c = info.counts || { player: 0, tank: 0, drone: 0 };
            lines.push(`Own copter: ${yn(info.selfFound)} | P:${c.player} T:${c.tank} D:${c.drone}`);
        }
        lines.push(`Keys held: ${Array.from(input.down).join(' ') || '-'} | last: ${state.lastMoveKeys.join('+') || '-'}`);
        lines.push(`Sent: ${input.stats.keyDown} down, ${input.stats.keyUp} up, ${input.stats.aim} aim`);
        const touchAgo = state.lastManualAimAt ? ((Date.now() - state.lastManualAimAt) / 1000).toFixed(1) : '-';
        lines.push(`Last real touch: ${touchAgo}s ago`);
        return lines.join('\n');
    }

    function setStatus(text) {
        if (state.statusEl && state.statusEl.textContent !== text) state.statusEl.textContent = text;
    }

    function refreshOpponentIntel() {
        try {
            let opponents = state.opponents;
            if (!state.opponentsAt || Date.now() - state.opponentsAt > 400) {
                opponents = getEnemies().opponents || [];
            }
            state.opponents = opponents;
            if (!state.opponentInfoEl) return;
            if (opponents.length === 0) {
                state.opponentInfoEl.textContent = 'Opponent intel\nNo opponents detected';
                return;
            }
            state.opponentInfoEl.textContent = `Opponent intel\n${opponents
                .map((opponent, index) => `#${index + 1} ${Math.round(opponent.d)}px | HP ${opponent.health} | Evo ${opponent.evolution} | Attack ${opponent.attack}`)
                .join('\n')}`;
        } catch (err) {
            if (state.opponentInfoEl) state.opponentInfoEl.textContent = 'Opponent intel unavailable';
        }
    }

    function needsTargetingLoop() {
        return Boolean(
            CONFIG.autoAim || CONFIG.autoFollow || CONFIG.kingHunt || CONFIG.autoDodge ||
            (CONFIG.autoShoot && CONFIG.attackWhen !== 'always')
        );
    }

    function stepTargeting() {
        if (!needsTargetingLoop()) return;
        state.aimEngaged = false;
        state.followEngaged = false;

        if (isTypingInInput() || isPagePaused() || isRespawnVisible()) {
            releaseFollowKeys(); releaseRoamKeys(); releaseDodgeKeys();
            state.lockedTarget = null; state.targetLockUntil = 0; state.aimPoint = null;
            if (CONFIG.autoFollow || CONFIG.kingHunt) releaseMoveKeys();
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: Date.now() };
            if (CONFIG.autoShoot) syncShoot();
            setStatus('Paused');
            return;
        }
        if (!state.worldStage) {
            releaseFollowKeys(); releaseRoamKeys(); releaseDodgeKeys();
            state.lockedTarget = null; state.targetLockUntil = 0; state.aimPoint = null;
            if (CONFIG.autoFollow || CONFIG.kingHunt) releaseMoveKeys();
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: Date.now() };
            if (CONFIG.autoShoot) syncShoot();
            setStatus('Waiting for game renderer...');
            return;
        }

        const { list, m, layer } = getEnemies();
        if (state.worldSeenAt && Date.now() - state.worldSeenAt > CONFIG.rendererStallMs) {
            input.releaseAll();
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: Date.now() };
            setStatus('Failsafe: renderer stalled; inputs released');
            return;
        }
        const target = list.length ? pickTarget(list) : null;
        if (!target) {
            releaseFollowKeys(); releaseDodgeKeys();
            state.lockedTarget = null; state.targetLockUntil = 0; state.aimPoint = null;
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: Date.now() };
            if (CONFIG.autoShoot) syncShoot();
            if (CONFIG.autoFollow || CONFIG.kingHunt) {
                releaseMoveKeys();
                const roamLabel = applyNoTargetMove();
                setStatus(layer === null ? `No layer | ${roamLabel}` : `No target (${roamLabel})`);
            } else {
                releaseRoamKeys();
                setStatus(layer === null ? 'Copter layer not found (try Layer button)' : `No target (layer ${layer})`);
            }
            return;
        }

        releaseRoamKeys();
        let aimed = false;
        if (CONFIG.autoAim && Date.now() - state.lastManualAimAt > CONFIG.manualOverrideMs) {
            aimed = aimAt(target, m);
            state.aimEngaged = aimed;
        } else {
            state.aimPoint = null;
        }

        state.targetState = { hasTarget: true, minDist: target.d, targetType: target.type, aimed, updatedAt: Date.now() };
        if (CONFIG.autoShoot) syncShoot();

        const targetLabel = (CONFIG.kingHunt || CONFIG.targetPriority === 'king') && target.type === 'player'
            ? (target.kingMarked ? 'KING (marked)' : 'TOP PLAYER*')
            : target.type.toUpperCase();
        setStatus(`${targetLabel} ${Math.round(target.d)}px | ${list.length} found | L${layer}`);

        if (CONFIG.autoFollow || CONFIG.kingHunt) {
            state.followEngaged = true;
            if (input.holds('move')) releaseMoveKeys();
            followTarget(target, m);
        } else {
            releaseFollowKeys();
        }
        applyDodge(target, m);
    }

    function safeTargetingTick() {
        try {
            stepTargeting();
        } catch (err) {
            state.aimEngaged = false;
            state.followEngaged = false;
            for (const owner of ['follow', 'roam', 'dodge', ...(CONFIG.autoFollow || CONFIG.kingHunt ? ['move'] : [])]) {
                try { input.release(owner); } catch (releaseErr) {}
            }
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: Date.now() };
            if (CONFIG.autoShoot && CONFIG.attackWhen !== 'always') {
                try { syncShoot(); } catch (shootErr) { releaseShootKey(); }
            }
            setStatus(`Targeting error: ${err && err.message ? err.message : String(err || 'unknown error')}`);
            const now = Date.now();
            if (now - state.lastTargetErrorAt >= 5000) {
                state.lastTargetErrorAt = now;
                console.warn('[Copter suite] targeting tick failed; inputs were released', err);
            }
        }
    }

    function updateTargetingLoop() {
        clearIntervalNamed('target');
        if (!needsTargetingLoop()) {
            releaseFollowKeys(); releaseRoamKeys(); releaseDodgeKeys();
            state.aimEngaged = false; state.followEngaged = false;
            state.targetState = { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: 0 };
            setStatus('Off');
            return;
        }
        ensurePixiZoomHook();
        safeTargetingTick();
        setIntervalNamed('target', safeTargetingTick, CONFIG.targetIntervalMs);
    }

    function getAvailableUpgradePoints() {
        const block = document.getElementById('upgrade-block');
        if (!block || !isVisibleElement(block)) return 0;
        const pointsEl = document.getElementById('upgrade-points');
        if (!pointsEl) return 0;
        const parsed = parseInt((pointsEl.textContent || '').trim(), 10);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function getSkillLevel(skillIndex) {
        const barEl = document.getElementById(`skill-bar-${skillIndex}`);
        return barEl ? barEl.querySelectorAll('.full').length : 0;
    }

    function getSkillMax(skillIndex) {
        const barEl = document.getElementById(`skill-bar-${skillIndex}`);
        const segments = barEl ? barEl.children.length : 0;
        return segments >= 3 ? segments : CONFIG.maxSkillLevel;
    }

    function triggerSkillUpgrade(skillIndex) {
        if (pageWindow.helic && typeof pageWindow.helic.upgrade === 'function') {
            try { pageWindow.helic.upgrade(skillIndex); return true; } catch (err) {}
        }
        const barEl = document.getElementById(`skill-bar-${skillIndex}`);
        const lineEl = barEl ? barEl.closest('.line') : null;
        if (lineEl && triggerDomClick(lineEl)) return true;
        const key = String(skillIndex + 1);
        dispatchKey(key, true);
        scheduleTimeout(() => dispatchKey(key, false), 20);
        return true;
    }

    function stepUpgrade() {
        if (!CONFIG.autoUpgrade || isTypingInInput() || isPagePaused() || isRendererStalled() || isRespawnVisible()) return;
        if (Date.now() - state.lastUpgradeAt < 80) return;
        const availablePoints = getAvailableUpgradePoints();
        if (availablePoints <= 0) return;

        const candidates = [];
        const seen = new Set();
        for (const key of CONFIG.upgradeKeys) {
            const skillIndex = parseInt(key, 10) - 1;
            if (!Number.isInteger(skillIndex) || skillIndex < 0 || skillIndex > 7 || seen.has(skillIndex)) continue;
            seen.add(skillIndex);
            candidates.push({ skillIndex, level: getSkillLevel(skillIndex), max: getSkillMax(skillIndex) });
        }
        if (candidates.length === 0) return;

        const now = Date.now();
        if (state.lastUpgradePoints === availablePoints && now - state.lastUpgradeAt < 350) return;

        let best = null;
        for (const entry of candidates) {
            if (entry.level >= entry.max) continue;
            if (!best || entry.level < best.level) best = entry;
        }
        if (!best) return;
        triggerSkillUpgrade(best.skillIndex);
        state.lastUpgradeAt = now;
        state.lastUpgradePoints = availablePoints;
    }

    function setAutoUpgrade(enabled) {
        clearIntervalNamed('upgrade');
        if (!enabled || !CONFIG.autoUpgrade) return;
        stepUpgrade();
        setIntervalNamed('upgrade', stepUpgrade, CONFIG.upgradeIntervalMs);
    }

    function findVisibleRespawnTarget() {
        const respawnBox = document.getElementById('respawn');
        if (respawnBox && isVisibleElement(respawnBox)) {
            const btn = document.getElementById('respawn-button');
            if (btn && isVisibleElement(btn)) return btn;
            const fallbackBtn = respawnBox.querySelector('button, [role="button"], .button');
            if (fallbackBtn && isVisibleElement(fallbackBtn)) return fallbackBtn;
        }
        const gm2Box = document.getElementById('respawn-gm2');
        if (gm2Box && isVisibleElement(gm2Box)) {
            for (const btn of gm2Box.querySelectorAll('button, [role="button"], .button')) {
                if (!isVisibleElement(btn)) continue;
                const label = normalizeText(btn.textContent);
                if (label.includes('respawn') || label.includes('play') || label.includes('again')) return btn;
            }
        }
        return null;
    }

    function setAutoRespawn(enabled) {
        clearIntervalNamed('respawn');
        if (!enabled || !CONFIG.autoRespawn) return;
        const stepRespawn = () => {
            if (!CONFIG.autoRespawn || isTypingInInput() || isPagePaused()) return;
            if (Date.now() - state.lastRespawnClickAt < 250) return;
            const target = findVisibleRespawnTarget();
            if (target) {
                state.lastRespawnClickAt = Date.now();
                triggerDomClick(target);
            }
        };
        stepRespawn();
        setIntervalNamed('respawn', stepRespawn, CONFIG.respawnIntervalMs);
    }

    function getCardLabel(item) {
        const labelEl = item.querySelector('.label');
        if (labelEl) return normalizeText(labelEl.textContent);
        const iconEl = item.querySelector('.icon[title]');
        if (iconEl) return normalizeText(iconEl.getAttribute('title'));
        return normalizeText(item.textContent);
    }

    function getFallbackSlotIndex() {
        const titleEl = document.getElementById('select-ability-title');
        const title = normalizeText(titleEl ? titleEl.textContent : '');
        if (title.includes('evolution #1') || title.includes('evolution 1')) return CONFIG.evo1Slot;
        if (title.includes('evolution #2') || title.includes('evolution 2')) return CONFIG.evo2Slot;
        return CONFIG.abilitySlot;
    }

    function findPreferredCardItem() {
        const container = document.getElementById('select-ability');
        if (!container || !isVisibleElement(container)) return null;
        const items = Array.from(container.querySelectorAll('#select-ability-list .item')).filter(isVisibleElement);
        if (items.length === 0) return null;
        const entries = items.map((item) => ({ item, label: getCardLabel(item) }));

        for (const rawNeedle of CONFIG.preferredCards) {
            const needle = normalizeText(rawNeedle);
            if (!needle) continue;
            const exact = entries.find((entry) => entry.label === needle);
            if (exact) return exact.item;
        }
        for (const rawNeedle of CONFIG.preferredCards) {
            const needle = normalizeText(rawNeedle);
            if (!needle) continue;
            const partial = entries.find((entry) => entry.label.includes(needle));
            if (partial) return partial.item;
        }
        const slotIndex = getFallbackSlotIndex();
        if (Number.isInteger(slotIndex) && slotIndex >= 1) {
            return items[Math.min(slotIndex, items.length) - 1];
        }
        return items[0];
    }

    function trySelectCard() {
        if (!CONFIG.autoSelect || isTypingInInput() || isPagePaused() || isRespawnVisible()) return false;
        if (Date.now() - state.lastSelectClickAt < 250) return false;
        const cardItem = findPreferredCardItem();
        if (!cardItem) return false;
        state.lastSelectClickAt = Date.now();
        return triggerDomClick(cardItem);
    }

    function setAutoSelect(enabled) {
        clearIntervalNamed('select');
        if (!enabled || !CONFIG.autoSelect) return;
        trySelectCard();
        setIntervalNamed('select', trySelectCard, CONFIG.selectIntervalMs);
    }

    function setCoreAutomation(enabled) {
        CONFIG.coreAutomation = Boolean(enabled);
        for (const key of CORE_AUTOMATION_KEYS) {
            CONFIG[key] = CONFIG.coreAutomation;
        }
        setAutoUpgrade(CONFIG.coreAutomation);
        setAutoRespawn(CONFIG.coreAutomation);
        setAutoSelect(CONFIG.coreAutomation);
        setAutoMove(CONFIG.coreAutomation);
        setAutoShoot(CONFIG.coreAutomation);
    }

    function attachDragAndTap(targetEl, moveContainerEl, onTap) {
        let activeTouchId = null, mouseDragging = false, moved = false, lastTouchAt = 0;
        let startX = 0, startY = 0, startLeft = 0, startTop = 0;

        function clampPosition(left, top) {
            const maxLeft = Math.max(4, window.innerWidth - moveContainerEl.offsetWidth - 4);
            const maxTop = Math.max(4, window.innerHeight - moveContainerEl.offsetHeight - 4);
            return { left: Math.max(4, Math.min(maxLeft, left)), top: Math.max(4, Math.min(maxTop, top)) };
        }

        function beginDrag(clientX, clientY) {
            const rect = moveContainerEl.getBoundingClientRect();
            startX = clientX; startY = clientY; startLeft = rect.left; startTop = rect.top; moved = false;
            moveContainerEl.style.left = `${startLeft}px`;
            moveContainerEl.style.top = `${startTop}px`;
            moveContainerEl.style.right = 'auto';
            moveContainerEl.style.bottom = 'auto';
        }

        function updateDrag(clientX, clientY) {
            const dx = clientX - startX, dy = clientY - startY;
            if (Math.hypot(dx, dy) > 8) moved = true;
            if (moved) {
                const pos = clampPosition(startLeft + dx, startTop + dy);
                moveContainerEl.style.left = `${pos.left}px`;
                moveContainerEl.style.top = `${pos.top}px`;
                state.panelPos = pos;
                CONFIG.panelPos = pos;
                saveSettings();
            }
        }

        function finishMouseDrag(triggerTap) {
            if (!mouseDragging) return;
            const wasTap = triggerTap && !moved;
            mouseDragging = false;
            if (wasTap && typeof onTap === 'function') onTap();
        }

        targetEl.addEventListener('touchstart', (e) => {
            if (activeTouchId !== null || e.changedTouches.length === 0) return;
            const t = e.changedTouches[0];
            activeTouchId = t.identifier; lastTouchAt = Date.now(); mouseDragging = false;
            beginDrag(t.clientX, t.clientY);
            e.stopPropagation();
        }, { passive: true });

        addManagedListener(state.uiCleanups, window, 'touchmove', (e) => {
            if (activeTouchId === null) return;
            for (const t of e.changedTouches) {
                if (t.identifier === activeTouchId) {
                    lastTouchAt = Date.now();
                    updateDrag(t.clientX, t.clientY);
                    if (moved && e.cancelable) e.preventDefault();
                    break;
                }
            }
        }, { passive: false, capture: true });

        const finishTouch = (e, allowTap) => {
            if (activeTouchId === null) return;
            for (const t of e.changedTouches) {
                if (t.identifier === activeTouchId) {
                    const wasTap = allowTap && !moved;
                    activeTouchId = null; lastTouchAt = Date.now();
                    if (allowTap && e.cancelable) e.preventDefault();
                    if (wasTap && typeof onTap === 'function') onTap();
                    break;
                }
            }
        };

        addManagedListener(state.uiCleanups, window, 'touchend', (e) => finishTouch(e, true), { passive: false, capture: true });
        addManagedListener(state.uiCleanups, window, 'touchcancel', (e) => finishTouch(e, false), { passive: true, capture: true });

        targetEl.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || Date.now() - lastTouchAt < 500) return;
            mouseDragging = true;
            beginDrag(e.clientX, e.clientY);
            e.preventDefault();
            e.stopPropagation();
        });

        addManagedListener(state.uiCleanups, window, 'mousemove', (e) => {
            if (!mouseDragging) return;
            if (typeof e.buttons === 'number' && (e.buttons & 1) === 0) { finishMouseDrag(false); return; }
            updateDrag(e.clientX, e.clientY);
        }, { capture: true });

        addManagedListener(state.uiCleanups, window, 'mouseup', () => finishMouseDrag(true), { capture: true });
        addManagedListener(state.uiCleanups, window, 'blur', () => { activeTouchId = null; mouseDragging = false; });
        addManagedListener(state.uiCleanups, document, 'visibilitychange', () => {
            if (document.hidden) { activeTouchId = null; mouseDragging = false; }
        });
    }

    function cleanupMobileUI() {
        clearIntervalNamed('diag');
        clearIntervalNamed('panelIdle');
        runCleanupList(state.uiCleanups);
        state.statusEl = null;
        state.opponentInfoEl = null;
    }

    function createMobileUI() {
        if (!document.body || document.getElementById('copter-mobile-root')) return;
        cleanupMobileUI();

        const root = document.createElement('div');
        root.id = 'copter-mobile-root';
        const initLeft = state.panelPos ? `${state.panelPos.left}px` : '10px';
        const initTop = state.panelPos ? `${state.panelPos.top}px` : '10px';
        root.style.cssText = [
            'position: fixed', `top: ${initTop}`, `left: ${initLeft}`, 'z-index: 999999',
            'font-family: Arial, sans-serif', 'user-select: none', '-webkit-user-select: none', 'touch-action: auto',
        ].join(';');
        stopGameTouchLeak(root);

        const fab = document.createElement('button');
        fab.id = 'copter-mobile-fab';
        fab.type = 'button';
        fab.textContent = 'Bot Controls';
        fab.style.cssText = [
            'display: none', 'align-items: center', 'justify-content: center', 'min-height: 36px',
            'padding: 6px 12px', 'border-radius: 18px', 'background: rgba(15, 18, 25, 0.9)',
            'color: #e6edf3', 'border: 1px solid rgba(255, 255, 255, 0.25)', 'font-size: 13px',
            'font-weight: bold', 'box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45)', 'touch-action: none', 'cursor: pointer',
        ].join(';');

        const panel = document.createElement('div');
        panel.id = 'copter-mobile-panel';
        panel.style.cssText = [
            'display: flex', 'flex-direction: column', 'background: rgba(15, 18, 25, 0.9)',
            'color: #e6edf3', 'border: 1px solid rgba(255, 255, 255, 0.18)', 'border-radius: 10px',
            'padding: 8px 10px', 'font-size: 13px', 'line-height: 1.3', 'width: min(230px, 78vw)',
            'max-height: 75vh', 'overflow-y: auto', 'box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5)',
            'opacity: 1', 'transition: opacity 250ms ease', 'touch-action: pan-y',
        ].join(';');

        const header = document.createElement('div');
        header.style.cssText =
            'display: flex; align-items: center; justify-content: space-between; font-weight: bold; margin-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.14); padding-bottom: 6px; touch-action: none;';

        const title = document.createElement('span');
        title.textContent = "Sami's Copter.io v01.30.04";
        title.style.cssText = 'flex: 1; padding-right: 8px;';

        const hideBtn = document.createElement('button');
        hideBtn.type = 'button';
        hideBtn.textContent = 'Hide';
        hideBtn.style.cssText = [
            'background: rgba(255, 255, 255, 0.12)', 'color: #e6edf3',
            'border: 1px solid rgba(255, 255, 255, 0.2)', 'border-radius: 6px',
            'padding: 4px 10px', 'font-size: 12px', 'min-height: 28px', 'cursor: pointer',
        ].join(';');

        header.appendChild(title);
        header.appendChild(hideBtn);
        panel.appendChild(header);

        const body = document.createElement('div');
        body.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

        const btnCss = [
            'background: rgba(255, 255, 255, 0.12)', 'color: #e6edf3',
            'border: 1px solid rgba(255, 255, 255, 0.2)', 'border-radius: 6px',
            'padding: 4px 8px', 'font-size: 12px', 'min-height: 30px', 'cursor: pointer',
        ].join(';');

        const controlCheckboxes = new Map();
        const automatedRows = [];

        const syncAutomatedVisibility = () => {
            // Hide individual automated sub-controls when automation is active; keep main toggles visible.
            const hideAutomated = Boolean(CONFIG.coreAutomation);
            for (const row of automatedRows) {
                row.style.display = hideAutomated ? 'none' : 'flex';
            }
        };

        const syncControlCheckboxes = () => {
            for (const [key, checkbox] of controlCheckboxes) {
                checkbox.checked = Boolean(CONFIG[key]);
            }
            syncAutomatedVisibility();
        };

        const cycleButtonRefreshers = [];
        const refreshCycleButtons = () => cycleButtonRefreshers.forEach((refresh) => refresh());
        const sliderRefreshers = [];
        const refreshSliders = () => sliderRefreshers.forEach((refresh) => refresh());

        function addCycleButton(parent, getLabel, onTapCycle, isAutomated = false) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.style.cssText = btnCss;
            const refresh = () => { btn.textContent = getLabel(); };
            cycleButtonRefreshers.push(refresh);
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                onTapCycle();
                saveSettings();
                refresh();
                btn.blur();
            });
            refresh();
            parent.appendChild(btn);
            if (isAutomated) automatedRows.push(btn);
            return btn;
        }

        // Main toggles stay visible; individual automated sub-toggles hide when automation is active.
        const controls = [
            { key: 'coreAutomation', label: 'Core Automation', mainToggle: true, onChange: (v) => setCoreAutomation(v) },
            { key: 'zoomOut', label: 'Zoom Out', mainToggle: true, onChange: (v) => { if (v) ensurePixiZoomHook(); } },
            { key: 'kingHunt', label: 'Hunt King / top player', automated: true, onChange: () => updateTargetingLoop() },
            { key: 'autoMove', label: 'Auto Move', automated: true, onChange: (v) => setAutoMove(v) },
            { key: 'autoAim', label: 'Precision Auto Aim', automated: true, onChange: () => updateTargetingLoop() },
            { key: 'autoFollow', label: 'Target Follow', automated: true, onChange: () => updateTargetingLoop() },
            { key: 'autoDodge', label: 'Orbit Dodge', automated: true, onChange: () => updateTargetingLoop() },
            { key: 'autoRespawn', label: 'Auto Respawn', automated: true, onChange: (v) => setAutoRespawn(v) },
        ];

        for (const ctrl of controls) {
            const row = document.createElement('label');
            row.style.cssText = [
                'display: flex', 'align-items: center', 'justify-content: space-between',
                'gap: 10px', 'min-height: 32px', 'padding: 2px 0', 'cursor: pointer',
            ].join(';');

            const span = document.createElement('span');
            span.textContent = ctrl.label;

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = Boolean(CONFIG[ctrl.key]);
            checkbox.style.cssText = 'width: 19px; height: 19px; cursor: pointer; margin: 0;';
            checkbox.addEventListener('change', () => {
                CONFIG[ctrl.key] = checkbox.checked;
                if (ctrl.key !== 'coreAutomation' && CORE_AUTOMATION_KEYS.includes(ctrl.key) && CONFIG.coreAutomation) {
                    CONFIG.coreAutomation = false;
                    CONFIG.powerPreset = 'custom';
                    state.powerPreset = 'custom';
                }
                ctrl.onChange(checkbox.checked);
                syncControlCheckboxes();
                saveSettings();
                checkbox.blur();
            });

            row.appendChild(span);
            row.appendChild(checkbox);
            body.appendChild(row);
            controlCheckboxes.set(ctrl.key, checkbox);
            if (ctrl.automated || AUTOMATED_FEATURE_KEYS.has(ctrl.key)) {
                automatedRows.push(row);
            }

            if (ctrl.key === 'zoomOut') {
                const zoomRow = document.createElement('div');
                zoomRow.style.cssText =
                    'display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; padding: 0 2px 4px;';

                const zoomSlider = document.createElement('input');
                zoomSlider.type = 'range';
                zoomSlider.min = String(CONFIG.minZoomOutScale);
                zoomSlider.max = String(CONFIG.maxZoomOutScale);
                zoomSlider.step = '0.01';
                zoomSlider.value = String(getZoomScale());
                zoomSlider.style.cssText = 'flex: 1; height: 24px; cursor: pointer;';

                const zoomValue = document.createElement('span');
                zoomValue.textContent = `${getZoomScale().toFixed(2)}x`;
                zoomValue.style.cssText = 'font-size: 12px; opacity: 0.85; min-width: 38px; text-align: right;';

                zoomSlider.addEventListener('input', () => {
                    CONFIG.zoomOutScale = parseFloat(zoomSlider.value);
                    zoomValue.textContent = `${getZoomScale().toFixed(2)}x`;
                    saveSettings();
                });
                zoomSlider.addEventListener('change', () => zoomSlider.blur());
                sliderRefreshers.push(() => {
                    zoomSlider.value = String(getZoomScale());
                    zoomValue.textContent = `${getZoomScale().toFixed(2)}x`;
                });

                zoomRow.appendChild(zoomSlider);
                zoomRow.appendChild(zoomValue);
                body.appendChild(zoomRow);
            }
        }

        const powerPresets = [
            { id: 'balanced', label: 'Balanced', apply() {
                setCoreAutomation(true);
                CONFIG.kingHunt = false;
                CONFIG.targetPriority = 'type';
                CONFIG.attackWhen = 'aimed';
                CONFIG.zoomOut = true;
            } },
            { id: 'power', label: 'Power hunt', apply() {
                setCoreAutomation(true);
                CONFIG.kingHunt = true;
                CONFIG.targetPriority = 'king';
                CONFIG.attackWhen = 'aimed';
                CONFIG.zoomOut = true;
                CONFIG.zoomOutScale = 0.62;
            } },
            { id: 'overdrive', label: 'Overdrive', apply() {
                setCoreAutomation(true);
                CONFIG.kingHunt = true;
                CONFIG.targetPriority = 'king';
                CONFIG.attackWhen = 'aimed';
                CONFIG.zoomOut = true;
                CONFIG.zoomOutScale = 0.55;
                CONFIG.predictiveFollow = true;
                CONFIG.adaptiveDodge = true;
                CONFIG.targetLockMs = 500;
                CONFIG.leadMs = 240;
            } },
            { id: 'manual', label: 'Manual / safe', apply() {
                setCoreAutomation(false);
                CONFIG.kingHunt = false;
                CONFIG.zoomOut = false;
            } },
        ];

        addCycleButton(
            body,
            () => `Preset: ${state.powerPreset === 'custom' ? 'Custom' : (powerPresets.find((p) => p.id === state.powerPreset) || powerPresets[0]).label}`,
            () => {
                const idx = powerPresets.findIndex((p) => p.id === state.powerPreset);
                const next = powerPresets[(idx + 1) % powerPresets.length];
                state.powerPreset = next.id;
                next.apply();
                syncControlCheckboxes();
                refreshCycleButtons();
                refreshSliders();
                CONFIG.powerPreset = state.powerPreset;
                saveSettings();
                setAutoMove(CONFIG.autoMove);
                updateTargetingLoop();
                if (CONFIG.zoomOut) ensurePixiZoomHook();
            }
        );

        const idlePanelModes = [
            { id: 'off', label: 'Off' },
            { id: 'fade', label: 'Fade' },
            { id: 'minimize', label: 'Minimize' },
        ];
        addCycleButton(
            body,
            () => `Panel when idle: ${(idlePanelModes.find((mode) => mode.id === CONFIG.idlePanelMode) || idlePanelModes[1]).label}`,
            () => {
                const idx = idlePanelModes.findIndex((mode) => mode.id === CONFIG.idlePanelMode);
                CONFIG.idlePanelMode = idlePanelModes[(idx + 1) % idlePanelModes.length].id;
                state.panelOpen = true;
                CONFIG.panelOpen = true;
                syncVisibility();
                syncPanelIdleBehavior();
            }
        );

        const whoBox = document.createElement('div');
        whoBox.style.cssText =
            'display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 0 2px; font-size: 12px;';
        for (const item of [{ key: 'attackPlayers', label: 'Player' }, { key: 'attackTanks', label: 'Tank' }, { key: 'attackDrones', label: 'Drone' }]) {
            const chip = document.createElement('label');
            chip.style.cssText = 'display: inline-flex; align-items: center; gap: 4px; cursor: pointer; min-height: 26px;';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = Boolean(CONFIG[item.key]);
            cb.style.cssText = 'width: 16px; height: 16px; margin: 0; cursor: pointer;';
            cb.addEventListener('change', () => { CONFIG[item.key] = cb.checked; saveSettings(); cb.blur(); });
            controlCheckboxes.set(item.key, cb);
            const lbl = document.createElement('span');
            lbl.textContent = item.label;
            chip.appendChild(cb);
            chip.appendChild(lbl);
            whoBox.appendChild(chip);
        }
        body.appendChild(whoBox);

        addCycleButton(body, () => {
            if (CONFIG.kingHunt) return 'Priority: King hunt active';
            if (CONFIG.targetPriority === 'king') return 'Priority: King/top player (tag or largest)';
            return CONFIG.targetPriority === 'type' ? 'Priority: Player > Tank > Drone'
                : CONFIG.targetPriority === 'weakest' ? 'Priority: Weakest exposed HP' : 'Priority: Nearest';
        }, () => {
            const priorities = ['type', 'nearest', 'weakest', 'king'];
            CONFIG.targetPriority = priorities[(priorities.indexOf(CONFIG.targetPriority) + 1) % priorities.length];
            state.lockedTarget = null; state.targetLockUntil = 0;
        }, true);

        const attackWhenModes = [
            { id: 'always', label: 'Attack when: Always' },
            { id: 'inRange', label: 'Attack when: In range' },
            { id: 'hasTarget', label: 'Attack when: Has target' },
            { id: 'aimed', label: 'Attack when: Aim command sent' },
        ];
        addCycleButton(body, () => (attackWhenModes.find((m) => m.id === CONFIG.attackWhen) || attackWhenModes[0]).label, () => {
            const idx = attackWhenModes.findIndex((m) => m.id === CONFIG.attackWhen);
            CONFIG.attackWhen = attackWhenModes[(idx + 1) % attackWhenModes.length].id;
            updateTargetingLoop();
            if (CONFIG.autoShoot) syncShoot();
        }, true);

        const noTargetModes = [
            { id: 'random', label: 'No target: Random move' },
            { id: 'lastKeys', label: 'No target: Last keys (1-2)' },
            { id: 'stop', label: 'No target: Stop' },
        ];
        addCycleButton(body, () => (noTargetModes.find((m) => m.id === CONFIG.noTargetMove) || noTargetModes[0]).label, () => {
            const idx = noTargetModes.findIndex((m) => m.id === CONFIG.noTargetMove);
            CONFIG.noTargetMove = noTargetModes[(idx + 1) % noTargetModes.length].id;
            if (CONFIG.noTargetMove === 'stop') releaseRoamKeys();
        }, true);

        const status = document.createElement('div');
        status.style.cssText = 'font-size: 11px; opacity: 0.8; margin-top: 4px; word-break: break-word;';
        status.textContent = 'Off';
        state.statusEl = status;

        const opponentInfo = document.createElement('pre');
        opponentInfo.style.cssText = 'font: 10px/1.35 Arial, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere; opacity: 0.9; margin: 3px 0 0;';
        opponentInfo.textContent = 'Opponents: waiting for game data';
        state.opponentInfoEl = opponentInfo;

        const layerBtn = document.createElement('button');
        layerBtn.type = 'button';
        layerBtn.style.cssText = btnCss;
        const refreshLayerBtn = () => {
            layerBtn.textContent = Number.isInteger(CONFIG.enemyLayerIndex)
                ? `Copter layer: ${CONFIG.enemyLayerIndex} (tap to cycle)` : 'Copter layer: auto (tap to cycle)';
        };
        layerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const count = state.worldStage && state.worldStage.children ? state.worldStage.children.length : 0;
            if (!count) return;
            if (!Number.isInteger(CONFIG.enemyLayerIndex)) CONFIG.enemyLayerIndex = 0;
            else if (CONFIG.enemyLayerIndex + 1 >= count) CONFIG.enemyLayerIndex = null;
            else CONFIG.enemyLayerIndex += 1;
            targeting.layerIdx = null; targeting.self = null;
            saveSettings(); refreshLayerBtn(); layerBtn.blur();
        });
        refreshLayerBtn();

        body.appendChild(status);
        body.appendChild(opponentInfo);

        const advToggle = document.createElement('button');
        advToggle.type = 'button';
        advToggle.style.cssText = btnCss + ';margin-top: 6px;';
        const adv = document.createElement('div');
        adv.style.cssText = 'display: none; flex-direction: column; gap: 4px; margin-top: 6px;';

        function addToggleRow(labelText, key, isAutomated = false) {
            const row = document.createElement('label');
            row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 28px; font-size: 12px; cursor: pointer;';
            const span = document.createElement('span');
            span.textContent = labelText;
            const check = document.createElement('input');
            check.type = 'checkbox';
            check.checked = Boolean(CONFIG[key]);
            check.style.cssText = 'width: 17px; height: 17px; cursor: pointer; margin: 0;';
            check.addEventListener('change', () => { CONFIG[key] = check.checked; saveSettings(); check.blur(); });
            controlCheckboxes.set(key, check);
            row.appendChild(span);
            row.appendChild(check);
            adv.appendChild(row);
            if (isAutomated) automatedRows.push(row);
        }

        addToggleRow('Follow backoff', 'followBackoff', true);
        addToggleRow('Experimental predictive follow', 'predictiveFollow', true);
        addToggleRow('Experimental adaptive orbit dodge', 'adaptiveDodge', true);

        function addSlider(label, key, min, max, step, unit) {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'display: flex; flex-direction: column; gap: 2px;';
            const top = document.createElement('div');
            top.style.cssText = 'display: flex; justify-content: space-between; font-size: 12px;';
            const name = document.createElement('span');
            name.textContent = label;
            const val = document.createElement('span');
            val.style.opacity = '0.85';
            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = String(min); slider.max = String(max); slider.step = String(step);
            slider.value = String(CONFIG[key]);
            slider.style.cssText = 'width: 100%; height: 22px; cursor: pointer;';
            const show = () => { val.textContent = `${CONFIG[key]}${unit}`; };
            sliderRefreshers.push(() => { slider.value = String(CONFIG[key]); show(); });
            slider.addEventListener('input', () => { CONFIG[key] = parseFloat(slider.value); show(); saveSettings(); });
            slider.addEventListener('change', () => slider.blur());
            show();
            top.appendChild(name); top.appendChild(val);
            wrap.appendChild(top); wrap.appendChild(slider);
            adv.appendChild(wrap);
        }

        addSlider('Panel idle delay', 'idlePanelDelaySec', 5, 60, 1, ' s');
        addSlider('Aim pause after touch', 'manualOverrideMs', 0, 3000, 100, ' ms');
        addSlider('Aim lead', 'leadMs', 0, 300, 10, ' ms');
        addSlider('Experimental target lock', 'targetLockMs', 0, 1500, 50, ' ms');
        addSlider('Experimental aim smoothing', 'aimSmoothing', 0, 85, 5, '% retained');
        addSlider('Attack range', 'attackRange', 200, 2500, 50, ' px');
        addSlider('Follow distance', 'followDist', 100, 600, 20, ' px');
        addSlider('Dodge range', 'dodgeRange', 100, 900, 25, ' px');
        addSlider('Max target range', 'maxTargetRange', 400, 2500, 100, ' px');

        adv.appendChild(layerBtn);

        const diag = document.createElement('pre');
        diag.style.cssText = 'margin: 4px 0 0; font: 11px/1.35 monospace; white-space: pre-wrap; word-break: break-word; opacity: 0.9;';
        adv.appendChild(diag);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.style.cssText = btnCss;
        resetBtn.textContent = 'Clear saved settings';
        resetBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            clearSavedSettings();
            resetBtn.textContent = 'Cleared - reload page to apply';
        });
        adv.appendChild(resetBtn);

        const resetPosBtn = document.createElement('button');
        resetPosBtn.type = 'button';
        resetPosBtn.style.cssText = btnCss;
        resetPosBtn.textContent = 'Reset panel position';
        resetPosBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.panelPos = { left: 10, top: 10 };
            CONFIG.panelPos = state.panelPos;
            saveSettings();
            root.style.left = '10px'; root.style.top = '10px'; root.style.right = 'auto'; root.style.bottom = 'auto';
            resetPosBtn.blur();
        });
        adv.appendChild(resetPosBtn);

        function refreshDiag() {
            try { diag.textContent = getDiagnosticsText(); }
            catch (err) { diag.textContent = `Diagnostics error: ${err && err.message}`; }
        }

        function syncAdvanced() {
            advToggle.textContent = state.advOpen ? 'Advanced \u25B4' : 'Advanced \u25BE';
            adv.style.display = state.advOpen ? 'flex' : 'none';
            clearIntervalNamed('diag');
            if (state.advOpen) {
                refreshDiag();
                setIntervalNamed('diag', refreshDiag, 500);
            }
        }
        advToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            state.advOpen = !state.advOpen;
            syncAdvanced();
            advToggle.blur();
        });
        syncAdvanced();
        syncAutomatedVisibility();

        body.appendChild(advToggle);
        body.appendChild(adv);
        panel.appendChild(body);
        root.appendChild(fab);
        root.appendChild(panel);
        document.body.appendChild(root);

        let lastPanelActivityAt = Date.now(), panelIsFaded = false;

        function keepOnScreen() {
            const r = root.getBoundingClientRect();
            if (!root.style.left || root.style.left === 'auto') return;
            const left = Math.max(4, Math.min(window.innerWidth - r.width - 4, r.left));
            const top = Math.max(4, Math.min(window.innerHeight - r.height - 4, r.top));
            root.style.left = `${left}px`; root.style.top = `${top}px`;
            state.panelPos = { left, top }; CONFIG.panelPos = state.panelPos;
            saveSettings();
        }

        function syncVisibility() {
            panel.style.display = state.panelOpen ? 'flex' : 'none';
            fab.style.display = state.panelOpen ? 'none' : 'inline-flex';
            if (state.panelOpen && panelIsFaded) { panel.style.opacity = '1'; panelIsFaded = false; }
            keepOnScreen();
        }

        function markPanelActivity() {
            lastPanelActivityAt = Date.now();
            if (panelIsFaded) { panel.style.opacity = '1'; panelIsFaded = false; }
        }

        function syncPanelIdleBehavior() {
            clearIntervalNamed('panelIdle');
            lastPanelActivityAt = Date.now();
            panel.style.opacity = '1'; panelIsFaded = false;
            if (CONFIG.idlePanelMode === 'off') return;
            setIntervalNamed('panelIdle', () => {
                if (!root.isConnected) { clearIntervalNamed('panelIdle'); return; }
                if (Date.now() - lastPanelActivityAt < CONFIG.idlePanelDelaySec * 1000) return;
                if (CONFIG.idlePanelMode === 'fade' && state.panelOpen && !panelIsFaded) {
                    panel.style.opacity = '0.16'; panelIsFaded = true;
                } else if (CONFIG.idlePanelMode === 'minimize' && state.panelOpen) {
                    panel.style.opacity = '1'; panelIsFaded = false;
                    state.panelOpen = false; CONFIG.panelOpen = false;
                    saveSettings(); syncVisibility();
                }
            }, 500);
        }

        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'click', 'focusin']) {
            addManagedListener(state.uiCleanups, root, type, markPanelActivity, {
                capture: true, passive: type.startsWith('touch') || type.startsWith('pointer'),
            });
        }
        addManagedListener(state.uiCleanups, window, 'resize', keepOnScreen);

        hideBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.panelOpen = false; CONFIG.panelOpen = false;
            saveSettings(); syncVisibility();
        });

        attachDragAndTap(title, root, null);
        attachDragAndTap(fab, root, () => {
            state.panelOpen = true; CONFIG.panelOpen = true;
            saveSettings(); syncVisibility();
        });

        syncVisibility();
        syncPanelIdleBehavior();
    }

    function ensureUiGuard() {
        if (state.uiObserver) state.uiObserver.disconnect();
        state.uiObserver = new MutationObserver(() => {
            if (!document.getElementById('copter-mobile-root') && document.body) createMobileUI();
        });
        if (document.body) state.uiObserver.observe(document.body, { childList: true });
    }

    function cleanup() {
        for (const name of Array.from(state.intervals.keys())) clearIntervalNamed(name);
        clearAllTimeouts();
        input.releaseAll();
        cleanupMobileUI();
        runCleanupList(state.globalListeners);
        if (state.uiObserver) { state.uiObserver.disconnect(); state.uiObserver = null; }
        restorePixiRenderers();
    }

    function boot() {
        state.pageFocused = document.hasFocus() || !document.hidden;
        trackRealInput();
        createMobileUI();
        ensureUiGuard();
        ensurePixiZoomHook();
        refreshOpponentIntel();
        setIntervalNamed('opponentIntel', refreshOpponentIntel, 750);

        if (CONFIG.autoUpgrade) setAutoUpgrade(true);
        if (CONFIG.autoRespawn) setAutoRespawn(true);
        if (CONFIG.autoSelect) setAutoSelect(true);
        if (CONFIG.autoShoot) setAutoShoot(true);
        if (CONFIG.autoMove) setAutoMove(true);
        if (needsTargetingLoop()) updateTargetingLoop();

        addManagedListener(state.globalListeners, window, 'blur', () => { state.pageFocused = false; input.releaseAll(); });
        addManagedListener(state.globalListeners, window, 'focus', () => { state.pageFocused = true; });
        addManagedListener(state.globalListeners, document, 'visibilitychange', () => {
            if (document.hidden) { state.pageFocused = false; input.releaseAll(); }
            else { state.pageFocused = document.hasFocus() || !document.hidden; }
        });
        addManagedListener(state.globalListeners, window, 'pagehide', () => { state.pageFocused = false; input.releaseAll(); });
        addManagedListener(state.globalListeners, window, 'pageshow', () => { state.pageFocused = document.hasFocus() || !document.hidden; input.releaseAll(); });
        addManagedListener(state.globalListeners, window, 'beforeunload', cleanup);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => scheduleTimeout(boot, 400), { once: true });
    } else {
        scheduleTimeout(boot, 400);
    }
})();