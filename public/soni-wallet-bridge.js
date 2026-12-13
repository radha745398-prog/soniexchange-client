// public/soni-wallet-bridge.js
(function () {
  const API_BASE = 'https://soniexchange-1.onrender.com';
  const POLL_MS = 1000; // 1 second live sync for Client, Super & Master
  const POINTS_KEYS = new Set(['userPoints', 'points', 'balance']);

  let state = {
    username: '',
    balance: 0,
    exposure: 0,
    openStake: 0,
    lastBalanceSeen: null,
    settledThisRound: false,
    isSyncingFromServer: false,
    inFlight: null,
    settleTimer: null
  };

  const rawSetItem = Storage.prototype.setItem.bind(localStorage);

  function detectGameName() {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('aviator')) return 'aviator';
    if (p.includes('diamondx')) return 'diamondx';
    if (p.includes('beach-roulette') || p.includes('roulette')) return 'beach-roulette';
    if (p.includes('mines')) return 'mines';
    if (p.includes('jetx')) return 'jetx';
    return p.replace(/^\/+|\.html$/g, '') || 'game';
  }

  function getUsername() {
    const params = new URLSearchParams(window.location.search);
    const u = (
      params.get('user') ||
      params.get('username') ||
      params.get('id') ||
      params.get('name') ||
      localStorage.getItem('username') ||
      localStorage.getItem('userName') ||
      localStorage.getItem('userId') ||
      ''
    ).trim();
    if (u) {
      rawSetItem('username', u);
      rawSetItem('userName', u);
    }
    return u;
  }

  function fmt(val) {
    const n = Number.isFinite(Number(val)) ? Math.max(0, Number(val)) : 0;
    return Number.isInteger(n)
      ? n.toLocaleString('en-US')
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function saveStorage(username, bal, exp) {
    state.isSyncingFromServer = true;
    try {
      const b = Math.max(0, Number(bal) || 0);
      const e = Math.max(0, Number(exp) || 0);
      const low = String(username || '').toLowerCase();
      if (low) {
        rawSetItem('soniexchange_bal_' + low, String(b));
        rawSetItem('soniexchange_exp_' + low, String(e));
      }
      rawSetItem('balance', String(b));
      rawSetItem('points', String(b));
      rawSetItem('userPoints', String(b));
      rawSetItem('exposure', String(e));
    } finally {
      state.isSyncingFromServer = false;
    }
  }

  function applyToDOM(bal, exp) {
    const bText = fmt(bal);
    const eText = fmt(exp);

    [
      '#balance-display',
      '#dash-balance-val',
      '#user-balance',
      '#wallet-balance',
      '#points-display',
      '#balance',
      '[data-wallet-balance]'
    ].forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (el.textContent !== bText) el.textContent = bText;
      });
    });

    [
      '#dash-exposure-val',
      '#user-exposure',
      '#wallet-exposure',
      '[data-wallet-exposure]'
    ].forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (el.textContent !== eText) el.textContent = eText;
      });
    });

    window.dispatchEvent(
      new CustomEvent('soni:wallet-updated', {
        detail: { username: state.username, balance: Number(bal), exposure: Number(exp) }
      })
    );

    if (window.parent === window) {
      try {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: {
              type: 'SONI_WALLET_SYNC',
              user: state.username,
              points: Number(bal),
              balance: Number(bal),
              exposure: Number(exp)
            }
          })
        );
      } catch (_) {}
    }
  }

  // Show cached balance immediately (0ms) before network finishes
  function paintCachedImmediately() {
    const username = getUsername();
    if (!username) return;
    state.username = username;
    const low = username.toLowerCase();
    const cachedBal = Number(localStorage.getItem('soniexchange_bal_' + low) ?? localStorage.getItem('balance') ?? 0);
    const cachedExp = Number(localStorage.getItem('soniexchange_exp_' + low) ?? localStorage.getItem('exposure') ?? 0);
    if (Number.isFinite(cachedBal) && cachedBal > 0) {
      state.balance = cachedBal;
      state.exposure = Number.isFinite(cachedExp) ? cachedExp : 0;
      applyToDOM(state.balance, state.exposure);
    }
  }

  async function refreshWallet() {
    const username = getUsername();
    if (!username) return null;
    state.username = username;

    if (state.inFlight) return state.inFlight;

    state.inFlight = (async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/wallet/${encodeURIComponent(username)}?_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return null;
        const data = await res.json();
        if (data && data.success && data.wallet) {
          const bal = Math.max(0, Number(data.wallet.balance ?? 0));
          const exp = Math.max(0, Number(data.wallet.exposure ?? 0));

          if (state.openStake > 0 && exp === 0 && !state.settledThisRound) {
            state.settledThisRound = true;
            const stakeToSettle = state.openStake;
            state.openStake = 0;
            await settleBet(stakeToSettle, 0, detectGameName());
            return null;
          }

          state.balance = bal;
          state.exposure = exp;
          state.lastBalanceSeen = bal;
          saveStorage(username, bal, exp);
          applyToDOM(bal, exp);
          return data.wallet;
        }
      } catch (e) {
        console.error('[SoniWalletBridge] refreshWallet error:', e);
      } finally {
        state.inFlight = null;
      }
      return null;
    })();

    return state.inFlight;
  }

  async function placeBet(amount, gameName) {
    const username = getUsername();
    const stake = Number(amount);
    const game = gameName || detectGameName();
    if (!username || !Number.isFinite(stake) || stake <= 0) {
      return { success: false, error: 'Invalid bet' };
    }

    try {
      const res = await fetch(`${API_BASE}/api/wallet/bet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, amount: stake, game })
      });
      const data = await res.json();
      if (res.ok && data && data.success && data.wallet) {
        state.openStake += stake;
        state.settledThisRound = false;
        const bal = Math.max(0, Number(data.wallet.balance ?? 0));
        const exp = Math.max(0, Number(data.wallet.exposure ?? 0));
        state.balance = bal;
        state.exposure = exp;
        state.lastBalanceSeen = bal;
        saveStorage(username, bal, exp);
        applyToDOM(bal, exp);
      }
      return data;
    } catch (e) {
      return { success: false, error: 'Network error on bet' };
    }
  }

  async function settleBet(stakeAmount, payoutAmount = 0, gameName) {
    const username = getUsername();
    const stake = Number(stakeAmount) || state.openStake || 0;
    const payout = Math.max(0, Number(payoutAmount) || 0);
    const game = gameName || detectGameName();
    if (!username || stake <= 0) {
      return { success: false, error: 'Invalid settle' };
    }

    try {
      const res = await fetch(`${API_BASE}/api/wallet/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          stakeAmount: stake,
          payoutAmount: payout,
          game
        })
      });
      const data = await res.json();
      state.openStake = 0;
      state.settledThisRound = true;
      if (res.ok && data && data.success && data.wallet) {
        const bal = Math.max(0, Number(data.wallet.balance ?? 0));
        const exp = Math.max(0, Number(data.wallet.exposure ?? 0));
        state.balance = bal;
        state.exposure = exp;
        state.lastBalanceSeen = bal;
        saveStorage(username, bal, exp);
        applyToDOM(bal, exp);
      }
      return data;
    } catch (e) {
      return { success: false, error: 'Network error on settle' };
    }
  }

  let lastHandledLocalBal = null;
  let lastHandledTime = 0;

  Storage.prototype.setItem = function (key, value) {
    rawSetItem(key, value);

    if (this !== localStorage || state.isSyncingFromServer) return;
    if (!POINTS_KEYS.has(key)) return;
    if (state.lastBalanceSeen === null) return;

    const nextBal = Number(value);
    if (!Number.isFinite(nextBal) || nextBal < 0) return;

    const now = Date.now();
    if (lastHandledLocalBal === nextBal && now - lastHandledTime < 150) return;
    lastHandledLocalBal = nextBal;
    lastHandledTime = now;

    const diff = nextBal - state.lastBalanceSeen;
    if (Math.abs(diff) < 0.01) return;

    state.lastBalanceSeen = nextBal;
    state.balance = nextBal;

    if (diff < 0) {
      placeBet(Math.abs(diff), detectGameName());
    } else if (diff > 0) {
      const stakeToSettle = state.openStake > 0 ? Math.min(state.openStake, diff) : diff;
      settleBet(stakeToSettle, diff, detectGameName());
    }
  };

  function watchGameCrashLoss() {
    const observer = new MutationObserver(() => {
      if (state.openStake <= 0 || state.settledThisRound) return;
      const bodyText = (document.body && document.body.innerText) || '';
      if (/FLEW AWAY|CRASHED|YOU LOST|LOST/i.test(bodyText)) {
        clearTimeout(state.settleTimer);
        state.settleTimer = setTimeout(() => {
          if (state.openStake > 0 && !state.settledThisRound) {
            const stake = state.openStake;
            state.openStake = 0;
            state.settledThisRound = true;
            settleBet(stake, 0, detectGameName());
          }
        }, 300);
      }
    });

    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
    }
  }

  window.addEventListener('beforeunload', () => {
    const username = getUsername();
    if (!username || state.openStake <= 0 || state.settledThisRound) return;
    try {
      fetch(`${API_BASE}/api/wallet/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          username,
          stakeAmount: state.openStake,
          payoutAmount: 0,
          game: detectGameName()
        })
      });
    } catch (_) {}
  });

  window.SoniWallet = {
    getUsername,
    getBalance: () => state.balance,
    getExposure: () => state.exposure,
    refresh: refreshWallet,
    bet: placeBet,
    placeBet,
    settle: settleBet,
    settleBet,
    win: (stake, payout, game) => settleBet(stake, payout, game),
    loss: (stake, game) => settleBet(stake, 0, game)
  };

  // Run immediately on load + on tab/window focus + every 1 second
  paintCachedImmediately();
  refreshWallet();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      paintCachedImmediately();
      refreshWallet();
      watchGameCrashLoss();
    });
  } else {
    watchGameCrashLoss();
  }

  window.addEventListener('pageshow', () => {
    paintCachedImmediately();
    refreshWallet();
  });
  window.addEventListener('focus', refreshWallet);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshWallet();
  });

  setInterval(refreshWallet, POLL_MS);
})();
