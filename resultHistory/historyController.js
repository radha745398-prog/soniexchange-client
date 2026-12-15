const { collection, doc, setDoc, getDocs, query, where } = require('firebase/firestore');

function getTodayDateStr() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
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
        const docId = `${resultDate}_${cleanRoundId}`;

        await setDoc(doc(db, 'roundResults', docId), {
            roundId: cleanRoundId,
            winner: formattedWinner,
            winnerNumber: cleanWinnerNum,
            game: String(game || 'Beach Roulette').trim(),
            date: resultDate,
            createdAt: new Date().toISOString(),
            timestamp: Date.now()
        }, { merge: true });

        return res.json({
            success: true,
            id: docId,
            record: {
                roundId: cleanRoundId,
                winner: formattedWinner,
                winnerNumber: cleanWinnerNum,
                game: String(game || 'Beach Roulette').trim(),
                date: resultDate
            }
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

        const q = query(collection(db, 'roundResults'), where('date', '==', selectedDate));
        const snap = await getDocs(q);

        let list = [];
        snap.forEach((item) => {
            const d = item.data() || {};
            if (selectedGame === 'ALL' || !selectedGame || d.game === selectedGame) {
                list.push({
                    id: item.id,
                    roundId: d.roundId,
                    winner: d.winner,
                    winnerNumber: d.winnerNumber,
                    game: d.game,
                    date: d.date,
                    timestamp: d.timestamp || 0
                });
            }
        });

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
