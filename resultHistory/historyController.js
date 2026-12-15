const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RESULTS_BACKUP_FILE = path.join(DATA_DIR, 'roundResults.json');

function getTodayDateStr() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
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

function saveLocalResult(record) {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const existing = loadLocalResults();
        const filtered = existing.filter((item) => item.id !== record.id);
        filtered.unshift(record);
        fs.writeFileSync(RESULTS_BACKUP_FILE, JSON.stringify(filtered.slice(0, 5000), null, 2), 'utf8');
    } catch (_) {}
}

async function recordRoundResult(req, res, db) {
    try {
        const { roundId, winner, game = 'Beach Roulette', date } = req.body || {};
        const cleanRoundId = String(roundId || '').trim();
        const winnerNum = Number(winner);
        const resultDate = String(date || getTodayDateStr()).trim();

        if (!cleanRoundId || !Number.isFinite(winnerNum)) {
            return res.status(400).json({ success: false, error: 'Valid roundId and winner required' });
        }

        const cleanWinnerNum = Math.trunc(winnerNum);
        const formattedWinner = String(cleanWinnerNum).padStart(2, '0');
        const cleanGame = String(game || 'Beach Roulette').trim();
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

        saveLocalResult(record);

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
        const selectedDate = String(req.query.date || getTodayDateStr()).trim();
        const selectedGame = String(req.query.game || 'ALL').trim();

        let list = [];

        if (db && typeof db.collection === 'function') {
            const snap = await db.collection('roundResults').where('date', '==', selectedDate).get();
            snap.forEach((docSnap) => {
                const d = docSnap.data() || {};
                if (selectedGame === 'ALL' || !selectedGame || d.game === selectedGame) {
                    list.push({
                        id: docSnap.id,
                        roundId: d.roundId,
                        winner: d.winner,
                        winnerNumber: d.winnerNumber,
                        game: d.game,
                        date: d.date,
                        timestamp: Number(d.timestamp || 0)
                    });
                }
            });
        } else {
            list = loadLocalResults().filter((d) => {
                const dateMatch = d.date === selectedDate;
                const gameMatch = selectedGame === 'ALL' || !selectedGame || d.game === selectedGame;
                return dateMatch && gameMatch;
            });
        }

        list.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));

        return res.json({ success: true, date: selectedDate, results: list });
    } catch (err) {
        console.error('Fetch round results error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
}

module.exports = {
    getTodayDateStr,
    recordRoundResult,
    getRoundResults
};
