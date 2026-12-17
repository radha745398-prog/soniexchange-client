const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RESULTS_BACKUP_FILE = path.join(DATA_DIR, 'roundResults.json');
const IST_TIMEZONE = 'Asia/Kolkata';

let writeQueue = Promise.resolve();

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

function loadLocalResults() {
    try {
        if (!fs.existsSync(RESULTS_BACKUP_FILE)) return [];
        const parsed = JSON.parse(fs.readFileSync(RESULTS_BACKUP_FILE, 'utf8') || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function normalizeResultItem(raw, fallbackId = '') {
    if (!raw || typeof raw !== 'object') return null;
    const roundId = String(raw.roundId ?? raw.round_id ?? '').trim();
    const rawWinNum = raw.winnerNumber !== undefined && raw.winnerNumber !== null
        ? Number(raw.winnerNumber)
        : Number(raw.winner);
    const cleanWinnerNum = Number.isFinite(rawWinNum) ? Math.trunc(rawWinNum) : NaN;
    const winnerStr = raw.winner !== undefined && raw.winner !== null && String(raw.winner).trim() !== ''
        ? String(raw.winner).trim().padStart(2, '0')
        : (Number.isFinite(cleanWinnerNum) ? String(cleanWinnerNum).padStart(2, '0') : '');
    const game = String(raw.game || 'Beach Roulette').trim() || 'Beach Roulette';
    const timestamp = Number(raw.timestamp || Date.parse(raw.createdAt || '') || Date.now());
    const date = normalizeQueryDate(raw.date || getTodayDateStr(timestamp));
    const id = String(raw.id || fallbackId || `${date}_${roundId}`).trim();

    if (!roundId && !id) return null;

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

function saveLocalResult(record) {
    writeQueue = writeQueue
        .then(() => {
            if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
            const existing = loadLocalResults();
            const map = new Map();
            for (const item of existing) {
                const norm = normalizeResultItem(item);
                if (norm) map.set(norm.id || `${norm.date}_${norm.roundId}`, norm);
            }
            const incoming = normalizeResultItem(record);
            if (incoming) {
                map.set(incoming.id || `${incoming.date}_${incoming.roundId}`, incoming);
            }
            const merged = Array.from(map.values()).sort((a, b) => {
                const tsDiff = Number(b.timestamp || 0) - Number(a.timestamp || 0);
                if (tsDiff !== 0) return tsDiff;
                return Number(b.roundId || 0) - Number(a.roundId || 0);
            });
            fs.writeFileSync(RESULTS_BACKUP_FILE, JSON.stringify(merged, null, 2), 'utf8');
        })
        .catch((err) => {
            console.error('[SAVE_LOCAL_RESULT_ERR]', err.message);
        });
    return writeQueue;
}

async function recordRoundResult(req, res, db) {
    try {
        const { roundId, winner, game = 'Beach Roulette', date } = req.body || {};
        const cleanRoundId = String(roundId || '').trim();
        const winnerNum = Number(winner);
        const resultDate = normalizeQueryDate(date);

        if (!cleanRoundId || !Number.isFinite(winnerNum)) {
            return res.status(400).json({ success: false, error: 'Valid roundId and winner required' });
        }

        const cleanWinnerNum = Math.trunc(winnerNum);
        const formattedWinner = String(cleanWinnerNum).padStart(2, '0');
        const cleanGame = String(game || 'Beach Roulette').trim() || 'Beach Roulette';
        const docId = `${resultDate}_${cleanRoundId}`;
        const timestamp = Date.now();

        const record = {
            id: docId,
            roundId: cleanRoundId,
            winner: formattedWinner,
            winnerNumber: cleanWinnerNum,
            game: cleanGame,
            date: resultDate,
            createdAt: new Date(timestamp).toISOString(),
            timestamp
        };

        await saveLocalResult(record);

        if (db && typeof db.collection === 'function') {
            await db.collection('roundResults').doc(docId).set(record, { merge: true });
        }

        return res.json({
            success: true,
            id: docId,
            record
        });
    } catch (err) {
        console.error('Save round result error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

async function getRoundResults(req, res, db) {
    try {
        const selectedDate = normalizeQueryDate(req.query.date);
        const selectedGame = String(req.query.game || 'ALL').trim();
        const searchTerm = String(req.query.q || req.query.search || req.query.roundId || '').trim().toLowerCase();

        const mergedByKey = new Map();

        loadLocalResults().forEach((d) => {
            const norm = normalizeResultItem(d);
            if (!norm) return;
            const dateMatch = norm.date === selectedDate;
            const gameMatch = selectedGame === 'ALL' || !selectedGame || norm.game === selectedGame;
            if (dateMatch && gameMatch) {
                mergedByKey.set(norm.id || `${norm.date}_${norm.roundId}`, norm);
            }
        });

        if (db && typeof db.collection === 'function') {
            const snap = await db.collection('roundResults').where('date', '==', selectedDate).get();
            snap.forEach((docSnap) => {
                const norm = normalizeResultItem(docSnap.data() || {}, docSnap.id);
                if (!norm) return;
                const gameMatch = selectedGame === 'ALL' || !selectedGame || norm.game === selectedGame;
                if (gameMatch) {
                    mergedByKey.set(norm.id || `${norm.date}_${norm.roundId}`, norm);
                }
            });
        }

        let list = Array.from(mergedByKey.values());

        if (searchTerm) {
            list = list.filter((item) => {
                const rid = String(item.roundId || '').toLowerCase();
                const win = String(item.winner || '').toLowerCase();
                const winNum = String(item.winnerNumber ?? '').toLowerCase();
                return rid.includes(searchTerm) || win.includes(searchTerm) || winNum.includes(searchTerm);
            });
        }

        list.sort((a, b) => {
            const tsDiff = Number(b.timestamp || 0) - Number(a.timestamp || 0);
            if (tsDiff !== 0) return tsDiff;
            return Number(b.roundId || 0) - Number(a.roundId || 0);
        });

        return res.json({ success: true, date: selectedDate, results: list });
    } catch (err) {
        console.error('Fetch round results error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

module.exports = {
    getTodayDateStr,
    normalizeQueryDate,
    loadLocalResults,
    saveLocalResult,
    recordRoundResult,
    getRoundResults
};
