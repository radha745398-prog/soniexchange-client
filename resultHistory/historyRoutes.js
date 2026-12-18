const express = require('express');
const { recordRoundResult, getRoundResults, getTodayDateStr } = require('./historyController');

function setupHistoryRoutes(db) {
    const router = express.Router();

    router.post('/api/results/record', (req, res) => recordRoundResult(req, res, db));
    router.get('/api/results', (req, res) => getRoundResults(req, res, db));

    router.get('/casino-results/roulette11', async (req, res) => {
        const loggedInUser = req.query.username || req.session?.loggedInUser || 'Soniexchange';
        const todayIso = req.query.date || getTodayDateStr();
        const requestedGame = String(req.query.game || 'ALL').trim();

        const gameOptions = [
            { value: 'ALL', label: 'All Roulette Games' },
            { value: 'Beach Roulette', label: 'Beach Roulette' },
            { value: 'Coral Roulette', label: 'Coral Roulette' },
            { value: 'Golden Roulette', label: 'Golden Roulette' },
            { value: 'Aviator', label: 'Aviator' }
        ];

        const gameSelectHtml = gameOptions
            .map((opt) => {
                const selected = opt.value.toLowerCase() === requestedGame.toLowerCase() ? ' selected' : '';
                return `<option value="${opt.value}"${selected}>${opt.label}</option>`;
            })
            .join('');

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Casino Results - SONIEXCHANGE</title>
                <script src="https://cdn.tailwindcss.com"></script>
            </head>
            <body class="bg-gray-100 min-h-screen text-xs font-sans">
                <div class="bg-[#1b3644] text-white px-4 py-2.5 flex justify-between items-center">
                    <div class="font-bold text-sm tracking-wide">SONIEXCHANGE</div>
                    <div class="text-[11px]">User: <strong>${loggedInUser}</strong></div>
                </div>

                <div class="bg-[#2c9d78] text-white px-4 py-2 font-bold text-xs flex justify-between items-center">
                    <span>Casino Results (5-Day Rolling History)</span>
                    <span id="liveStatusPill" class="text-[10px] bg-black/25 px-2 py-0.5 rounded">LIVE SYNC: ON</span>
                </div>

                <main class="max-w-3xl mx-auto p-3 space-y-3">
                    <div class="bg-white p-3 rounded shadow-xs border space-y-2.5">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input type="date" id="resultDateInput" value="${todayIso}" onchange="loadResults(1, true)" class="border border-gray-300 rounded p-2 text-xs bg-white text-gray-800">
                            <select id="resultGameSelect" onchange="loadResults(1, true)" class="border border-gray-300 rounded p-2 text-xs bg-white text-gray-800">
                                ${gameSelectHtml}
                            </select>
                        </div>
                        <button type="button" onclick="loadResults(1, true)" class="w-full bg-[#36546c] hover:bg-[#273e50] text-white font-bold py-2 rounded text-xs cursor-pointer">
                            Submit
                        </button>
                    </div>

                    <div class="bg-white p-3 rounded shadow-xs border space-y-3">
                        <div class="flex flex-wrap justify-between items-center gap-2 text-[11px] text-gray-700">
                            <div class="flex items-center space-x-1.5">
                                <span>Show</span>
                                <select id="pageSizeSelect" onchange="renderTable(1)" class="border border-gray-300 rounded px-2 py-1 bg-white">
                                    <option value="10" selected>10</option>
                                    <option value="25">25</option>
                                    <option value="50">50</option>
                                    <option value="100">100</option>
                                </select>
                                <span>Entries</span>
                            </div>
                            <div class="flex items-center space-x-1.5">
                                <span>Search Round / Result:</span>
                                <input type="text" id="resultSearchInput" oninput="renderTable(1)" placeholder="Round ID or Multiplier/Winner..." class="border border-gray-300 rounded px-2 py-1 bg-white w-44">
                                <span id="totalRecordsBadge" class="text-gray-500 font-semibold">0 records...</span>
                            </div>
                        </div>

                        <div class="overflow-x-auto">
                            <table class="w-full border-collapse text-left">
                                <thead>
                                    <tr class="bg-[#2c9d78] text-white text-xs">
                                        <th class="p-2.5 w-1/3">Round ID</th>
                                        <th class="p-2.5 w-1/3">Game</th>
                                        <th class="p-2.5 w-1/3">Result / Udan</th>
                                    </tr>
                                </thead>
                                <tbody id="resultsTableBody" class="divide-y divide-gray-200 text-xs">
                                    <tr><td colspan="3" class="p-4 text-center text-gray-500">Loading results...</td></tr>
                                </tbody>
                            </table>
                        </div>

                        <div class="flex flex-wrap justify-between items-center gap-2 pt-2 text-[11px] text-gray-700">
                            <div class="flex space-x-1">
                                <button type="button" onclick="goPage('first')" class="border px-2.5 py-1 rounded bg-gray-50 hover:bg-gray-100">First</button>
                                <button type="button" onclick="goPage('prev')" class="border px-2.5 py-1 rounded bg-gray-50 hover:bg-gray-100">Previous</button>
                                <button type="button" onclick="goPage('next')" class="border px-2.5 py-1 rounded bg-gray-50 hover:bg-gray-100">Next</button>
                                <button type="button" onclick="goPage('last')" class="border px-2.5 py-1 rounded bg-gray-50 hover:bg-gray-100">Last</button>
                            </div>
                            <div class="flex items-center space-x-2">
                                <span id="pageInfoText">Page 1 of 1</span>
                                <span>| Go to Page</span>
                                <input type="number" id="goToPageInput" min="1" value="1" onchange="goPage('input')" class="border border-gray-300 rounded w-12 px-1.5 py-1 text-center">
                            </div>
                        </div>
                    </div>
                </main>

                <script>
                    const RED_NUMS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
                    let allResults = [];
                    let lastSignature = '';
                    let currentPage = 1;
                    let totalPages = 1;
                    let isFetching = false;

                    function normalizeGameLabel(rawGame) {
                        const raw = String(rawGame || '').trim();
                        const key = raw.toLowerCase().replace(/[\\s_-]+/g, '');
                        if (key === 'coralroulette' || key === 'coral') return 'Coral Roulette';
                        if (key === 'beachroulette' || key === 'beach') return 'Beach Roulette';
                        if (key === 'goldenroulette' || key === 'golden') return 'Golden Roulette';
                        if (key === 'aviator') return 'Aviator';
                        return raw || 'Game';
                    }

                    function getWinnerBadgeHTML(row) {
                        const gameName = String(row.game || '').toLowerCase();
                        const rawWinner = row.multiplier ?? row.winner ?? row.winnerNumber;

                        if (gameName.includes('aviator') || String(rawWinner || '').includes('x')) {
                            const parsedMult = Number(String(rawWinner ?? '').replace(/x$/i, ''));
                            const multLabel = Number.isFinite(parsedMult) && parsedMult > 0
                                ? parsedMult.toFixed(2) + 'x'
                                : String(rawWinner || '1.00x');
                            const badgeColor = Number.isFinite(parsedMult) && parsedMult >= 10
                                ? 'bg-amber-600'
                                : (Number.isFinite(parsedMult) && parsedMult >= 2 ? 'bg-purple-700' : 'bg-rose-600');
                            return '<span class="inline-block px-2.5 py-0.5 rounded font-mono font-bold text-white ' + badgeColor + '">' + multLabel + '</span>';
                        }

                        const num = Number(row.winnerNumber ?? row.winner);
                        if (!Number.isFinite(num)) {
                            return '<span class="inline-block px-2.5 py-0.5 rounded font-bold text-white bg-gray-700">' + String(rawWinner || '--') + '</span>';
                        }
                        const label = String(Math.trunc(num)).padStart(2, '0');
                        if (num === 0) {
                            return '<span class="inline-block px-2.5 py-0.5 rounded font-bold text-white bg-green-600">' + label + '</span>';
                        }
                        if (RED_NUMS.has(num)) {
                            return '<span class="inline-block px-2.5 py-0.5 rounded font-bold text-white bg-red-600">' + label + '</span>';
                        }
                        return '<span class="inline-block px-2.5 py-0.5 rounded font-bold text-white bg-gray-900">' + label + '</span>';
                    }

                    function computeSignature(rows) {
                        if (!Array.isArray(rows) || rows.length === 0) return 'empty';
                        return rows.length + '|' + String(rows[0].roundId || '') + '|' + String(rows[0].multiplier ?? rows[0].winnerNumber ?? rows[0].winner ?? '');
                    }

                    async function loadResults(page = null, showLoadingRow = false) {
                        if (isFetching) return;
                        isFetching = true;

                        const dateVal = document.getElementById('resultDateInput').value;
                        const gameVal = document.getElementById('resultGameSelect').value;
                        const tbody = document.getElementById('resultsTableBody');

                        if (showLoadingRow || allResults.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-gray-500">Loading...</td></tr>';
                        }

                        try {
                            const res = await fetch(
                                '/api/results?date=' + encodeURIComponent(dateVal) +
                                '&game=' + encodeURIComponent(gameVal) +
                                '&_t=' + Date.now(),
                                { cache: 'no-store' }
                            );
                            const data = await res.json();
                            const nextRows = Array.isArray(data.results) ? data.results : [];
                            const nextSig = computeSignature(nextRows);

                            if (nextSig !== lastSignature || showLoadingRow || page !== null) {
                                lastSignature = nextSig;
                                allResults = nextRows;
                                renderTable(page !== null ? page : currentPage);
                            }
                        } catch (err) {
                            if (allResults.length === 0) {
                                tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-red-600">Failed to load history</td></tr>';
                            }
                        } finally {
                            isFetching = false;
                        }
                    }

                    function getFilteredRows() {
                        const q = (document.getElementById('resultSearchInput').value || '').trim().toLowerCase();
                        if (!q) return allResults;
                        return allResults.filter(r =>
                            String(r.roundId || '').toLowerCase().includes(q) ||
                            String(r.winner || '').toLowerCase().includes(q) ||
                            String(r.multiplier || '').toLowerCase().includes(q) ||
                            String(r.game || '').toLowerCase().includes(q)
                        );
                    }

                    function renderTable(page = 1) {
                        const filtered = getFilteredRows();
                        const pageSize = Number(document.getElementById('pageSizeSelect').value || 10);
                        totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
                        currentPage = Math.min(Math.max(1, page), totalPages);

                        document.getElementById('totalRecordsBadge').innerText = filtered.length + ' records...';
                        document.getElementById('pageInfoText').innerText = 'Page ' + currentPage + ' of ' + totalPages;
                        document.getElementById('goToPageInput').value = currentPage;

                        const start = (currentPage - 1) * pageSize;
                        const pageRows = filtered.slice(start, start + pageSize);
                        const tbody = document.getElementById('resultsTableBody');

                        if (pageRows.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-gray-500">0 records...</td></tr>';
                            return;
                        }

                        tbody.innerHTML = pageRows.map((row, idx) => {
                            const rowBg = idx % 2 === 1 ? 'bg-gray-100' : 'bg-white';
                            const gameLabel = normalizeGameLabel(row.game || document.getElementById('resultGameSelect').value);
                            return '<tr class="' + rowBg + '">' +
                                '<td class="p-2.5 font-mono text-gray-800">' + row.roundId + '</td>' +
                                '<td class="p-2.5 text-gray-700 font-semibold">' + gameLabel + '</td>' +
                                '<td class="p-2.5">' + getWinnerBadgeHTML(row) + '</td>' +
                            '</tr>';
                        }).join('');
                    }

                    function goPage(action) {
                        if (action === 'first') renderTable(1);
                        else if (action === 'prev') renderTable(currentPage - 1);
                        else if (action === 'next') renderTable(currentPage + 1);
                        else if (action === 'last') renderTable(totalPages);
                        else if (action === 'input') {
                            const p = Number(document.getElementById('goToPageInput').value || 1);
                            renderTable(p);
                        }
                    }

                    function handleLiveBroadcastItem(payload) {
                        if (!payload) return;
                        const rid = String(payload.roundId || '').trim();
                        if (!rid) return;
                        const selectedGame = normalizeGameLabel(document.getElementById('resultGameSelect').value);
                        const itemGame = normalizeGameLabel(payload.game || payload.gameKey || 'Beach Roulette');
                        if (document.getElementById('resultGameSelect').value !== 'ALL' && selectedGame.toLowerCase() !== itemGame.toLowerCase()) {
                            return;
                        }
                        const exists = allResults.some(r => String(r.roundId) === rid && normalizeGameLabel(r.game) === itemGame);
                        if (!exists) {
                            allResults.unshift({
                                roundId: rid,
                                winner: String(payload.winner ?? ''),
                                winnerNumber: payload.winnerNumber ?? payload.winner,
                                multiplier: payload.multiplier,
                                game: itemGame,
                                date: payload.date || '',
                                timestamp: payload.timestamp || Date.now()
                            });
                            lastSignature = computeSignature(allResults);
                            renderTable(1);
                        }
                        loadResults(null, false);
                    }

                    if (typeof BroadcastChannel !== 'undefined') {
                        const ch = new BroadcastChannel('soni_br_live_results');
                        ch.onmessage = (ev) => {
                            if (ev && ev.data && ev.data.type === 'NEW_WINNER') {
                                handleLiveBroadcastItem(ev.data.payload);
                            }
                        };
                    }

                    window.addEventListener('storage', (ev) => {
                        if (ev.key === 'soni_br_live_result_event' && ev.newValue) {
                            try {
                                handleLiveBroadcastItem(JSON.parse(ev.newValue));
                            } catch (_) {}
                        }
                    });

                    loadResults(1, true);

                    setInterval(() => {
                        if (document.visibilityState === 'visible') {
                            loadResults(null, false);
                        }
                    }, 1000);

                    document.addEventListener('visibilitychange', () => {
                        if (document.visibilityState === 'visible') {
                            loadResults(null, false);
                        }
                    });
                </script>
            </body>
            </html>
        `);
    });

    return router;
}

module.exports = setupHistoryRoutes;
