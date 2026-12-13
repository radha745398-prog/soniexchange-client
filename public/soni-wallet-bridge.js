// public/soni-wallet-bridge.js
(function () {
  const API_BASE = 'https://soniexchange-1.onrender.com';
  const POLL_MS = 4000;

  let state = {
    username: '',
    balance: 0,
    exposure: 0,
    openStake: 0,
    lastBalanceSeen: null,
    settledThisRound: false
  };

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
      localStorage.setItem('username', u);
      localStorage.setItem('userName', u);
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
    const b = Math.max(0, Number(bal) || 0);
    const e = Math.max(0, Number(exp) || 0);
    const low = String(username || '').toLowerCase();
    if (low) {
      localStorage.setItem('soniexchange_bal_' + low, String(b));
      localStorage.setItem('soniexchange_exp_' + low, String(e));
    }
    localStorage.setItem('balance', String(b));
    localStorage.setItem('points', String(b));
    localStorage.setItem('userPoints', String(b));
    localStorage.setItem('exposure', String(e));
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
        el.textContent = bText;
      });
    });

    [
      '#dash-exposure-val',
      '#user-exposure',
      '#wallet-exposure',
      '[data-wallet-exposure]'
    ].forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        el.textContent = eText;
      });
    });

    window.dispatchEvent(
      new CustomEvent('soni:wallet-updated', {
        detail: { username: state.username, balance: Number(bal), exposure: Number(exp) }
      })
    );
  }

  async function refreshWallet() {
    const username = getUsername();
    if (!username) return null;
    state.username = username;

    try {
      const res = await fetch(`${API_BASE}/api/wallet/${encodeURIComponent(username)}`, {
        cache: 'no-store'
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.success && data.wallet) {
        const bal = Math.max(0, Number(data.wallet.balance ?? 0));
        const exp = Math.max(0, Number(data.wallet.exposure ?? 0));

        // If an open stake existed and round ended/crashed without explicit win settle, settle as loss (0)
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
    }
    return null;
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

  // Auto-detect crash/loss text on screen so loss settle fires even if game script wasn't edited
  function watchGameCrashLoss() {
    const observer = new MutationObserver(() => {
      if (state.openStake <= 0 || state.settledThisRound) return;
      const bodyText = (document.body && document.body.innerText) || '';
      if (/FLEW AWAY|CRASHED|YOU LOST|LOST/i.test(bodyText)) {
        const stake = state.openStake;
        state.openStake = 0;
        state.settledThisRound = true;
        settleBet(stake, 0, detectGameName());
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      refreshWallet();
      watchGameCrashLoss();
    });
  } else {
    refreshWallet();
    watchGameCrashLoss();
  }

  window.addEventListener('pageshow', refreshWallet);
  setInterval(refreshWallet, POLL_MS);
})();
