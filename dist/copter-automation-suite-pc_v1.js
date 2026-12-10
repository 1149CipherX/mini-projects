// ==UserScript==
// @name         Copter.io Automation Suite (PC / Desktop)
// @namespace    http://tampermonkey.net/
// @version      1.5
// @description  Keyboard-shortcut & mouse-friendly auto upgrade, auto respawn, camera zoom-out, smart auto shoot, auto move, priority auto aim (player > tank > drone), follow nearest / roam, and card selection for Copter.io
// @author       Sami
// @match        *://*.copter.io/*
// @match        *://copter.io/*
// @grant        none
// ==/UserScript==

// Copter.io Automation Suite — Shared Core v1.5
// Loaded by copter-automation-suite-mobile_v1.js and copter-automation-suite-pc_v1.js.

(function (rootScope) {
    'use strict';

    const DEFAULT_CONFIG = {
        autoUpgrade: false,
        autoRespawn: false,
        autoSelect: true,
        zoomOut: false,
        autoShoot: false,
        autoMove: false,
        autoAim: false,
        autoFollow: false,
        upgradeKeys: ['1', '2', '3', '4', '5', '6', '7', '8'],
        moveKeys: ['w', 'a', 's', 'd'],
        // Ordered highest priority -> lowest priority.
        // Exact label matches are checked across the full list before substring matches.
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
        // 1-based fallback slot index when no preferred card matches (#select-ability-list .item)
        evo1Slot: 4, // 1=Sniper, 2=Armored, 3=Fast-gun, 4=Tri-gun
        evo2Slot: 1,
        abilitySlot: 6,
        moveIntervalMs: 900,
        upgradeIntervalMs: 350,
        respawnIntervalMs: 1200,
        selectIntervalMs: 500,
        shootIntervalMs: 250,
        // True PIXI camera zoom factor (< 1 zooms out while keeping canvas fullscreen)
        zoomOutScale: 0.72,
        minZoomOutScale: 0.45,
        maxZoomOutScale: 0.95,
        // Minimum world-stage scale used to identify the game world in the PIXI render call
        worldMinScale: 2,
        // Fallback skill max level when it cannot be read from the DOM
        maxSkillLevel: 10,
        // ---- targeting (auto aim / follow / attack rules) ----
        targetIntervalMs: 100,
        enemyLayerIndex: null, // null = auto-detect the layer holding copters; or a fixed child index of the world stage
        selfRadius: 45, // px from screen centre treated as "me" when my own copter can't be identified
        selfSearchRadius: 120, // px from screen centre within which my own copter is looked for
        maxTargetRange: 1400, // ignore targets further than this (screen px)
        leadMs: 120, // aim-ahead time for moving targets (0 = off)
        manualOverrideMs: 600, // pause auto-aim after real user input
        followDist: 260, // approach until this close (screen px)
        followBackoff: true, // retreat if closer than 50% of followDist
        attackPlayers: true,
        attackTanks: true,
        attackDrones: true,
        targetPriority: 'type', // 'type' (player > tank > drone) | 'nearest'
        attackWhen: 'always', // 'always' | 'hasTarget' | 'inRange' | 'aimed'
        attackRange: 950, // max screen px for 'inRange' / 'aimed' attack modes
        noTargetMove: 'random', // 'stop' | 'random' | 'lastKeys'
        // ---- entity classification heuristics (configurable for game patches) ----
        droneSizeRatio: 0.62, // body size < meSize * ratio -> drone
        fallbackDroneSize: 35, // px fallback when own copter isn't identified
        tankMinChildren: 2, // non-player entities with >= N children -> tank
    };

    const PERSIST = {
        autoUpgrade: 'bool',
        autoRespawn: 'bool',
        autoSelect: 'bool',
        zoomOut: 'bool',
        autoShoot: 'bool',
        autoMove: 'bool',
        autoAim: 'bool',
        autoFollow: 'bool',
        followBackoff: 'bool',
        attackPlayers: 'bool',
        attackTanks: 'bool',
        attackDrones: 'bool',
        targetPriority: 'str',
        attackWhen: 'str',
        noTargetMove: 'str',
        zoomOutScale: 'num',
        worldMinScale: 'num',
        selfRadius: 'num',
        selfSearchRadius: 'num',
        manualOverrideMs: 'num',
        followDist: 'num',
        leadMs: 'num',
        maxTargetRange: 'num',
        attackRange: 'num',
        droneSizeRatio: 'num',
        fallbackDroneSize: 'num',
        tankMinChildren: 'int',
        enemyLayerIndex: 'intOrNull',
    };

    const VALID_STRINGS = {
        targetPriority: ['type', 'nearest'],
        attackWhen: ['always', 'hasTarget', 'inRange', 'aimed'],
        noTargetMove: ['stop', 'random', 'lastKeys'],
    };

    const TYPE_PRIORITY = { player: 0, tank: 1, drone: 2 };
    const OPPOSITE_KEY = { w: 's', s: 'w', a: 'd', d: 'a' };

    function createSuite(adapter) {
        const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        const storageKey = adapter.storageKey || 'copterSuite.settings.v1';
        const uiRootId = adapter.uiRootId || 'copter-suite-root';
        const stopLeakEvents = Array.isArray(adapter.stopLeakEvents) ? adapter.stopLeakEvents : [];

        const CONFIG = {
            ...DEFAULT_CONFIG,
            upgradeKeys: [...DEFAULT_CONFIG.upgradeKeys],
            moveKeys: [...DEFAULT_CONFIG.moveKeys],
            preferredCards: [...DEFAULT_CONFIG.preferredCards],
            ...(adapter.configOverrides || {}),
        };

        function clampConfigValues() {
            const minZ = Number.isFinite(Number(CONFIG.minZoomOutScale))
                ? Math.max(0.35, Math.min(1, Number(CONFIG.minZoomOutScale)))
                : 0.45;
            const maxZ = Number.isFinite(Number(CONFIG.maxZoomOutScale))
                ? Math.max(minZ, Math.min(1, Number(CONFIG.maxZoomOutScale)))
                : 0.95;
            CONFIG.zoomOutScale = Math.max(minZ, Math.min(maxZ, CONFIG.zoomOutScale));
            CONFIG.worldMinScale = Math.max(0.5, Math.min(10, CONFIG.worldMinScale));
            CONFIG.selfRadius = Math.max(10, Math.min(250, CONFIG.selfRadius));
            CONFIG.selfSearchRadius = Math.max(40, Math.min(400, CONFIG.selfSearchRadius));
            CONFIG.manualOverrideMs = Math.max(0, CONFIG.manualOverrideMs);
            CONFIG.leadMs = Math.max(0, CONFIG.leadMs);
            CONFIG.followDist = Math.max(40, CONFIG.followDist);
            CONFIG.maxTargetRange = Math.max(100, CONFIG.maxTargetRange);
            CONFIG.attackRange = Math.max(150, Math.min(2500, CONFIG.attackRange));
            CONFIG.droneSizeRatio = Math.max(0.25, Math.min(0.95, CONFIG.droneSizeRatio));
            CONFIG.fallbackDroneSize = Math.max(10, Math.min(150, CONFIG.fallbackDroneSize));
            CONFIG.tankMinChildren = Math.max(1, Math.min(10, Math.round(CONFIG.tankMinChildren)));
            if (CONFIG.enemyLayerIndex !== null && CONFIG.enemyLayerIndex < 0) {
                CONFIG.enemyLayerIndex = null;
            }
            for (const [k, allowed] of Object.entries(VALID_STRINGS)) {
                if (!allowed.includes(CONFIG[k])) CONFIG[k] = allowed[0];
            }
        }

        function loadSettings() {
            try {
                const raw = window.localStorage.getItem(storageKey);
                if (!raw) return;
                const saved = JSON.parse(raw);
                if (!saved || typeof saved !== 'object') return;
                for (const [key, kind] of Object.entries(PERSIST)) {
                    if (!(key in saved)) continue;
                    const v = saved[key];
                    if (kind === 'bool' && typeof v === 'boolean') CONFIG[key] = v;
                    else if (kind === 'num' && typeof v === 'number' && Number.isFinite(v)) CONFIG[key] = v;
                    else if (kind === 'int' && Number.isInteger(v)) CONFIG[key] = v;
                    else if (kind === 'intOrNull' && (v === null || Number.isInteger(v))) CONFIG[key] = v;
                    else if (kind === 'str' && typeof v === 'string' && VALID_STRINGS[key].includes(v)) {
                        CONFIG[key] = v;
                    }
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
                try {
                    const out = {};
                    for (const key of Object.keys(PERSIST)) out[key] = CONFIG[key];
                    window.localStorage.setItem(storageKey, JSON.stringify(out));
                } catch (err) {
                    /* storage unavailable (private mode etc.) - settings just won't persist */
                }
            }, 250);
        }

        function clearSavedSettings() {
            try {
                window.localStorage.removeItem(storageKey);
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
            panelOpen: true,
            advOpen: false,
            panelPos: null,
            uiObserver: null,
            worldStage: null,
            renderer: null,
            activeZoom: 1,
            worldTransformZoom: 1,
            cachedCanvas: null,
            cachedCanvasAt: 0,
            respawnVisible: false,
            respawnCheckedAt: 0,
            layerMissingSince: 0,
            warnedMissingLayer: false,
            followEngaged: false,
            aimEngaged: false,
            lastMoveKeys: [],
            lastRoamAt: 0,
            realMoveDown: new Set(),
            targetState: { hasTarget: false, minDist: Infinity, targetType: null, aimed: false, updatedAt: 0 },
            statusEl: null,
            syncUi: null,
        };

        // ==================== DOM & INPUT HELPERS ====================
        function getGameCanvas() {
            const now = Date.now();
            if (state.cachedCanvas && state.cachedCanvas.isConnected && now - state.cachedCanvasAt < 2000) {
                return state.cachedCanvas;
            }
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
            state.cachedCanvas = best || canvases[0] || null;
            state.cachedCanvasAt = now;
            return state.cachedCanvas;
        }

        function isVisibleElement(el) {
            if (!el || !el.isConnected) return false;
            const style = window.getComputedStyle(el);
            if (
                style.display === 'none' ||
                style.visibility === 'hidden' ||
                parseFloat(style.opacity || '1') === 0
            ) {
                return false;
            }
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
        }

        // Cached check to avoid forcing getBoundingClientRect() layout on every 100ms targeting tick.
        function isRespawnVisible(force = false) {
            const now = Date.now();
            if (!force && now - state.respawnCheckedAt < 350) {
                return state.respawnVisible;
            }
            state.respawnCheckedAt = now;
            state.respawnVisible = isVisibleElement(document.getElementById('respawn'));
            return state.respawnVisible;
        }

        function isTypingInInput() {
            const active = document.activeElement;
            if (!active) return false;
            if (active.id === 'chat-input') return true;
            const tag = active.tagName;
            // Panel checkboxes / sliders keep focus after interaction; they are not typing targets.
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
            for (const id of state.timeouts) {
                clearTimeout(id);
            }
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
            if (key.length === 1) {
                return key.toUpperCase().charCodeAt(0);
            }
            return key === 'ArrowUp' ? 38 : 0;
        }

        function dispatchKey(key, isDown) {
            const upper = key.toUpperCase();
            const code = /^[A-Z]$/.test(upper)
                ? `Key${upper}`
                : /^[0-9]$/.test(key)
                ? `Digit${key}`
                : key;
            const keyCode = resolveKeyCode(key);
            const type = isDown ? 'keydown' : 'keyup';

            // Dispatch from the canvas so canvas/document/window listeners all receive the event.
            const target = getGameCanvas() || document;
            target.dispatchEvent(
                new KeyboardEvent(type, {
                    key,
                    code,
                    keyCode,
                    which: keyCode,
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window,
                })
            );
        }

        function dispatchMouseMove(x, y, targetOverride = null) {
            const target = targetOverride || getGameCanvas() || document;
            target.dispatchEvent(
                new MouseEvent('mousemove', {
                    clientX: x,
                    clientY: y,
                    screenX: x,
                    screenY: y,
                    button: 0,
                    buttons: 0,
                    which: 0,
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window,
                })
            );
        }

        // ==================== CENTRAL INPUT MANAGER ====================
        const input = {
            owners: new Map(),
            down: new Set(),
            stats: { keyDown: 0, keyUp: 0, aim: 0 },
            hold(owner, keys) {
                if (keys && keys.length > 0) this.owners.set(owner, new Set(keys));
                else this.owners.delete(owner);
                this.sync();
            },
            release(owner) {
                this.hold(owner, []);
            },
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
                dispatchMouseMove(clientX, clientY, canvas);
                if (typeof PointerEvent === 'function') {
                    (canvas || document).dispatchEvent(
                        new PointerEvent('pointermove', {
                            clientX,
                            clientY,
                            pointerType: 'mouse',
                            bubbles: true,
                            cancelable: true,
                            composed: true,
                        })
                    );
                }
            },
        };

        function triggerDomClick(el) {
            if (!el || !isVisibleElement(el)) return false;
            if (typeof el.click === 'function') {
                el.click();
                return true;
            }
            el.dispatchEvent(
                new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window,
                })
            );
            return true;
        }

        function addManagedListener(list, target, type, fn, opts) {
            target.addEventListener(type, fn, opts);
            list.push(() => target.removeEventListener(type, fn, opts));
        }

        function runCleanupList(list) {
            while (list.length > 0) {
                const fn = list.pop();
                try {
                    fn();
                } catch (err) {
                    /* ignore cleanup error */
                }
            }
        }

        function isInsideBotUi(target) {
            const root = document.getElementById(uiRootId);
            return Boolean(root && target instanceof Node && root.contains(target));
        }

        function recordLastMoveKeys(keys) {
            if (!Array.isArray(keys) || keys.length === 0) return;
            const valid = keys.filter((k) => CONFIG.moveKeys.includes(k)).slice(-2);
            if (valid.length > 0) {
                state.lastMoveKeys = valid;
            }
        }

        function stopGameTouchLeak(el) {
            for (const evt of stopLeakEvents) {
                el.addEventListener(evt, (e) => e.stopPropagation());
            }
        }

        // ==================== CAMERA ZOOM (PIXI WORLD STAGE) ====================
        function getZoomScale() {
            const minScale = Number.isFinite(Number(CONFIG.minZoomOutScale))
                ? Math.max(0.35, Math.min(1, Number(CONFIG.minZoomOutScale)))
                : 0.45;
            const maxScale = Number.isFinite(Number(CONFIG.maxZoomOutScale))
                ? Math.max(minScale, Math.min(1, Number(CONFIG.maxZoomOutScale)))
                : 0.95;
            const configured = Number(CONFIG.zoomOutScale);
            const target = Number.isFinite(configured) && configured > 0 ? configured : 0.72;
            return Math.max(minScale, Math.min(maxScale, target));
        }

        /**
         * PIXI v4/v5/v6 recomputes worldTransform on every DisplayObject inside renderer.render().
         * Because we scale/recenter the worldStage only around origRender and restore its local
         * scale/position in `finally`, o.worldTransform.tx/ty normally hold zoomed screen coords.
         * We also measure worldTransform.a / origSx right after origRender so if a renderer ever
         * skips updateTransform inside render(), aimAt() & followTarget() compensate explicitly.
         */
        function wrapRendererPrototype(proto) {
            if (!proto || typeof proto.render !== 'function' || proto.render.__copterZoomWrapped) {
                return;
            }
            const origRender = proto.render;
            const wrappedRender = function (displayObject, arg2, arg3) {
                let renderTexture;
                let clear;
                if (arg2 && typeof arg2 === 'object' && !arg2.baseTexture) {
                    renderTexture = arg2.renderTexture;
                    clear = arg2.clear;
                } else {
                    renderTexture = arg2;
                    clear = arg3;
                }
                const looksLikeWorld =
                    !renderTexture &&
                    clear !== false &&
                    displayObject &&
                    displayObject.scale &&
                    displayObject.position &&
                    Array.isArray(displayObject.children) &&
                    displayObject.children.length >= 10 &&
                    displayObject.scale.x > CONFIG.worldMinScale &&
                    displayObject.scale.y > CONFIG.worldMinScale;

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
                    if (looksLikeWorld) {
                        state.activeZoom = 1;
                        state.worldTransformZoom = 1;
                    }
                    return origRender.apply(this, arguments);
                }

                const zoom = getZoomScale();
                if (zoom >= 0.999) {
                    state.activeZoom = 1;
                    state.worldTransformZoom = 1;
                    return origRender.apply(this, arguments);
                }

                state.activeZoom = zoom;
                const origSx = displayObject.scale.x;
                const origSy = displayObject.scale.y;
                const origPx = displayObject.position.x;
                const origPy = displayObject.position.y;
                const screen = this && this.screen;
                const cx = (screen && screen.width ? screen.width : window.innerWidth) / 2;
                const cy = (screen && screen.height ? screen.height : window.innerHeight) / 2;

                displayObject.scale.set(origSx * zoom, origSy * zoom);
                displayObject.position.set(cx + (origPx - cx) * zoom, cy + (origPy - cy) * zoom);
                try {
                    const res = origRender.apply(this, arguments);
                    const wt = displayObject.worldTransform;
                    if (wt && Number.isFinite(wt.a) && origSx > 0) {
                        const ratio = Math.abs(wt.a / origSx);
                        state.worldTransformZoom = ratio > 0.25 && ratio < 1.1 ? ratio : zoom;
                    } else {
                        state.worldTransformZoom = zoom;
                    }
                    return res;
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
            if (pixi.WebGLRenderer && pixi.WebGLRenderer.prototype) {
                wrapRendererPrototype(pixi.WebGLRenderer.prototype);
            }
            if (pixi.CanvasRenderer && pixi.CanvasRenderer.prototype) {
                wrapRendererPrototype(pixi.CanvasRenderer.prototype);
            }
            if (pixi.Renderer && pixi.Renderer.prototype) {
                wrapRendererPrototype(pixi.Renderer.prototype);
            }
            return state.patchedRenderers.length > 0;
        }

        function ensurePixiZoomHook() {
            clearIntervalNamed('pixiWait');
            if (installPixiZoomHook()) return;

            let attempts = 0;
            setIntervalNamed('pixiWait', () => {
                attempts++;
                if (installPixiZoomHook() || attempts >= 240) {
                    clearIntervalNamed('pixiWait');
                }
            }, 250);
        }

        function restorePixiRenderers() {
            clearIntervalNamed('pixiWait');
            while (state.patchedRenderers.length > 0) {
                const { proto, origRender } = state.patchedRenderers.pop();
                if (proto && proto.render && proto.render.__copterZoomWrapped) {
                    proto.render = origRender;
                }
            }
        }

        // ==================== AUTO SHOOT ====================
        function releaseShootKey() {
            input.release('shoot');
        }

        function shouldShootNow() {
            if (!CONFIG.autoShoot || isTypingInInput() || document.hidden) return false;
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
            if (shouldShootNow()) {
                input.hold('shoot', ['ArrowUp']);
            } else {
                releaseShootKey();
            }
        }

        function setAutoShoot(enabled) {
            clearIntervalNamed('shoot');
            releaseShootKey();
            // Always update the targeting loop so conditional attackWhen stops polling if no other consumer needs it.
            updateTargetingLoop();
            if (!enabled || !CONFIG.autoShoot) return;

            syncShoot();
            setIntervalNamed('shoot', syncShoot, CONFIG.shootIntervalMs);
        }

        // ==================== AUTO MOVE ====================
        function pickRandomMoveKeys() {
            const keys = CONFIG.moveKeys.length > 0 ? CONFIG.moveKeys : DEFAULT_CONFIG.moveKeys;
            const primary = keys[Math.floor(Math.random() * keys.length)];
            const chosen = [primary];
            if (Math.random() < 0.45 && keys.length > 1) {
                const opp = OPPOSITE_KEY[primary];
                const strafePool = keys.filter((k) => k !== primary && k !== opp);
                const pool = strafePool.length > 0 ? strafePool : keys.filter((k) => k !== primary);
                if (pool.length > 0) {
                    chosen.push(pool[Math.floor(Math.random() * pool.length)]);
                }
            }
            return chosen;
        }

        function releaseMoveKeys() {
            input.release('move');
        }

        function releaseRoamKeys() {
            input.release('roam');
        }

        function setAutoMove(enabled) {
            clearIntervalNamed('move');
            releaseMoveKeys();
            if (!enabled || !CONFIG.autoMove) return;

            const stepMove = () => {
                if (!CONFIG.autoMove || isTypingInInput() || document.hidden || isRespawnVisible()) {
                    releaseMoveKeys();
                    return;
                }

                if (CONFIG.autoFollow || state.followEngaged) {
                    releaseMoveKeys();
                    return;
                }

                const chosen = pickRandomMoveKeys();
                recordLastMoveKeys(chosen);
                input.hold('move', chosen);

                const userRecentlyAimed = Date.now() - state.lastManualAimAt < 1800;
                const canvas = getGameCanvas();
                if (canvas && !userRecentlyAimed && !state.aimEngaged && Date.now() - state.lastSelectClickAt >= 600) {
                    const rect = canvas.getBoundingClientRect();
                    const aimX = rect.left + rect.width * (0.25 + Math.random() * 0.5);
                    const aimY = rect.top + rect.height * (0.25 + Math.random() * 0.5);
                    input.aimTo(aimX, aimY, canvas);
                }
            };

            stepMove();
            setIntervalNamed('move', stepMove, CONFIG.moveIntervalMs);
        }

        // ==================== TARGETING: AUTO AIM + FOLLOW + PRIORITY ====================
        const targeting = {
            layerIdx: null,
            layerAt: 0,
            self: null,
            hist: new WeakMap(),
            meta: new WeakMap(),
        };

        function isLive(o) {
            return Boolean(
                o &&
                    o.worldTransform &&
                    o.visible !== false &&
                    o.worldVisible !== false &&
                    (o.worldAlpha !== undefined ? o.worldAlpha : o.alpha) > 0.05
            );
        }

        function getScreenMetrics() {
            const scr = state.renderer && state.renderer.screen;
            const sw = scr && scr.width ? scr.width : window.innerWidth;
            const sh = scr && scr.height ? scr.height : window.innerHeight;
            return { sw, sh, cx: sw / 2, cy: sh / 2 };
        }

        function getWorldTransformZoom() {
            return Number.isFinite(state.worldTransformZoom) && state.worldTransformZoom > 0
                ? state.worldTransformZoom
                : 1;
        }

        function getActiveVisualZoom() {
            return Number.isFinite(state.activeZoom) && state.activeZoom > 0 ? state.activeZoom : 1;
        }

        function hasNameText(o, depth = 0) {
            if (!o || depth > 2 || !Array.isArray(o.children)) return false;
            for (const c of o.children) {
                if (!c) continue;
                if (typeof c.text === 'string') {
                    const t = c.text.trim();
                    if (t.length > 0 && !/^\d+(\.\d+)?%?$/.test(t)) {
                        return true;
                    }
                }
                if (Array.isArray(c.children) && c.children.length > 0 && hasNameText(c, depth + 1)) {
                    return true;
                }
            }
            return false;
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
                        maxBody = hasNameText(o)
                            ? Math.min(Math.abs(b.width), Math.abs(b.height))
                            : Math.max(Math.abs(b.width), Math.abs(b.height));
                    }
                }
            } catch (err) {
                maxBody = 0;
            }
            const scale = o.scale ? Math.max(Math.abs(o.scale.x || 1), Math.abs(o.scale.y || 1)) : 1;
            return maxBody * scale;
        }

        function getEntityMeta(o, now) {
            const cached = targeting.meta.get(o);
            if (cached && now - cached.t < 500) return cached;
            const meta = {
                t: now,
                hasText: hasNameText(o),
                size: getEntityBodySize(o),
                children: Array.isArray(o.children) ? o.children.length : 0,
            };
            targeting.meta.set(o, meta);
            return meta;
        }

        function classifyEntity(o, me, meMeta, now) {
            const meta = getEntityMeta(o, now);
            const droneRatio = CONFIG.droneSizeRatio;
            const tankMinKids = CONFIG.tankMinChildren;

            if (me && meMeta) {
                if (meta.hasText && (o.constructor === me.constructor || meMeta.size <= 0 || meta.size >= meMeta.size * 0.6)) {
                    return { type: 'player', meta };
                }
                if (
                    !meMeta.hasText &&
                    o.constructor === me.constructor &&
                    meta.children >= Math.max(1, meMeta.children - 1) &&
                    (meMeta.size <= 0 || meta.size >= meMeta.size * 0.65)
                ) {
                    return { type: 'player', meta };
                }
                if (meta.size > 0 && meMeta.size > 0 && meta.size < meMeta.size * droneRatio) {
                    return { type: 'drone', meta };
                }
                if (meta.children >= tankMinKids || (meMeta.size > 0 && meta.size >= meMeta.size * droneRatio)) {
                    return { type: 'tank', meta };
                }
                return { type: 'drone', meta };
            }
            if (meta.hasText) return { type: 'player', meta };
            if (meta.size > 0 && meta.size < CONFIG.fallbackDroneSize) return { type: 'drone', meta };
            return { type: meta.children >= tankMinKids ? 'tank' : 'drone', meta };
        }

        function isTargetTypeAllowed(type) {
            if (type === 'player') return Boolean(CONFIG.attackPlayers);
            if (type === 'tank') return Boolean(CONFIG.attackTanks);
            if (type === 'drone') return Boolean(CONFIG.attackDrones);
            return false;
        }

        function detectPlayersLayer(stage, m) {
            const zoom = getWorldTransformZoom();
            const candidates = [];
            stage.children.forEach((layer, i) => {
                if (!layer || !Array.isArray(layer.children) || layer.children.length === 0) return;
                let minD = Infinity;
                let liveCount = 0;
                for (const o of layer.children) {
                    if (!isLive(o) || !Array.isArray(o.children) || o.children.length < 1) continue;
                    liveCount++;
                    const d = Math.hypot(o.worldTransform.tx - m.cx, o.worldTransform.ty - m.cy) / zoom;
                    if (d < minD) minD = d;
                }
                if (minD < CONFIG.selfSearchRadius) {
                    candidates.push({ index: i, d: minD, liveCount });
                }
            });
            if (candidates.length === 0) return null;
            candidates.sort((a, b) => {
                if (a.d < 25 && b.d < 25 && a.liveCount !== b.liveCount) {
                    return b.liveCount - a.liveCount;
                }
                return a.d - b.d;
            });
            return candidates[0].index;
        }

        function getPlayersLayerIndex(stage, m) {
            if (Number.isInteger(CONFIG.enemyLayerIndex)) {
                return CONFIG.enemyLayerIndex >= 0 && CONFIG.enemyLayerIndex < stage.children.length
                    ? CONFIG.enemyLayerIndex
                    : null;
            }
            const now = Date.now();
            if (targeting.layerIdx !== null && now - targeting.layerAt < 2000) return targeting.layerIdx;
            targeting.layerIdx = detectPlayersLayer(stage, m);
            targeting.layerAt = now;
            return targeting.layerIdx;
        }

        function resolveSelf(layer, m) {
            const zoom = getWorldTransformZoom();
            const cur = targeting.self;
            if (cur && isLive(cur) && layer.children.includes(cur)) {
                const curD = Math.hypot(cur.worldTransform.tx - m.cx, cur.worldTransform.ty - m.cy) / zoom;
                if (curD < CONFIG.selfSearchRadius * 1.5) return cur;
            }
            let best = null;
            let bestD = CONFIG.selfSearchRadius;
            for (const o of layer.children) {
                if (!isLive(o) || !Array.isArray(o.children) || o.children.length < 1) continue;
                const d = Math.hypot(o.worldTransform.tx - m.cx, o.worldTransform.ty - m.cy) / zoom;
                if (d < bestD) {
                    bestD = d;
                    best = o;
                }
            }
            targeting.self = best;
            return best;
        }

        function getEnemies() {
            const stage = state.worldStage;
            if (!stage || !Array.isArray(stage.children)) return { list: [], m: null, layer: null };
            const m = getScreenMetrics();
            const idx = getPlayersLayerIndex(stage, m);
            const layer = idx !== null ? stage.children[idx] : null;
            if (!layer || !Array.isArray(layer.children)) return { list: [], m, layer: idx };

            const zoom = getWorldTransformZoom();
            const me = resolveSelf(layer, m);
            const now = performance.now();
            const meMeta = me ? getEntityMeta(me, now) : null;
            const counts = { player: 0, tank: 0, drone: 0 };
            const list = [];
            for (const o of layer.children) {
                if (!isLive(o)) continue;
                if (!Array.isArray(o.children) || o.children.length < 1) continue;
                const x = o.worldTransform.tx;
                const y = o.worldTransform.ty;
                const rawD = Math.hypot(x - m.cx, y - m.cy);
                const d = rawD / zoom;

                let vx = 0;
                let vy = 0;
                const prev = targeting.hist.get(o);
                const dt = prev ? now - prev.t : 0;
                if (prev && dt >= 15 && dt < 250 && prev.zoom === zoom) {
                    vx = (x - prev.x) / dt;
                    vy = (y - prev.y) / dt;
                    const speed = Math.hypot(vx, vy);
                    if (speed > 3) {
                        vx = (vx / speed) * 3;
                        vy = (vy / speed) * 3;
                    }
                }
                targeting.hist.set(o, { x, y, t: now, zoom });

                if (me) {
                    if (o === me) continue;
                } else if (d < CONFIG.selfRadius) {
                    continue;
                }
                if (d > CONFIG.maxTargetRange) continue;

                const { type, meta } = classifyEntity(o, me, meMeta, now);
                if (me && meMeta && meMeta.size > 0 && meta.size > 0) {
                    if (meta.size < meMeta.size * 0.22 || meta.size > meMeta.size * 4.5) continue;
                }

                counts[type]++;
                if (!isTargetTypeAllowed(type)) continue;
                list.push({ obj: o, x, y, d, vx, vy, type });
            }
            return { list, counts, m, layer: idx, selfFound: Boolean(me) };
        }

        function pickTarget(list) {
            let best = null;
            const byType = CONFIG.targetPriority === 'type';
            for (const e of list) {
                if (!best) {
                    best = e;
                    continue;
                }
                if (byType) {
                    const pA = TYPE_PRIORITY[e.type] ?? 9;
                    const pB = TYPE_PRIORITY[best.type] ?? 9;
                    if (pA < pB || (pA === pB && e.d < best.d)) {
                        best = e;
                    }
                } else if (e.d < best.d) {
                    best = e;
                }
            }
            return best;
        }

        function aimAt(t, m) {
            const canvas = getGameCanvas();
            if (!canvas) return;
            const lead = Math.max(0, CONFIG.leadMs);
            const sx = t.x + t.vx * lead;
            const sy = t.y + t.vy * lead;
            // Convert worldTransform coords to visual screen coords if renderer didn't apply zoom in-render.
            const scaleComp = getActiveVisualZoom() / getWorldTransformZoom();
            const zx = m.cx + (sx - m.cx) * scaleComp;
            const zy = m.cy + (sy - m.cy) * scaleComp;
            const r = canvas.getBoundingClientRect();
            const cx = r.left + (zx * r.width) / m.sw;
            const cy = r.top + (zy * r.height) / m.sh;
            input.aimTo(cx, cy, canvas);
        }

        function setFollowKeys(want) {
            if (want && want.length > 0) recordLastMoveKeys(want);
            input.hold('follow', want);
        }

        function releaseFollowKeys() {
            input.release('follow');
        }

        function applyNoTargetMove() {
            const mode = CONFIG.noTargetMove;
            if (mode === 'stop') {
                releaseRoamKeys();
                return 'stopped';
            }
            if (mode === 'lastKeys') {
                if (state.lastMoveKeys.length === 0) {
                    recordLastMoveKeys(pickRandomMoveKeys());
                }
                input.hold('roam', state.lastMoveKeys.slice(0, 2));
                return `last (${state.lastMoveKeys.join('+')})`;
            }
            const now = Date.now();
            if (!input.holds('roam') || now - state.lastRoamAt >= CONFIG.moveIntervalMs) {
                state.lastRoamAt = now;
                const chosen = pickRandomMoveKeys();
                recordLastMoveKeys(chosen);
                input.hold('roam', chosen);

                const userRecentlyAimed = now - state.lastManualAimAt < 1800;
                const canvas = getGameCanvas();
                if (canvas && !userRecentlyAimed && !state.aimEngaged && now - state.lastSelectClickAt >= 600) {
                    const rect = canvas.getBoundingClientRect();
                    const aimX = rect.left + rect.width * (0.25 + Math.random() * 0.5);
                    const aimY = rect.top + rect.height * (0.25 + Math.random() * 0.5);
                    input.aimTo(aimX, aimY, canvas);
                }
            }
            return `roam (${Array.from(input.owners.get('roam') || []).join('+') || '-'})`;
        }

        function followTarget(t, m) {
            const zoom = getWorldTransformZoom();
            const dx = (t.x - m.cx) / zoom;
            const dy = (t.y - m.cy) / zoom;
            const dist = Math.hypot(dx, dy);
            const axisDeadband = Math.max(12, CONFIG.followDist * 0.1);
            let sign = 0;
            if (dist > CONFIG.followDist) sign = 1;
            else if (CONFIG.followBackoff && dist < CONFIG.followDist * 0.5) sign = -1;

            if (sign === 0) {
                releaseFollowKeys();
                return;
            }
            const want = [];
            const ax = dx * sign;
            const ay = dy * sign;
            if (ax > axisDeadband) want.push('d');
            else if (ax < -axisDeadband) want.push('a');
            if (ay > axisDeadband) want.push('s');
            else if (ay < -axisDeadband) want.push('w');
            setFollowKeys(want.filter((k) => CONFIG.moveKeys.includes(k)));
        }

        function getDiagnosticsText() {
            const yn = (v) => (v ? 'yes' : 'NO');
            const canvas = getGameCanvas();
            const rect = canvas ? canvas.getBoundingClientRect() : null;
            const lines = [];
            lines.push(`Canvas: ${canvas ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'NO'}`);
            lines.push(`PIXI global: ${yn(pageWindow.PIXI)} | hooks: ${state.patchedRenderers.length}`);
            const seenAgo = state.worldSeenAt ? Math.round((Date.now() - state.worldSeenAt) / 1000) : null;
            lines.push(
                `World stage: ${
                    state.worldStage ? `yes (${state.worldStage.children.length} layers, seen ${seenAgo}s ago)` : 'NO'
                }`
            );
            if (state.worldStage) {
                const info = getEnemies();
                const mode = Number.isInteger(CONFIG.enemyLayerIndex) ? 'manual' : 'auto';
                lines.push(`Copter layer: ${info.layer === null ? 'NOT FOUND' : info.layer} (${mode})`);
                const c = info.counts || { player: 0, tank: 0, drone: 0 };
                lines.push(`Own copter: ${yn(info.selfFound)} | P:${c.player} T:${c.tank} D:${c.drone}`);
            }
            lines.push(
                `Keys held: ${Array.from(input.down).join(' ') || '-'} | last: ${state.lastMoveKeys.join('+') || '-'}`
            );
            lines.push(`Sent: ${input.stats.keyDown} down, ${input.stats.keyUp} up, ${input.stats.aim} aim`);
            if (typeof adapter.getDiagInputLine === 'function') {
                lines.push(adapter.getDiagInputLine(ctx));
            }
            return lines.join('\n');
        }

        function setStatus(text) {
            if (state.statusEl && state.statusEl.textContent !== text) {
                state.statusEl.textContent = text;
            }
        }

        function needsTargetingLoop() {
            return Boolean(CONFIG.autoAim || CONFIG.autoFollow || (CONFIG.autoShoot && CONFIG.attackWhen !== 'always'));
        }

        function stepTargeting() {
            if (!needsTargetingLoop()) return;
            state.aimEngaged = false;
            state.followEngaged = false;

            if (isTypingInInput() || document.hidden || isRespawnVisible()) {
                releaseFollowKeys();
                releaseRoamKeys();
                if (CONFIG.autoFollow) releaseMoveKeys();
                state.targetState = {
                    hasTarget: false,
                    minDist: Infinity,
                    targetType: null,
                    aimed: false,
                    updatedAt: Date.now(),
                };
                if (CONFIG.autoShoot) syncShoot();
                setStatus('Paused');
                return;
            }
            if (!state.worldStage) {
                releaseFollowKeys();
                releaseRoamKeys();
                if (CONFIG.autoFollow) releaseMoveKeys();
                state.targetState = {
                    hasTarget: false,
                    minDist: Infinity,
                    targetType: null,
                    aimed: false,
                    updatedAt: Date.now(),
                };
                if (CONFIG.autoShoot) syncShoot();
                setStatus('Waiting for game renderer...');
                return;
            }

            const { list, m, layer } = getEnemies();
            const nowMs = Date.now();
            if (layer === null) {
                if (!state.layerMissingSince) state.layerMissingSince = nowMs;
                else if (!state.warnedMissingLayer && nowMs - state.layerMissingSince > 5000) {
                    state.warnedMissingLayer = true;
                    console.warn(
                        '[Copter suite] Copter layer not detected for >5s. Try cycling "Copter layer" in Advanced or adjusting selfSearchRadius / worldMinScale.'
                    );
                }
            } else {
                state.layerMissingSince = 0;
                state.warnedMissingLayer = false;
            }

            const target = list.length ? pickTarget(list) : null;
            if (!target) {
                releaseFollowKeys();
                state.targetState = {
                    hasTarget: false,
                    minDist: Infinity,
                    targetType: null,
                    aimed: false,
                    updatedAt: nowMs,
                };
                if (CONFIG.autoShoot) syncShoot();

                if (CONFIG.autoFollow) {
                    releaseMoveKeys();
                    const roamLabel = applyNoTargetMove();
                    setStatus(layer === null ? `No layer | ${roamLabel}` : `No target (${roamLabel})`);
                } else {
                    releaseRoamKeys();
                    setStatus(
                        layer === null ? 'Copter layer not found (try Layer button)' : `No target (layer ${layer})`
                    );
                }
                return;
            }

            releaseRoamKeys();

            let aimed = false;
            if (CONFIG.autoAim && nowMs - state.lastManualAimAt > CONFIG.manualOverrideMs) {
                state.aimEngaged = true;
                aimed = true;
                aimAt(target, m);
            }

            state.targetState = {
                hasTarget: true,
                minDist: target.d,
                targetType: target.type,
                aimed,
                updatedAt: nowMs,
            };
            if (CONFIG.autoShoot) syncShoot();

            setStatus(`${target.type.toUpperCase()} ${Math.round(target.d)}px | ${list.length} found | L${layer}`);

            if (CONFIG.autoFollow) {
                state.followEngaged = true;
                if (input.holds('move')) releaseMoveKeys();
                followTarget(target, m);
            } else {
                releaseFollowKeys();
            }
        }

        function updateTargetingLoop() {
            clearIntervalNamed('target');
            if (!needsTargetingLoop()) {
                releaseFollowKeys();
                releaseRoamKeys();
                state.aimEngaged = false;
                state.followEngaged = false;
                state.layerMissingSince = 0;
                state.targetState = {
                    hasTarget: false,
                    minDist: Infinity,
                    targetType: null,
                    aimed: false,
                    updatedAt: 0,
                };
                setStatus('Off');
                return;
            }
            ensurePixiZoomHook();
            stepTargeting();
            setIntervalNamed('target', stepTargeting, CONFIG.targetIntervalMs);
        }

        // ==================== AUTO UPGRADE ====================
        function getAvailableUpgradePoints() {
            const block = document.getElementById('upgrade-block');
            if (!block || !isVisibleElement(block)) {
                return 0;
            }
            const pointsEl = document.getElementById('upgrade-points');
            if (pointsEl) {
                const parsed = parseInt((pointsEl.textContent || '').trim(), 10);
                return Number.isFinite(parsed) ? parsed : 0;
            }
            return 0;
        }

        function getSkillLevel(skillIndex) {
            const barEl = document.getElementById(`skill-bar-${skillIndex}`);
            if (!barEl) return 0;
            return barEl.querySelectorAll('.full').length;
        }

        function getSkillMax(skillIndex) {
            const barEl = document.getElementById(`skill-bar-${skillIndex}`);
            if (!barEl) return CONFIG.maxSkillLevel;
            const segments = Array.from(barEl.children).filter(
                (el) => !el.tagName || (el.tagName !== 'SPAN' && el.tagName !== 'LABEL')
            ).length;
            return segments >= 3 && segments <= 15 ? segments : CONFIG.maxSkillLevel;
        }

        function triggerSkillUpgrade(skillIndex) {
            if (pageWindow.helic && typeof pageWindow.helic.upgrade === 'function') {
                try {
                    pageWindow.helic.upgrade(skillIndex);
                    return true;
                } catch (err) {
                    /* fall back to DOM click / key dispatch */
                }
            }
            const barEl = document.getElementById(`skill-bar-${skillIndex}`);
            const lineEl = barEl ? barEl.closest('.line') : null;
            if (lineEl && triggerDomClick(lineEl)) {
                return true;
            }
            const key = String(skillIndex + 1);
            dispatchKey(key, true);
            scheduleTimeout(() => dispatchKey(key, false), 30);
            return true;
        }

        function stepUpgrade() {
            if (!CONFIG.autoUpgrade || isTypingInInput() || document.hidden || isRespawnVisible()) return;
            if (Date.now() - state.lastUpgradeAt < 250) return;

            const availablePoints = getAvailableUpgradePoints();
            if (availablePoints <= 0) return;

            const candidates = [];
            const seen = new Set();
            for (const key of CONFIG.upgradeKeys) {
                const skillIndex = parseInt(key, 10) - 1;
                if (!Number.isInteger(skillIndex) || skillIndex < 0 || skillIndex > 7 || seen.has(skillIndex)) {
                    continue;
                }
                seen.add(skillIndex);
                candidates.push({
                    skillIndex,
                    level: getSkillLevel(skillIndex),
                    max: getSkillMax(skillIndex),
                });
            }
            if (candidates.length === 0) return;

            const now = Date.now();
            if (state.lastUpgradePoints === availablePoints && now - state.lastUpgradeAt < 900) return;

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

        // ==================== AUTO RESPAWN ====================
        function findVisibleRespawnTarget() {
            const respawnBox = document.getElementById('respawn');
            if (respawnBox && isVisibleElement(respawnBox)) {
                const btn = document.getElementById('respawn-button');
                if (btn && isVisibleElement(btn)) {
                    return btn;
                }
                const fallbackBtn = respawnBox.querySelector('button, [role="button"], .button');
                if (fallbackBtn && isVisibleElement(fallbackBtn)) {
                    return fallbackBtn;
                }
            }

            const gm2Box = document.getElementById('respawn-gm2');
            if (gm2Box && isVisibleElement(gm2Box)) {
                const buttons = gm2Box.querySelectorAll('button, [role="button"], .button');
                for (const btn of buttons) {
                    if (!isVisibleElement(btn)) continue;
                    const label = normalizeText(btn.textContent);
                    if (label.includes('respawn') || label.includes('play') || label.includes('again')) {
                        return btn;
                    }
                }
            }
            return null;
        }

        function setAutoRespawn(enabled) {
            clearIntervalNamed('respawn');
            if (!enabled || !CONFIG.autoRespawn) return;

            const stepRespawn = () => {
                if (!CONFIG.autoRespawn || isTypingInInput() || document.hidden) return;
                if (Date.now() - state.lastRespawnClickAt < 1000) return;

                const target = findVisibleRespawnTarget();
                if (target) {
                    state.lastRespawnClickAt = Date.now();
                    triggerDomClick(target);
                }
            };

            stepRespawn();
            setIntervalNamed('respawn', stepRespawn, CONFIG.respawnIntervalMs);
        }

        // ==================== AUTO SELECT (CARDS / EVOS / ABILITIES) ====================
        function getCardLabel(item) {
            const labelEl = item.querySelector('.label');
            if (labelEl) {
                return normalizeText(labelEl.textContent);
            }
            const iconEl = item.querySelector('.icon[title]');
            if (iconEl) {
                return normalizeText(iconEl.getAttribute('title'));
            }
            return normalizeText(item.textContent);
        }

        function getFallbackSlotIndex() {
            const titleEl = document.getElementById('select-ability-title');
            const title = normalizeText(titleEl ? titleEl.textContent : '');
            if (title.includes('evolution #1') || title.includes('evolution 1')) {
                return CONFIG.evo1Slot;
            }
            if (title.includes('evolution #2') || title.includes('evolution 2')) {
                return CONFIG.evo2Slot;
            }
            return CONFIG.abilitySlot;
        }

        function findPreferredCardItem() {
            const container = document.getElementById('select-ability');
            if (!container || !isVisibleElement(container)) {
                return null;
            }

            const items = Array.from(container.querySelectorAll('#select-ability-list .item')).filter(
                isVisibleElement
            );
            if (items.length === 0) return null;

            const entries = items.map((item) => ({
                item,
                label: getCardLabel(item),
            }));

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
            if (!CONFIG.autoSelect || document.hidden || isRespawnVisible()) return false;
            if (Date.now() - state.lastSelectClickAt < 500) return false;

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

        // ==================== SHARED UI HELPERS ====================
        function attachDragAndTap(targetEl, moveContainerEl, onTap, options = {}) {
            const enableTouch = Boolean(options.enableTouch);
            const dragThreshold = Number.isFinite(options.dragThreshold) ? options.dragThreshold : 6;
            let activeTouchId = null;
            let mouseDragging = false;
            let moved = false;
            let lastTouchAt = 0;
            let startX = 0;
            let startY = 0;
            let startLeft = 0;
            let startTop = 0;

            function clampPosition(left, top) {
                const maxLeft = Math.max(4, window.innerWidth - moveContainerEl.offsetWidth - 4);
                const maxTop = Math.max(4, window.innerHeight - moveContainerEl.offsetHeight - 4);
                return {
                    left: Math.max(4, Math.min(maxLeft, left)),
                    top: Math.max(4, Math.min(maxTop, top)),
                };
            }

            function beginDrag(clientX, clientY) {
                const rect = moveContainerEl.getBoundingClientRect();
                startX = clientX;
                startY = clientY;
                startLeft = rect.left;
                startTop = rect.top;
                moved = false;
                moveContainerEl.style.left = `${startLeft}px`;
                moveContainerEl.style.top = `${startTop}px`;
                moveContainerEl.style.right = 'auto';
                moveContainerEl.style.bottom = 'auto';
            }

            function updateDrag(clientX, clientY) {
                const dx = clientX - startX;
                const dy = clientY - startY;
                if (Math.hypot(dx, dy) > dragThreshold) {
                    moved = true;
                }
                if (moved) {
                    const pos = clampPosition(startLeft + dx, startTop + dy);
                    moveContainerEl.style.left = `${pos.left}px`;
                    moveContainerEl.style.top = `${pos.top}px`;
                    state.panelPos = pos;
                }
            }

            function finishMouseDrag(triggerTap) {
                if (!mouseDragging) return;
                const wasTap = triggerTap && !moved;
                mouseDragging = false;
                if (wasTap && typeof onTap === 'function') {
                    onTap();
                }
            }

            if (enableTouch) {
                addManagedListener(
                    state.uiCleanups,
                    targetEl,
                    'touchstart',
                    (e) => {
                        if (activeTouchId !== null || e.changedTouches.length === 0) return;
                        const t = e.changedTouches[0];
                        activeTouchId = t.identifier;
                        lastTouchAt = Date.now();
                        mouseDragging = false;
                        beginDrag(t.clientX, t.clientY);
                        e.stopPropagation();
                    },
                    { passive: true }
                );

                addManagedListener(
                    state.uiCleanups,
                    window,
                    'touchmove',
                    (e) => {
                        if (activeTouchId === null) return;
                        for (const t of e.changedTouches) {
                            if (t.identifier === activeTouchId) {
                                lastTouchAt = Date.now();
                                updateDrag(t.clientX, t.clientY);
                                if (moved && e.cancelable) {
                                    e.preventDefault();
                                }
                                break;
                            }
                        }
                    },
                    { passive: false, capture: true }
                );

                const finishTouch = (e, allowTap) => {
                    if (activeTouchId === null) return;
                    for (const t of e.changedTouches) {
                        if (t.identifier === activeTouchId) {
                            const wasTap = allowTap && !moved;
                            activeTouchId = null;
                            lastTouchAt = Date.now();
                            if (allowTap && e.cancelable) {
                                e.preventDefault();
                            }
                            if (wasTap && typeof onTap === 'function') {
                                onTap();
                            }
                            break;
                        }
                    }
                };

                addManagedListener(state.uiCleanups, window, 'touchend', (e) => finishTouch(e, true), {
                    passive: false,
                    capture: true,
                });
                addManagedListener(state.uiCleanups, window, 'touchcancel', (e) => finishTouch(e, false), {
                    passive: true,
                    capture: true,
                });
            }

            addManagedListener(state.uiCleanups, targetEl, 'mousedown', (e) => {
                if (e.button !== 0) return;
                if (enableTouch && Date.now() - lastTouchAt < 500) return;
                mouseDragging = true;
                beginDrag(e.clientX, e.clientY);
                e.preventDefault();
                e.stopPropagation();
            });

            addManagedListener(
                state.uiCleanups,
                window,
                'mousemove',
                (e) => {
                    if (!mouseDragging) return;
                    if (typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
                        finishMouseDrag(false);
                        return;
                    }
                    updateDrag(e.clientX, e.clientY);
                },
                { capture: true }
            );

            addManagedListener(
                state.uiCleanups,
                window,
                'mouseup',
                () => {
                    finishMouseDrag(true);
                },
                { capture: true }
            );

            addManagedListener(state.uiCleanups, window, 'blur', () => {
                activeTouchId = null;
                mouseDragging = false;
            });

            addManagedListener(state.uiCleanups, document, 'visibilitychange', () => {
                if (document.hidden) {
                    activeTouchId = null;
                    mouseDragging = false;
                }
            });
        }

        function getAdvancedSliderSpecs(aimPauseLabel) {
            return [
                { label: aimPauseLabel, key: 'manualOverrideMs', min: 0, max: 3000, step: 100, unit: ' ms' },
                { label: 'Aim lead', key: 'leadMs', min: 0, max: 300, step: 10, unit: ' ms' },
                { label: 'Attack range', key: 'attackRange', min: 200, max: 2500, step: 50, unit: ' px' },
                { label: 'Follow distance', key: 'followDist', min: 100, max: 600, step: 20, unit: ' px' },
                { label: 'Max target range', key: 'maxTargetRange', min: 400, max: 2500, step: 100, unit: ' px' },
                { label: 'Self search radius', key: 'selfSearchRadius', min: 40, max: 300, step: 10, unit: ' px' },
                { label: 'Self fallback radius', key: 'selfRadius', min: 15, max: 150, step: 5, unit: ' px' },
                { label: 'World min scale', key: 'worldMinScale', min: 0.5, max: 5, step: 0.25, unit: 'x' },
                { label: 'Drone size ratio', key: 'droneSizeRatio', min: 0.3, max: 0.9, step: 0.02, unit: 'x' },
                { label: 'Tank min children', key: 'tankMinChildren', min: 1, max: 5, step: 1, unit: '' },
            ];
        }

        function cleanupUI() {
            clearIntervalNamed('diag');
            runCleanupList(state.uiCleanups);
            state.statusEl = null;
            state.syncUi = null;
        }

        function mountUI() {
            if (!document.body || document.getElementById(uiRootId)) return;
            cleanupUI();
            if (typeof adapter.createUI === 'function') {
                adapter.createUI(ctx);
            }
        }

        function ensureUiGuard() {
            if (state.uiObserver) {
                state.uiObserver.disconnect();
            }
            state.uiObserver = new MutationObserver(() => {
                isRespawnVisible(true);
                if (!document.getElementById(uiRootId) && document.body) {
                    mountUI();
                }
            });
            if (document.body) {
                state.uiObserver.observe(document.body, { childList: true });
            }
        }

        function panicStopAll() {
            CONFIG.autoShoot = false;
            CONFIG.autoMove = false;
            CONFIG.autoAim = false;
            CONFIG.autoFollow = false;
            setAutoShoot(false);
            setAutoMove(false);
            updateTargetingLoop();
            input.releaseAll();
            saveSettings();
            if (state.syncUi) state.syncUi();
        }

        // ==================== LIFECYCLE ====================
        function cleanup() {
            for (const name of Array.from(state.intervals.keys())) {
                clearIntervalNamed(name);
            }
            clearAllTimeouts();
            input.releaseAll();
            cleanupUI();
            runCleanupList(state.globalListeners);
            if (state.uiObserver) {
                state.uiObserver.disconnect();
                state.uiObserver = null;
            }
            restorePixiRenderers();
        }

        const ctx = {
            CONFIG,
            state,
            input,
            targeting,
            pageWindow,
            uiRootId,
            addManagedListener,
            isInsideBotUi,
            isTypingInInput,
            recordLastMoveKeys,
            stopGameTouchLeak,
            getZoomScale,
            ensurePixiZoomHook,
            setAutoUpgrade,
            setAutoRespawn,
            setAutoSelect,
            setAutoShoot,
            setAutoMove,
            syncShoot,
            releaseRoamKeys,
            updateTargetingLoop,
            needsTargetingLoop,
            getDiagnosticsText,
            saveSettings,
            clearSavedSettings,
            attachDragAndTap,
            getAdvancedSliderSpecs,
            setIntervalNamed,
            clearIntervalNamed,
            panicStopAll,
        };

        function boot() {
            if (typeof adapter.trackRealInput === 'function') {
                adapter.trackRealInput(ctx);
            }
            mountUI();
            if (typeof adapter.onBoot === 'function') {
                adapter.onBoot(ctx);
            }
            ensureUiGuard();
            ensurePixiZoomHook();

            if (CONFIG.autoUpgrade) setAutoUpgrade(true);
            if (CONFIG.autoRespawn) setAutoRespawn(true);
            if (CONFIG.autoSelect) setAutoSelect(true);
            if (CONFIG.autoShoot) setAutoShoot(true);
            if (CONFIG.autoMove) setAutoMove(true);
            if (needsTargetingLoop()) updateTargetingLoop();

            addManagedListener(state.globalListeners, window, 'blur', () => {
                state.realMoveDown.clear();
                input.releaseAll();
            });
            addManagedListener(state.globalListeners, document, 'visibilitychange', () => {
                if (document.hidden) {
                    state.realMoveDown.clear();
                    input.releaseAll();
                }
            });
            addManagedListener(state.globalListeners, window, 'pagehide', () => input.releaseAll());
            addManagedListener(state.globalListeners, window, 'beforeunload', cleanup);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => scheduleTimeout(boot, 400), { once: true });
        } else {
            scheduleTimeout(boot, 400);
        }

        return { ctx, cleanup };
    }

    const api = { createSuite, DEFAULT_CONFIG, PERSIST };
    rootScope.__CopterAutomationSuiteCore = api;
    if (typeof unsafeWindow !== 'undefined') {
        unsafeWindow.__CopterAutomationSuiteCore = api;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);

