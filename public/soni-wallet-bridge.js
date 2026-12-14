(function () {
    const STORAGE_PREFIX = 'soniexchange_bal_';
    const WALLET_CACHE_PREFIX = 'soni_wallet_state_';
    const ACTIVE_USER_KEY = 'soni_active_user';

    function cleanUsername(u) {
        const raw = String(u || '').trim();
        return raw || 'Client';
    }

    function getQueryParam(name) {
        try {
            return new URLSearchParams(window.location.search).get(name);
        } catch (_) {
            return null;
        }
    }

    function readStoredBalance(user) {
        const u = cleanUsername(user);
        const qPts = getQueryParam('points');
        const qBal = getQueryParam('balance');
        const rawParam = qPts !== null && qPts !== '' ? qPts : qBal;

        if (rawParam !== null && rawParam !== '' && Number.isFinite(Number(rawParam)) && Number(rawParam) >= 0) {
            const val = Number(Number(rawParam).toFixed(2));
            localStorage.setItem(STORAGE_PREFIX + u.toLowerCase(), String(val));
            return val;
        }

        const localVal = Number(localStorage.getItem(STORAGE_PREFIX + u.toLowerCase()));
        if (Number.isFinite(localVal) && localVal >= 0) {
            return Number(localVal.toFixed(2));
        }

        const fallbackPts = Number(localStorage.getItem('soniexchange_pts_' + u.toLowerCase()));
        if (Number.isFinite(fallbackPts) && fallbackPts >= 0) {
            localStorage.setItem(STORAGE_PREFIX + u.toLowerCase(), String(fallbackPts.toFixed(2)));
            return Number(fallbackPts.toFixed(2));
        }

        const globalPts = Number(localStorage.getItem('userPoints') || localStorage.getItem('points'));
        if (Number.isFinite(globalPts) && globalPts >= 0) {
            localStorage.setItem(STORAGE_PREFIX + u.toLowerCase(), String(globalPts.toFixed(2)));
            return Number(globalPts.toFixed(2));
        }

        return 0;
    }

    function detectInitialUser() {
        const qUser = getQueryParam('user');
        if (qUser && qUser.trim()) {
            const u = cleanUsername(qUser);
            localStorage.setItem(ACTIVE_USER_KEY, u);
            return u;
        }
        const savedUser = localStorage.getItem(ACTIVE_USER_KEY);
        if (savedUser && savedUser.trim()) {
            return cleanUsername(savedUser);
        }
        return 'Client';
    }

    let currentUser = detectInitialUser();
    let currentBalance = readStoredBalance(currentUser);
    let currentExposure = 0;
    const listeners = new Set();

    function saveLocalState() {
        const balNum = Number.isFinite(currentBalance) ? Number(Math.max(0, currentBalance).toFixed(2)) : 0;
        const expNum = Number.isFinite(currentExposure) ? Number(Math.max(0, currentExposure).toFixed(2)) : 0;
        currentBalance = balNum;
        currentExposure = expNum;

        const keyLow = currentUser.toLowerCase();
        localStorage.setItem(ACTIVE_USER_KEY, currentUser);
        localStorage.setItem(STORAGE_PREFIX + keyLow, balNum.toFixed(2));
        localStorage.setItem('userPoints', balNum.toFixed(2));
        localStorage.setItem('points', balNum.toFixed(2));
        localStorage.setItem(WALLET_CACHE_PREFIX + keyLow, JSON.stringify({
            username: currentUser,
            balance: balNum,
            exposure: expNum,
            updatedAt: Date.now()
        }));

        // Keep exit links in sync if present
        const exitLink = document.getElementById('dx-exit-link');
        if (exitLink) {
            exitLink.href = `/dashboard?user=${encodeURIComponent(currentUser)}&points=${encodeURIComponent(balNum.toFixed(2))}`;
        }

        // Notify embedded games / listeners
        listeners.forEach((fn) => {
            try {
                fn({ username: currentUser, balance: balNum, exposure: expNum });
            } catch (_) {}
        });

        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({
                    type: 'EXCHANGE_USER',
                    username: currentUser,
                    balance: balNum,
                    exposure: expNum
                }, '*');
            }
        } catch (_) {}
    }

    async function postWalletAction(endpoint, payload) {
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && data.success && data.wallet) {
                if (typeof data.wallet.balance === 'number') {
                    currentBalance = Number(Math.max(0, data.wallet.balance).toFixed(2));
                }
                if (typeof data.wallet.exposure === 'number') {
                    currentExposure = Number(Math.max(0, data.wallet.exposure).toFixed(2));
                }
                saveLocalState();
            }
            return data;
        } catch (_) {
            return null;
        }
    }

    async function refreshFromServer(targetUser) {
        const u = cleanUsername(targetUser || currentUser);
        try {
            const res = await fetch(`/api/wallet/${encodeURIComponent(u)}?t=${Date.now()}`, {
                cache: 'no-store'
            });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && data.success && data.wallet) {
                currentUser = u;
                if (typeof data.wallet.balance === 'number') {
                    currentBalance = Number(Math.max(0, data.wallet.balance).toFixed(2));
                }
                if (typeof data.wallet.exposure === 'number') {
                    currentExposure = Number(Math.max(0, data.wallet.exposure).toFixed(2));
                }
                saveLocalState();
                return data.wallet;
            }
        } catch (_) {}
        return null;
    }

    async function setUserAndBalance(user, balanceVal, exposureVal = 0) {
        currentUser = cleanUsername(user || currentUser);
        if (typeof balanceVal === 'number' && Number.isFinite(balanceVal) && balanceVal >= 0) {
            currentBalance = Number(balanceVal.toFixed(2));
        }
        if (typeof exposureVal === 'number' && Number.isFinite(exposureVal) && exposureVal >= 0) {
            currentExposure = Number(exposureVal.toFixed(2));
        }
        saveLocalState();
        await postWalletAction('/api/wallet/sync', {
            username: currentUser,
            balance: currentBalance,
            exposure: currentExposure
        });
        return { username: currentUser, balance: currentBalance, exposure: currentExposure };
    }

    async function bet(amount, meta = {}) {
        const amt = Number(amount);
        if (!Number.isFinite(amt) || amt <= 0) {
            return { ok: false, reason: 'INVALID_AMOUNT', balance: currentBalance, exposure: currentExposure };
        }
        if (currentBalance < amt) {
            return { ok: false, reason: 'INSUFFICIENT_BALANCE', balance: currentBalance, exposure: currentExposure };
        }

        currentBalance = Number((currentBalance - amt).toFixed(2));
        currentExposure = Number((currentExposure + amt).toFixed(2));
        saveLocalState();

        await postWalletAction('/api/wallet/bet', {
            username: currentUser,
            amount: amt,
            game: meta.game || 'GAME',
            roundId: meta.roundId || '',
            betKey: meta.betKey || ''
        });

        return { ok: true, balance: currentBalance, exposure: currentExposure };
    }

    async function win(payoutAmount, stakeReleased = 0, meta = {}) {
        const winAmt = Number(payoutAmount) || 0;
        const releaseAmt = Number(stakeReleased) || 0;

        currentBalance = Number((currentBalance + Math.max(0, winAmt)).toFixed(2));
        currentExposure = Number(Math.max(0, currentExposure - Math.max(0, releaseAmt)).toFixed(2));
        saveLocalState();

        await postWalletAction('/api/wallet/settle', {
            username: currentUser,
            result: 'WIN',
            payout: Math.max(0, winAmt),
            stakeReleased: Math.max(0, releaseAmt),
            game: meta.game || 'GAME',
            roundId: meta.roundId || ''
        });

        return { ok: true, balance: currentBalance, exposure: currentExposure };
    }

    async function loss(stakeReleased = 0, meta = {}) {
        const releaseAmt = Number(stakeReleased) || 0;
        currentExposure = Number(Math.max(0, currentExposure - Math.max(0, releaseAmt)).toFixed(2));
        saveLocalState();

        await postWalletAction('/api/wallet/settle', {
            username: currentUser,
            result: 'LOSS',
            payout: 0,
            stakeReleased: Math.max(0, releaseAmt),
            game: meta.game || 'GAME',
            roundId: meta.roundId || ''
        });

        return { ok: true, balance: currentBalance, exposure: currentExposure };
    }

    saveLocalState();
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
            return () => listeners.delete(fn);
        }
    };
})();
