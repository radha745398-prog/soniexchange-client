// server.js - SportBex Live Matches, Upcoming Series, Ball-by-Ball Commentary, Markets & Wallet Sync (Client: https://soniexchange-client.onrender.com)

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const app = express();

let admin = null;
try {
    admin = require('firebase-admin');
} catch (_) {
    admin = null;
}

const MAIN_SERVER_BASE = 'https://soniexchange-1.onrender.com';
const AVIATOR_MAX_CRASH = 4.0;

const { MASTER_ADMIN_KEY, CACHE_TTL } = require('./config/sportbexConfig');
const { sbGet } = require('./services/sportbexClient');
const { fetchSeriesListRaw } = require('./services/getSeries');
const { fetchUpcomingSeriesRaw, mapUpcomingSeriesItems } = require('./services/upcomingSeries');
const {
    safestr,
    esc,
    parseTimestamp,
    parseScoreAndOvers,
    getSportBexStatus,
    fetchLiveMatchesRaw,
    normalizeLiveMatchCard
} = require('./services/liveMatches');
const { fetchSeriesMatchesRaw, normalizeUpcomingMatchCard } = require('./services/seriesMatches');

const { renderDashboardPage } = require('./clientViews/dashboardView');
const { renderMatchDetailPage } = require('./clientViews/matchDetailView');
const setupHistoryRoutes = require('./resultHistory/historyRoutes');
const historyController = require('./resultHistory/historyController');
const {
    getTodayDateStr,
    loadLocalResults,
    saveLocalResult,
    pruneExpiredAviatorRecords
} = historyController;
const { createCoralRouletteModule } = require('./games/coralRoulette');

app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    } else {
        res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }
    next();
});

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/roulette-clips', express.static(path.join(__dirname, 'roulette-clips')));
app.use('/bottom-clips', express.static(path.join(__dirname, 'bottom-clips')));

// ---------------------------------------------------------------------------
// WALLET BRIDGE TO MAIN SERVER (https://soniexchange-1.onrender.com) + LOCAL FALLBACK
// ---------------------------------------------------------------------------
const DATA_DIR = path.join(__dirname, 'data');
const WALLET_FILE_PATH = path.join(DATA_DIR, 'wallets.json');
const EXP_BLOCK_MSG = 'Aapke Exp laga hua hai, jab tak settle na ho jaaye tab tak nayi bet nahi lag sakti.';

function base64UrlEncode(input) {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
    return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function encodeFirestoreValue(val) {
    if (val === null || val === undefined) return { nullValue: null };
    if (typeof val === 'boolean') return { booleanValue: val };
    if (typeof val === 'number') {
        if (Number.isInteger(val)) return { integerValue: String(val) };
        return { doubleValue: val };
    }
    if (typeof val === 'string') return { stringValue: val };
    if (Array.isArray(val)) {
        return { arrayValue: { values: val.map(encodeFirestoreValue) } };
    }
    if (typeof val === 'object') {
        const fields = {};
        for (const [k, v] of Object.entries(val)) {
            if (v !== undefined) fields[k] = encodeFirestoreValue(v);
        }
        return { mapValue: { fields } };
    }
    return { stringValue: String(val) };
}

function decodeFirestoreValue(val) {
    if (!val || typeof val !== 'object') return null;
    if ('nullValue' in val) return null;
    if ('booleanValue' in val) return val.booleanValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('stringValue' in val) return val.stringValue;
    if ('timestampValue' in val) return val.timestampValue;
    if ('arrayValue' in val) {
        const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
        return arr.map(decodeFirestoreValue);
    }
    if ('mapValue' in val) {
        const out = {};
        const fields = val.mapValue?.fields || {};
        for (const [k, v] of Object.entries(fields)) {
            out[k] = decodeFirestoreValue(v);
        }
        return out;
    }
    return null;
}

function createFirestoreRestDb(serviceAccount) {
    const projectId = String(serviceAccount.project_id || '').trim();
    const clientEmail = String(serviceAccount.client_email || '').trim();
    const privateKey = String(serviceAccount.private_key || '').replace(/\\n/g, '\n');

    let cachedToken = null;
    let tokenExpiresAt = 0;

    async function getAccessToken() {
        const nowSec = Math.floor(Date.now() / 1000);
        if (cachedToken && nowSec < tokenExpiresAt - 60) return cachedToken;

        const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
        const claim = base64UrlEncode(JSON.stringify({
            iss: clientEmail,
            scope: 'https://www.googleapis.com/auth/datastore',
            aud: 'https://oauth2.googleapis.com/token',
            iat: nowSec,
            exp: nowSec + 3600
        }));
        const signingInput = `${header}.${claim}`;
        const signer = crypto.createSign('RSA-SHA256');
        signer.update(signingInput);
        signer.end();
        const sig = base64UrlEncode(signer.sign(privateKey));
        const jwt = `${signingInput}.${sig}`;

        const resp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                assertion: jwt
            }).toString()
        });
        const data = await resp.json();
        if (!resp.ok || !data.access_token) {
            throw new Error(data.error_description || data.error || 'OAuth token failed');
        }
        cachedToken = data.access_token;
        tokenExpiresAt = nowSec + (Number(data.expires_in) || 3600);
        return cachedToken;
    }

    const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;

    function makeDocSnap(docId, fields) {
        const data = {};
        for (const [k, v] of Object.entries(fields || {})) {
            data[k] = decodeFirestoreValue(v);
        }
        return {
            id: docId,
            exists: true,
            data: () => data
        };
    }

    return {
        __isRestFallback: true,
        collection(colName) {
            const colPath = `${baseDocUrl}/${encodeURIComponent(colName)}`;
            return {
                doc(docId) {
                    const cleanId = String(docId || '').trim();
                    const docUrl = `${colPath}/${encodeURIComponent(cleanId)}`;
                    return {
                        async set(obj, opts = {}) {
                            const token = await getAccessToken();
                            const fields = {};
                            for (const [k, v] of Object.entries(obj || {})) {
                                if (v !== undefined) fields[k] = encodeFirestoreValue(v);
                            }
                            const maskParams = opts.merge
                                ? '?' + Object.keys(fields).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&')
                                : '';
                            const resp = await fetch(`${docUrl}${maskParams}`, {
                                method: 'PATCH',
                                headers: {
                                    Authorization: `Bearer ${token}`,
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({ fields })
                            });
                            if (!resp.ok) {
                                const txt = await resp.text();
                                throw new Error(`Firestore REST set failed (${resp.status}): ${txt}`);
                            }
                        },
                        async get() {
                            const token = await getAccessToken();
                            const resp = await fetch(docUrl, {
                                headers: { Authorization: `Bearer ${token}` }
                            });
                            if (resp.status === 404) {
                                return { id: cleanId, exists: false, data: () => ({}) };
                            }
                            if (!resp.ok) {
                                const txt = await resp.text();
                                throw new Error(`Firestore REST get failed (${resp.status}): ${txt}`);
                            }
                            const json = await resp.json();
                            return makeDocSnap(cleanId, json.fields || {});
                        },
                        async delete() {
                            const token = await getAccessToken();
                            const resp = await fetch(docUrl, {
                                method: 'DELETE',
                                headers: { Authorization: `Bearer ${token}` }
                            });
                            if (!resp.ok && resp.status !== 404) {
                                const txt = await resp.text();
                                throw new Error(`Firestore REST delete failed (${resp.status}): ${txt}`);
                            }
                        }
                    };
                },
                where(field, op, value) {
                    const queryObj = {
                        structuredQuery: {
                            from: [{ collectionId: colName }],
                            where: {
                                fieldFilter: {
                                    field: { fieldPath: field },
                                    op: op === '==' ? 'EQUAL' : 'EQUAL',
                                    value: encodeFirestoreValue(value)
                                }
                            }
                        }
                    };
                    const api = {
                        limit(n) {
                            queryObj.structuredQuery.limit = Number(n) || 50;
                            return api;
                        },
                        async get() {
                            const token = await getAccessToken();
                            const resp = await fetch(`${baseDocUrl}:runQuery`, {
                                method: 'POST',
                                headers: {
                                    Authorization: `Bearer ${token}`,
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify(queryObj)
                            });
                            if (!resp.ok) {
                                const txt = await resp.text();
                                throw new Error(`Firestore REST query failed (${resp.status}): ${txt}`);
                            }
                            const rows = await resp.json();
                            const snaps = [];
                            for (const row of (Array.isArray(rows) ? rows : [])) {
                                if (!row.document) continue;
                                const parts = String(row.document.name || '').split('/');
                                const docId = parts[parts.length - 1] || '';
                                snaps.push(makeDocSnap(docId, row.document.fields || {}));
                            }
                            return {
                                empty: snaps.length === 0,
                                size: snaps.length,
                                forEach(fn) { snaps.forEach(fn); }
                            };
                        }
                    };
                    return api;
                }
            };
        }
    };
}

let firestoreDb = null;

function initFirestoreAdmin() {
    if (firestoreDb) return firestoreDb;
    try {
        let serviceAccount = null;
        const envJson = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
        const secretPath = '/etc/secrets/serviceAccountKey.json';

        if (envJson) {
            serviceAccount = JSON.parse(envJson);
        } else if (fs.existsSync(secretPath)) {
            serviceAccount = JSON.parse(fs.readFileSync(secretPath, 'utf8'));
        }

        if (!serviceAccount) {
            console.warn('[FIRESTORE] Credentials missing (set FIREBASE_SERVICE_ACCOUNT or Secret File)');
            return null;
        }

        const adminSdk = (admin && typeof admin.initializeApp === 'function')
            ? admin
            : (admin && admin.default && typeof admin.default.initializeApp === 'function' ? admin.default : null);

        if (adminSdk && Array.isArray(adminSdk.apps) && typeof adminSdk.firestore === 'function') {
            if (adminSdk.apps.length === 0) {
                adminSdk.initializeApp({
                    credential: adminSdk.credential.cert(serviceAccount)
                });
            }
            firestoreDb = adminSdk.firestore();
            if (historyController && typeof historyController.setFirestoreDb === 'function') {
                historyController.setFirestoreDb(firestoreDb);
            }
            console.log('[FIRESTORE] Connected (SDK):', serviceAccount.project_id || 'default');
            return firestoreDb;
        }

        firestoreDb = createFirestoreRestDb(serviceAccount);
        if (historyController && typeof historyController.setFirestoreDb === 'function') {
            historyController.setFirestoreDb(firestoreDb);
        }
        console.log('[FIRESTORE] Connected (REST):', serviceAccount.project_id || 'default');
        return firestoreDb;
    } catch (err) {
        console.error('[FIRESTORE] Init error:', err.message);
        return null;
    }
}

firestoreDb = initFirestoreAdmin();

// Local-first helper: write locally immediately, queue Firestore sync for batch flush
async function saveLocalFirstResult(record) {
    try {
        if (historyController && typeof historyController.queueFirestoreSync === 'function') {
            historyController.queueFirestoreSync(record);
        }
        return await saveLocalResult(record, null);
    } catch (err) {
        console.error('[LOCAL_FIRST_SAVE] Err:', err.message);
        return record;
    }
}

app.use('/', setupHistoryRoutes(firestoreDb));

function loadLocalWallets() {
    try {
        if (!fs.existsSync(WALLET_FILE_PATH)) return {};
        return JSON.parse(fs.readFileSync(WALLET_FILE_PATH, 'utf8') || '{}');
    } catch (_) {
        return {};
    }
}

function saveLocalWallets(store) {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(WALLET_FILE_PATH, JSON.stringify(store, null, 2), 'utf8');
    } catch (_) {}
}

