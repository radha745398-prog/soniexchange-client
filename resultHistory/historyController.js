const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RESULTS_BACKUP_FILE = path.join(DATA_DIR, 'roundResults.json');
const IST_TIMEZONE = 'Asia/Kolkata';
const AVIATOR_RETENTION_DAYS = 5;
const AVIATOR_RETENTION_MS = AVIATOR_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const READ_CACHE_TTL_MS = 8000;
const FIRESTORE_429_COOLDOWN_MS = 10 * 60 * 1000;

let writeQueue = Promise.resolve();
let activeFirestoreDb = null;
let firestoreQuotaBlockedUntil = 0;

const resultsCache = new Map();
const roundLookupCache = new Map();

function setFirestoreDb(db) {
    if (db && typeof db.collection === 'function') {
        activeFirestoreDb = db;
    }
}

function isFirestoreQuotaError(err) {
    const msg = String(err?.message || err || '').toLowerCase();
    return msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted');
}

function markFirestoreQuotaBlocked() {
    firestoreQuotaBlockedUntil = Date.now() + FIRESTORE_429_COOLDOWN_MS;
}

function canUseFirestore() {
    return Boolean(
        activeFirestoreDb &&
        typeof activeFirestoreDb.collection === 'function' &&
        Date.now() >= firestoreQuotaBlockedUntil
    );
}

function formatDateInTimeZone(dateObj, timeZone = IST_TIMEZONE) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(dateObj);

    const map = {};
    for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
    }
    return `${map.year}-${map.month}-${map.day}`;
}

function getTodayDateStr(dateObj = new Date()) {
    try {
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        if (!Number.isFinite(d.getTime())) return formatDateInTimeZone(new Date());
        return formatDateInTimeZone(d);
    } catch (_) {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }
}

function normalizeQueryDate(rawDate) {
    const s = String(rawDate || '').trim();
    if (!s) return getTodayDateStr();

    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmy) {
        const dd = String(dmy[1]).padStart(2, '0');
        const mm = String(dmy[2]).padStart(2, '0');
        const yyyy = dmy[3];
        return `${yyyy}-${mm}-${dd}`;
    }

    return s;
}

function normalizeGameName(rawGame) {
    const raw = String(rawGame || '').trim();
    if (!raw) return 'Beach Roulette';

    const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
    if (key === 'aviator') return 'Aviator';
    if (key === 'coralroulette' || key === 'coral') return 'Coral Roulette';
    if (key === 'beachroulette' || key === 'beach') return 'Beach Roulette';
    if (key === 'goldenroulette' || key === 'golden') return 'Golden Roulette';
    return raw;
}

function toSafeGameKey(gameName) {
    return normalizeGameName(gameName).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Game';
}

function isAviatorGame(gameName) {
    return normalizeGameName(gameName).toLowerCase() === 'aviator';
}

function isExpiredAviatorItem(item, nowMs = Date.now()) {
    if (!item || !isAviatorGame(item.game)) return false;
    const ts = Number(item.timestamp || Date.parse(item.createdAt || '') || Date.parse(`${item.date}T00:00:00+05:30`) || 0);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return (nowMs - ts) > AVIATOR_RETENTION_MS;
}

