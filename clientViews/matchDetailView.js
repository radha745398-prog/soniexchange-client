// clientViews/matchDetailView.js

const { renderMatchHeader } = require('./clientViews/components/matchHeader');
const { renderMatchOdds } = require('./clientViews/components/matchOdds');
const { renderBookmaker } = require('./clientViews/components/bookmaker');
const { renderNormalMarkets } = require('./clientViews/components/normalMarkets');
const { renderOverByOver } = require('./clientViews/components/overByOver');
const { renderFancyMarkets } = require('./clientViews/components/fancyMarkets');
const { renderSecondInnings } = require('./clientViews/components/secondInnings');
const { renderFooter } = require('./clientViews/components/footer');

function extractMarketPayloads(matchData) {
    const safeMatch = matchData && typeof matchData === 'object' ? matchData : {};

    const v3List = Array.isArray(safeMatch.allOdds)
        ? safeMatch.allOdds
        : Array.isArray(safeMatch.oddsV3)
            ? safeMatch.oddsV3
            : Array.isArray(safeMatch.markets)
                ? safeMatch.markets
                : Array.isArray(safeMatch.data)
                    ? safeMatch.data
                    : null;

    const matchOddsPayload = safeMatch.matchOddsData || safeMatch.oddsData || safeMatch.marketBook || (
        v3List
            ? {
                data: v3List,
                teamA: safeMatch.teamA,
                teamB: safeMatch.teamB,
                runnersMap: safeMatch.runnersMap,
                catalogueRunners: safeMatch.catalogueRunners,
                min: safeMatch.min,
                max: safeMatch.max
            }
            : safeMatch
    );

    const bookmakerPayload = safeMatch.bookmakerData || (
        Array.isArray(safeMatch.bookmaker)
            ? {
                bookmaker: safeMatch.bookmaker,
                status: safeMatch.bookmakerStatus || safeMatch.status,
                min: safeMatch.bookmakerMin || safeMatch.min,
                max: safeMatch.bookmakerMax || safeMatch.max,
                teamA: safeMatch.teamA
            }
            : v3List
                ? { data: v3List, teamA: safeMatch.teamA, status: safeMatch.status }
                : safeMatch
    );

    const fancySourceArray = Array.isArray(safeMatch.fancy)
        ? safeMatch.fancy
        : Array.isArray(safeMatch.fancyMarkets)
            ? safeMatch.fancyMarkets
            : Array.isArray(safeMatch.fancyData)
                ? safeMatch.fancyData
                : null;

    const normalPayload = safeMatch.normalData || (
        v3List
            ? { data: v3List, fancy: fancySourceArray || [] }
            : fancySourceArray
                ? { fancy: fancySourceArray }
                : safeMatch
    );

    const fancyPayload = safeMatch.fancyMarketsData || (
        v3List || fancySourceArray
            ? { data: v3List || [], fancy: fancySourceArray || [] }
            : safeMatch
    );

    return {
        matchOddsPayload,
        bookmakerPayload,
        normalPayload,
        fancyPayload
    };
}

