(function () {
    const STORAGE_PREFIX = 'soniexchange_bal_';
    const EXP_PREFIX = 'soniexchange_exp_';
    const WALLET_CACHE_PREFIX = 'soni_wallet_state_';
    const ACTIVE_USER_KEY = 'soni_active_user';
    const DEFAULT_API_BASE = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin.startsWith('http'))
        ? window.location.origin
        : 'https://soniexchange-1.onrender.com';

    function getApiBase() {
        const custom = (typeof window !== 'undefined')
            ? (window.SONI_WALLET_API_BASE || window.WALLET_API_BASE)
            : '';
        if (typeof custom === 'string' && custom.trim()) {
            return custom.trim().replace(/\/+$/, '');
        }
        return DEFAULT_API_BASE;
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
        const qPts = getQueryParam('points');
        const qBal = getQueryParam('balance');
        const rawParam = qPts !== null && qPts !== '' ? qPts : qBal;

        if (rawParam !== null && rawParam !== '' && Number.isFinite(Number(rawParam)) && Number(rawParam) >= 0) {
            const val = round2(rawParam);
            try { localStorage.setItem(STORAGE_PREFIX + u, val.toFixed(2)); } catch (_) {}
            return val;
        }

        try {
            const localVal = Number(localStorage.getItem(STORAGE_PREFIX + u));
            if (Number.isFinite(localVal) && localVal >= 0) return round2(localVal);

            const fallbackPts = Number(localStorage.getItem('soniexchange_pts_' + u));
            if (Number.isFinite(fallbackPts) && fallbackPts >= 0) return round2(fallbackPts);

            const globalPts = Number(localStorage.getItem('userPoints') || localStorage.getItem('points'));
            if (Number.isFinite(globalPts) && globalPts >= 0) return round2(globalPts);
        } catch (_) {}

        return 0;
    }

    function readStoredExposure(user) {
        const u = cleanUsername(user).toLowerCase();
        const qExp = getQueryParam('exposure');
        if (qExp !== null && qExp !== '' && Number.isFinite(Number(qExp)) && Number(qExp) >= 0) {
            return round2(qExp);
        }
        try {
            const expVal = Number(localStorage.getItem(EXP_PREFIX + u));
            if (Number.isFinite(expVal) && expVal >= 0) return round2(expVal);
        } catch (_) {}
        return 0;
    }

    let currentUser = detectInitialUser();
    let currentBalance = readStoredBalance(currentUser);
    let currentExposure = readStoredExposure(currentUser);
    let lastMutationAt = 0;
    let isMutating = false;
    const listeners = new Set();

    function notifyListeners() {
        const snapshot = {
            username: currentUser,
            balance: currentBalance,
            exposure: currentExposure,
            points: currentBalance
        };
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
            exitLink.href = `/dashboard?user=${encodeURIComponent(currentUser)}&points=${encodeURIComponent(currentBalance.toFixed(2))}`;
        }

        if (shouldNotify) notifyListeners();
    }

    function applyServerWallet(wallet, mutationTimestamp = 0) {
        if (!wallet || typeof wallet !== 'object') return;
        if (mutationTimestamp && mutationTimestamp < lastMutationAt) return;

        if (typeof wallet.balance === 'number' && Number.isFinite(wallet.balance)) {
            currentBalance = round2(wallet.balance);
        }
        if (typeof wallet.exposure === 'number' && Number.isFinite(wallet.exposure)) {
            currentExposure = round2(wallet.exposure);
        }
        saveLocalState(true);
    }

    async function postWalletAction(routePath, payload, mutationTimestamp) {
        isMutating = true;
        try {
            const res = await fetch(`${getApiBase()}${routePath}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && data.success && data.wallet) {
                applyServerWallet(data.wallet, mutationTimestamp);
            }
            return data;
        } catch (_) {
            return null;
        } finally {
            isMutating = false;
        }
    }

    async function refreshFromServer(targetUser) {
        if (isMutating) {
            return {
                username: currentUser,
                balance: currentBalance,
                exposure: currentExposure
            };
        }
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
                applyServerWallet(data.wallet, startedAt);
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

        return { username: currentUser, balance: currentBalance, exposure: currentExposure };
    }

    async function bet(amount, meta = {}) {
        const amt = round2(amount);
        if (amt <= 0) {
            return { ok: false, reason: 'INVALID_AMOUNT', balance: currentBalance, exposure: currentExposure };
        }
        if (currentBalance < amt) {
            return { ok: false, reason: 'INSUFFICIENT_BALANCE', balance: currentBalance, exposure: currentExposure };
        }

        const ts = Date.now();
        lastMutationAt = ts;
        currentBalance = round2(currentBalance - amt);
        currentExposure = round2(currentExposure + amt);
        saveLocalState(true);

        const resp = await postWalletAction('/api/wallet/bet', {
            username: currentUser,
            amount: amt,
            game: meta.game || 'GAME',
            roundId: meta.roundId || '',
            betKey: meta.betKey || ''
        }, ts);

        if (resp && resp.success === false && resp.wallet) {
            applyServerWallet(resp.wallet, ts + 1);
            return { ok: false, reason: resp.message || 'BET_REJECTED', balance: currentBalance, exposure: currentExposure };
        }

        return { ok: true, balance: currentBalance, exposure: currentExposure };
    }

    async function win(payoutAmount, stakeReleased = 0, meta = {}) {
        const winAmt = round2(payoutAmount);
        const releaseAmt = round2(stakeReleased);

        const ts = Date.now();
        lastMutationAt = ts;
        currentBalance = round2(currentBalance + winAmt);
        currentExposure = meta.releaseAll ? 0 : round2(currentExposure - releaseAmt);
        saveLocalState(true);

        await postWalletAction('/api/wallet/settle', {
            username: currentUser,
            result: 'WIN',
            payout: winAmt,
            stakeReleased: releaseAmt,
            releaseAll: Boolean(meta.releaseAll),
            game: meta.game || 'GAME',
            roundId: meta.roundId || ''
        }, ts);

        return { ok: true, balance: currentBalance, exposure: currentExposure };
    }

    async function loss(stakeReleased = 0, meta = {}) {
        const releaseAmt = round2(stakeReleased);

        const ts = Date.now();
        lastMutationAt = ts;
        currentExposure = meta.releaseAll ? 0 : round2(currentExposure - releaseAmt);
        saveLocalState(true);

        await postWalletAction('/api/wallet/settle', {
            username: currentUser,
            result: 'LOSS',
            payout: 0,
            stakeReleased: releaseAmt,
            releaseAll: Boolean(meta.releaseAll),
            game: meta.game || 'GAME',
            roundId: meta.roundId || ''
        }, ts);

        return { ok: true, balance: currentBalance, exposure: currentExposure };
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

    saveLocalState(true);
    refreshFromServer(currentUser);

    window.SoniWallet = {
        getUser: () => currentUser,
        getBalance: () => currentBalance,
        getExposure: () => currentExposure,
        setUserAndBalance,
        refreshFromServer,
        bet,
        win,
        loss,
        subscribe: (fn) => {
            listeners.add(fn);
            try {
                fn({
                    username: currentUser,
                    balance: currentBalance,
                    exposure: currentExposure,
                    points: currentBalance
                });
            } catch (_) {}
            return () => listeners.delete(fn);
        }
    };
})();