function loadLocalResults() {
    try {
        if (!fs.existsSync(RESULTS_BACKUP_FILE)) return [];
        const parsed = JSON.parse(fs.readFileSync(RESULTS_BACKUP_FILE, 'utf8') || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function writeLocalResultsList(list) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${RESULTS_BACKUP_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmpFile, RESULTS_BACKUP_FILE);
}

function normalizeResultItem(raw, fallbackId = '') {
    if (!raw || typeof raw !== 'object') return null;
    const roundId = String(raw.roundId ?? raw.round_id ?? '').trim();
    const game = normalizeGameName(raw.game || raw.gameName || raw.gameKey || 'Beach Roulette');
    const gameKey = toSafeGameKey(game);
    const timestamp = Number(raw.timestamp || Date.parse(raw.createdAt || '') || Date.now());
    const date = normalizeQueryDate(raw.date || getTodayDateStr(timestamp));
    const id = String(raw.id || fallbackId || `${gameKey}_${date}_${roundId}`).trim();

    if (!roundId && !id) return null;

    if (isAviatorGame(game)) {
        const rawMult = raw.multiplier ?? raw.winnerNumber ?? raw.winner;
        const multNum = Number(String(rawMult ?? '').replace(/x$/i, ''));
        const hasMult = Number.isFinite(multNum) && multNum > 0;
        const multStr = hasMult ? `${multNum.toFixed(2)}x` : String(rawMult || '').trim();
        return {
            id,
            roundId,
            winner: multStr,
            winnerNumber: hasMult ? multNum : multStr,
            multiplier: hasMult ? multNum : null,
            game,
            date,
            timestamp
        };
    }

    const rawWinNum = raw.winnerNumber !== undefined && raw.winnerNumber !== null
        ? Number(raw.winnerNumber)
        : Number(raw.winner);
    const cleanWinnerNum = Number.isFinite(rawWinNum) ? Math.trunc(rawWinNum) : NaN;
    const winnerStr = raw.winner !== undefined && raw.winner !== null && String(raw.winner).trim() !== ''
        ? String(raw.winner).trim().padStart(2, '0')
        : (Number.isFinite(cleanWinnerNum) ? String(cleanWinnerNum).padStart(2, '0') : '');

    return {
        id,
        roundId,
        winner: winnerStr,
        winnerNumber: Number.isFinite(cleanWinnerNum) ? cleanWinnerNum : winnerStr,
        game,
        date,
        timestamp
    };
}

async function pruneExpiredAviatorRecords(db, nowMs = Date.now()) {
    const targetDb = (db && typeof db.collection === 'function') ? db : activeFirestoreDb;
    const existing = loadLocalResults();
    const keptLocal = [];
    const expiredIds = [];

    for (const raw of existing) {
        const norm = normalizeResultItem(raw);
        if (!norm) continue;
        if (isExpiredAviatorItem(norm, nowMs)) {
            if (norm.id) expiredIds.push(norm.id);
        } else {
            keptLocal.push(norm);
        }
    }

    if (keptLocal.length !== existing.length) {
        writeQueue = writeQueue.then(() => {
            writeLocalResultsList(keptLocal);
        }).catch((err) => {
            console.error('[PRUNE_AVIATOR_LOCAL_ERR]', err.message);
        });
        await writeQueue;
    }

    if (targetDb && canUseFirestore() && expiredIds.length > 0) {
        for (const docId of expiredIds) {
            try {
                await targetDb.collection('roundResults').doc(docId).delete();
            } catch (err) {
                if (isFirestoreQuotaError(err)) {
                    markFirestoreQuotaBlocked();
                    break;
                }
            }
        }
    }
}

function saveLocalResult(record, db = activeFirestoreDb) {
    writeQueue = writeQueue
        .then(async () => {
            const nowMs = Date.now();
            const existing = loadLocalResults();
            const map = new Map();
            for (const item of existing) {
                const norm = normalizeResultItem(item);
                if (norm && !isExpiredAviatorItem(norm, nowMs)) {
                    map.set(norm.id || `${toSafeGameKey(norm.game)}_${norm.date}_${norm.roundId}`, norm);
                }
            }
            const incoming = normalizeResultItem(record);
            if (incoming && !isExpiredAviatorItem(incoming, nowMs)) {
                const key = incoming.id || `${toSafeGameKey(incoming.game)}_${incoming.date}_${incoming.roundId}`;
                map.set(key, incoming);

                const targetDb = (db && typeof db.collection === 'function') ? db : activeFirestoreDb;
                if (targetDb && canUseFirestore()) {
                    try {
                        await targetDb.collection('roundResults').doc(incoming.id).set(incoming, { merge: true });
                    } catch (err) {
                        if (isFirestoreQuotaError(err)) {
                            markFirestoreQuotaBlocked();
                        } else {
                            console.error('[SAVE_FIRESTORE_RESULT_ERR]', err.message);
                        }
                    }
                }
            }
            const merged = Array.from(map.values()).sort((a, b) => {
                const tsDiff = Number(b.timestamp || 0) - Number(a.timestamp || 0);
                if (tsDiff !== 0) return tsDiff;
                return String(b.roundId || '').localeCompare(String(a.roundId || ''));
            });
            writeLocalResultsList(merged);
            resultsCache.clear();
            roundLookupCache.clear();
        })
        .catch((err) => {
            console.error('[SAVE_LOCAL_RESULT_ERR]', err.message);
        });
    return writeQueue;
}

async function recordRoundResult(req, res, db) {
    try {
        const targetDb = (db && typeof db.collection === 'function') ? db : activeFirestoreDb;
        const {
            roundId,
            winner,
            multiplier,
            game = 'Beach Roulette',
            gameKey,
            date,
            timestamp: bodyTs
        } = req.body || {};

        const cleanRoundId = String(roundId || '').trim();
        const cleanGame = normalizeGameName(game || gameKey || 'Beach Roulette');
        const safeGameKey = toSafeGameKey(cleanGame);
        const timestamp = Number.isFinite(Number(bodyTs)) && Number(bodyTs) > 0 ? Number(bodyTs) : Date.now();
        const resultDate = normalizeQueryDate(date || getTodayDateStr(timestamp));

        if (!cleanRoundId) {
            return res.status(400).json({ success: false, error: 'Valid roundId required' });
        }

        let record;

        if (isAviatorGame(cleanGame)) {
            const rawMult = multiplier ?? winner;
            const multNum = Number(String(rawMult ?? '').replace(/x$/i, ''));
            if (!Number.isFinite(multNum) || multNum <= 0) {
                return res.status(400).json({ success: false, error: 'Valid Aviator multiplier required' });
            }
            const formattedMult = `${multNum.toFixed(2)}x`;
            const docId = `Aviator_${resultDate}_${cleanRoundId}`;
            record = {
                id: docId,
                roundId: cleanRoundId,
                winner: formattedMult,
                winnerNumber: multNum,
                multiplier: multNum,
                game: 'Aviator',
                date: resultDate,
                createdAt: new Date(timestamp).toISOString(),
                timestamp
            };
        } else {
            const winnerNum = Number(winner);
            if (!Number.isFinite(winnerNum)) {
                return res.status(400).json({ success: false, error: 'Valid roundId and winner required' });
            }
            const cleanWinnerNum = Math.trunc(winnerNum);
            const formattedWinner = String(cleanWinnerNum).padStart(2, '0');
            const docId = `${safeGameKey}_${resultDate}_${cleanRoundId}`;
            record = {
                id: docId,
                roundId: cleanRoundId,
                winner: formattedWinner,
                winnerNumber: cleanWinnerNum,
                game: cleanGame,
                date: resultDate,
                createdAt: new Date(timestamp).toISOString(),
                timestamp
            };
        }

        await saveLocalResult(record, targetDb);

        return res.json({
            success: true,
            id: record.id,
            record
        });
    } catch (err) {
        console.error('Save round result error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

async function getRoundResults(req, res, db) {
    try {
        const targetDb = (db && typeof db.collection === 'function') ? db : activeFirestoreDb;
        const selectedDate = normalizeQueryDate(req.query.date);
        const rawGameQuery = String(req.query.game || 'ALL').trim();
        const isAllGames = !rawGameQuery || rawGameQuery.toUpperCase() === 'ALL';
        const selectedGame = isAllGames ? 'ALL' : normalizeGameName(rawGameQuery);
        const searchTerm = String(req.query.q || req.query.search || req.query.roundId || '').trim().toLowerCase();

        const cacheKey = `${selectedDate}|${selectedGame}|${searchTerm}`;
        const cached = resultsCache.get(cacheKey);
        if (cached && (Date.now() - cached.at) < READ_CACHE_TTL_MS) {
            return res.json(cached.payload);
        }

        const mergedByKey = new Map();

        loadLocalResults().forEach((d) => {
            const norm = normalizeResultItem(d);
            if (!norm || isExpiredAviatorItem(norm, Date.now())) return;
            const dateMatch = norm.date === selectedDate;
            const gameMatch = selectedGame === 'ALL' || norm.game.toLowerCase() === selectedGame.toLowerCase();
            if (dateMatch && gameMatch) {
                mergedByKey.set(norm.id || `${toSafeGameKey(norm.game)}_${norm.date}_${norm.roundId}`, norm);
            }
        });

        if (targetDb && canUseFirestore()) {
            try {
                const snap = await targetDb.collection('roundResults').where('date', '==', selectedDate).get();
                snap.forEach((docSnap) => {
                    const norm = normalizeResultItem(docSnap.data() || {}, docSnap.id);
                    if (!norm || isExpiredAviatorItem(norm, Date.now())) return;
                    const gameMatch = selectedGame === 'ALL' || norm.game.toLowerCase() === selectedGame.toLowerCase();
                    if (gameMatch) {
                        mergedByKey.set(norm.id || `${toSafeGameKey(norm.game)}_${norm.date}_${norm.roundId}`, norm);
                    }
                });
            } catch (err) {
                if (isFirestoreQuotaError(err)) {
                    markFirestoreQuotaBlocked();
                } else {
                    console.warn('[FIRESTORE_READ_FALLBACK]', err.message);
                }
            }
        }

        let list = Array.from(mergedByKey.values());

        if (searchTerm) {
            list = list.filter((item) => {
                const rid = String(item.roundId || '').toLowerCase();
                const win = String(item.winner || '').toLowerCase();
                const winNum = String(item.winnerNumber ?? '').toLowerCase();
                const mult = String(item.multiplier ?? '').toLowerCase();
                const gameStr = String(item.game || '').toLowerCase();
                return rid.includes(searchTerm) || win.includes(searchTerm) || winNum.includes(searchTerm) || mult.includes(searchTerm) || gameStr.includes(searchTerm);
            });
        }

        list.sort((a, b) => {
            const tsDiff = Number(b.timestamp || 0) - Number(a.timestamp || 0);
            if (tsDiff !== 0) return tsDiff;
            return String(b.roundId || '').localeCompare(String(a.roundId || ''));
        });

        const payload = {
            success: true,
            date: selectedDate,
            firestoreActive: canUseFirestore(),
            results: list
        };
        resultsCache.set(cacheKey, { at: Date.now(), payload });

        return res.json(payload);
    } catch (err) {
        console.error('Fetch round results error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

async function getRoundResultsByRoundId(req, res, db = activeFirestoreDb) {
    try {
        const targetDb = (db && typeof db.collection === 'function') ? db : activeFirestoreDb;
        const roundId = String(req.params.roundId || req.query.roundId || '').trim();
        if (!roundId) {
            return res.status(400).json({ success: false, error: 'roundId is required' });
        }

        const gameFilter = req.query.game ? normalizeGameName(req.query.game) : null;
        const dateFilter = req.query.date ? normalizeQueryDate(req.query.date) : null;
        const cacheKey = `${roundId}|${gameFilter || ''}|${dateFilter || ''}`;
        const cached = roundLookupCache.get(cacheKey);
        if (cached && (Date.now() - cached.at) < READ_CACHE_TTL_MS) {
            return res.json(cached.payload);
        }

        const matches = new Map();

        loadLocalResults().forEach((raw) => {
            const norm = normalizeResultItem(raw);
            if (!norm || norm.roundId !== roundId) return;
            if (gameFilter && norm.game.toLowerCase() !== gameFilter.toLowerCase()) return;
            if (dateFilter && norm.date !== dateFilter) return;
            matches.set(norm.id, norm);
        });

        if (targetDb && canUseFirestore()) {
            try {
                if (dateFilter && gameFilter) {
                    const docId = `${toSafeGameKey(gameFilter)}_${dateFilter}_${roundId}`;
                    const snap = await targetDb.collection('roundResults').doc(docId).get();
                    if (snap.exists) {
                        const norm = normalizeResultItem(snap.data() || {}, snap.id);
                        if (norm) matches.set(norm.id, norm);
                    }
                }

                if (matches.size === 0) {
                    const snap = await targetDb.collection('roundResults').where('roundId', '==', roundId).limit(50).get();
                    snap.forEach((docSnap) => {
                        const norm = normalizeResultItem(docSnap.data() || {}, docSnap.id);
                        if (!norm) return;
                        if (gameFilter && norm.game.toLowerCase() !== gameFilter.toLowerCase()) return;
                        if (dateFilter && norm.date !== dateFilter) return;
                        matches.set(norm.id, norm);
                    });
                }
            } catch (err) {
                if (isFirestoreQuotaError(err)) {
                    markFirestoreQuotaBlocked();
                } else {
                    console.warn('[FIRESTORE_LOOKUP_FALLBACK]', err.message);
                }
            }
        }

        const results = Array.from(matches.values()).sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
        const payload = {
            success: true,
            roundId,
            firestoreActive: canUseFirestore(),
            results
        };
        roundLookupCache.set(cacheKey, { at: Date.now(), payload });

        return res.json(payload);
    } catch (err) {
        console.error('Lookup roundId error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

module.exports = {
    setFirestoreDb,
    getTodayDateStr,
    normalizeQueryDate,
    normalizeGameName,
    toSafeGameKey,
    loadLocalResults,
    saveLocalResult,
    pruneExpiredAviatorRecords,
    recordRoundResult,
    getRoundResults,
    getRoundResultsByRoundId
};