function roundPts(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 0;
    return Number(Math.max(0, num).toFixed(2));
}

async function getWalletRecord(username) {
    const cleanUser = String(username || 'Client').trim() || 'Client';
    const keyLow = cleanUser.toLowerCase();
    const store = loadLocalWallets();
    const fallback = store[keyLow] || {
        username: cleanUser,
        balance: 0,
        exposure: 0,
        updatedAt: Date.now()
    };

    try {
        const resp = await fetch(`${MAIN_SERVER_BASE}/api/wallet/${encodeURIComponent(cleanUser)}?t=${Date.now()}`, {
            cache: 'no-store'
        });
        if (resp.ok) {
            const data = await resp.json();
            if (data && data.success && data.wallet) {
                const inGrace = fallback.lastSettledZeroAt && (Date.now() - fallback.lastSettledZeroAt) < 10000;
                const srvExp = roundPts(data.wallet.exposure ?? fallback.exposure);
                const record = {
                    username: cleanUser,
                    balance: roundPts(data.wallet.balance ?? data.wallet.points ?? fallback.balance),
                    exposure: inGrace ? 0 : srvExp,
                    updatedAt: Date.now(),
                    lastSettledZeroAt: fallback.lastSettledZeroAt || 0
                };
                store[keyLow] = record;
                saveLocalWallets(store);
                return record;
            }
        }
    } catch (err) {
        console.error('[WALLET PROXY READ ERR]', err.message);
    }

    return fallback;
}