function renderMatchDetailPage(user, matchData) {
    const safeUser = user && typeof user === 'object' ? user : {};
    const username = safeUser.username || 'Client';
    const balance = Number(safeUser.points || 0);
    const exposure = Number(safeUser.exposure || 0);

    const teamA = matchData ? matchData.teamA : 'Pakistan';
    const teamB = matchData ? matchData.teamB : 'Sri Lanka';
    const matchId = matchData ? matchData.id : '556727281';
    const status = matchData ? String(matchData.status || '') : '';
    const countdownTs = matchData && matchData.countdownTimestamp ? Number(matchData.countdownTimestamp) : 0;
    const tournamentText = matchData ? String(matchData.tournament || '') : '';
    const formatBadgeText = matchData ? String(matchData.formatBadge || 'MATCH') : 'MATCH';
    const venueText = matchData ? String(matchData.venue || '') : '';
    const dateTimeText = matchData ? String(matchData.dateTime || '') : '';

    const {
        matchOddsPayload,
        bookmakerPayload,
        normalPayload,
        fancyPayload
    } = extractMarketPayloads(matchData);

    const isUpcomingCountdown = status === 'UPCOMING' && countdownTs > 0;
    const upcomingBannerHTML = isUpcomingCountdown ? `
        <section id="upcoming-countdown-box"
                 class="bg-[#0f172a] text-white rounded-lg border border-amber-500/50 p-4 shadow-lg">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <div class="inline-flex items-center space-x-2 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        <i class="fa-solid fa-hourglass-half"></i>
                        <span>Match Starts Soon • Upcoming</span>
                        <span class="px-2 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-700/60 text-[10px]">${formatBadgeText}</span>
                    </div>
                    <h2 class="text-base sm:text-lg font-black text-white mt-1">
                        ${teamA} vs ${teamB}
                    </h2>
                    ${tournamentText ? `<div class="text-xs text-gray-300 mt-0.5">${tournamentText}</div>` : ''}
                    <div class="text-[11px] text-gray-400 mt-1 flex flex-wrap gap-3">
                        ${dateTimeText ? `<span><i class="fa-regular fa-clock mr-1 text-amber-400"></i>${dateTimeText}</span>` : ''}
                        ${venueText ? `<span><i class="fa-solid fa-location-dot mr-1 text-amber-400"></i>${venueText}</span>` : ''}
                    </div>
                </div>

                <div class="bg-[#1e293b] border border-amber-400/40 rounded-lg px-4 py-3 text-center shrink-0">
                    <div class="text-[10px] uppercase tracking-wider text-amber-300 font-bold mb-1">
                        Time Remaining
                    </div>
                    <div id="match-detail-countdown"
                         data-countdown="${countdownTs}"
                         class="text-xl sm:text-2xl font-mono font-black text-emerald-400 tracking-wider">
                        --:--:--
                    </div>
                </div>
            </div>
        </section>
    ` : '';

    const initialOversA = matchData ? (matchData.oversA || '') : '';
    const initialOversB = matchData ? (matchData.oversB || '') : '';
    const initialScoreA = matchData ? (matchData.scoreA || '-') : '-';
    const initialScoreB = matchData ? (matchData.scoreB || '-') : '-';
    const initialOversList = matchData && Array.isArray(matchData.oversList) ? matchData.oversList : [];
    const safeInitialMatch = JSON.stringify(matchData || {});
    const safeInitialOvers = JSON.stringify(String(initialOversB || initialOversA || ''));
    const safeInitialScore = JSON.stringify(
        String((initialScoreB && initialScoreB !== '-' && initialScoreB !== 'Yet to bat') ? initialScoreB : initialScoreA)
    );
    const safeInitialOversList = JSON.stringify(initialOversList);

    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${teamA} v ${teamB} - SONIEXCHANGE</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">

        <style>
            body {
                background-color: #ffffff;
                color: #111827;
                font-family: sans-serif;
            }

            .bg-custom-navy {
                background-color: #f8fafc;
            }

            .bg-custom-header {
                background-color: #0b1118;
                color: #ffffff;
            }

            .bg-teal-bar {
                background-color: #0e5c75;
                color: #ffffff;
            }

            .bg-scoreboard-dark {
                background-color: #111827;
            }

            .odds-back {
                background-color: #72bbef;
                color: #000;
                cursor: pointer;
            }

            .odds-lay {
                background-color: #faa9ba;
                color: #000;
                cursor: pointer;
            }

            .fancy-no {
                background-color: #faa9ba;
                color: #000;
                cursor: pointer;
            }

            .fancy-yes {
                background-color: #72bbef;
                color: #000;
                cursor: pointer;
            }

            .bet-clickable {
                cursor: pointer;
            }

            .market-suspended {
                background-color: #2a2e33 !important;
                color: #71767a !important;
                position: relative;
                cursor: not-allowed;
            }

            .market-suspended::after {
                content: "";
                position: absolute;
                top: 50%;
                left: 0;
                right: 0;
                height: 2px;
                background-color: #ef4444;
            }

            .modal-overlay {
                background: rgba(0, 0, 0, 0.6);
            }

            .no-scrollbar::-webkit-scrollbar {
                display: none;
            }

            .no-scrollbar {
                -ms-overflow-style: none;
                scrollbar-width: none;
            }
        </style>
    </head>

    <body class="min-h-screen flex flex-col text-xs sm:text-sm relative">

        <!-- 1. MATCH HEADER & LIVE SCOREBOARD -->
        ${renderMatchHeader(safeUser, matchData)}

        <!-- MAIN CONTENT MARKETS -->
        <main class="flex-1 p-2 sm:p-3 space-y-3 max-w-7xl mx-auto w-full">

            ${upcomingBannerHTML}

            <!-- LIVE BALL / RUN-UP STATUS STRIP -->
            <section id="live-ball-status-bar"
                     class="bg-[#111827] text-white rounded border border-gray-800 px-3 py-2 flex items-center justify-between text-xs shadow">
                <div class="flex items-center space-x-2 min-w-0">
                    <span id="live-ball-badge"
                          class="px-2 py-0.5 rounded font-black text-[11px] bg-slate-700 text-slate-200 shrink-0">
                        LIVE
                    </span>
                    <span id="live-ball-commentary" class="text-gray-200 truncate">
                        Waiting for latest delivery...
                    </span>
                </div>
                <span id="live-break-clock" class="font-mono text-[11px] text-amber-300 ml-2 shrink-0"></span>
            </section>

            <!-- OVER-BY-OVER SLIDEABLE BALL HISTORY LINE -->
            <section id="overs-balls-strip-box"
                     class="bg-[#0f172a] text-white rounded border border-gray-800 overflow-hidden shadow">
                <div class="bg-[#0b141d] px-3 py-2 flex items-center justify-between border-b border-gray-800 text-xs">
                    <div class="font-bold tracking-wider uppercase text-[#00c0FF] flex items-center space-x-1.5">
                        <i class="fa-solid fa-baseball-bat-ball"></i>
                        <span>OVER HISTORY</span>
                    </div>
                </div>

                <div id="overs-slider-track"
                     class="flex items-center space-x-2 px-3 py-2.5 overflow-x-auto no-scrollbar whitespace-nowrap">
                    <div class="inline-flex items-center space-x-2 bg-[#1e293b] border border-gray-700 rounded px-3 py-1.5 text-xs text-gray-300">
                        <span>Over 1 se aage ke overs yahan slide hokar aayenge</span>
                    </div>
                </div>
            </section>

            <!-- 2. MATCH ODDS -->
            <section id="section-match-odds">
                ${renderMatchOdds(matchOddsPayload)}
            </section>

            <!-- 3. BOOKMAKER -->
            <section id="section-bookmaker">
                ${renderBookmaker(bookmakerPayload)}
            </section>

            <!-- 4. NORMAL MARKETS -->
            <section id="section-normal-markets">
                ${renderNormalMarkets(normalPayload)}
            </section>

            <!-- 5. OVER BY OVER -->
            <section id="section-over-by-over">
                ${renderOverByOver(matchData)}
            </section>

            <!-- 6. FANCY1, ODD-EVEN & METER -->
            <section id="section-fancy-markets">
                ${renderFancyMarkets(fancyPayload)}
            </section>

            <!-- 7. 2ND INN OVERS -->
            <section id="section-second-innings">
                ${renderSecondInnings(matchData)}
            </section>

        </main>

        <!-- ================= PLACE BET MODAL POPUP ================= -->
        <div id="bet-slip-modal"
             class="fixed inset-0 modal-overlay z-50 flex items-center justify-center hidden">

            <div class="bg-[#1e293b] text-white w-full max-w-md rounded-lg shadow-2xl border border-gray-700 overflow-hidden mx-3">

                <div class="bg-[#0f172a] px-4 py-2.5 flex justify-between items-center border-b border-gray-700 font-bold text-sm">

                    <span id="modal-market-title" class="text-[#00c0FF]">
                        Place Bet
                    </span>

                    <button onclick="closeBetSlip()"
                            class="text-gray-400 hover:text-white text-base">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div class="p-4 space-y-3 text-xs">

                    <div class="flex justify-between bg-black/30 p-2 rounded">

                        <div>
                            <div class="text-gray-400 text-[10px]">
                                Odds
                            </div>

                            <div class="flex items-center space-x-2 mt-1">

                                <button onclick="adjustOdds(-0.01)"
                                        class="bg-gray-700 px-2 py-0.5 rounded font-bold">
                                    -
                                </button>

                                <span id="modal-odds-val"
                                      class="font-bold text-sm text-yellow-400">
                                    0.00
                                </span>

                                <button onclick="adjustOdds(0.01)"
                                        class="bg-gray-700 px-2 py-0.5 rounded font-bold">
                                    +
                                </button>

                            </div>
                        </div>

                        <div class="text-right">

                            <div class="text-gray-400 text-[10px]">
                                Profit
                            </div>

                            <div id="modal-profit-val"
                                 class="font-bold text-sm text-green-400 mt-1">
                                0.00
                            </div>

                        </div>
                    </div>

                    <div>
                        <label class="text-gray-300 font-semibold block mb-1">
                            Amount (Stake)
                        </label>

                        <input type="number"
                               id="modal-stake-input"
                               class="w-full bg-black/50 border border-gray-600 rounded px-3 py-2 text-white font-bold text-sm focus:outline-none focus:border-[#00c0FF]"
                               placeholder="Enter amount..."
                               oninput="calculateProfit()">
                    </div>

                    <div class="grid grid-cols-4 gap-1.5">

                        <button onclick="addStake(1000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +1k
                        </button>

                        <button onclick="addStake(2000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +2k
                        </button>

                        <button onclick="addStake(5000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +5k
                        </button>

                        <button onclick="addStake(10000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +10k
                        </button>

                        <button onclick="addStake(25000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +25k
                        </button>

                        <button onclick="addStake(50000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +50k
                        </button>

                        <button onclick="addStake(75000)"
                                class="bg-[#334155] hover:bg-[#475569] py-1 rounded font-bold">
                            +75k
                        </button>

                        <button onclick="clearStake()"
                                class="bg-red-900/60 hover:bg-red-800 py-1 rounded font-bold text-red-200">
                            Clear
                        </button>

                    </div>

                    <div class="flex space-x-2 pt-2">

                        <button onclick="closeBetSlip()"
                                class="flex-1 bg-gray-700 hover:bg-gray-600 py-2 rounded font-bold text-gray-300">
                            Reset
                        </button>

                        <button onclick="confirmPlaceBet()"
                                class="flex-1 bg-green-600 hover:bg-green-500 py-2 rounded font-bold text-white shadow-lg">
                            Place Bet
                        </button>

                    </div>

                </div>
            </div>
        </div>

        <!-- JAVASCRIPT FOR COUNTDOWN, SLIDEABLE OVER-BY-OVER BALL HISTORY, FAST POLLING & BETTING -->
        <script>
            (function() {
                function formatCountdown(ms) {
                    if (!Number.isFinite(ms) || ms <= 0) return 'Starting Soon';
                    const totalSec = Math.floor(ms / 1000);
                    const days = Math.floor(totalSec / 86400);
                    const hours = Math.floor((totalSec % 86400) / 3600);
                    const mins = Math.floor((totalSec % 3600) / 60);
                    const secs = totalSec % 60;
                    const pad = (n) => String(n).padStart(2, '0');
                    if (days > 0) {
                        return days + 'd ' + pad(hours) + ':' + pad(mins) + ':' + pad(secs);
                    }
                    return pad(hours) + ':' + pad(mins) + ':' + pad(secs);
                }

                function tickDetailCountdowns() {
                    const now = Date.now();
                    document.querySelectorAll('[data-countdown]').forEach((el) => {
                        const target = Number(el.getAttribute('data-countdown'));
                        if (!target) return;
                        el.textContent = formatCountdown(target - now);
                    });
                }

                tickDetailCountdowns();
                setInterval(tickDetailCountdowns, 1000);
            })();

            (function() {
                const oversMap = new Map();
                let hasCommentaryFeed = false;
                let lastBallKey = '';
                let runningInTimer = null;
                let breakState = null;

                function normalizeBall(rawBall) {
                    const s = String(rawBall ?? '').trim().toUpperCase();
                    if (!s || s === '0' || s === 'DOT' || s === '.') return 'DOT';
                    if (s === 'WK' || s === 'W' || s.includes('WICKET') || s.includes('OUT')) return 'W';
                    if (s === 'WD' || s.includes('WIDE')) return 'WD';
                    if (s === 'NB' || s.includes('NO BALL') || s.includes('NOBALL')) return 'NB';
                    if (s === 'LB' || s.includes('LEG BYE') || s.includes('LEGBYE')) return 'LB';
                    if (s === 'B' || s === 'BYE') return 'B';
                    if (['6', '4', '3', '2', '1'].includes(s)) return s;
                    return s.slice(0, 4);
                }

                function getBallBadgeStyle(ball) {
                    const code = normalizeBall(ball);
                    if (code === 'W') return 'bg-red-600 text-white border-red-400';
                    if (code === '6') return 'bg-purple-600 text-white border-purple-400';
                    if (code === '4') return 'bg-blue-600 text-white border-blue-400';
                    if (code === '3') return 'bg-emerald-600 text-white border-emerald-400';
                    if (code === '2') return 'bg-indigo-600 text-white border-indigo-400';
                    if (code === '1') return 'bg-green-600 text-white border-green-400';
                    if (code === 'WD' || code === 'NB') return 'bg-amber-600 text-white border-amber-300';
                    if (code === 'LB' || code === 'B') return 'bg-cyan-700 text-white border-cyan-300';
                    return 'bg-slate-600 text-white border-slate-400';
                }

                function parseOverNumberFromText(oversText) {
                    const match = String(oversText || '').match(/(\\d+(?:\\.\\d+)?)/);
                    if (!match) return 1;
                    const val = parseFloat(match[1]);
                    if (!Number.isFinite(val) || val < 0) return 1;
                    const completed = Math.floor(val);
                    const ballsPart = Math.round((val - completed) * 10);
                    return ballsPart > 0 ? completed + 1 : Math.max(1, completed);
                }

                function ensureOversUpTo(maxOver) {
                    const limit = Math.max(1, Math.min(150, Number(maxOver) || 1));
                    for (let ov = 1; ov <= limit; ov++) {
                        if (!oversMap.has(ov)) {
                            oversMap.set(ov, { balls: [], score: '' });
                        }
                    }
                }

                function renderOverHistoryLine() {
                    const track = document.getElementById('overs-slider-track');
                    if (!track) return;

                    const sortedOvers = Array.from(oversMap.entries())
                        .sort((a, b) => a[0] - b[0]);

                    if (sortedOvers.length === 0) {
                        track.innerHTML =
                            '<div class="inline-flex items-center space-x-2 bg-[#1e293b] border border-gray-700 rounded px-3 py-1.5 text-xs text-gray-300">' +
                            '<span>Over 1 se aage ke overs yahan slide hokar aayenge</span>' +
                            '</div>';
                        return;
                    }

                    track.innerHTML = sortedOvers.map(([overNum, info]) => {
                        const ballsList = Array.isArray(info.balls) ? info.balls : [];
                        const ballsChips = ballsList.length > 0
                            ? ballsList.map((b, idx) => {
                                const label = normalizeBall(b);
                                const cls = getBallBadgeStyle(label);
                                return '<span title="Over ' + overNum + ', Ball ' + (idx + 1) + ': ' + label + '" ' +
                                    'class="px-2 h-6 min-w-[26px] rounded-full border text-xs font-black inline-flex items-center justify-center shrink-0 ' + cls + '">' +
                                    label +
                                    '</span>';
                            }).join('')
                            : '<span class="text-xs text-gray-500 px-1">•</span>';

                        const scoreTag = info.score
                            ? '<span class="text-xs font-mono text-amber-300 ml-1.5">' + info.score + '</span>'
                            : '';

                        return '<div class="inline-flex items-center bg-[#1e293b] border border-gray-700 rounded-full px-3 py-1.5 shrink-0 space-x-2">' +
                            '<span class="text-xs font-black uppercase text-[#00c0FF] pr-1.5 border-r border-gray-700">' +
                            'Ov ' + overNum +
                            '</span>' +
                            '<div class="inline-flex items-center space-x-1">' +
                            ballsChips +
                            '</div>' +
                            scoreTag +
                            '</div>';
                    }).join('');

                    track.scrollLeft = track.scrollWidth;
                }

                function clearBowlerRunningIn() {
                    if (runningInTimer) {
                        clearTimeout(runningInTimer);
                        runningInTimer = null;
                    }
                    document.querySelectorAll('[data-bowler-running]').forEach((el) => {
                        el.classList.add('hidden');
                    });
                }

                function triggerBriefBowlerRunningIn(onDone) {
                    clearBowlerRunningIn();
                    document.querySelectorAll('[data-bowler-running]').forEach((el) => {
                        el.classList.remove('hidden');
                    });
                    runningInTimer = setTimeout(() => {
                        clearBowlerRunningIn();
                        if (typeof onDone === 'function') onDone();
                    }, 1500);
                }

                function updateBallStatusBar(matchObj) {
                    const badgeEl = document.getElementById('live-ball-badge');
                    const commEl = document.getElementById('live-ball-commentary');
                    const breakEl = document.getElementById('live-break-clock');
                    if (!badgeEl || !commEl || !matchObj) return;

                    const ev = matchObj.liveEvent || {};
                    const ballSymbol = ev.latestBall ? normalizeBall(ev.latestBall) : '';
                    const ballKey = [
                        ev.latestOver || '',
                        ev.latestBallNumber || '',
                        ballSymbol || '',
                        ev.latestBallTimestamp || ''
                    ].join('|');

                    const showResultNow = () => {
                        if (ballSymbol) {
                            badgeEl.className = 'px-2 py-0.5 rounded font-black text-[11px] border shrink-0 ' + getBallBadgeStyle(ballSymbol);
                            badgeEl.textContent = 'BALL: ' + ballSymbol;
                        } else {
                            badgeEl.className = 'px-2 py-0.5 rounded font-black text-[11px] bg-emerald-700 text-white shrink-0';
                            badgeEl.textContent = String(matchObj.status || 'LIVE');
                        }
                        commEl.textContent = matchObj.latestCommentary || matchObj.matchNote || matchObj.matchStateText || 'Live update';
                    };

                    if (ballKey && ballKey !== '|') {
                        if (lastBallKey && lastBallKey !== ballKey && matchObj.status === 'LIVE') {
                            badgeEl.className = 'px-2 py-0.5 rounded font-black text-[11px] bg-amber-500 text-black animate-pulse shrink-0';
                            badgeEl.textContent = 'BOWLER RUNNING IN';
                            triggerBriefBowlerRunningIn(showResultNow);
                        } else {
                            clearBowlerRunningIn();
                            showResultNow();
                        }
                        lastBallKey = ballKey;
                    } else {
                        clearBowlerRunningIn();
                        showResultNow();
                    }

                    if (matchObj.status === 'BREAK') {
                        breakState = {
                            mode: matchObj.breakTimerMode || 'STATIC',
                            endTs: Number(matchObj.breakEndTimestamp || 0),
                            startTs: Number(matchObj.breakStartTimestamp || 0)
                        };
                    } else {
                        breakState = null;
                        if (breakEl) breakEl.textContent = '';
                    }
                }

                setInterval(() => {
                    const breakEl = document.getElementById('live-break-clock');
                    if (!breakEl) return;
                    if (!breakState || breakState.mode === 'STATIC') {
                        breakEl.textContent = '';
                        return;
                    }
                    const now = Date.now();
                    const secVal = breakState.mode === 'COUNTDOWN' && breakState.endTs > now
                        ? Math.floor((breakState.endTs - now) / 1000)
                        : (breakState.mode === 'FORWARD' && breakState.startTs > 0 && (now - breakState.startTs) <= 4 * 3600 * 1000
                            ? Math.floor((now - breakState.startTs) / 1000)
                            : null);

                    if (secVal === null || !Number.isFinite(secVal) || secVal < 0) {
                        breakEl.textContent = 'BREAK';
                        return;
                    }
                    const mm = String(Math.floor(secVal / 60)).padStart(2, '0');
                    const ss = String(secVal % 60).padStart(2, '0');
                    breakEl.textContent = mm + ':' + ss;
                }, 1000);

                window.recordLiveOverBall = function(oversText, ballSymbol, scoreText) {
                    if (hasCommentaryFeed) return;
                    const overNum = parseOverNumberFromText(oversText);
                    ensureOversUpTo(overNum);
                    const entry = oversMap.get(overNum);
                    const cleanBall = normalizeBall(ballSymbol);
                    entry.balls.push(cleanBall);
                    if (entry.balls.length > 8) {
                        entry.balls = entry.balls.slice(-8);
                    }
                    if (scoreText && scoreText !== '-') {
                        entry.score = scoreText;
                    }
                    oversMap.set(overNum, entry);
                    renderOverHistoryLine();
                };

                window.syncOversStrip = function(matchObj) {
                    if (!matchObj) return;

                    const rawList =
                        Array.isArray(matchObj.oversList) ? matchObj.oversList :
                        Array.isArray(matchObj.overs) ? matchObj.overs :
                        Array.isArray(matchObj.recentOvers) ? matchObj.recentOvers :
                        null;

                    if (rawList && rawList.length > 0) {
                        hasCommentaryFeed = true;
                        let maxOv = 1;
                        rawList.forEach((item, idx) => {
                            const ovNum = Number(item.overNumber ?? item.over ?? item.number ?? (idx + 1));
                            const cleanOv = Number.isFinite(ovNum) && ovNum > 0 ? ovNum : (idx + 1);
                            if (cleanOv > maxOv) maxOv = cleanOv;

                            const rawBalls = Array.isArray(item.balls)
                                ? item.balls
                                : (Array.isArray(item.deliveries) ? item.deliveries : []);

                            const balls = rawBalls.map(b =>
                                normalizeBall(b?.ball ?? b?.runs ?? b?.symbol ?? b?.value ?? b?.event ?? b)
                            );

                            const prev = oversMap.get(cleanOv);
                            oversMap.set(cleanOv, {
                                balls: balls.length > 0 ? balls : (prev ? prev.balls : []),
                                score: item.score ? String(item.score) : (prev ? prev.score : '')
                            });
                        });

                        ensureOversUpTo(maxOv);
                        renderOverHistoryLine();
                        return;
                    }

                    const currentOvText = matchObj.oversB || matchObj.oversA || '';
                    const activeSc = (matchObj.scoreB && matchObj.scoreB !== '-' && matchObj.scoreB !== 'Yet to bat')
                        ? matchObj.scoreB
                        : matchObj.scoreA;

                    if (currentOvText) {
                        const ovNum = parseOverNumberFromText(currentOvText);
                        ensureOversUpTo(ovNum);
                        const existing = oversMap.get(ovNum);
                        if (activeSc && activeSc !== '-') {
                            existing.score = activeSc;
                        }
                        renderOverHistoryLine();
                    }
                };

                const initMatch = ${safeInitialMatch};
                const initList = ${safeInitialOversList};
                if (Array.isArray(initList) && initList.length > 0) {
                    hasCommentaryFeed = true;
                    let maxOv = 1;
                    initList.forEach((item, idx) => {
                        const ovNum = Number(item.overNumber ?? (idx + 1));
                        const cleanOv = Number.isFinite(ovNum) && ovNum > 0 ? ovNum : (idx + 1);
                        if (cleanOv > maxOv) maxOv = cleanOv;
                        oversMap.set(cleanOv, {
                            balls: Array.isArray(item.balls) ? item.balls.map(normalizeBall) : [],
                            score: item.score ? String(item.score) : ''
                        });
                    });
                    ensureOversUpTo(maxOv);
                } else {
                    const initOv = ${safeInitialOvers};
                    const initSc = ${safeInitialScore};
                    const startOver = initOv ? parseOverNumberFromText(initOv) : 1;
                    ensureOversUpTo(startOver);
                    if (initSc && initSc !== '-') {
                        oversMap.get(startOver).score = initSc;
                    }
                }
                renderOverHistoryLine();
                updateBallStatusBar(initMatch);

                // Fast live polling without overlapping requests
                let pollingBusy = false;
                const pollMatchId = encodeURIComponent('${matchId}');
                async function pollLiveMatch() {
                    if (pollingBusy || document.hidden) return;
                    pollingBusy = true;
                    try {
                        const res = await fetch('/api/match/' + pollMatchId + '?_t=' + Date.now(), {
                            cache: 'no-store'
                        });
                        if (!res.ok) return;
                        const payload = await res.json();
                        if (payload && payload.success && payload.match) {
                            window.syncOversStrip(payload.match);
                            updateBallStatusBar(payload.match);
                        }
                    } catch (_) {
                        // Silent retry on next fast tick
                    } finally {
                        pollingBusy = false;
                    }
                }

                setInterval(pollLiveMatch, 1200);
            })();

            let currentBet = {
                title: '',
                odds: 0,
                stake: 0,
                username: '${username}',
                matchId: '${matchId}'
            };

            let userBalance = ${balance};
            let userExposure = ${exposure};
            let betCount = 0;

            function openBetSlip(title, odds) {
                currentBet.title = title;
                currentBet.odds = parseFloat(odds);
                currentBet.stake = 0;

                document.getElementById('modal-market-title').innerText = title;

                document.getElementById('modal-odds-val').innerText =
                    currentBet.odds;

                document.getElementById('modal-stake-input').value = '';

                document.getElementById('modal-profit-val').innerText = '0.00';

                document.getElementById('bet-slip-modal')
                    .classList.remove('hidden');
            }

            function closeBetSlip() {
                document.getElementById('bet-slip-modal')
                    .classList.add('hidden');
            }

            function adjustOdds(val) {
                currentBet.odds = Math.max(
                    1.01,
                    +(currentBet.odds + val).toFixed(2)
                );

                document.getElementById('modal-odds-val').innerText =
                    currentBet.odds;

                calculateProfit();
            }

            function addStake(amount) {
                const input = document.getElementById('modal-stake-input');

                let currentVal = parseInt(input.value) || 0;

                input.value = currentVal + amount;

                calculateProfit();
            }

            function clearStake() {
                document.getElementById('modal-stake-input').value = '';

                calculateProfit();
            }

            function calculateProfit() {
                const stake = parseFloat(
                    document.getElementById('modal-stake-input').value
                ) || 0;

                currentBet.stake = stake;

                const profit = (
                    stake * (currentBet.odds - 1)
                ).toFixed(2);

                document.getElementById('modal-profit-val').innerText =
                    profit > 0 ? profit : '0.00';
            }

            function confirmPlaceBet() {
                if (currentBet.stake <= 0) {
                    alert('Please enter a valid stake amount.');
                    return;
                }

                if (currentBet.stake > userBalance) {
                    alert('Insufficient balance / points!');
                    return;
                }

                userBalance -= currentBet.stake;
                userExposure += currentBet.stake;
                betCount += 1;

                document.getElementById('user-balance').innerText =
                    userBalance.toLocaleString();

                document.getElementById('user-exposure').innerText =
                    userExposure.toLocaleString();

                document.getElementById('matched-bet-count').innerText =
                    betCount;

                fetch('/api/place-bet', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(currentBet)
                })
                .then(res => {
                    console.log('Bet successfully recorded.');
                })
                .catch(err => {
                    console.error('Error syncing bet:', err);
                });

                closeBetSlip();
            }
        </script>

        <!-- 8. FOOTER -->
        ${renderFooter()}

    </body>
    </html>
    `;
}

module.exports = { renderMatchDetailPage };
