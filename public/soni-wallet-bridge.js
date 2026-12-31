(function () {
    const STORAGE_PREFIX = 'soniexchange_bal_';
    const EXP_PREFIX = 'soniexchange_exp_';
    const WALLET_CACHE_PREFIX = 'soni_wallet_state_';
    const ACTIVE_USER_KEY = 'soni_active_user';
    const MAIN_WALLET_API_BASE = 'https://soniexchange-1.onrender.com';
    const EXP_BLOCK_MSG = 'Aapke Exp laga hua hai, jab tak settle na ho jaaye tab tak nayi bet nahi lag sakti.';
    const SETTLE_GRACE_MS = 6000;

    function getApiBase() {
        const custom = (typeof window !== 'undefined')
            ? (window.SONI_WALLET_API_BASE || window.WALLET_API_BASE)
            : '';
        if (typeof custom === 'string' && custom.trim()) {
            return custom.trim().replace(/\/+$/, '');
        }
        return MAIN_WALLET_API_BASE;
    }

    function cleanUsername(u) {
        const raw = String(u || '').trim();
        return raw || 'Client';
    }

    function round2(n) {
        const num = Number(n);
        if (!Number.isFinite(num)) return 0;
        return Number(Math.max(0, num).toFixed(2));
    }

    function formatPts(n) {
        const val = round2(n);
        return Number.isInteger(val)
            ? val.toLocaleString('en-IN')
            : val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function getQueryParam(name) {
        try {
            return new URLSearchParams(window.location.search).get(name);
        } catch (_) {
            return null;
        }
    }

    function detectInitialUser() {
        const qUser = getQueryParam('user') || getQueryParam('username');
        if (qUser && qUser.trim()) {
            const u = cleanUsername(qUser);
            try { localStorage.setItem(ACTIVE_USER_KEY, u); } catch (_) {}
            return u;
        }
        try {
            const savedUser = localStorage.getItem(ACTIVE_USER_KEY);
            if (savedUser && savedUser.trim()) {
                return cleanUsername(savedUser);
            }
        } catch (_) {}
        return 'Client';
    }

    function readStoredBalance(user) {
        const u = cleanUsername(user).toLowerCase();
        try {
            const localVal = Number(localStorage.getItem(STORAGE_PREFIX + u));
            if (Number.isFinite(localVal) && localVal >= 0) return round2(localVal);

            const fallbackPts = Number(localStorage.getItem('soniexchange_pts_' + u));
            if (Number.isFinite(fallbackPts) && fallbackPts >= 0) return round2(fallbackPts);

            const globalPts = Number(localStorage.getItem('userPoints') || localStorage.getItem('points'));
            if (Number.isFinite(globalPts) && globalPts >= 0) return round2(globalPts);
        } catch (_) {}

        const qPts = getQueryParam('points');
        const qBal = getQueryParam('balance');
        const rawParam = qPts !== null && qPts !== '' ? qPts : qBal;
        if (rawParam !== null && rawParam !== '' && Number.isFinite(Number(rawParam)) && Number(rawParam) >= 0) {
            return round2(rawParam);
        }

        return 0;
    }

    function readStoredExposure(user) {
        const u = cleanUsername(user).toLowerCase();
        try {
            const expVal = Number(localStorage.getItem(EXP_PREFIX + u));
            if (Number.isFinite(expVal) && expVal >= 0) return round2(expVal);
        } catch (_) {}
        const qExp = getQueryParam('exposure');
        if (qExp !== null && qExp !== '' && Number.isFinite(Number(qExp)) && Number(qExp) >= 0) {
            return round2(qExp);
        }
        return 0;
    }

    let currentUser = detectInitialUser();
    let currentBalance = readStoredBalance(currentUser);
    let currentExposure = readStoredExposure(currentUser);
    let lastMutationAt = 0;
    let settleGraceUntil = 0;
    let isMutating = false;
    const listeners = new Set();

    function getAvailableMargin() {
        return round2(currentBalance - currentExposure);
    }

    function getSnapshot() {
        return {
            username: currentUser,
            balance: currentBalance,
            exposure: currentExposure,
            availableMargin: getAvailableMargin(),
            points: currentBalance
        };
    }

    function applyCommonDomElements(snapshot) {
        if (typeof document === 'undefined') return;
        const balText = formatPts(snapshot.balance);
        const expText = formatPts(snapshot.exposure);

        ['balanceVal', 'userBalance', 'walletBalance', 'pointsVal', 'userPointsVal', 'headerBalance'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = balText;
        });
        document.querySelectorAll('[data-wallet-balance]').forEach((el) => {
            el.textContent = balText;
        });

        ['expVal', 'exposureVal', 'userExposureVal', 'headerExposure'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = expText;
        });
        document.querySelectorAll('[data-wallet-exposure]').forEach((el) => {
            el.textContent = expText;
        });

        ['userIdText', 'headerUser', 'walletUser'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && snapshot.username) el.textContent = snapshot.username;
        });
    }

    function notifyListeners() {
        const snapshot = getSnapshot();
        applyCommonDomElements(snapshot);
        listeners.forEach((fn) => {
            try { fn(snapshot); } catch (_) {}
        });
        try {
            window.dispatchEvent(new CustomEvent('soniwallet:change', { detail: snapshot }));
        } catch (_) {}
        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'EXCHANGE_USER', ...snapshot }, '*');
            }
        } catch (_) {}
    }

    function saveLocalState(shouldNotify = true) {
        currentBalance = round2(currentBalance);
        currentExposure = round2(currentExposure);

        const keyLow = currentUser.toLowerCase();
        try {
            localStorage.setItem(ACTIVE_USER_KEY, currentUser);
            localStorage.setItem(STORAGE_PREFIX + keyLow, currentBalance.toFixed(2));
            localStorage.setItem('soniexchange_pts_' + keyLow, currentBalance.toFixed(2));
            localStorage.setItem(EXP_PREFIX + keyLow, currentExposure.toFixed(2));
            localStorage.setItem('userPoints', currentBalance.toFixed(2));
            localStorage.setItem('points', currentBalance.toFixed(2));
            localStorage.setItem(WALLET_CACHE_PREFIX + keyLow, JSON.stringify({
                username: currentUser,
                balance: currentBalance,
                exposure: currentExposure,
                updatedAt: Date.now()
            }));
        } catch (_) {}

        const exitLink = document.getElementById('dx-exit-link');
        if (exitLink) {
            exitLink.href = `/dashboard?user=${encodeURIComponent(currentUser)}&points=${encodeURIComponent(currentBalance.toFixed(2))}&exposure=${encodeURIComponent(currentExposure.toFixed(2))}`;
        }

        if (shouldNotify) notifyListeners();
    }

    function applyServerWallet(wallet, mutationTimestamp = 0, options = {}) {
        if (!wallet || typeof wallet !== 'object') return;
        if (mutationTimestamp && mutationTimestamp < lastMutationAt) return;

        const isRefresh = Boolean(options.isRefresh);
        const inSettleGrace = isRefresh && Date.now() < settleGraceUntil;

        if (wallet.balance !== undefined && wallet.balance !== null && Number.isFinite(Number(wallet.balance))) {
            const srvBal = round2(wallet.balance);
            if (!inSettleGrace || srvBal >= currentBalance) {
                currentBalance = srvBal;
            }
        } else if (wallet.points !== undefined && wallet.points !== null && Number.isFinite(Number(wallet.points))) {
            const srvPts = round2(wallet.points);
            if (!inSettleGrace || srvPts >= currentBalance) {
                currentBalance = srvPts;
            }
        }

        if (wallet.exposure !== undefined && wallet.exposure !== null && Number.isFinite(Number(wallet.exposure))) {
            const srvExp = round2(wallet.exposure);
            if (!inSettleGrace || srvExp === 0) {
                currentExposure = srvExp;
            }
        }
        saveLocalState(true);
    }

    async function postWalletAction(routePath, payload, mutationTimestamp, opts = {}) {
        isMutating = true;
        try {
            const res = await fetch(`${getApiBase()}${routePath}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => null);
            if (!data) return null;
            if (data.success && data.wallet) {
                applyServerWallet(data.wallet, mutationTimestamp, opts);
            }
            return data;
        } catch (_) {
            return null;
        } finally {
            isMutating = false;
        }
    }

    async function refreshFromServer(targetUser) {
        if (isMutating) return getSnapshot();
        const u = cleanUsername(targetUser || currentUser);
        const startedAt = Date.now();
        try {
            const res = await fetch(`${getApiBase()}/api/wallet/${encodeURIComponent(u)}?t=${startedAt}`, {
                cache: 'no-store'
            });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && data.success && data.wallet) {
                currentUser = u;
                applyServerWallet(data.wallet, 0, { isRefresh: true });
                return data.wallet;
            }
        } catch (_) {}
        return null;
    }

    async function setUserAndBalance(user, balanceVal, exposureVal, options = {}) {
        const nextUser = cleanUsername(user || currentUser);
        const userChanged = nextUser.toLowerCase() !== currentUser.toLowerCase();
        currentUser = nextUser;

        if (userChanged && (balanceVal === undefined || balanceVal === null)) {
            currentBalance = readStoredBalance(currentUser);
            currentExposure = readStoredExposure(currentUser);
        }

        if (typeof balanceVal === 'number' && Number.isFinite(balanceVal) && balanceVal >= 0) {
            currentBalance = round2(balanceVal);
        }
        if (typeof exposureVal === 'number' && Number.isFinite(exposureVal) && exposureVal >= 0) {
            currentExposure = round2(exposureVal);
            if (currentExposure === 0) {
                settleGraceUntil = Date.now() + SETTLE_GRACE_MS;
            }
        }

        saveLocalState(true);

        if (options.syncServer !== false) {
            const ts = Date.now();
            lastMutationAt = ts;
            await postWalletAction('/api/wallet/sync', {
                username: currentUser,
                balance: currentBalance,
                exposure: currentExposure,
                force: Boolean(options.force)
            }, ts);
        }

        return getSnapshot();
    }

    async function bet(amount, meta = {}) {
        const amt = round2(amount);
        if (amt <= 0) {
            return {
                ok: false,
                reason: 'INVALID_AMOUNT',
                message: 'Invalid bet amount',
                ...getSnapshot()
            };
        }

        const avail = getAvailableMargin();
        if (avail < amt) {
            return {
                ok: false,
                code: 'EXPOSURE_LIMIT_REACHED',
                reason: 'EXPOSURE_LIMIT_REACHED',
                message: EXP_BLOCK_MSG,
                ...getSnapshot()
            };
        }

        const ts = Date.now();
        lastMutationAt = ts;
        settleGraceUntil = 0;
        currentExposure = round2(currentExposure + amt);
        saveLocalState(true);

        const resp = await postWalletAction('/api/wallet/bet', {
            username: currentUser,
            amount: amt,
            game: meta.game || 'GAME',
            roundId: meta.roundId || '',
            betKey: meta.betKey || '',
            side: meta.side || 'BACK'
        }, ts);

        if (resp && resp.success === false) {
            if (resp.wallet) {
                applyServerWallet(resp.wallet, ts + 1);
            } else {
                currentExposure = round2(currentExposure - amt);
                saveLocalState(true);
            }
            return {
                ok: false,
                code: resp.code || 'EXPOSURE_LIMIT_REACHED',
                reason: resp.code || 'BET_REJECTED',
                message: resp.message || EXP_BLOCK_MSG,
                ...getSnapshot()
            };
        }

        return { ok: true, ...getSnapshot() };
    }

    async function settle(options = {}) {
        const payout = round2(options.payout || 0);
        const lossAmount = round2(options.lossAmount || 0);
        const stakeReleased = round2(options.stakeReleased || 0);
        const releaseAll = Boolean(options.releaseAll);

        const ts = Date.now();
        lastMutationAt = ts;

        const effectiveRelease = releaseAll
            ? currentExposure
            : (stakeReleased > 0 ? Math.min(currentExposure, stakeReleased) : Math.min(currentExposure, lossAmount || payout));

        currentExposure = round2(currentExposure - effectiveRelease);
        if (releaseAll || currentExposure === 0) {
            currentExposure = 0;
            settleGraceUntil = Date.now() + SETTLE_GRACE_MS;
        }
        saveLocalState(true);

        const resp = await postWalletAction('/api/wallet/settle', {
            username: currentUser,
            result: options.result || (payout > 0 ? 'WIN' : (lossAmount > 0 ? 'LOSS' : 'RELEASE')),
            payout,
            lossAmount,
            stakeReleased: effectiveRelease,
            releaseAll,
            game: (options.meta && options.meta.game) || options.game || 'GAME',
            roundId: (options.meta && options.meta.roundId) || options.roundId || ''
        }, ts, { isRefresh: releaseAll });

        // Server ne wallet return kiya toh applyServerWallet already balance set kar chuka hai.
        // Sirf offline/failed response par fallback apply karo taaki double-credit na ho.
        const serverUpdatedBalance = Boolean(
            resp && resp.success && resp.wallet &&
            (resp.wallet.balance !== undefined || resp.wallet.points !== undefined)
        );

        if (!serverUpdatedBalance) {
            if (payout > 0) {
                currentBalance = round2(currentBalance + payout);
            } else if (lossAmount > 0) {
                currentBalance = round2(currentBalance - lossAmount);
            }
        }

        if (releaseAll || currentExposure === 0) {
            currentExposure = 0;
            settleGraceUntil = Date.now() + SETTLE_GRACE_MS;
        }
        saveLocalState(true);

        return { ok: true, serverResponse: resp, ...getSnapshot() };
    }

    async function win(payoutAmount, stakeReleased = 0, meta = {}) {
        return settle({
            result: 'WIN',
            payout: round2(payoutAmount),
            lossAmount: 0,
            stakeReleased: round2(stakeReleased),
            releaseAll: Boolean(meta.releaseAll),
            meta
        });
    }

    async function loss(lossAmt = 0, stakeReleased = 0, meta = {}) {
        const resolvedLoss = round2(lossAmt);
        const resolvedRelease = stakeReleased > 0 ? round2(stakeReleased) : resolvedLoss;

        return settle({
            result: 'LOSS',
            payout: 0,
            lossAmount: resolvedLoss,
            stakeReleased: resolvedRelease,
            releaseAll: Boolean(meta.releaseAll),
            meta
        });
    }

    async function clearExposure(meta = {}) {
        return settle({
            result: 'CLEAR_EXPOSURE',
            payout: 0,
            lossAmount: 0,
            stakeReleased: currentExposure,
            releaseAll: true,
            meta
        });
    }

    window.addEventListener('storage', (e) => {
        if (!e || !e.key) return;
        const keyLow = currentUser.toLowerCase();
        if (e.key === STORAGE_PREFIX + keyLow && e.newValue !== null) {
            const val = Number(e.newValue);
            if (Number.isFinite(val) && val >= 0 && round2(val) !== currentBalance) {
                currentBalance = round2(val);
                saveLocalState(true);
            }
        } else if (e.key === EXP_PREFIX + keyLow && e.newValue !== null) {
            const val = Number(e.newValue);
            if (Number.isFinite(val) && val >= 0 && round2(val) !== currentExposure) {
                currentExposure = round2(val);
                saveLocalState(true);
            }
        }
    });

    window.addEventListener('pageshow', () => {
        refreshFromServer(currentUser);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', () => {
            applyCommonDomElements(getSnapshot());
        });
    }

    saveLocalState(true);
    refreshFromServer(currentUser);

    window.SoniWallet = {
        EXP_BLOCK_MSG,
        getUser: () => currentUser,
        getBalance: () => currentBalance,
        getExposure: () => currentExposure,
        getAvailableMargin,
        getState: getSnapshot,
        setUserAndBalance,
        refreshFromServer,
        bet,
        settle,
        win,
        loss,
        clearExposure,
        subscribe: (fn) => {
            listeners.add(fn);
            try {
                fn(getSnapshot());
            } catch (_) {}
            return () => listeners.delete(fn);
        }
    };
})();
