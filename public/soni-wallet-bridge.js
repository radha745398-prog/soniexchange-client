// public/soni-wallet-bridge.js
(function () {
  const API_BASE = 'https://soniexchange-1.onrender.com';
  const POINTS_KEYS = new Set(['userPoints', 'points', 'balance']);

  let state = {
    username: '',
    displayBalance: 0,
    exposure: 0,
    openStake: 0,
    lastKnownServerBalance: null,
    isSyncingFromServer: false,
    pendingSettle: false,
    inFlight: null,
    settleTimer: null
  };

  const rawSetItem = Storage.prototype.setItem.bind(localStorage);

  function detectGameName() {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('aviator')) return 'aviator';
    if (p.includes('diamondx')) return 'diamondx';
    if (p.includes('beach-roulette') || p.includes('roulette')) return 'beach-roulette';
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

  function writeStorage(username, bal, exp) {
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

  function renderBalance(bal, exp) {
    const cleanBal = Math.max(0, Number(bal) || 0);
    const cleanExp = Math.max(0, Number(exp) || 0);
    state.displayBalance = cleanBal;
    state.exposure = cleanExp;

    if (state.username) {
      writeStorage(state.username, cleanBal, cleanExp);
    }

    const bText = fmt(cleanBal);
    const eText = fmt(cleanExp);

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
        detail: { username: state.username, balance: cleanBal, exposure: cleanExp }
      })
    );

    if (window.parent === window) {
      try {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: {
              type: 'SONI_WALLET_SYNC',
              user: state.username,
              points: cleanBal,
              balance: cleanBal,
              exposure: cleanExp
            }
          })
        );
      } catch (_) {}
    }
  }

  function paintCachedFirst() {
    const username = getUsername();
    if (!username) return;
    state.username = username;
    const low = username.toLowerCase();
    const raw =
      localStorage.getItem('soniexchange_bal_' + low) ??
      localStorage.getItem('balance') ??
      localStorage.getItem('points');
    const cached = Number(raw);
    if (raw !== null && Number.isFinite(cached) && cached >= 0) {
      renderBalance(cached, state.exposure);
    }
  }

  async function onBetPlaced(stakeAmount, gameName) {
    const stake = Number(stakeAmount);
    const username = getUsername();
    const game = gameName || detectGameName();
    if (!username || !Number.isFinite(stake) || stake <= 0) return;

    state.openStake += stake;
    state.pendingSettle = true;

    const afterMinus = Math.max(0, state.displayBalance - stake);
    renderBalance(afterMinus, state.exposure + stake);

    try {
      const res = await fetch(`${API_BASE}/api/wallet/bet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, amount: stake, game })
      });
      const data = await res.json().catch(() => null);
      if (data && data.success && data.wallet) {
        const srvBal = Math.max(0, Number(data.wallet.balance ?? afterMinus));
        const srvExp = Math.max(0, Number(data.wallet.exposure ?? state.exposure));
        state.lastKnownServerBalance = srvBal;
        const finalBal = Math.min(afterMinus, srvBal);
        renderBalance(finalBal, srvExp);
      }
    } catch (_) {}
  }

  async function onRoundSettle(stakeAmount, payoutAmount = 0, gameName) {
    const username = getUsername();
    const stake = Number(stakeAmount) || state.openStake || 0;
    const payout = Math.max(0, Number(payoutAmount) || 0);
    const game = gameName || detectGameName();
    if (!username || stake <= 0) return;

    const currentShown = state.displayBalance;
    const targetBal = payout > 0 ? currentShown + payout : currentShown;

    state.openStake = 0;
    state.pendingSettle = false;
    renderBalance(targetBal, 0);

    try {
      const res = await fetch(`${API_BASE}/api/wallet/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          username,
          stakeAmount: stake,
          payoutAmount: payout,
          game
        })
      });
      const data = await res.json().catch(() => null);
      if (data && data.success && data.wallet && typeof data.wallet.balance === 'number') {
        const srvBal = Math.max(0, Number(data.wallet.balance));
        if (payout === 0 && srvBal > targetBal) {
          renderBalance(targetBal, 0);
        } else {
          state.lastKnownServerBalance = srvBal;
          renderBalance(srvBal, Math.max(0, Number(data.wallet.exposure ?? 0)));
        }
      }
    } catch (_) {}
  }

  async function refreshWallet() {
    const username = getUsername();
    if (!username) return null;
    state.username = username;

    if (state.openStake > 0 || state.pendingSettle) {
      return null;
    }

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
          const srvBal = Math.max(0, Number(data.wallet.balance ?? 0));
          const srvExp = Math.max(0, Number(data.wallet.exposure ?? 0));
          state.lastKnownServerBalance = srvBal;
          renderBalance(srvBal, srvExp);
          return data.wallet;
        }
      } catch (_) {}
      finally {
        state.inFlight = null;
      }
      return null;
    })();

    return state.inFlight;
  }

  let lastVal = null;
  let lastTs = 0;

  Storage.prototype.setItem = function (key, value) {
    rawSetItem(key, value);

    if (this !== localStorage || state.isSyncingFromServer) return;
    if (!POINTS_KEYS.has(key)) return;

    const nextNum = Number(value);
    if (!Number.isFinite(nextNum) || nextNum < 0) return;

    const now = Date.now();
    if (lastVal === nextNum && now - lastTs < 120) return;
    lastVal = nextNum;
    lastTs = now;

    const prevNum = state.displayBalance;
    const diff = nextNum - prevNum;
    if (Math.abs(diff) < 0.01) return;

    if (diff < 0) {
      onBetPlaced(Math.abs(diff), detectGameName());
    } else if (diff > 0) {
      const stakeUsed = state.openStake > 0 ? Math.min(state.openStake, diff) : diff;
      onRoundSettle(stakeUsed, diff, detectGameName());
    }
  };

  function watchLoss() {
    const obs = new MutationObserver(() => {
      if (state.openStake <= 0) return;
      const txt = (document.body && document.body.innerText) || '';
      if (/FLEW AWAY|CRASHED|YOU LOST|BET LOST/i.test(txt)) {
        clearTimeout(state.settleTimer);
        state.settleTimer = setTimeout(() => {
          if (state.openStake > 0) {
            const lostStake = state.openStake;
            onRoundSettle(lostStake, 0, detectGameName());
          }
        }, 250);
      }
    });

    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        obs.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
    }
  }

  window.addEventListener('beforeunload', () => {
    const username = getUsername();
    if (!username || state.openStake <= 0) return;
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
    getBalance: () => state.displayBalance,
    getExposure: () => state.exposure,
    refresh: refreshWallet,
    bet: onBetPlaced,
    placeBet: onBetPlaced,
    settle: onRoundSettle,
    settleBet: onRoundSettle,
    win: (stake, payout, game) => onRoundSettle(stake, payout, game),
    loss: (stake, game) => onRoundSettle(stake, 0, game)
  };

  paintCachedFirst();
  refreshWallet();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      paintCachedFirst();
      refreshWallet();
      watchLoss();
    });
  } else {
    watchLoss();
  }

  window.addEventListener('pageshow', () => {
    paintCachedFirst();
    refreshWallet();
  });
  window.addEventListener('focus', refreshWallet);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshWallet();
  });
})();
