// public/soni-wallet-bridge.js
(function () {
  const API_BASE = 'https://soniexchange-1.onrender.com';
  const POINTS_KEYS = new Set(['userPoints', 'points', 'balance']);

  const state = {
    username: '',
    displayBalance: 0,
    exposure: 0,
    openStake: 0,
    isSyncingFromServer: false,
    inFlight: null,
    settleTimer: null,
    settledForCurrentBet: false,
    lastBetAt: 0
  };

  const rawSetItem = Storage.prototype.setItem.bind(localStorage);

  function detectGameName() {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('aviator')) return 'aviator';
    if (p.includes('diamondx') || p.includes('diamond-x') || p.includes('diamond')) return 'diamondx';
    if (p.includes('beach-roulette') || p.includes('roulette')) return 'beach-roulette';
    if (p.includes('casino') || p.includes('live-casino')) return 'live-casino';
    if (p.includes('mines')) return 'mines';
    if (p.includes('jetx')) return 'jetx';
    return p.replace(/^\/+|\.html$/g, '') || 'game';
  }

  function cleanUser(val) {
    const s = String(val || '').trim();
    if (!s || ['user', 'client', 'guest', 'undefined', 'null'].includes(s.toLowerCase())) {
      return '';
    }
    return s;
  }

  function getUsername() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery =
      cleanUser(params.get('user')) ||
      cleanUser(params.get('username')) ||
      cleanUser(params.get('id')) ||
      cleanUser(params.get('name')) ||
      cleanUser(params.get('client'));

    if (fromQuery) {
      rawSetItem('username', fromQuery);
      rawSetItem('userName', fromQuery);
      rawSetItem('soni_active_user', fromQuery);
      return fromQuery;
    }

    try {
      if (document.referrer) {
        const refUrl = new URL(document.referrer);
        const refUser =
          cleanUser(refUrl.searchParams.get('user')) ||
          cleanUser(refUrl.searchParams.get('username')) ||
          cleanUser(refUrl.searchParams.get('id'));
        if (refUser) {
          rawSetItem('username', refUser);
          rawSetItem('userName', refUser);
          rawSetItem('soni_active_user', refUser);
          return refUser;
        }
      }
    } catch (_) {}

    return (
      cleanUser(localStorage.getItem('soni_active_user')) ||
      cleanUser(localStorage.getItem('username')) ||
      cleanUser(localStorage.getItem('userName')) ||
      cleanUser(localStorage.getItem('userId')) ||
      ''
    );
  }

  function fmt(val) {
    const n = Number.isFinite(Number(val)) ? Math.max(0, Number(val)) : 0;
    return Number.isInteger(n)
      ? n.toLocaleString('en-US')
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function lockKey(u) {
    return 'soni_locked_bal_' + String(u || '').toLowerCase();
  }

  function getLockedBalance(u) {
    if (!u) return null;
    const raw = localStorage.getItem(lockKey(u));
    if (raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }

  function setLockedBalance(u, bal) {
    if (!u) return;
    rawSetItem(lockKey(u), String(Math.max(0, Number(bal) || 0)));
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
        rawSetItem('soni_active_user', username);
      }
      rawSetItem('balance', String(b));
      rawSetItem('points', String(b));
      rawSetItem('userPoints', String(b));
      rawSetItem('exposure', String(e));
    } finally {
      state.isSyncingFromServer = false;
    }
  }

  function broadcastEverywhere(bal, exp) {
    const payload = {
      type: 'SONI_WALLET_SYNC',
      user: state.username,
      username: state.username,
      points: bal,
      balance: bal,
      exposure: exp,
      openStake: state.openStake
    };

    window.dispatchEvent(new CustomEvent('soni:wallet-updated', { detail: payload }));

    try {
      window.dispatchEvent(new MessageEvent('message', { data: payload }));
    } catch (_) {}

    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(payload, '*');
      } catch (_) {}
    }

    document.querySelectorAll('iframe').forEach((frame) => {
      try {
        if (frame.contentWindow) {
          frame.contentWindow.postMessage(payload, '*');
        }
      } catch (_) {}
    });
  }

  function renderBalance(bal, exp) {
    const cleanBal = Math.max(0, Number(bal) || 0);
    const cleanExp = Math.max(0, Number(exp) || 0);
    state.displayBalance = cleanBal;
    state.exposure = cleanExp;

    if (state.username) {
      writeStorage(state.username, cleanBal, cleanExp);
      setLockedBalance(state.username, cleanBal);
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

    broadcastEverywhere(cleanBal, cleanExp);
  }

  function paintInitialBalance() {
    const u = getUsername();
    if (!u) return;
    if (state.username && state.username.toLowerCase() !== u.toLowerCase()) {
      state.openStake = 0;
      state.settledForCurrentBet = false;
    }
    state.username = u;

    const locked = getLockedBalance(u);
    if (locked !== null) {
      renderBalance(locked, 0);
      return;
    }

    const low = u.toLowerCase();
    const raw = localStorage.getItem('soniexchange_bal_' + low);
    const cached = Number(raw);
    if (raw !== null && Number.isFinite(cached) && cached >= 0) {
      renderBalance(cached, 0);
    }
  }

  async function onBetPlaced(stakeAmount, gameName) {
    const stake = Number(stakeAmount);
    const u = getUsername() || state.username;
    const game = gameName || detectGameName();
    if (!u || !Number.isFinite(stake) || stake <= 0) return;

    state.username = u;
    state.openStake += stake;
    state.settledForCurrentBet = false;
    state.lastBetAt = Date.now();

    const afterBetBal = Math.max(0, state.displayBalance - stake);
    renderBalance(afterBetBal, state.exposure + stake);

    try {
      const res = await fetch(`${API_BASE}/api/wallet/bet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: u, amount: stake, game })
      });
      const data = await res.json().catch(() => null);
      if (data && data.success && data.wallet && typeof data.wallet.balance === 'number') {
        const srvBal = Math.max(0, Number(data.wallet.balance));
        const finalBal = Math.min(afterBetBal, srvBal);
        renderBalance(finalBal, Math.max(0, Number(data.wallet.exposure ?? state.exposure)));
      }
    } catch (_) {}
  }

  async function onRoundSettle(stakeAmount, payoutAmount = 0, gameName) {
    const u = getUsername() || state.username;
    const stake = Number(stakeAmount) || state.openStake || 0;
    const payout = Math.max(0, Number(payoutAmount) || 0);
    const game = gameName || detectGameName();
    if (!u || stake <= 0) return;
    if (state.settledForCurrentBet && payout === 0) return;

    state.username = u;
    state.openStake = 0;
    state.settledForCurrentBet = true;

    const currentBal = state.displayBalance;
    const targetBal = payout > 0 ? currentBal + payout : currentBal;

    renderBalance(targetBal, 0);

    try {
      const res = await fetch(`${API_BASE}/api/wallet/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          username: u,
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
          renderBalance(srvBal, Math.max(0, Number(data.wallet.exposure ?? 0)));
        }
      }
    } catch (_) {}
  }

  async function refreshWallet() {
    const u = getUsername();
    if (!u) return null;
    if (state.username && state.username.toLowerCase() !== u.toLowerCase()) {
      localStorage.removeItem(lockKey(state.username));
      state.openStake = 0;
      state.settledForCurrentBet = false;
    }
    state.username = u;

    if (state.openStake > 0) {
      const locked = getLockedBalance(u);
      if (locked !== null) renderBalance(locked, state.exposure);
      return null;
    }

    if (state.inFlight) return state.inFlight;

    state.inFlight = (async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/wallet/${encodeURIComponent(u)}?_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return null;
        const data = await res.json();
        if (data && data.success && data.wallet) {
          const srvBal = Math.max(0, Number(data.wallet.balance ?? 0));
          const srvExp = Math.max(0, Number(data.wallet.exposure ?? 0));
          const locked = getLockedBalance(u);

          if (locked !== null) {
            if (srvBal < locked) {
              renderBalance(srvBal, srvExp);
            } else {
              renderBalance(locked, 0);
            }
          } else {
            renderBalance(srvBal, srvExp);
          }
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
      // Prevent false win triggers when a game jumps upward right after placing a bet
      if (state.openStake > 0 && now - state.lastBetAt < 1500) {
        renderBalance(prevNum, state.exposure);
        return;
      }
      const stakeUsed = state.openStake > 0 ? Math.min(state.openStake, diff) : diff;
      onRoundSettle(stakeUsed, diff, detectGameName());
    }
  };

  window.addEventListener('message', (event) => {
    const d = event && event.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'SONI_WALLET_SYNC') return;

    const msgUser = cleanUser(d.user || d.username || d.id);
    if (msgUser && msgUser !== state.username) {
      state.username = msgUser;
      rawSetItem('username', msgUser);
      rawSetItem('userName', msgUser);
      rawSetItem('soni_active_user', msgUser);
      refreshWallet();
    }

    if (d.type === 'SONI_BET' && Number(d.amount) > 0) {
      onBetPlaced(Number(d.amount), d.game || detectGameName());
    } else if (d.type === 'SONI_LOSS' && Number(d.amount) > 0) {
      onRoundSettle(Number(d.amount), 0, d.game || detectGameName());
    } else if (d.type === 'SONI_WIN' && Number(d.payout) > 0) {
      onRoundSettle(
        Number(d.stake || d.amount || d.payout),
        Number(d.payout),
        d.game || detectGameName()
      );
    }
  });

  function watchLoss() {
    const obs = new MutationObserver(() => {
      if (state.openStake <= 0 || state.settledForCurrentBet) return;
      const txt = (document.body && document.body.innerText) || '';
      if (/FLEW AWAY|CRASHED|YOU LOST|BET LOST|LOST ROUND/i.test(txt)) {
        clearTimeout(state.settleTimer);
        state.settleTimer = setTimeout(() => {
          if (state.openStake > 0 && !state.settledForCurrentBet) {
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
    const u = getUsername() || state.username;
    if (!u) return;
    setLockedBalance(u, state.displayBalance);
    if (state.openStake <= 0 || state.settledForCurrentBet) return;
    try {
      fetch(`${API_BASE}/api/wallet/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          username: u,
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

  paintInitialBalance();
  refreshWallet();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      paintInitialBalance();
      refreshWallet();
      watchLoss();
    });
  } else {
    watchLoss();
  }

  window.addEventListener('pageshow', () => {
    paintInitialBalance();
    refreshWallet();
  });
  window.addEventListener('focus', refreshWallet);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshWallet();
  });
})();