(function () {
    'use strict';

    const core =
        (typeof globalThis !== 'undefined' && globalThis.__CopterAutomationSuiteCore) ||
        (typeof unsafeWindow !== 'undefined' && unsafeWindow.__CopterAutomationSuiteCore) ||
        window.__CopterAutomationSuiteCore;

    if (!core || typeof core.createSuite !== 'function') {
        console.error(
            '[Copter suite PC] Shared core not loaded. Include copter-automation-core_v1.js via @require or build standalone bundle with build-copter-suite.js.'
        );
        return;
    }

    core.createSuite({
        storageKey: 'copterSuite.pc.settings.v1',
        uiRootId: 'copter-pc-root',
        stopLeakEvents: [
            'touchstart',
            'touchmove',
            'touchend',
            'touchcancel',
            'pointerdown',
            'pointermove',
            'pointerup',
            'mousedown',
            'mouseup',
            'click',
            'wheel',
            'contextmenu',
        ],
        trackRealInput(ctx) {
            const markManual = (e) => {
                if (e && e.isTrusted && !ctx.isInsideBotUi(e.target)) {
                    ctx.state.lastManualAimAt = Date.now();
                }
            };
            ctx.addManagedListener(ctx.state.globalListeners, window, 'mousemove', markManual, {
                passive: true,
                capture: true,
            });
            ctx.addManagedListener(ctx.state.globalListeners, window, 'mousedown', markManual, {
                passive: true,
                capture: true,
            });
            ctx.addManagedListener(ctx.state.globalListeners, window, 'pointermove', markManual, {
                passive: true,
                capture: true,
            });

            ctx.addManagedListener(
                ctx.state.globalListeners,
                window,
                'keydown',
                (e) => {
                    if (!e || !e.isTrusted || ctx.isTypingInInput()) return;
                    const k = (e.key || '').toLowerCase();
                    if (!ctx.CONFIG.moveKeys.includes(k)) return;
                    ctx.state.realMoveDown.add(k);
                    ctx.recordLastMoveKeys(Array.from(ctx.state.realMoveDown));
                },
                { passive: true, capture: true }
            );
            ctx.addManagedListener(
                ctx.state.globalListeners,
                window,
                'keyup',
                (e) => {
                    if (!e || !e.isTrusted) return;
                    ctx.state.realMoveDown.delete((e.key || '').toLowerCase());
                },
                { passive: true, capture: true }
            );
        },
        getDiagInputLine(ctx) {
            const mouseAgo = ctx.state.lastManualAimAt
                ? ((Date.now() - ctx.state.lastManualAimAt) / 1000).toFixed(1)
                : '-';
            return `Last real mouse: ${mouseAgo}s ago`;
        },
        onBoot(ctx) {
            const { CONFIG, state } = ctx;
            const keyMap = {
                u: () => {
                    CONFIG.autoUpgrade = !CONFIG.autoUpgrade;
                    ctx.setAutoUpgrade(CONFIG.autoUpgrade);
                },
                g: () => {
                    CONFIG.autoRespawn = !CONFIG.autoRespawn;
                    ctx.setAutoRespawn(CONFIG.autoRespawn);
                },
                z: () => {
                    CONFIG.zoomOut = !CONFIG.zoomOut;
                    if (CONFIG.zoomOut) ctx.ensurePixiZoomHook();
                },
                v: () => {
                    CONFIG.autoShoot = !CONFIG.autoShoot;
                    ctx.setAutoShoot(CONFIG.autoShoot);
                },
                b: () => {
                    CONFIG.autoMove = !CONFIG.autoMove;
                    ctx.setAutoMove(CONFIG.autoMove);
                },
                r: () => {
                    CONFIG.autoAim = !CONFIG.autoAim;
                    ctx.updateTargetingLoop();
                },
                t: () => {
                    CONFIG.autoFollow = !CONFIG.autoFollow;
                    ctx.updateTargetingLoop();
                },
                h: () => {
                    state.panelOpen = !state.panelOpen;
                },
                '`': () => {
                    state.panelOpen = !state.panelOpen;
                },
                x: () => {
                    ctx.panicStopAll();
                },
            };

            ctx.addManagedListener(
                state.globalListeners,
                window,
                'keydown',
                (e) => {
                    if (!e || !e.isTrusted || e.repeat) return;
                    if (e.ctrlKey || e.metaKey || e.altKey) return;
                    if (ctx.isTypingInInput()) return;
                    const action = keyMap[(e.key || '').toLowerCase()];
                    if (!action) return;
                    e.preventDefault();
                    action();
                    ctx.saveSettings();
                    if (state.syncUi) state.syncUi();
                },
                { capture: true }
            );
        },
        createUI(ctx) {
            const { CONFIG, state, targeting } = ctx;

            const root = document.createElement('div');
            root.id = ctx.uiRootId;
            const initLeft = state.panelPos ? `${state.panelPos.left}px` : '12px';
            const initTop = state.panelPos ? `${state.panelPos.top}px` : '12px';
            root.style.cssText = [
                'position: fixed',
                `top: ${initTop}`,
                `left: ${initLeft}`,
                'z-index: 999999',
                'font-family: system-ui, -apple-system, Segoe UI, Arial, sans-serif',
                'user-select: none',
            ].join(';');
            ctx.stopGameTouchLeak(root);

            const fab = document.createElement('button');
            fab.id = 'copter-pc-fab';
            fab.type = 'button';
            fab.textContent = 'Bot [H]';
            fab.style.cssText = [
                'display: none',
                'align-items: center',
                'justify-content: center',
                'height: 30px',
                'padding: 4px 12px',
                'border-radius: 15px',
                'background: rgba(15, 18, 25, 0.9)',
                'color: #e6edf3',
                'border: 1px solid rgba(255, 255, 255, 0.25)',
                'font-size: 12px',
                'font-weight: 600',
                'box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45)',
                'cursor: pointer',
            ].join(';');

            const panel = document.createElement('div');
            panel.id = 'copter-pc-panel';
            panel.style.cssText = [
                'display: flex',
                'flex-direction: column',
                'background: rgba(15, 18, 25, 0.92)',
                'color: #e6edf3',
                'border: 1px solid rgba(255, 255, 255, 0.18)',
                'border-radius: 8px',
                'padding: 8px 10px',
                'font-size: 12px',
                'line-height: 1.3',
                'width: 266px',
                'max-height: 85vh',
                'overflow-y: auto',
                'box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5)',
            ].join(';');

            const header = document.createElement('div');
            header.style.cssText =
                'display: flex; align-items: center; justify-content: space-between; font-weight: 700; margin-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.14); padding-bottom: 5px;';

            const title = document.createElement('span');
            title.textContent = 'Copter.io PC';
            title.style.cssText = 'flex: 1; cursor: move; padding-right: 6px;';

            const btnCss = [
                'background: rgba(255, 255, 255, 0.12)',
                'color: #e6edf3',
                'border: 1px solid rgba(255, 255, 255, 0.2)',
                'border-radius: 5px',
                'padding: 3px 8px',
                'font-size: 11px',
                'cursor: pointer',
            ].join(';');

            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.textContent = 'Stop [X]';
            stopBtn.style.cssText = btnCss + ';margin-right: 4px;';

            const hideBtn = document.createElement('button');
            hideBtn.type = 'button';
            hideBtn.textContent = 'Hide [H]';
            hideBtn.style.cssText = btnCss;

            header.appendChild(title);
            header.appendChild(stopBtn);
            header.appendChild(hideBtn);
            panel.appendChild(header);

            const body = document.createElement('div');
            body.style.cssText = 'display: flex; flex-direction: column; gap: 3px;';

            const controls = [
                { key: 'autoUpgrade', label: 'Auto Upgrade', hotkey: 'U', onChange: (v) => ctx.setAutoUpgrade(v) },
                { key: 'autoRespawn', label: 'Auto Respawn', hotkey: 'G', onChange: (v) => ctx.setAutoRespawn(v) },
                { key: 'autoSelect', label: 'Auto Select', hotkey: '', onChange: (v) => ctx.setAutoSelect(v) },
                {
                    key: 'zoomOut',
                    label: 'Zoom Out',
                    hotkey: 'Z',
                    onChange: (v) => {
                        if (v) ctx.ensurePixiZoomHook();
                    },
                },
                { key: 'autoShoot', label: 'Auto Shoot', hotkey: 'V', onChange: (v) => ctx.setAutoShoot(v) },
                { key: 'autoMove', label: 'Auto Move', hotkey: 'B', onChange: (v) => ctx.setAutoMove(v) },
                { key: 'autoAim', label: 'Auto Aim', hotkey: 'R', onChange: () => ctx.updateTargetingLoop() },
                { key: 'autoFollow', label: 'Follow Nearest', hotkey: 'T', onChange: () => ctx.updateTargetingLoop() },
            ];

            const checkboxByKey = new Map();

            for (const ctrl of controls) {
                const row = document.createElement('label');
                row.style.cssText =
                    'display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; cursor: pointer;';

                const left = document.createElement('span');
                left.style.cssText = 'display: inline-flex; align-items: center; gap: 6px;';
                left.textContent = ctrl.label;
                if (ctrl.hotkey) {
                    const badge = document.createElement('kbd');
                    badge.textContent = ctrl.hotkey;
                    badge.style.cssText =
                        'font-size: 10px; padding: 0 4px; border-radius: 3px; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.2); font-family: monospace;';
                    left.appendChild(badge);
                }

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = Boolean(CONFIG[ctrl.key]);
                checkbox.style.cssText = 'width: 15px; height: 15px; cursor: pointer; margin: 0;';
                checkbox.addEventListener('change', () => {
                    CONFIG[ctrl.key] = checkbox.checked;
                    ctrl.onChange(checkbox.checked);
                    ctx.saveSettings();
                    checkbox.blur();
                });
                checkboxByKey.set(ctrl.key, checkbox);

                row.appendChild(left);
                row.appendChild(checkbox);
                body.appendChild(row);

                if (ctrl.key === 'zoomOut') {
                    const zoomRow = document.createElement('div');
                    zoomRow.style.cssText =
                        'display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px 3px;';

                    const zoomSlider = document.createElement('input');
                    zoomSlider.type = 'range';
                    zoomSlider.min = String(CONFIG.minZoomOutScale);
                    zoomSlider.max = String(CONFIG.maxZoomOutScale);
                    zoomSlider.step = '0.01';
                    zoomSlider.value = String(ctx.getZoomScale());
                    zoomSlider.style.cssText = 'flex: 1; height: 18px; cursor: pointer;';

                    const zoomValue = document.createElement('span');
                    zoomValue.textContent = `${ctx.getZoomScale().toFixed(2)}x`;
                    zoomValue.style.cssText = 'font-size: 11px; opacity: 0.85; min-width: 34px; text-align: right;';

                    zoomSlider.addEventListener('input', () => {
                        CONFIG.zoomOutScale = parseFloat(zoomSlider.value);
                        zoomValue.textContent = `${ctx.getZoomScale().toFixed(2)}x`;
                        ctx.saveSettings();
                    });
                    zoomSlider.addEventListener('change', () => zoomSlider.blur());

                    zoomRow.appendChild(zoomSlider);
                    zoomRow.appendChild(zoomValue);
                    body.appendChild(zoomRow);
                }
            }

            // ---- Who & When to attack + No-target movement ----
            const whoBox = document.createElement('div');
            whoBox.style.cssText =
                'display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 0 2px; border-top: 1px solid rgba(255,255,255,0.1); margin-top: 2px;';
            for (const item of [
                { key: 'attackPlayers', label: 'Player' },
                { key: 'attackTanks', label: 'Tank' },
                { key: 'attackDrones', label: 'Drone' },
            ]) {
                const chip = document.createElement('label');
                chip.style.cssText = 'display: inline-flex; align-items: center; gap: 4px; cursor: pointer;';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = Boolean(CONFIG[item.key]);
                cb.style.cssText = 'width: 14px; height: 14px; margin: 0; cursor: pointer;';
                cb.addEventListener('change', () => {
                    CONFIG[item.key] = cb.checked;
                    ctx.saveSettings();
                    cb.blur();
                });
                checkboxByKey.set(item.key, cb);
                const lbl = document.createElement('span');
                lbl.textContent = item.label;
                chip.appendChild(cb);
                chip.appendChild(lbl);
                whoBox.appendChild(chip);
            }
            body.appendChild(whoBox);

            const selectCss =
                'background: #1b2230; color: #e6edf3; border: 1px solid rgba(255,255,255,0.22); border-radius: 5px; padding: 2px 6px; font-size: 11px; cursor: pointer;';

            function addSelectRow(labelText, key, options, onChange) {
                const row = document.createElement('div');
                row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 6px;';
                const lbl = document.createElement('span');
                lbl.textContent = labelText;
                const sel = document.createElement('select');
                sel.style.cssText = selectCss;
                for (const opt of options) {
                    const o = document.createElement('option');
                    o.value = opt.id;
                    o.textContent = opt.label;
                    sel.appendChild(o);
                }
                sel.value = CONFIG[key];
                sel.addEventListener('change', () => {
                    CONFIG[key] = sel.value;
                    if (typeof onChange === 'function') onChange(sel.value);
                    ctx.saveSettings();
                    sel.blur();
                });
                row.appendChild(lbl);
                row.appendChild(sel);
                body.appendChild(row);
                return sel;
            }

            const prioSel = addSelectRow('Priority', 'targetPriority', [
                { id: 'type', label: 'Player > Tank > Drone' },
                { id: 'nearest', label: 'Nearest' },
            ]);
            const attackSel = addSelectRow(
                'Attack when',
                'attackWhen',
                [
                    { id: 'always', label: 'Always' },
                    { id: 'inRange', label: 'In range' },
                    { id: 'hasTarget', label: 'Has target' },
                    { id: 'aimed', label: 'When aimed' },
                ],
                () => {
                    ctx.updateTargetingLoop();
                    if (CONFIG.autoShoot) ctx.syncShoot();
                }
            );
            const noTargetSel = addSelectRow(
                'No target',
                'noTargetMove',
                [
                    { id: 'random', label: 'Random move' },
                    { id: 'lastKeys', label: 'Last keys (1-2)' },
                    { id: 'stop', label: 'Stop' },
                ],
                () => {
                    if (CONFIG.noTargetMove === 'stop') ctx.releaseRoamKeys();
                }
            );

            const status = document.createElement('div');
            status.style.cssText = 'font-size: 11px; opacity: 0.85; margin-top: 3px; word-break: break-word;';
            status.textContent = 'Off';
            state.statusEl = status;
            body.appendChild(status);

            // ---- Advanced ----
            const advToggle = document.createElement('button');
            advToggle.type = 'button';
            advToggle.style.cssText = btnCss + ';margin-top: 4px;';
            const adv = document.createElement('div');
            adv.style.cssText = 'display: none; flex-direction: column; gap: 4px; margin-top: 4px;';

            const backoffRow = document.createElement('label');
            backoffRow.style.cssText =
                'display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; cursor: pointer;';
            const backoffSpan = document.createElement('span');
            backoffSpan.textContent = 'Follow backoff';
            const backoffCheck = document.createElement('input');
            backoffCheck.type = 'checkbox';
            backoffCheck.checked = Boolean(CONFIG.followBackoff);
            backoffCheck.style.cssText = 'width: 14px; height: 14px; cursor: pointer; margin: 0;';
            backoffCheck.addEventListener('change', () => {
                CONFIG.followBackoff = backoffCheck.checked;
                ctx.saveSettings();
                backoffCheck.blur();
            });
            backoffRow.appendChild(backoffSpan);
            backoffRow.appendChild(backoffCheck);
            adv.appendChild(backoffRow);

            for (const spec of ctx.getAdvancedSliderSpecs('Aim pause after mouse')) {
                const wrap = document.createElement('div');
                wrap.style.cssText = 'display: flex; flex-direction: column; gap: 1px;';
                const top = document.createElement('div');
                top.style.cssText = 'display: flex; justify-content: space-between; font-size: 11px;';
                const name = document.createElement('span');
                name.textContent = spec.label;
                const val = document.createElement('span');
                val.style.opacity = '0.85';
                const slider = document.createElement('input');
                slider.type = 'range';
                slider.min = String(spec.min);
                slider.max = String(spec.max);
                slider.step = String(spec.step);
                slider.value = String(CONFIG[spec.key]);
                slider.style.cssText = 'width: 100%; height: 18px; cursor: pointer;';
                const show = () => {
                    val.textContent = `${CONFIG[spec.key]}${spec.unit}`;
                };
                slider.addEventListener('input', () => {
                    CONFIG[spec.key] = parseFloat(slider.value);
                    show();
                    ctx.saveSettings();
                });
                slider.addEventListener('change', () => slider.blur());
                show();
                top.appendChild(name);
                top.appendChild(val);
                wrap.appendChild(top);
                wrap.appendChild(slider);
                adv.appendChild(wrap);
            }

            const layerBtn = document.createElement('button');
            layerBtn.type = 'button';
            layerBtn.style.cssText = btnCss;
            const refreshLayerBtn = () => {
                layerBtn.textContent = Number.isInteger(CONFIG.enemyLayerIndex)
                    ? `Copter layer: ${CONFIG.enemyLayerIndex} (click to cycle)`
                    : 'Copter layer: auto (click to cycle)';
            };
            layerBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const count = state.worldStage && state.worldStage.children ? state.worldStage.children.length : 0;
                if (!count) return;
                if (!Number.isInteger(CONFIG.enemyLayerIndex)) CONFIG.enemyLayerIndex = 0;
                else if (CONFIG.enemyLayerIndex + 1 >= count) CONFIG.enemyLayerIndex = null;
                else CONFIG.enemyLayerIndex += 1;
                targeting.layerIdx = null;
                targeting.self = null;
                ctx.saveSettings();
                refreshLayerBtn();
                layerBtn.blur();
            });
            refreshLayerBtn();
            adv.appendChild(layerBtn);

            const diag = document.createElement('pre');
            diag.style.cssText =
                'margin: 3px 0 0; font: 10.5px/1.35 monospace; white-space: pre-wrap; word-break: break-word; opacity: 0.9;';
            adv.appendChild(diag);

            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.style.cssText = btnCss;
            resetBtn.textContent = 'Clear saved settings';
            resetBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                ctx.clearSavedSettings();
                resetBtn.textContent = 'Cleared - reload page to apply';
            });
            adv.appendChild(resetBtn);

            function refreshDiag() {
                try {
                    diag.textContent = ctx.getDiagnosticsText();
                } catch (err) {
                    diag.textContent = `Diagnostics error: ${err && err.message}`;
                }
            }

            function syncAdvanced() {
                advToggle.textContent = state.advOpen ? 'Advanced \u25B4' : 'Advanced \u25BE';
                adv.style.display = state.advOpen ? 'flex' : 'none';
                ctx.clearIntervalNamed('diag');
                if (state.advOpen) {
                    refreshDiag();
                    ctx.setIntervalNamed('diag', refreshDiag, 500);
                }
            }
            advToggle.addEventListener('click', (e) => {
                e.stopPropagation();
                state.advOpen = !state.advOpen;
                syncAdvanced();
                advToggle.blur();
            });
            syncAdvanced();

            body.appendChild(advToggle);
            body.appendChild(adv);
            panel.appendChild(body);
            root.appendChild(fab);
            root.appendChild(panel);
            document.body.appendChild(root);

            function keepOnScreen() {
                const r = root.getBoundingClientRect();
                if (!root.style.left || root.style.left === 'auto') return;
                const left = Math.max(4, Math.min(window.innerWidth - r.width - 4, r.left));
                const top = Math.max(4, Math.min(window.innerHeight - r.height - 4, r.top));
                root.style.left = `${left}px`;
                root.style.top = `${top}px`;
                state.panelPos = { left, top };
            }

            function syncVisibility() {
                panel.style.display = state.panelOpen ? 'flex' : 'none';
                fab.style.display = state.panelOpen ? 'none' : 'inline-flex';
                keepOnScreen();
            }

            state.syncUi = () => {
                for (const [k, cb] of checkboxByKey.entries()) {
                    cb.checked = Boolean(CONFIG[k]);
                }
                backoffCheck.checked = Boolean(CONFIG.followBackoff);
                prioSel.value = CONFIG.targetPriority;
                attackSel.value = CONFIG.attackWhen;
                noTargetSel.value = CONFIG.noTargetMove;
                syncVisibility();
            };

            ctx.addManagedListener(state.uiCleanups, window, 'resize', keepOnScreen);

            hideBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                state.panelOpen = false;
                syncVisibility();
            });

            stopBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                ctx.panicStopAll();
                stopBtn.blur();
            });

            ctx.attachDragAndTap(title, root, null, { enableTouch: false, dragThreshold: 5 });
            ctx.attachDragAndTap(
                fab,
                root,
                () => {
                    state.panelOpen = true;
                    syncVisibility();
                },
                { enableTouch: false, dragThreshold: 5 }
            );

            syncVisibility();
        },
    });
})();