async function saveWalletRecord(record) {
    const cleanUser = String(record.username || 'Client').trim() || 'Client';
    const keyLow = cleanUser.toLowerCase();
    const normalized = {
        username: cleanUser,
        balance: roundPts(record.balance),
        exposure: roundPts(record.exposure),
        updatedAt: Date.now(),
        lastSettledZeroAt: record.lastSettledZeroAt || 0
    };

    const store = loadLocalWallets();
    store[keyLow] = normalized;
    saveLocalWallets(store);

    try {
        await fetch(`${MAIN_SERVER_BASE}/api/wallet/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: cleanUser,
                balance: normalized.balance,
                exposure: normalized.exposure,
                force: true
            })
        });
    } catch (err) {
        console.error('[WALLET PROXY SYNC ERR]', err.message);
    }

    return normalized;
}

// ---------------------------------------------------------------------------
// CORAL ROULETTE EXPOSURE MAP + MODULAR HOOK
// ---------------------------------------------------------------------------
const coralBetsByRound = new Map();

function recordCoralBetExposure(roundId, number, stake) {
    const rid = String(roundId || '').trim();
    const num = Number(number);
    const amt = Number(stake) || 0;
    if (!rid || amt <= 0 || !Number.isInteger(num) || num < 0 || num > 36) return;

    if (!coralBetsByRound.has(rid)) coralBetsByRound.set(rid, {});
    const map = coralBetsByRound.get(rid);
    const key = String(num);
    map[key] = (Number(map[key]) || 0) + amt;
}

app.all('/api/wallet*', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    try {
        const targetUrl = `${MAIN_SERVER_BASE}${req.originalUrl}`;
        const method = req.method.toUpperCase();
        const body = (!['GET', 'HEAD'].includes(method) && req.body && typeof req.body === 'object') ? req.body : {};
        const reqPath = String(req.path || req.originalUrl || '').split('?')[0].toLowerCase();

        const fetchOpts = {
            method,
            headers: { 'Content-Type': 'application/json' }
        };

        if (!['GET', 'HEAD'].includes(method)) {
            fetchOpts.body = JSON.stringify(body);
            if (String(body.game || '').toLowerCase() === 'coral roulette' && body.roundId) {
                const numVal = body.number !== undefined && body.number !== null
                    ? Number(body.number)
                    : Number(String(body.betKey || '').replace(/^NUM_/i, ''));
                recordCoralBetExposure(body.roundId, numVal, body.amount);
            }
        }

        const upstream = await fetch(targetUrl, fetchOpts);
        const text = await upstream.text();

        let parsed = null;
        try {
            parsed = JSON.parse(text);
        } catch (_) {
            parsed = null;
        }

        // 1) Settle par agar releaseAll: true hai toh exposure ko 0 force karo
        if (method === 'POST' && reqPath.endsWith('/api/wallet/settle') && parsed && typeof parsed === 'object') {
            const isReleaseAll = Boolean(body.releaseAll) || String(body.result || '').toUpperCase() === 'CLEAR_EXPOSURE';
            if (isReleaseAll && body.username) {
                const cleanU = String(body.username).trim();
                const keyLow = cleanU.toLowerCase();
                const store = loadLocalWallets();
                const prev = store[keyLow] || { username: cleanU, balance: 0, exposure: 0, updatedAt: Date.now() };
                const nextBal = parsed.wallet && Number.isFinite(Number(parsed.wallet.balance ?? parsed.wallet.points))
                    ? roundPts(parsed.wallet.balance ?? parsed.wallet.points)
                    : roundPts(prev.balance);

                const updatedRecord = {
                    username: cleanU,
                    balance: nextBal,
                    exposure: 0,
                    updatedAt: Date.now(),
                    lastSettledZeroAt: Date.now()
                };
                store[keyLow] = updatedRecord;
                saveLocalWallets(store);

                if (parsed.wallet && typeof parsed.wallet === 'object') {
                    parsed.wallet.exposure = 0;
                    parsed.wallet.balance = nextBal;
                    parsed.wallet.points = nextBal;
                } else {
                    parsed.wallet = { username: cleanU, balance: nextBal, points: nextBal, exposure: 0 };
                }

                // Main server ko background sync bhej do taaki wahan bhi 0 save rahe
                fetch(`${MAIN_SERVER_BASE}/api/wallet/sync`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        username: cleanU,
                        balance: nextBal,
                        exposure: 0,
                        force: true
                    })
                }).catch(() => {});

                res.status(upstream.status);
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                return res.json(parsed);
            }
        }

        // 2) Bet lagne par local settle-grace lock hata do
        if (method === 'POST' && reqPath.endsWith('/api/wallet/bet') && body.username && parsed && parsed.success) {
            const cleanU = String(body.username).trim();
            const keyLow = cleanU.toLowerCase();
            const store = loadLocalWallets();
            if (store[keyLow]) {
                store[keyLow].lastSettledZeroAt = 0;
                store[keyLow].exposure = parsed.wallet && Number.isFinite(Number(parsed.wallet.exposure))
                    ? roundPts(parsed.wallet.exposure)
                    : roundPts(store[keyLow].exposure);
                store[keyLow].updatedAt = Date.now();
                saveLocalWallets(store);
            }
        }

        // 3) GET /api/wallet/:user par settle ke 10 sec baad tak stale exposure block karo
        if (method === 'GET' && reqPath.startsWith('/api/wallet/') && parsed && parsed.success && parsed.wallet) {
            const rawUser = decodeURIComponent(reqPath.replace('/api/wallet/', '').split('/')[0] || '').trim();
            const keyLow = rawUser.toLowerCase();
            const store = loadLocalWallets();
            const localRec = store[keyLow];
            const inGrace = localRec && localRec.lastSettledZeroAt && (Date.now() - localRec.lastSettledZeroAt) < 10000;
            if (inGrace && Number(parsed.wallet.exposure) > 0) {
                parsed.wallet.exposure = 0;
                res.status(upstream.status);
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                return res.json(parsed);
            }
        }

        res.status(upstream.status);
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
        return res.send(text);
    } catch (err) {
        return res.status(502).json({
            success: false,
            message: `Wallet proxy error: ${err.message}`
        });
    }
});

// ---------------------------------------------------------------------------
// UNIVERSAL GAME & DASHBOARD WALLET INJECTION (WORKS FOR ALL GAMES)
// ---------------------------------------------------------------------------
function sendGameHtmlWithWallet(res, filePath) {
    fs.readFile(filePath, 'utf8', (err, html) => {
        if (err) return res.status(404).send('Game not found');
        const bridgeTag = '<script src="/soni-wallet-bridge.js"></script>';
        const universalGuardScript = `
<script>
(function () {
  window.SONI_WALLET_API_BASE = ${JSON.stringify(MAIN_SERVER_BASE)};
  if (window.__soniUniversalWalletGuardAttached) return;
  window.__soniUniversalWalletGuardAttached = true;

  function showUniversalNotice(msg) {
    var text = msg || (window.SoniWallet && window.SoniWallet.EXP_BLOCK_MSG) || ${JSON.stringify(EXP_BLOCK_MSG)};
    var existing = document.getElementById('soniUniversalWalletToast');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'soniUniversalWalletToast';
      existing.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);width:min(92%,440px);background:#fff;color:#111827;border-left:5px solid #dc2626;border-radius:6px;padding:10px 14px;box-shadow:0 12px 28px rgba(0,0,0,0.75);font-size:12px;font-weight:800;z-index:9999;display:none;align-items:center;gap:8px;font-family:system-ui,sans-serif;';
      document.body.appendChild(existing);
    }
    existing.textContent = text;
    existing.style.display = 'flex';
    clearTimeout(existing._t);
    existing._t = setTimeout(function () {
      existing.style.display = 'none';
    }, 2800);
  }

  window.addEventListener('soniwallet:change', function (ev) {
    var d = ev && ev.detail;
    if (!d) return;
    if (typeof window.setExchangeUser === 'function') {
      try {
        window.setExchangeUser({ username: d.username, balance: d.balance, exposure: d.exposure });
      } catch (_) {}
    }
  });

  window.soniShowWalletNotice = showUniversalNotice;
})();
</script>`;

        let out = String(html || '');
        if (!out.includes('/soni-wallet-bridge.js')) {
            out = out.includes('</head>') ? out.replace('</head>', `${bridgeTag}\n</head>`) : `${bridgeTag}\n${out}`;
        }
        if (!out.includes('__soniUniversalWalletGuardAttached')) {
            out = out.includes('</body>') ? out.replace('</body>', `${universalGuardScript}\n</body>`) : `${out}\n${universalGuardScript}`;
        }

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(out);
    });
}

function injectDashboardWalletSync(htmlStr, username) {
    const cleanU = String(username || 'Client').trim() || 'Client';
    const syncScript = `
<script>window.SONI_WALLET_API_BASE = ${JSON.stringify(MAIN_SERVER_BASE)};</script>
<script src="/soni-wallet-bridge.js"></script>
<script>
(function () {
  var u = ${JSON.stringify(cleanU)};
  function applyWalletToDom(w) {
    if (!w) return;
    var bal = Number(w.balance !== undefined ? w.balance : w.points);
    var exp = Number(w.exposure);
    if (Number.isFinite(bal) && bal >= 0) {
      var formattedBal = bal.toLocaleString('en-IN');
      ['balanceVal', 'userBalance', 'walletBalance', 'pointsVal', 'userPointsVal', 'headerBalance'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = formattedBal;
      });
      document.querySelectorAll('[data-wallet-balance]').forEach(function (el) {
        el.textContent = formattedBal;
      });
    }
    if (Number.isFinite(exp) && exp >= 0) {
      var formattedExp = exp.toLocaleString('en-IN');
      ['expVal', 'exposureVal', 'userExposureVal', 'headerExposure'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = formattedExp;
      });
      document.querySelectorAll('[data-wallet-exposure]').forEach(function (el) {
        el.textContent = formattedExp;
      });
    }
  }
  if (window.SoniWallet && typeof window.SoniWallet.subscribe === 'function') {
    window.SoniWallet.subscribe(function (st) {
      if (st) applyWalletToDom(st);
    });
  }
  function pullLive() {
    if (window.SoniWallet && typeof window.SoniWallet.refreshFromServer === 'function') {
      window.SoniWallet.refreshFromServer(u).then(function (w) {
        if (w) applyWalletToDom(w);
      });
    }
  }
  window.addEventListener('pageshow', pullLive);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') pullLive();
  });
  pullLive();
})();
</script>`;
    let out = String(htmlStr || '');
    if (!out.includes('/soni-wallet-bridge.js')) {
        out = out.includes('</body>') ? out.replace('</body>', `${syncScript}\n</body>`) : `${out}\n${syncScript}`;
    }
    return out;
}

const coralModule = createCoralRouletteModule({
    rootDir: __dirname,
    loadLocalResults,
    saveLocalResult: saveLocalFirstResult,
    getTodayDateStr,
    sendGameHtmlWithWallet,
    getExposureForRound: async (roundId) => {
        const rid = String(roundId);
        const map = coralBetsByRound.get(rid) || {};
        coralBetsByRound.delete(rid);
        return map;
    }
});
app.use('/', coralModule.router);

const UPCOMING_24H_MS = 24 * 60 * 60 * 1000;
const UPCOMING_30D_MS = 30 * 24 * 60 * 60 * 1000;
const PAST_GRACE_MS = 15 * 60 * 1000;
const MAX_FORWARD_BREAK_MS = 4 * 60 * 60 * 1000;
const MARKET_404_COOLDOWN_MS = 30 * 1000;
const marketNotFoundCache = new Map();
const lastLoggedSnapshotByMatch = new Map();
const lastLoggedMarketsByMatch = new Map();

function detectMatchFormat(source) {
    const text = String(source || '').toUpperCase();
    if (/\bTEST\b/.test(text) || /\b5\s*DAY\b/.test(text) || /\bDAY\s*[1-5]\b/.test(text)) {
        return 'TEST';
    }
    if (
        /\bT20\b/.test(text) ||
        /\bT20I\b/.test(text) ||
        /\b20\s*OVER/.test(text) ||
        /\bBIG BASH\b/.test(text) ||
        /\bBBL\b/.test(text) ||
        /\bWBBL\b/.test(text) ||
        /\bIPL\b/.test(text) ||
        /\bPSL\b/.test(text) ||
        /\bSA20\b/.test(text) ||
        /\bILT20\b/.test(text) ||
        /\bCPL\b/.test(text)
    ) {
        return 'T20';
    }
    if (
        /\bODI\b/.test(text) ||
        /\bONE\s*DAY\b/.test(text) ||
        /\b50\s*OVER/.test(text) ||
        /\bLIST\s*A\b/.test(text)
    ) {
        return 'ODI';
    }
    return 'MATCH';
}

function formatDateTimeIST(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return '';
    try {
        return new Date(num).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
        });
    } catch (_) {
        return new Date(num).toLocaleString('en-IN');
    }
}

function enrichMatchCard(card, rawSource = null, now = Date.now()) {
    if (!card || typeof card !== 'object') return card;

    const rawStart = parseTimestamp(
        card.countdownTimestamp ||
        card.startTs ||
        rawSource?.startDate ||
        rawSource?.start_date ||
        rawSource?.startTime ||
        rawSource?.timestamp
    );

    const validTs = rawStart && Number.isFinite(rawStart) && rawStart > 0 ? rawStart : null;
    const istTimeStr = validTs ? formatDateTimeIST(validTs) : '';

    let statusUpper = String(card.status || '').toUpperCase();
    if (statusUpper === 'UPCOMING' && validTs && validTs <= now) {
        statusUpper = 'LIVE';
    }

    const isUpcoming = statusUpper === 'UPCOMING';
    const diffFromNow = validTs ? validTs - now : null;
    const within24h = Boolean(isUpcoming && validTs && diffFromNow !== null && diffFromNow <= UPCOMING_24H_MS);

    const formatBadge = detectMatchFormat([
        rawSource?.format,
        rawSource?.matchType,
        rawSource?.match_type,
        rawSource?.type,
        card.tournament,
        rawSource?.seriesName,
        rawSource?.name,
        card.title,
        card.teamA,
        card.teamB
    ].filter(Boolean).join(' '));

    return {
        ...card,
        status: statusUpper || card.status,
        isLive: statusUpper === 'LIVE' || card.isLive === true,
        startTs: validTs,
        showCountdown: within24h,
        countdownTimestamp: within24h ? validTs : null,
        dateTime: istTimeStr || card.dateTime || '',
        formatBadge
    };
}

function collectSeriesIds(rawUpcomingSeries, rawSeries, limit = 250) {
    const now = Date.now();
    const candidates = [
        ...(Array.isArray(rawUpcomingSeries) ? rawUpcomingSeries : []),
        ...(Array.isArray(rawSeries) ? rawSeries : [])
    ];

    const sortedCandidates = candidates
        .filter((s) => s && typeof s === 'object' && !s.error)
        .map((s) => {
            const id = String(s?._id ?? s?.id ?? s?.seriesId ?? '').trim();
            const startTs = parseTimestamp(s?.startDate || s?.start_date || s?.startTime);
            const endTs = parseTimestamp(s?.endDate || s?.end_date || s?.endTime);

            let bucket = 2;
            if (startTs && endTs && startTs <= now && now <= endTs) {
                bucket = 0;
            } else if (startTs && startTs >= now - UPCOMING_24H_MS && startTs <= now + UPCOMING_30D_MS) {
                bucket = 0;
            } else if (startTs) {
                bucket = 1;
            }

            return { id, startTs: startTs || Number.MAX_SAFE_INTEGER, bucket };
        })
        .filter((item) => Boolean(item.id))
        .sort((a, b) => {
            if (a.bucket !== b.bucket) return a.bucket - b.bucket;
            return a.startTs - b.startTs;
        });

    return Array.from(new Set(sortedCandidates.map((x) => x.id))).slice(0, limit);
}

function parseDurationMsFromText(text) {
    const str = String(text || '');
    const mmss = str.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
    if (mmss) {
        if (mmss[3] !== undefined) {
            const h = parseInt(mmss[1], 10) || 0;
            const m = parseInt(mmss[2], 10) || 0;
            const s = parseInt(mmss[3], 10) || 0;
            const totalMs = ((h * 3600) + (m * 60) + s) * 1000;
            return totalMs <= MAX_FORWARD_BREAK_MS ? totalMs : null;
        }
        const m = parseInt(mmss[1], 10) || 0;
        const s = parseInt(mmss[2], 10) || 0;
        return ((m * 60) + s) * 1000;
    }

    const minsMatch = str.match(/(\d+)\s*(?:MIN|MINS|MINUTE|MINUTES)\b/i);
    if (minsMatch) {
        const mins = parseInt(minsMatch[1], 10);
        if (Number.isFinite(mins) && mins > 0 && mins <= 240) return mins * 60 * 1000;
    }

    return null;
}

function extractBreakTimerInfo(rawLiveMatch, scoreObj, noteText) {
    const src = rawLiveMatch || {};
    const sc = scoreObj || {};
    const combinedText = `${noteText || ''} ${src.status || ''} ${sc.status || ''}`.toUpperCase();
    const now = Date.now();

    const rawEndTs = parseTimestamp(
        src.breakEndDate || src.breakEndTime || src.breakEnd || sc.breakEndDate || sc.breakEndTime
    );
    const rawStartTs = parseTimestamp(
        src.breakStartDate || src.breakStartTime || src.breakStart || sc.breakStartDate || sc.breakStartTime
    );

    const isCountdownHint =
        Boolean(rawEndTs) ||
        combinedText.includes('COUNTDOWN') ||
        combinedText.includes('REMAINING') ||
        combinedText.includes('STARTS IN') ||
        combinedText.includes('RESUMES IN') ||
        combinedText.includes('LEFT');

    if (rawEndTs && rawEndTs > now && (rawEndTs - now) <= MAX_FORWARD_BREAK_MS) {
        return {
            breakTimerMode: 'COUNTDOWN',
            breakEndTimestamp: rawEndTs,
            breakStartTimestamp: null
        };
    }

    const durationMs = parseDurationMsFromText(noteText);
    if (isCountdownHint && durationMs && durationMs > 0) {
        return {
            breakTimerMode: 'COUNTDOWN',
            breakEndTimestamp: now + durationMs,
            breakStartTimestamp: null
        };
    }

    if (rawStartTs && rawStartTs <= now && (now - rawStartTs) <= MAX_FORWARD_BREAK_MS) {
        return {
            breakTimerMode: 'FORWARD',
            breakEndTimestamp: null,
            breakStartTimestamp: rawStartTs
        };
    }

    return {
        breakTimerMode: 'STATIC',
        breakEndTimestamp: null,
        breakStartTimestamp: null
    };
}

function formatTeamInnings(cTeam, lTeam) {
    const st = cTeam?.inningsStats || null;
    const rawRuns = st?.runs !== undefined && st?.runs !== null ? Number(st.runs) : NaN;
    const rawWickets = st?.wickets !== undefined && st?.wickets !== null ? Number(st.wickets) : NaN;
    const rawOvers = st?.overs !== undefined && st?.overs !== null ? String(st.overs).trim() : '';

    if (Number.isFinite(rawRuns)) {
        const hasOvers = Boolean(rawOvers && rawOvers !== '0' && rawOvers !== '0.0');
        const scoreStr = Number.isFinite(rawWickets) ? `${rawRuns}/${rawWickets}` : String(rawRuns);
        if (rawRuns === 0 && (!Number.isFinite(rawWickets) || rawWickets === 0) && !hasOvers) {
            return { score: '-', overs: '' };
        }
        return { score: scoreStr, overs: rawOvers };
    }

    if (lTeam?.score) {
        const parsed = parseScoreAndOvers(lTeam.score);
        if (parsed.score === '0/0' && !parsed.overs) {
            return { score: '-', overs: '' };
        }
        return parsed;
    }

    return { score: '-', overs: '' };
}

async function fetchCommentaryRaw(matchId) {
    const cleanId = encodeURIComponent(String(matchId || '').trim());
    if (!cleanId) return null;

    const fastTtl = Math.min(Number(CACHE_TTL.LIVE_MS) || 0, 250);
    const json = await sbGet(
        `/api/live-score/match/${cleanId}/commentary?perPage=20&page=1`,
        fastTtl
    );

    if (json?.data && typeof json.data === 'object') return json.data;
    if (json?.score || Array.isArray(json?.balls)) return json;
    return null;
}

function normalizeTeamTokens(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t && !['xi', 'women', 'w', 'u19', 'a', 'team', 'cricket', 'club'].includes(t));
}

function doesEventMatchTeams(eventName, teamA, teamB) {
    const evLower = String(eventName || '').toLowerCase();
    if (!evLower.trim()) return false;

    const tokensA = normalizeTeamTokens(teamA);
    const tokensB = normalizeTeamTokens(teamB);

    const matchA = tokensA.length > 0 && tokensA.some((tk) => evLower.includes(tk));
    const matchB = tokensB.length > 0 && tokensB.some((tk) => evLower.includes(tk));

    if (matchA && matchB) return true;
    if (teamA && evLower.includes(String(teamA).toLowerCase().trim())) return true;
    if (teamB && evLower.includes(String(teamB).toLowerCase().trim())) return true;
    return false;
}

async function resolveBetfairCricketEventId(teamA, teamB, hintEventId) {
    const cleanHint = String(hintEventId || '').trim();
    if (cleanHint) {
        return { resolvedEventId: cleanHint, source: 'match_hint' };
    }

    try {
        const compRes = await sbGet('/api/betfair/competition-list/4', CACHE_TTL.LIVE_MS);
        if (!compRes || compRes.error || compRes.status === 404) {
            return {
                resolvedEventId: '',
                source: 'competition_list_unavailable',
                compStatus: compRes?.status || null,
                compError: compRes?.error || null
            };
        }

        const compPayload = compRes?.data && typeof compRes.data === 'object' ? compRes.data : compRes;
        const compList = Array.isArray(compPayload)
            ? compPayload
            : Array.isArray(compPayload?.data)
                ? compPayload.data
                : [];

        const compIds = compList
            .map((c) => String(c?.competition?.id || c?.id || c?.competitionId || '').trim())
            .filter(Boolean)
            .slice(0, 25);

        for (const compId of compIds) {
            const evRes = await sbGet(`/api/betfair/event-list/4/${encodeURIComponent(compId)}`, CACHE_TTL.LIVE_MS);
            if (!evRes || evRes.error || evRes.status === 404) continue;

            const evPayload = evRes?.data && typeof evRes.data === 'object' ? evRes.data : evRes;
            const evList = Array.isArray(evPayload)
                ? evPayload
                : Array.isArray(evPayload?.data)
                    ? evPayload.data
                    : [];

            for (const item of evList) {
                const evObj = item?.event || item || {};
                const evId = String(evObj?.id || evObj?.eventId || '').trim();
                const evName = String(evObj?.name || evObj?.eventName || '').trim();
                if (evId && doesEventMatchTeams(evName, teamA, teamB)) {
                    return {
                        resolvedEventId: evId,
                        source: 'betfair_event_list',
                        matchedEventName: evName,
                        competitionId: compId
                    };
                }
            }
        }

        return {
            resolvedEventId: '',
            source: 'not_found_in_betfair_events',
            competitionsChecked: compIds.length
        };
    } catch (err) {
        return {
            resolvedEventId: '',
            source: 'resolve_exception',
            error: err.message
        };
    }
}

async function fetchMatchMarketsRaw(eventId, matchId, teamA = '', teamB = '') {
    const cleanEventId = String(eventId || '').trim();
    const cleanMatchId = String(matchId || '').trim();
    const cacheKey = `${cleanEventId}|${cleanMatchId}|${teamA}|${teamB}`;
    const cached404Until = marketNotFoundCache.get(cacheKey);
    const now = Date.now();
    const isCoolingDown = Boolean(cached404Until && cached404Until > now);

    const endpointAttempts = [];
    let hit404 = false;
    let eventResolution = { resolvedEventId: cleanEventId, source: cleanEventId ? 'direct' : 'none' };

    if (isCoolingDown) {
        endpointAttempts.push({
            skipped: true,
            reason: '404_COOLDOWN_ACTIVE',
            cooldownRemainingMs: cached404Until - now
        });
    } else {
        eventResolution = await resolveBetfairCricketEventId(teamA, teamB, cleanEventId);
        const resolvedEvId = String(eventResolution?.resolvedEventId || '').trim();

        if (resolvedEvId) {
            const encEvId = encodeURIComponent(resolvedEvId);
            const bookmakerPaths = [
                `/api/betfair/fancy-bookmaker-odds/${encEvId}`,
                `/api/betfair/fancy-all-bookmaker-odds-v2/${encEvId}`,
                `/api/betfair/fancy-all-bookmaker-odds-v3/${encEvId}`,
                `/api/betfair/market-all-list/${encEvId}`
            ];

            for (const reqPath of bookmakerPaths) {
                try {
                    const res = await sbGet(reqPath, CACHE_TTL.LIVE_MS);
                    if (!res) {
                        endpointAttempts.push({ path: reqPath, status: 'null_response' });
                        continue;
                    }
                    if (res.status === 404 || res.error === 'Not Found') {
                        hit404 = true;
                        endpointAttempts.push({ path: reqPath, status: 404, error: res.error || 'Not Found' });
                        continue;
                    }
                    if (res.error) {
                        endpointAttempts.push({ path: reqPath, status: res.status || 'error', error: res.error });
                        continue;
                    }

                    const payload = res?.data && typeof res.data === 'object' ? res.data : res;
                    const list = Array.isArray(payload)
                        ? payload
                        : Array.isArray(payload?.data)
                            ? payload.data
                            : null;
                    const fancyArr = Array.isArray(payload?.fancy) ? payload.fancy : null;
                    const bookmakerArr = Array.isArray(payload?.bookmaker) ? payload.bookmaker : null;

                    const hasData = Boolean(
                        (list && list.length > 0) ||
                        (fancyArr && fancyArr.length > 0) ||
                        (bookmakerArr && bookmakerArr.length > 0) ||
                        (payload && typeof payload === 'object' && Object.keys(payload).length > 0)
                    );

                    endpointAttempts.push({
                        path: reqPath,
                        status: res.status || 200,
                        hasData,
                        allOddsLen: list ? list.length : 0,
                        bookmakerLen: bookmakerArr ? bookmakerArr.length : 0,
                        fancyLen: fancyArr ? fancyArr.length : 0
                    });

                    if (hasData) {
                        marketNotFoundCache.delete(cacheKey);
                        return {
                            allOdds: list || [],
                            oddsData: payload,
                            bookmaker: bookmakerArr || [],
                            fancy: fancyArr || []
                        };
                    }
                } catch (err) {
                    endpointAttempts.push({ path: reqPath, status: 'exception', error: err.message });
                }
            }
        }

        const targetIds = Array.from(new Set(
            [resolvedEvId, cleanEventId, cleanMatchId].filter(Boolean)
        ));

        for (const id of targetIds) {
            const encId = encodeURIComponent(id);
            const candidatePaths = [
                `/api/odds/all-odds/${encId}`,
                `/api/odds/v3/${encId}`,
                `/api/markets/odds/${encId}`,
                `/api/match/${encId}/odds`
            ];

            for (const reqPath of candidatePaths) {
                try {
                    const res = await sbGet(reqPath, CACHE_TTL.LIVE_MS);
                    if (!res || res.error || res.status === 404) {
                        if (res?.status === 404) hit404 = true;
                        continue;
                    }
                    const payload = res?.data && typeof res.data === 'object' ? res.data : res;
                    const list = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : null;
                    const fancyArr = Array.isArray(payload?.fancy) ? payload.fancy : null;
                    const bookmakerArr = Array.isArray(payload?.bookmaker) ? payload.bookmaker : null;

                    if ((list && list.length > 0) || (fancyArr && fancyArr.length > 0) || (bookmakerArr && bookmakerArr.length > 0)) {
                        marketNotFoundCache.delete(cacheKey);
                        return {
                            allOdds: list || [],
                            oddsData: payload,
                            bookmaker: bookmakerArr || [],
                            fancy: fancyArr || []
                        };
                    }
                } catch (_) {}
            }
        }

        if (hit404 && cacheKey !== '|') {
            marketNotFoundCache.set(cacheKey, Date.now() + MARKET_404_COOLDOWN_MS);
        }
    }

    return {
        allOdds: [],
        oddsData: null,
        bookmaker: [],
        fancy: []
    };
}

function normalizeBallSymbol(rawVal) {
    const s = String(rawVal ?? '').trim().toUpperCase();
    if (!s || s === '0' || s === 'DOT' || s === '.') return 'DOT';
    if (s === 'WK' || s === 'W' || s.includes('WICKET') || s.includes('OUT')) return 'W';
    if (['6', '4', '3', '2', '1'].includes(s)) return s;
    return s.slice(0, 4);
}

function extractCommentaryOversList(commentaryData) {
    if (!commentaryData) return [];

    const ballsArr = Array.isArray(commentaryData.balls) ? commentaryData.balls : [];
    const oversMap = new Map();

    ballsArr.forEach(item => {
        const ovSummary = item?.overSummary;
        if (ovSummary && Array.isArray(ovSummary.overSummaryBalls)) {
            const ovNum = Number(item.overNumber) || Number(ovSummary.overNumber) || 1;
            const mappedBalls = ovSummary.overSummaryBalls.map(normalizeBallSymbol);
            const scoreStr = ovSummary.totalScore !== undefined && ovSummary.totalScore !== null
                ? String(ovSummary.totalScore)
                : '';

            oversMap.set(ovNum, {
                overNumber: ovNum,
                balls: mappedBalls,
                score: scoreStr
            });
        }
    });

    const chronoBalls = [...ballsArr].sort((a, b) => {
        const ovDiff = (Number(a.overNumber) || 0) - (Number(b.overNumber) || 0);
        if (ovDiff !== 0) return ovDiff;
        const bDiff = (Number(a.ballNumber) || 0) - (Number(b.ballNumber) || 0);
        if (bDiff !== 0) return bDiff;
        return (Number(a.commentaryTimestamp) || 0) - (Number(b.commentaryTimestamp) || 0);
    });

    const groupedByOver = new Map();
    chronoBalls.forEach(b => {
        const ovNum = Number(b.overNumber) || 1;
        if (!groupedByOver.has(ovNum)) groupedByOver.set(ovNum, []);
        groupedByOver.get(ovNum).push(normalizeBallSymbol(b.value));
    });

    groupedByOver.forEach((ballsList, ovNum) => {
        const existing = oversMap.get(ovNum);
        if (!existing || !existing.balls || existing.balls.length === 0) {
            oversMap.set(ovNum, {
                overNumber: ovNum,
                balls: ballsList,
                score: existing ? existing.score : ''
            });
        }
    });

    return Array.from(oversMap.values()).sort((a, b) => a.overNumber - b.overNumber);
}

function extractLatestCommentaryInfo(commentaryData) {
    const ballsArr = Array.isArray(commentaryData?.balls) ? commentaryData.balls : [];
    if (ballsArr.length === 0) {
        return {
            latestCommentary: '',
            latestBall: '',
            latestOver: '',
            latestBallNumber: '',
            latestBallTimestamp: 0,
            rawBallValue: ''
        };
    }

    const sorted = [...ballsArr].sort((a, b) => {
        const tsDiff = (Number(b.commentaryTimestamp) || 0) - (Number(a.commentaryTimestamp) || 0);
        if (tsDiff !== 0) return tsDiff;
        const ovDiff = (Number(b.overNumber) || 0) - (Number(a.overNumber) || 0);
        if (ovDiff !== 0) return ovDiff;
        return (Number(b.ballNumber) || 0) - (Number(a.ballNumber) || 0);
    });

    const top = sorted[0] || {};
    return {
        latestCommentary: safestr(top.commentary || top.text || top.description, ''),
        latestBall: normalizeBallSymbol(top.value),
        rawBallValue: safestr(top.value, ''),
        latestOver: top.overNumber !== undefined && top.overNumber !== null ? String(top.overNumber) : '',
        latestBallNumber: top.ballNumber !== undefined && top.ballNumber !== null ? String(top.ballNumber) : '',
        latestBallTimestamp: Number(top.commentaryTimestamp) || 0
    };
}

function logApiRawSnapshot(matchId, rawLiveMatch, scoreObj, latestComm, scoreA, oversA, scoreB, oversB, fetchedAtMs) {
    const snapshotSig = [
        scoreA,
        oversA,
        scoreB,
        oversB,
        latestComm.latestOver || '',
        latestComm.latestBallNumber || '',
        latestComm.rawBallValue || latestComm.latestBall || '',
        latestComm.latestBallTimestamp || '',
        rawLiveMatch?.sessionStatus || '',
        scoreObj?.status || ''
    ].join('|');

    if (lastLoggedSnapshotByMatch.get(matchId) === snapshotSig) return;
    lastLoggedSnapshotByMatch.set(matchId, snapshotSig);
}

async function loadMatchData(matchId) {
    const cleanId = String(matchId || '').trim();
    if (!cleanId) return null;

    const fetchedAtMs = Date.now();
    const [liveList, commentary] = await Promise.all([
        fetchLiveMatchesRaw(),
        fetchCommentaryRaw(cleanId)
    ]);

    const rawLiveMatch = liveList.find(
        m => String(m._id || m.id || m.matchId || '').trim() === cleanId
    ) || null;

    if (!rawLiveMatch && !commentary) {
        try {
            const [rawUpcomingSeries, rawSeries] = await Promise.all([
                fetchUpcomingSeriesRaw(),
                fetchSeriesListRaw()
            ]);
            const seriesIds = collectSeriesIds(rawUpcomingSeries, rawSeries, 250);

            const matchesArrays = await Promise.all(
                seriesIds.map(sid => fetchSeriesMatchesRaw(sid).catch(() => []))
            );
            const foundUpcoming = matchesArrays
                .flat()
                .find(m => String(m?._id || m?.id || m?.matchId || '').trim() === cleanId);

            if (foundUpcoming) {
                const upNorm = normalizeUpcomingMatchCard(foundUpcoming);
                if (upNorm) {
                    const startTs = parseTimestamp(
                        foundUpcoming?.startDate || foundUpcoming?.start_date || foundUpcoming?.startTime || upNorm.countdownTimestamp
                    );
                    const hasStarted = startTs && startTs <= Date.now();
                    const resolvedStatus = hasStarted ? 'LIVE' : 'UPCOMING';
                    const formatBadge = upNorm.formatBadge || detectMatchFormat([
                        foundUpcoming?.format,
                        foundUpcoming?.matchType,
                        foundUpcoming?.type,
                        upNorm.tournament,
                        foundUpcoming?.seriesName,
                        foundUpcoming?.name,
                        upNorm.teamA,
                        upNorm.teamB
                    ].filter(Boolean).join(' '));

                    const marketBundle = await fetchMatchMarketsRaw(
                        upNorm.eventId,
                        cleanId,
                        upNorm.teamA,
                        upNorm.teamB
                    );

                    return {
                        id: esc(cleanId),
                        eventId: esc(upNorm.eventId || ''),
                        tournament: upNorm.tournament,
                        formatBadge: esc(formatBadge),
                        teamA: upNorm.teamA,
                        teamB: upNorm.teamB,
                        shortA: upNorm.shortA,
                        shortB: upNorm.shortB,
                        logoA: upNorm.logoA,
                        logoB: upNorm.logoB,
                        flagA: '',
                        flagB: '',
                        scoreA: '-',
                        oversA: '',
                        scoreB: '-',
                        oversB: '',
                        oversList: [],
                        liveEvent: null,
                        latestCommentary: '',
                        matchNote: '',
                        resultText: '',
                        status: resolvedStatus,
                        isLive: resolvedStatus === 'LIVE',
                        matchStateText: resolvedStatus,
                        dateTime: esc(formatDateTimeIST(startTs) || upNorm.dateTime || ''),
                        venue: upNorm.venue,
                        countdownTimestamp: resolvedStatus === 'UPCOMING' ? startTs : null,
                        breakTimerMode: null,
                        breakEndTimestamp: null,
                        breakStartTimestamp: null,
                        allOdds: marketBundle.allOdds,
                        oddsData: marketBundle.oddsData,
                        bookmaker: marketBundle.bookmaker,
                        fancy: marketBundle.fancy
                    };
                }
            }
        } catch (e) {
            console.error('Upcoming match lookup error:', e.message);
        }
        return null;
    }

    const scoreObj = commentary?.score || {};
    const teamsObj = scoreObj.teams || {};
    const cTeam1 = teamsObj.team1 || null;
    const cTeam2 = teamsObj.team2 || null;

    const lT1 = rawLiveMatch?.teams?.t1 || {};
    const lT2 = rawLiveMatch?.teams?.t2 || {};

    const teamAName = safestr(cTeam1?.name || lT1.name, '');
    const teamBName = safestr(cTeam2?.name || lT2.name, '');

    const shortA = safestr(cTeam1?.shortName || lT1.short_name, teamAName.slice(0, 4).toUpperCase());
    const shortB = safestr(cTeam2?.shortName || lT2.short_name, teamBName.slice(0, 4).toUpperCase());

    const logoA = safestr(cTeam1?.logo || lT1.logo, '');
    const logoB = safestr(cTeam2?.logo || lT2.logo, '');

    const parsedA = formatTeamInnings(cTeam1, lT1);
    const parsedB = formatTeamInnings(cTeam2, lT2);
    const scoreA = parsedA.score;
    const oversA = parsedA.overs;
    const scoreB = parsedB.score;
    const oversB = parsedB.overs;

    const rawNote = safestr(
        rawLiveMatch?.sessionStatus || scoreObj.tossDecision || '',
        ''
    );
    const rawResult = safestr(rawLiveMatch?.result?.message || '', '');

    let status = getSportBexStatus(
        scoreObj.status || rawLiveMatch?.status,
        rawLiveMatch?.isLive ?? (scoreObj.status === 'LIVE'),
        `${rawNote} ${rawResult}`
    );

    const startTs = parseTimestamp(rawLiveMatch?.startDate || rawLiveMatch?.start_date || rawLiveMatch?.timestamp);
    if (status === 'UPCOMING' && startTs && startTs <= Date.now()) {
        status = 'LIVE';
    }

    const oversList = extractCommentaryOversList(commentary);
    const latestComm = extractLatestCommentaryInfo(commentary);
    logApiRawSnapshot(cleanId, rawLiveMatch, scoreObj, latestComm, scoreA, oversA, scoreB, oversB, fetchedAtMs);

    const breakInfo = status === 'BREAK'
        ? extractBreakTimerInfo(rawLiveMatch, scoreObj, rawNote)
        : { breakTimerMode: null, breakEndTimestamp: null, breakStartTimestamp: null };

    const matchStateText = status === 'FINISHED'
        ? (rawResult || rawNote || 'FINISHED')
        : (status === 'BREAK'
            ? (rawNote || 'BREAK')
            : (status === 'LIVE' ? 'LIVE' : status));

    const formatBadge = detectMatchFormat([
        rawLiveMatch?.format,
        rawLiveMatch?.matchType,
        scoreObj?.matchType,
        rawLiveMatch?.seriesName,
        rawLiveMatch?.name,
        teamAName,
        teamBName
    ].filter(Boolean).join(' '));

    const marketBundle = await fetchMatchMarketsRaw(
        rawLiveMatch?.eventId,
        cleanId,
        teamAName,
        teamBName
    );

    return {
        id: esc(cleanId),
        eventId: esc(rawLiveMatch?.eventId || ''),
        tournament: esc([rawLiveMatch?.seriesName, rawLiveMatch?.name].filter(Boolean).join(' • ')),
        formatBadge: esc(formatBadge),
        teamA: esc(teamAName),
        teamB: esc(teamBName),
        shortA: esc(shortA),
        shortB: esc(shortB),
        logoA: esc(logoA),
        logoB: esc(logoB),
        flagA: '',
        flagB: '',
        scoreA: esc(scoreA),
        oversA: esc(oversA),
        scoreB: esc(scoreB),
        oversB: esc(oversB),
        oversList,
        liveEvent: {
            latestBall: latestComm.latestBall,
            latestOver: latestComm.latestOver,
            latestBallNumber: latestComm.latestBallNumber,
            latestBallTimestamp: latestComm.latestBallTimestamp
        },
        latestCommentary: esc(latestComm.latestCommentary),
        matchNote: esc(rawNote),
        resultText: esc(rawResult),
        status,
        isLive: status === 'LIVE',
        matchStateText: esc(matchStateText),
        dateTime: esc(formatDateTimeIST(startTs) || rawNote || ''),
        venue: esc(rawLiveMatch?.ground || ''),
        countdownTimestamp: status === 'UPCOMING' ? startTs : null,
        breakTimerMode: breakInfo.breakTimerMode,
        breakEndTimestamp: breakInfo.breakEndTimestamp,
        breakStartTimestamp: breakInfo.breakStartTimestamp,
        allOdds: marketBundle.allOdds,
        oddsData: marketBundle.oddsData,
        bookmaker: marketBundle.bookmaker,
        fancy: marketBundle.fancy
    };
}

// ---------------------------------------------------------------------------
// AVIATOR SMOOTH & CONTROLLED CRASH ENGINE (CAPPED AT 4.00x, LOW PAYOUT CURVE)
// ---------------------------------------------------------------------------
const AVIATOR_LIVE_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0, 0);
const AVIATOR_LIVE_WAIT_MS = 5000;
const AVIATOR_LIVE_FLIGHT_MS = 6500;
const AVIATOR_LIVE_CRASH_SHOW_MS = 2500;
const AVIATOR_LIVE_CYCLE_MS = AVIATOR_LIVE_WAIT_MS + AVIATOR_LIVE_FLIGHT_MS + AVIATOR_LIVE_CRASH_SHOW_MS;

const aviatorRoundPlans = new Map();
const realActiveBetsByRound = new Map();

function recordRealAviatorBet(roundId, username, stake) {
    const rid = String(roundId || '').trim();
    const cleanUser = String(username || '').trim();
    const cleanStake = Number(stake) || 0;
    if (!rid || cleanStake <= 0) return;
    if (!cleanUser || /^(bot_|dummy_|sim_)/i.test(cleanUser)) return;

    if (!realActiveBetsByRound.has(rid)) {
        realActiveBetsByRound.set(rid, new Map());
    }
    const userMap = realActiveBetsByRound.get(rid);
    userMap.set(cleanUser.toLowerCase(), (userMap.get(cleanUser.toLowerCase()) || 0) + cleanStake);
}

function getRealStakeForRound(roundId) {
    const userMap = realActiveBetsByRound.get(String(roundId || '').trim());
    if (!userMap) return 0;
    let sum = 0;
    for (const v of userMap.values()) sum += Number(v) || 0;
    return sum;
}

function pseudoRandom01(seedNum) {
    const x = Math.sin(seedNum * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
}

function computeControlledCrashPoint(roundIdx, realStakeTotal) {
    const r1 = pseudoRandom01(roundIdx * 17 + 5);
    const r2 = pseudoRandom01(roundIdx * 31 + 11);
    const mix = (r1 * 0.6) + (r2 * 0.4);
    const skewed = Math.pow(mix, 2.4);

    if (realStakeTotal > 0) {
        return +Math.min(1.65, Math.max(1.02, 1.02 + skewed * 0.63)).toFixed(2);
    }

    return +Math.min(AVIATOR_MAX_CRASH, Math.max(1.05, 1.05 + skewed * (AVIATOR_MAX_CRASH - 1.05))).toFixed(2);
}

function getAviatorRoundSnapshot(wallMs = Date.now()) {
    const safeNow = Number(wallMs) || Date.now();
    const elapsedSinceEpoch = Math.max(0, safeNow - AVIATOR_LIVE_EPOCH_MS);
    const roundIdx = Math.floor(elapsedSinceEpoch / AVIATOR_LIVE_CYCLE_MS) + 1;
    const cycleStartMs = AVIATOR_LIVE_EPOCH_MS + (roundIdx - 1) * AVIATOR_LIVE_CYCLE_MS;
    const flightStartMs = cycleStartMs + AVIATOR_LIVE_WAIT_MS;
    const crashAtMs = flightStartMs + AVIATOR_LIVE_FLIGHT_MS;
    const cycleEndMs = cycleStartMs + AVIATOR_LIVE_CYCLE_MS;

    let phase = 'WAITING';
    if (safeNow >= flightStartMs && safeNow < crashAtMs) phase = 'FLYING';
    else if (safeNow >= crashAtMs) phase = 'CRASHED';

    const ridKey = String(roundIdx);
    const currentRealStake = getRealStakeForRound(ridKey);
    let plan = aviatorRoundPlans.get(ridKey);

    if (!plan) {
        plan = {
            crashPoint: computeControlledCrashPoint(roundIdx, currentRealStake),
            realStakeTotal: currentRealStake,
            locked: phase !== 'WAITING'
        };
        aviatorRoundPlans.set(ridKey, plan);
    } else if (!plan.locked) {
        plan.realStakeTotal = currentRealStake;
        plan.crashPoint = computeControlledCrashPoint(roundIdx, currentRealStake);
        if (phase !== 'WAITING') plan.locked = true;
    }

    const cappedCrash = Math.min(AVIATOR_MAX_CRASH, Number(plan.crashPoint) || 1.05);
    const flightProgress = phase === 'FLYING'
        ? Math.min(1, Math.max(0, (safeNow - flightStartMs) / AVIATOR_LIVE_FLIGHT_MS))
        : (phase === 'CRASHED' ? 1 : 0);

    const currentMultiplier = phase === 'FLYING'
        ? +Math.min(cappedCrash, 1 + (cappedCrash - 1) * flightProgress).toFixed(2)
        : (phase === 'CRASHED' ? cappedCrash : 1.00);

    return {
        now: safeNow,
        roundId: roundIdx,
        phase,
        crashPoint: cappedCrash,
        currentMultiplier,
        flightProgress: +flightProgress.toFixed(4),
        realStakeTotal: plan.realStakeTotal,
        cycleStartMs,
        flightStartMs,
        flightDurationMs: AVIATOR_LIVE_FLIGHT_MS,
        crashAtMs,
        cycleEndMs
    };
}

app.post('/api/aviator/bet', (req, res) => {
    const { roundId, username, amount } = req.body || {};
    const now = Date.now();
    const snap = getAviatorRoundSnapshot(now);
    const targetRound = roundId || snap.roundId;
    recordRealAviatorBet(targetRound, username, amount);
    const updated = getAviatorRoundSnapshot(now);
    return res.json({
        success: true,
        roundId: targetRound,
        crashPoint: updated.crashPoint,
        realStakeTotal: updated.realStakeTotal
    });
});

app.get('/api/aviator/state', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.json({ success: true, ...getAviatorRoundSnapshot(Date.now()) });
});

app.get('/api/time', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({ now: Date.now() });
});

app.get('/healthz', (req, res) => {
    res.status(200).send('ok');
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/beach-roulette.jpg', (req, res) => {
    res.sendFile(path.join(__dirname, 'beach-roulette.jpg'));
});

app.get('/bottom-clips.js', (req, res) => {
    res.sendFile(path.join(__dirname, 'bottom-clips.js'));
});

app.get('/roulette-clips.js', (req, res) => {
    res.sendFile(path.join(__dirname, 'roulette-clips.js'));
});

app.get('/beach-roulette.html', (req, res) => {
    sendGameHtmlWithWallet(res, path.join(__dirname, 'beach-roulette.html'));
});

app.get('/beach-roulette', (req, res) => {
    sendGameHtmlWithWallet(res, path.join(__dirname, 'beach-roulette.html'));
});

app.get('/aviator.html', (req, res) => {
    sendGameHtmlWithWallet(res, path.join(__dirname, 'aviator.html'));
});

app.get('/diamondx.html', (req, res) => {
    sendGameHtmlWithWallet(res, path.join(__dirname, 'diamondx.html'));
});

app.get('/:page.html', (req, res, next) => {
    const safeName = path.basename(req.params.page) + '.html';
    if (safeName === 'index.html') return next();
    const fullPath = path.join(__dirname, safeName);
    if (fs.existsSync(fullPath)) {
        return sendGameHtmlWithWallet(res, fullPath);
    }
    return next();
});

app.get('/switch-to-client', async (req, res) => {
    const targetUser = String(req.query.user || 'Client').trim() || 'Client';
    const adminToken = req.query.admin_token || MASTER_ADMIN_KEY;
    const wallet = await getWalletRecord(targetUser);
    res.redirect(
        `/dashboard?user=${encodeURIComponent(targetUser)}&points=${encodeURIComponent(wallet.balance.toFixed(2))}&exposure=${encodeURIComponent(wallet.exposure.toFixed(2))}&admin_token=${encodeURIComponent(adminToken)}`
    );
});

app.get('/dashboard', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const requestedUser = String(req.query.user || 'Client').trim() || 'Client';
    const wallet = await getWalletRecord(requestedUser);
    const forceQuery = String(req.query.force || '').toLowerCase() === 'true' || String(req.query.force || '') === '1';
    const queryPts = Number(req.query.points);
    const hasQueryPts = req.query.points !== undefined && req.query.points !== '' && Number.isFinite(queryPts) && queryPts >= 0;

    let effectivePoints = wallet.balance;
    if (forceQuery && hasQueryPts) {
        effectivePoints = roundPts(queryPts);
    } else if (hasQueryPts && wallet.balance === 0 && wallet.exposure === 0) {
        effectivePoints = roundPts(queryPts);
    }

    if (effectivePoints !== wallet.balance) {
        await saveWalletRecord({
            username: requestedUser,
            balance: effectivePoints,
            exposure: wallet.exposure,
            lastSettledZeroAt: wallet.lastSettledZeroAt || 0
        });
    }

    const user = {
        username: esc(requestedUser),
        points: effectivePoints,
        exposure: wallet.exposure
    };

    let liveMatches = [];
    let upcomingItems = [];

    try {
        const [rawLive, rawSeries, rawUpcomingSeries] = await Promise.all([
            fetchLiveMatchesRaw(),
            fetchSeriesListRaw(),
            fetchUpcomingSeriesRaw()
        ]);

        const now = Date.now();
        const within24hLimit = now + UPCOMING_24H_MS;
        const within30dLimit = now + UPCOMING_30D_MS;

        const liveFromApi = (Array.isArray(rawLive) ? rawLive : [])
            .filter(m => m && (m._id || m.id || m.matchId))
            .map(m => {
                const norm = normalizeLiveMatchCard(m);
                return norm ? enrichMatchCard(norm, m, now) : null;
            })
            .filter(Boolean);

        const seriesIds = collectSeriesIds(rawUpcomingSeries, rawSeries, 250);

        const seriesMatchesArrays = await Promise.all(
            seriesIds.map(sid => fetchSeriesMatchesRaw(sid).catch(() => []))
        );

        const flatSeriesMatches = seriesMatchesArrays.flat();

        const startedFromSeries = flatSeriesMatches
            .filter(m => m && (m._id || m.id || m.matchId))
            .map(m => {
                const norm = normalizeUpcomingMatchCard(m);
                if (!norm) return null;
                const ts = parseTimestamp(
                    m?.startDate || m?.start_date || m?.startTime || m?.date || norm.startTs || norm.countdownTimestamp
                );
                if (norm.status === 'LIVE' || (ts && ts <= now && ts >= now - 12 * 60 * 60 * 1000)) {
                    return enrichMatchCard({
                        ...norm,
                        status: 'LIVE',
                        isLive: true,
                        dateTime: norm.dateTime || 'LIVE'
                    }, m, now);
                }
                return null;
            })
            .filter(Boolean);

        const seenLiveIds = new Set();
        liveMatches = [...liveFromApi, ...startedFromSeries].filter(m => {
            if (!m || !m.id || seenLiveIds.has(m.id)) return false;
            seenLiveIds.add(m.id);
            return true;
        });

        const seenUpcomingIds = new Set();

        const upcomingWithin30dSorted = flatSeriesMatches
            .filter(m => m && (m._id || m.id || m.matchId))
            .map(m => {
                const norm = normalizeUpcomingMatchCard(m);
                return norm ? enrichMatchCard(norm, m, now) : null;
            })
            .filter(m => {
                if (!m || !m.id) return false;
                if (seenLiveIds.has(m.id) || seenUpcomingIds.has(m.id)) return false;
                if (m.status !== 'UPCOMING') return false;

                const ts = Number(m.startTs || 0);
                if (!ts) return false;
                if (ts <= now - PAST_GRACE_MS) return false;
                if (ts > within30dLimit) return false;

                seenUpcomingIds.add(m.id);
                return true;
            })
            .sort((a, b) => {
                const tsA = Number(a.startTs || Number.MAX_SAFE_INTEGER);
                const tsB = Number(b.startTs || Number.MAX_SAFE_INTEGER);

                const aIn24h = tsA <= within24hLimit ? 0 : 1;
                const bIn24h = tsB <= within24hLimit ? 0 : 1;
                if (aIn24h !== bIn24h) return aIn24h - bIn24h;

                return tsA - tsB;
            });

        upcomingItems = upcomingWithin30dSorted;
    } catch (err) {
        console.error('Dashboard Error:', err.message);
    }

    const rendered = renderDashboardPage(user, liveMatches, upcomingItems);
    res.send(injectDashboardWalletSync(rendered, requestedUser));
});

app.get('/find-match', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const [rawLive, rawSeries, rawUpcomingSeries] = await Promise.all([
            fetchLiveMatchesRaw(),
            fetchSeriesListRaw(),
            fetchUpcomingSeriesRaw()
        ]);

        const seriesIds = collectSeriesIds(rawUpcomingSeries, rawSeries, 250);
        const matchesArrays = await Promise.all(
            seriesIds.map((sid) => fetchSeriesMatchesRaw(sid).catch(() => []))
        );
        const allSeriesMatches = matchesArrays.flat();

        const matchFilter = (m) => {
            if (!q) return true;
            const text = JSON.stringify(m || {}).toLowerCase();
            return text.includes(q);
        };

        res.json({
            query: q || 'ALL',
            seriesScannedCount: seriesIds.length,
            liveMatchesFound: rawLive.filter(matchFilter),
            seriesMatchesFound: allSeriesMatches.filter(matchFilter).slice(0, 30)
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/match/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    try {
        const match = await loadMatchData(req.params.id);
        if (!match) {
            return res.status(404).json({
                success: false,
                message: 'Match data not available'
            });
        }
        return res.json({
            success: true,
            match,
            markets: {
                allOdds: match.allOdds || [],
                oddsData: match.oddsData || null,
                bookmaker: match.bookmaker || [],
                fancy: match.fancy || []
            }
        });
    } catch (err) {
        console.error('Live Match API Error:', err.message);
        return res.status(500).json({
            success: false,
            message: 'Unable to fetch match data'
        });
    }
});

app.get('/match/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const requestedUser = String(req.query.user || 'Client').trim() || 'Client';
    const wallet = await getWalletRecord(requestedUser);

    const user = {
        username: esc(requestedUser),
        points: wallet.balance,
        exposure: wallet.exposure
    };

    const matchId = req.params.id;
    let matchData = {
        id: esc(matchId),
        tournament: '',
        formatBadge: 'MATCH',
        teamA: '',
        teamB: '',
        shortA: '',
        shortB: '',
        logoA: '',
        logoB: '',
        flagA: '',
        flagB: '',
        scoreA: '-',
        oversA: '',
        scoreB: '-',
        oversB: '',
        oversList: [],
        liveEvent: null,
        latestCommentary: '',
        matchNote: '',
        resultText: '',
        status: 'UPCOMING',
        isLive: false,
        matchStateText: '',
        dateTime: '',
        venue: '',
        countdownTimestamp: null,
        breakTimerMode: null,
        breakEndTimestamp: null,
        breakStartTimestamp: null,
        allOdds: [],
        oddsData: null,
        bookmaker: [],
        fancy: []
    };

    try {
        const loaded = await loadMatchData(matchId);
        if (loaded) matchData = loaded;
    } catch (err) {
        console.error('Match Detail Error:', err.message);
    }

    res.send(renderMatchDetailPage(user, matchData));
});

// ---------------------------------------------------------------------------
// 24/7 BEACH ROULETTE (20s COUNTDOWN -> CENTER VIDEO -> WINNER SAVE -> NEXT 20s)
// ---------------------------------------------------------------------------
const ROULETTE_BET_MS = 20 * 1000;
const ROULETTE_DEFAULT_VIDEO_MS = 22 * 1000;
const ROULETTE_LIVE_STATE_FILE = path.join(DATA_DIR, 'roulette-live-state.json');

const ROULETTE_CENTER_CLIPS = [
    { src: '/roulette-clips/clip.01.mp4', number: 16, durationMs: 22000 },
    { src: '/roulette-clips/clip.2.mp4', number: 3, durationMs: 22000 },
    { src: '/roulette-clips/clip03.mp4', number: 31, durationMs: 23000 },
    { src: '/roulette-clips/clip04.mp4', number: 17, durationMs: 23000 },
    { src: '/roulette-clips/clip05.mp4', number: 2, durationMs: 22000 },
    { src: '/roulette-clips/clip06.mp4', number: 27, durationMs: 23000 },
    { src: '/roulette-clips/clip07.mp4', number: 20, durationMs: 22000 },
    { src: '/roulette-clips/clip08.mp4', number: 31, durationMs: 24000 },
    { src: '/roulette-clips/clip09.mp4', number: 28, durationMs: 23000 },
    { src: '/roulette-clips/clip10.mp4', number: 17, durationMs: 20000 },
    { src: '/roulette-clips/clip11.mp4', number: 3, durationMs: 21000 },
    { src: '/roulette-clips/clip12.mp4', number: 0, durationMs: 22000 },
    { src: '/roulette-clips/clip13.mp4', number: 18, durationMs: 21000 },
    { src: '/roulette-clips/clip14.mp4', number: 25, durationMs: 22000 },
    { src: '/roulette-clips/clip15.mp4', number: 13, durationMs: 26000 },
    { src: '/roulette-clips/clip16.mp4', number: 10, durationMs: 21000 },
    { src: '/roulette-clips/clip17.mp4', number: 17, durationMs: 22000 },
    { src: '/roulette-clips/clip18.mp4', number: 2, durationMs: 22000 },
    { src: '/roulette-clips/clip19.mp4', number: 12, durationMs: 21000 },
    { src: '/roulette-clips/clip20.mp4', number: 15, durationMs: 24000 },
    { src: '/roulette-clips/clip21.mp4', number: 1, durationMs: 21000 },
    { src: '/roulette-clips/clip22.mp4', number: 23, durationMs: 22000 },
    { src: '/roulette-clips/clip23.mp4', number: 25, durationMs: 22000 }
];

const autoSettledCycleIds = new Set();
let rouletteLock = Promise.resolve();
let isSettlerTickRunning = false;

function withRouletteLock(fn) {
    const next = rouletteLock.then(fn, fn);
    rouletteLock = next.catch(() => {});
    return next;
}

function getClipForRound(roundId) {
    const idx = Math.abs(Math.trunc(Number(roundId) || 1)) % ROULETTE_CENTER_CLIPS.length;
    return ROULETTE_CENTER_CLIPS[idx];
}

function seedRouletteHistory() {
    try {
        const list = loadLocalResults();
        list.forEach((item) => {
            const g = String(item?.game || 'Beach Roulette').toLowerCase();
            if (g !== 'aviator' && g !== 'coral roulette' && item?.roundId !== undefined) {
                autoSettledCycleIds.add(String(item.roundId).trim());
            }
        });
    } catch (_) {}
}

function loadRouletteState() {
    seedRouletteHistory();
    const now = Date.now();
    try {
        if (fs.existsSync(ROULETTE_LIVE_STATE_FILE)) {
            const s = JSON.parse(fs.readFileSync(ROULETTE_LIVE_STATE_FILE, 'utf8'));
            if (s && Number.isFinite(Number(s.roundId))) {
                const roundId = Math.max(1, Math.trunc(Number(s.roundId)));
                const clip = s.clipConfig || getClipForRound(roundId);
                return {
                    roundId,
                    phase: s.phase === 'VIDEO_PLAYING' ? 'VIDEO_PLAYING' : 'BETTING',
                    bettingEndsAt: Number(s.bettingEndsAt) || (now + ROULETTE_BET_MS),
                    videoStartedAt: s.videoStartedAt ? Number(s.videoStartedAt) : null,
                    videoEndsAt: s.videoEndsAt ? Number(s.videoEndsAt) : null,
                    clipConfig: clip,
                    lastWinner: s.lastWinner || null
                };
            }
        }
    } catch (_) {}

    let maxId = 0;
    for (const id of autoSettledCycleIds) {
        const n = Number(id);
        if (Number.isInteger(n) && n > maxId) maxId = n;
    }
    const startRound = maxId + 1;
    return {
        roundId: startRound,
        phase: 'BETTING',
        bettingEndsAt: now + ROULETTE_BET_MS,
        videoStartedAt: null,
        videoEndsAt: null,
        clipConfig: getClipForRound(startRound),
        lastWinner: null
    };
}

function saveRouletteState(state) {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(ROULETTE_LIVE_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (_) {}
}

let rouletteLiveState = loadRouletteState();

async function saveRoundWinnerAndStartNext(roundId, winnerNum, source, endedAtMs = Date.now()) {
    const cleanRound = Math.max(1, Math.trunc(Number(roundId) || rouletteLiveState.roundId));
    const ridStr = String(cleanRound);
    const clip = rouletteLiveState.clipConfig || getClipForRound(cleanRound);
    const winNum = Number.isInteger(Number(winnerNum)) && Number(winnerNum) >= 0 && Number(winnerNum) <= 36
        ? Number(winnerNum)
        : Number(clip.number);
    const formatted = String(winNum).padStart(2, '0');
    const settledTs = Number(endedAtMs) || Date.now();
    const dateStr = getTodayDateStr(settledTs);

    if (!autoSettledCycleIds.has(ridStr)) {
        autoSettledCycleIds.add(ridStr);
        await saveLocalFirstResult({
            id: `Beach Roulette_${dateStr}_${ridStr}`,
            roundId: ridStr,
            winner: formatted,
            winnerNumber: winNum,
            clipSrc: clip.src,
            game: 'Beach Roulette',
            date: dateStr,
            source,
            createdAt: new Date(settledTs).toISOString(),
            timestamp: settledTs
        });
    }

    const nextRound = cleanRound + 1;
    const now = Date.now();
    rouletteLiveState = {
        roundId: nextRound,
        phase: 'BETTING',
        bettingEndsAt: now + ROULETTE_BET_MS,
        videoStartedAt: null,
        videoEndsAt: null,
        clipConfig: getClipForRound(nextRound),
        lastWinner: {
            roundId: ridStr,
            winner: formatted,
            winnerNumber: winNum,
            settledAt: settledTs
        }
    };
    saveRouletteState(rouletteLiveState);
    return rouletteLiveState;
}

async function advanceRouletteLoop(now = Date.now()) {
    if (rouletteLiveState.phase === 'BETTING') {
        if (now >= Number(rouletteLiveState.bettingEndsAt || 0)) {
            const clip = rouletteLiveState.clipConfig || getClipForRound(rouletteLiveState.roundId);
            const dur = Number(clip.durationMs) || ROULETTE_DEFAULT_VIDEO_MS;
            rouletteLiveState.phase = 'VIDEO_PLAYING';
            rouletteLiveState.videoStartedAt = now;
            rouletteLiveState.videoEndsAt = now + dur;
            rouletteLiveState.clipConfig = clip;
            saveRouletteState(rouletteLiveState);
        }
        return;
    }

    if (rouletteLiveState.phase === 'VIDEO_PLAYING') {
        const endAt = Number(rouletteLiveState.videoEndsAt || 0);
        if (endAt > 0 && now >= endAt) {
            const clip = rouletteLiveState.clipConfig || getClipForRound(rouletteLiveState.roundId);
            await saveRoundWinnerAndStartNext(
                rouletteLiveState.roundId,
                clip.number,
                'server-24x7-video-ended',
                endAt
            );
        }
    }
}

app.get('/api/roulette/state', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const state = await withRouletteLock(async () => {
        await advanceRouletteLoop(Date.now());
        return { ...rouletteLiveState };
    });
    const remainingSec = state.phase === 'BETTING'
        ? Math.max(0, Math.ceil((state.bettingEndsAt - Date.now()) / 1000))
        : 0;
    return res.json({ success: true, now: Date.now(), remainingSec, state });
});

app.post('/api/roulette/video-started', async (req, res) => {
    const { roundId, durationMs } = req.body || {};
    const state = await withRouletteLock(async () => {
        const now = Date.now();
        await advanceRouletteLoop(now);
        if (Number(roundId) === Number(rouletteLiveState.roundId)) {
            const dur = Math.min(180000, Math.max(5000, Number(durationMs) || rouletteLiveState.clipConfig?.durationMs || ROULETTE_DEFAULT_VIDEO_MS));
            rouletteLiveState.phase = 'VIDEO_PLAYING';
            if (!rouletteLiveState.videoStartedAt) rouletteLiveState.videoStartedAt = now;
            rouletteLiveState.videoEndsAt = now + dur;
            saveRouletteState(rouletteLiveState);
        }
        return { ...rouletteLiveState };
    });
    return res.json({ success: true, state });
});

app.post('/api/roulette/complete-round', async (req, res) => {
    try {
        const { roundId, winnerNumber, endedAt } = req.body || {};
        const out = await withRouletteLock(async () => {
            const target = Number(roundId) || rouletteLiveState.roundId;
            if (target !== rouletteLiveState.roundId) {
                return { duplicate: true, state: { ...rouletteLiveState } };
            }
            const nextState = await saveRoundWinnerAndStartNext(
                target,
                winnerNumber,
                'client-video-ended',
                endedAt || Date.now()
            );
            return { duplicate: false, winner: nextState.lastWinner, state: { ...nextState } };
        });
        return res.json({ success: true, ...out });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
});

function startBackgroundRouletteSettler() {
    const tick = async () => {
        if (isSettlerTickRunning) return;
        isSettlerTickRunning = true;
        try {
            await withRouletteLock(async () => {
                await advanceRouletteLoop(Date.now());
            });
        } catch (err) {
            console.error('[ROULETTE_24X7] Loop error:', err.message);
        } finally {
            isSettlerTickRunning = false;
        }
    };

    tick();
    setInterval(tick, 1000);
}

// ---------------------------------------------------------------------------
// 24/7 BACKGROUND AVIATOR AUTO-SETTLER (5-DAY ROLLING HISTORY, CAPPED AT 4.00x)
// ---------------------------------------------------------------------------
const AVIATOR_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0, 0);
const AVIATOR_WAIT_MS = 5000;
const AVIATOR_MAX_FLIGHT_MS = 16000;
const AVIATOR_CRASH_SHOW_MS = 3000;
const AVIATOR_MAX_CATCHUP_ROUNDS = 25;

function getAviatorCrashPoint(roundIdx) {
    const n = Math.max(1, Number(roundIdx) || 1);
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    const r = x - Math.floor(x);
    const skewed = Math.pow(r, 2.4);
    const crash = 1.05 + skewed * (AVIATOR_MAX_CRASH - 1.05);
    return +Math.min(AVIATOR_MAX_CRASH, Math.max(1.05, crash)).toFixed(2);
}

function getAviatorFlightMs(crashPt) {
    const clampedCrash = Math.min(AVIATOR_MAX_CRASH, Math.max(1.0, Number(crashPt) || 1.0));
    const c = -Math.log(clampedCrash);
    if (c <= 0) return 0;
    const a = 0.012;
    const b = 0.085;
    const disc = Math.sqrt(b * b - 4 * a * c);
    const sec = Math.max(0.05, (-b + disc) / (2 * a));
    return Math.min(AVIATOR_MAX_FLIGHT_MS, sec * 1000);
}

function getAviatorCycleMs(roundIdx) {
    return AVIATOR_WAIT_MS + getAviatorFlightMs(getAviatorCrashPoint(roundIdx)) + AVIATOR_CRASH_SHOW_MS;
}

function locateActiveAviatorRound(wallMs) {
    const avgCycle = AVIATOR_WAIT_MS + 4200 + AVIATOR_CRASH_SHOW_MS;
    let idx = Math.max(1, Math.floor((wallMs - AVIATOR_EPOCH_MS) / avgCycle) + 1);
    let cursorMs = AVIATOR_EPOCH_MS + (idx - 1) * avgCycle;

    while (cursorMs + getAviatorCycleMs(idx) <= wallMs) {
        cursorMs += getAviatorCycleMs(idx);
        idx += 1;
    }
    while (idx > 1 && cursorMs > wallMs) {
        idx -= 1;
        cursorMs -= getAviatorCycleMs(idx);
    }

    const crashPoint = getAviatorCrashPoint(idx);
    const crashAtMs = cursorMs + AVIATOR_WAIT_MS + getAviatorFlightMs(crashPoint);
    return { roundId: idx, crashPoint, crashAtMs };
}

const settledAviatorRoundIds = new Set();
let lastObservedAviatorRound = null;
let isAviatorTickRunning = false;

function seedAlreadyRecordedAviatorRounds() {
    try {
        const parsed = loadLocalResults();
        parsed.forEach((item) => {
            if (String(item?.game || '').toLowerCase() === 'aviator' && item.roundId !== undefined) {
                settledAviatorRoundIds.add(String(item.roundId).trim());
            }
        });
    } catch (_) {}
}

async function persistServerAviatorRound(roundIdx, settledTs) {
    const cleanIdx = Math.max(1, Math.trunc(Number(roundIdx) || 1));
    const rid = String(cleanIdx);
    if (settledAviatorRoundIds.has(rid)) return;
    settledAviatorRoundIds.add(rid);

    const mult = getAviatorCrashPoint(cleanIdx);
    const ts = Number(settledTs) || Date.now();
    const resultDate = getTodayDateStr(ts);
    const docId = `Aviator_${resultDate}_${rid}`;

    await saveLocalFirstResult({
        id: docId,
        roundId: rid,
        winner: `${mult.toFixed(2)}x`,
        winnerNumber: mult,
        multiplier: mult,
        game: 'Aviator',
        date: resultDate,
        source: 'server-24x7-aviator',
        createdAt: new Date(ts).toISOString(),
        timestamp: ts
    });
}

function startBackgroundAviatorSettler() {
    seedAlreadyRecordedAviatorRounds();

    const tick = async () => {
        if (isAviatorTickRunning) return;
        isAviatorTickRunning = true;

        try {
            const now = Date.now();
            const current = locateActiveAviatorRound(now);
            const activeIdx = current.roundId;

            if (lastObservedAviatorRound === null) {
                const startIdx = Math.max(1, activeIdx - AVIATOR_MAX_CATCHUP_ROUNDS);
                for (let r = startIdx; r < activeIdx; r++) {
                    await persistServerAviatorRound(r, now - (activeIdx - r) * 8000);
                }
                lastObservedAviatorRound = activeIdx;
                return;
            }

            if (activeIdx > lastObservedAviatorRound) {
                const startFrom = Math.max(1, Math.max(lastObservedAviatorRound, activeIdx - AVIATOR_MAX_CATCHUP_ROUNDS));
                for (let r = startFrom; r < activeIdx; r++) {
                    await persistServerAviatorRound(r, now);
                }
                lastObservedAviatorRound = activeIdx;
            }
        } catch (err) {
            console.error('[AVIATOR_24X7] Loop error:', err.message);
        } finally {
            isAviatorTickRunning = false;
        }
    };

    tick();
    setInterval(tick, 1000);
    setInterval(() => {
        const pruneDb = (historyController && typeof historyController.getFirestoreDbForPrune === 'function')
            ? historyController.getFirestoreDbForPrune()
            : null;
        pruneExpiredAviatorRecords(pruneDb, Date.now()).catch(() => {});
    }, 6 * 60 * 60 * 1000);
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Client server running on port ${PORT}`);
    if (firestoreDb && historyController && typeof historyController.setFirestoreDb === 'function') {
        historyController.setFirestoreDb(firestoreDb);
    }
    setTimeout(async () => {
        if (historyController && typeof historyController.restoreLocalResultsFromFirestoreOnce === 'function') {
            await historyController.restoreLocalResultsFromFirestoreOnce(firestoreDb).catch(() => {});
        }
        rouletteLiveState = loadRouletteState();
        startBackgroundRouletteSettler();
        startBackgroundAviatorSettler();
        coralModule.startSettler();
        if (historyController && typeof historyController.startBatchSyncScheduler === 'function') {
            historyController.startBatchSyncScheduler(firestoreDb);
        }
    }, 2000);
});
