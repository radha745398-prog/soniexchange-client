// clientViews/dashboardView.js

function renderDashboardPage(user, liveMatches = [], upcomingMatches = []) {
    const username = user.username || 'Client';
    const rawPoints = Number(user.points || 0);
    const balance = rawPoints.toLocaleString();
    const exposure = Number(user.exposure || 0).toLocaleString();

    const aviatorHref = `/aviator.html?user=${encodeURIComponent(username)}&points=${encodeURIComponent(rawPoints)}`;

    let tickerHTML = '';
    let liveMatchesHTML = '';
    let upcomingMatchesHTML = '';

    if (Array.isArray(liveMatches) && liveMatches.length > 0) {
        tickerHTML = liveMatches.map(m => `
            <a href="/match/${encodeURIComponent(m.id)}?user=${encodeURIComponent(username)}" class="bg-[#1f2937] px-4 py-1.5 rounded border border-[#00c0FF]/40 text-[#00c0FF] font-bold hover:border-white transition whitespace-nowrap match-blink inline-block mr-3 text-xs">
                <span>${m.teamA} v ${m.teamB}</span>
            </a>
        `).join('');

        liveMatchesHTML = `
            <div class="w-full space-y-3">
                <h2 class="text-sm font-bold text-[#00c0FF] uppercase tracking-wider mb-2">Live Matches (${liveMatches.length})</h2>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${liveMatches.map(m => `
                        <a href="/match/${encodeURIComponent(m.id)}?user=${encodeURIComponent(username)}" class="block bg-custom-navy p-4 rounded border border-[#2b394a] hover:border-[#00c0FF] transition">
                            <div class="flex justify-between items-center gap-2 text-[10px] text-gray-400 mb-1">
                                <span class="truncate">${m.tournament || ''}</span>
                                <span class="px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-700/60 font-bold shrink-0">${m.formatBadge || 'MATCH'}</span>
                            </div>
                            <div class="flex justify-between items-center font-bold text-sm mb-2">
                                <span>${m.teamA} vs ${m.teamB}</span>
                                <span class="text-red-400 text-[10px] animate-pulse px-2 py-0.5 bg-red-950 rounded border border-red-800">LIVE</span>
                            </div>
                            <div class="text-[11px] text-gray-200 mb-1.5">
                                ${m.scoreSummary || ''}
                            </div>
                            <div class="text-[11px] text-gray-300 flex justify-between items-center">
                                <span>${m.dateTime || m.status || ''}</span>
                                <span class="text-[#00c0FF] underline">View Match &rarr;</span>
                            </div>
                        </a>
                    `).join('')}
                </div>
            </div>
        `;
    } else {
        tickerHTML = `<span class="text-gray-400 text-xs px-2">No live matches currently available.</span>`;
        liveMatchesHTML = `
            <div class="w-full text-gray-400 text-xs italic bg-[#16202c] px-6 py-4 rounded border border-[#2b394a]">
                No live matches running right now. Please check back later or check ticker when matches are live.
            </div>
        `;
    }

    if (Array.isArray(upcomingMatches) && upcomingMatches.length > 0) {
        upcomingMatchesHTML = `
            <div class="w-full space-y-3 mt-6">
                <h2 class="text-sm font-bold text-amber-400 uppercase tracking-wider mb-2">Upcoming Matches (${upcomingMatches.length})</h2>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${upcomingMatches.map(u => {
                        const isMatchCard = Boolean(u.teamA && u.teamB && u.id);
                        const titleText = u.title || `${u.teamA || ''} vs ${u.teamB || ''}`;
                        const shouldShowTimer = Boolean(u.showCountdown && u.countdownTimestamp);
                        const statusOrTimerBadge = shouldShowTimer
                            ? `<span class="text-emerald-300 font-mono font-bold text-[11px] px-2 py-0.5 bg-emerald-950/70 rounded border border-emerald-700/60" data-countdown="${Number(u.countdownTimestamp)}">--:--:--</span>`
                            : `<span class="text-amber-300 text-[10px] font-bold px-2 py-0.5 bg-amber-950/60 rounded border border-amber-700/60">UPCOMING</span>`;

                        const cardInner = `
                            <div class="flex justify-between items-center gap-2 text-[10px] text-gray-400 mb-1">
                                <span class="truncate">${u.tournament || 'Upcoming'}</span>
                                <span class="px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-700/60 font-bold shrink-0">${u.formatBadge || 'MATCH'}</span>
                            </div>
                            <div class="flex justify-between items-center font-bold text-sm mb-1.5 gap-2">
                                <span>${titleText}</span>
                                ${statusOrTimerBadge}
                            </div>
                            ${u.venue ? `<div class="text-[10px] text-gray-400 mb-1"><i class="fa-solid fa-location-dot mr-1 text-amber-400/80"></i>${u.venue}</div>` : ''}
                            <div class="text-[11px] text-gray-300 flex justify-between items-center">
                                <span>${u.dateTime || ''}</span>
                                ${isMatchCard ? `<span class="text-amber-400 underline">View &rarr;</span>` : ''}
                            </div>
                        `;

                        if (isMatchCard) {
                            return `<a href="/match/${encodeURIComponent(u.id)}?user=${encodeURIComponent(username)}" class="block bg-custom-navy p-4 rounded border border-[#2b394a] hover:border-amber-400 transition">${cardInner}</a>`;
                        }
                        return `<div class="bg-custom-navy p-4 rounded border border-[#2b394a]">${cardInner}</div>`;
                    }).join('')}
                </div>
            </div>
        `;
    }

    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>SONIEXCHANGE - Sports Exchange</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
        <style>
            body { background-color: #121e2b; color: #f8fafc; font-family: sans-serif; }
            .bg-custom-navy { background-color: #16202c; }
            .bg-custom-header { background-color: #0b1118; }
            .active-tab { border-bottom: 2px solid #00c0FF; color: #00c0FF; }

            @keyframes textBlink {
                0% { opacity: 1; }
                50% { opacity: 0.3; }
                100% { opacity: 1; }
            }
            .match-blink {
                animation: textBlink 1.5s infinite ease-in-out;
            }

            @keyframes crashRibbonBlink {
                0% {
                    opacity: 1;
                    filter: brightness(1.15) drop-shadow(0 0 8px rgba(225, 29, 72, 0.75));
                }
                50% {
                    opacity: 0.45;
                    filter: brightness(0.85) drop-shadow(0 0 2px rgba(225, 29, 72, 0.2));
                }
                100% {
                    opacity: 1;
                    filter: brightness(1.15) drop-shadow(0 0 8px rgba(225, 29, 72, 0.75));
                }
            }

            .crash-slanted-tab {
                position: relative;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                margin-left: -8px;
                padding: 9px 22px 9px 18px;
                color: #ffffff;
                font-weight: 900;
                letter-spacing: 0.06em;
                background: linear-gradient(90deg, #9f1239 0%, #e11d48 58%, #be123c 100%);
                clip-path: polygon(0 0, 100% 0, 82% 100%, 0% 100%);
                animation: crashRibbonBlink 1.15s infinite ease-in-out;
                flex-shrink: 0;
            }

            .crash-slanted-tab.crash-selected {
                filter: brightness(1.25) drop-shadow(0 0 12px rgba(251, 113, 133, 0.95));
            }

            .crash-tile {
                position: relative;
                overflow: hidden;
                border-radius: 10px;
                border: 1px solid rgba(148, 163, 184, 0.22);
                min-height: 112px;
                display: flex;
                flex-direction: column;
                justify-content: flex-end;
                padding: 10px;
                transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
            }

            .crash-tile:hover {
                transform: translateY(-2px);
                border-color: #fb7185;
                box-shadow: 0 8px 20px rgba(225, 29, 72, 0.25);
            }

            .crash-tile-ready {
                border-color: rgba(52, 211, 153, 0.65);
                box-shadow: 0 0 14px rgba(16, 185, 129, 0.22);
            }
        </style>
    </head>
    <body class="min-h-screen flex flex-col text-xs">

        <!-- TOP HEADER BAR -->
        <header class="bg-custom-header border-b border-[#2b394a] px-3 py-2 flex items-center justify-between sticky top-0 z-50">
            <div class="flex items-center space-x-3">
                <button type="button" class="text-white text-lg focus:outline-none"><i class="fa-solid fa-bars"></i></button>
                <h1 class="text-lg font-black tracking-wider italic text-[#00c0FF]">SONIEXCHANGE</h1>
            </div>

            <div class="flex items-center space-x-3 text-[11px]">
                <div class="text-right">
                    <div class="text-gray-300">Balance: <span class="font-bold text-green-400">${balance}</span></div>
                    <div class="text-gray-400">Exp: <span class="font-bold text-red-400">${exposure}</span></div>
                </div>
                <div class="bg-[#1f2937] px-2.5 py-1 rounded border border-gray-700 font-bold text-white flex items-center space-x-1">
                    <i class="fa-solid fa-user text-[#00c0FF]"></i>
                    <span>${username}</span>
                </div>
            </div>
        </header>

        <!-- TOP MATCH TICKER BAR -->
        <div class="bg-[#111827] border-b border-[#2b394a] py-1.5 px-3 overflow-x-auto whitespace-nowrap">
            ${tickerHTML}
        </div>

        <!-- MAIN CATEGORY NAVIGATION BAR -->
        <nav class="bg-custom-navy border-b border-[#2b394a] pr-3 flex items-center space-x-5 text-[11px] font-bold uppercase tracking-wider overflow-x-auto whitespace-nowrap">
            <a href="#crash" id="nav-crash-tab" class="crash-slanted-tab">
                <i class="fa-solid fa-plane-up text-[10px]"></i>
                <span>Crash</span>
            </a>
            <a href="#" class="py-2.5 text-gray-400 hover:text-white">Lottery</a>
            <a href="#sports" id="nav-sports-tab" class="py-2.5 active-tab">Sports</a>
            <a href="#" class="py-2.5 text-gray-400 hover:text-white">Our Casino</a>
            <a href="#" class="py-2.5 text-gray-400 hover:text-white">Live Casino</a>
            <a href="#" class="py-2.5 text-gray-400 hover:text-white">Slots</a>
            <a href="#" class="py-2.5 text-gray-400 hover:text-white">Fantasy</a>
        </nav>

        <!-- SPORTS SUB-NAVIGATION BAR -->
        <div id="sports-sub-nav" class="bg-[#0e5c75] px-3 py-2.5 flex space-x-6 text-[10px] font-bold overflow-x-auto border-b border-[#00c0FF]/40 whitespace-nowrap text-white">
            <a href="#" class="flex flex-col items-center text-white border-b-2 border-white pb-0.5">
                <i class="fa-solid fa-baseball-bat-ball text-sm mb-1"></i> <span>CRICKET</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-futbol text-sm mb-1"></i> <span>FOOTBALL</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-table-tennis-paddle-ball text-sm mb-1"></i> <span>TENNIS</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-table-tennis text-sm mb-1"></i> <span>TABLE TENNIS</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-horse-head text-sm mb-1"></i> <span>HORSE RACING</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-dog text-sm mb-1"></i> <span>GREYHOUND</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-basketball text-sm mb-1"></i> <span>BASKETBALL</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-user-shield text-sm mb-1"></i> <span>KABADDI</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-feather text-sm mb-1"></i> <span>BADMINTON</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-hand-fist text-sm mb-1"></i> <span>BOXING</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-flag-checkered text-sm mb-1"></i> <span>MOTOR SPORTS</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-landmark text-sm mb-1"></i> <span>POLITICS</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-bullseye text-sm mb-1"></i> <span>DARTS</span>
            </a>
            <a href="#" class="flex flex-col items-center text-gray-200 hover:text-white">
                <i class="fa-solid fa-circle-dot text-sm mb-1"></i> <span>E-SOCCER</span>
            </a>
        </div>

        <!-- MAIN CONTENT AREA -->
        <main class="flex-1 p-3 sm:p-4 max-w-7xl mx-auto w-full flex flex-col items-start justify-start">
            <div id="sports-matches-view" class="w-full">
                ${liveMatchesHTML}
                ${upcomingMatchesHTML}
            </div>

            <!-- CRASH LOBBY GRID (Opens when CRASH tab is clicked) -->
            <div id="crash-banner-box" class="hidden w-full space-y-4">
                <div class="flex items-center justify-between bg-[#0b141d] border border-[#2b394a] rounded-lg px-3 py-2.5">
                    <div class="flex items-center space-x-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                        <h2 class="text-sm font-black uppercase tracking-wider text-white">Crash Games Lobby</h2>
                    </div>
                    <span class="text-[10px] font-bold text-rose-300 bg-rose-950/70 border border-rose-700/60 px-2 py-0.5 rounded">
                        VIRTUAL POINTS
                    </span>
                </div>

                <!-- 6 MARKED CRASH GAMES -->
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <!-- 1. DIAMONDX -->
                    <button type="button" data-crash-game="DIAMONDX" class="crash-tile text-left bg-gradient-to-br from-[#0c2d57] via-[#091b38] to-[#050d1c]">
                        <i class="fa-regular fa-gem text-3xl text-cyan-300/80 mb-auto mt-1"></i>
                        <div class="text-base font-black italic tracking-wider text-white leading-none">DIAMONDX</div>
                        <div class="text-[10px] font-bold text-cyan-300 uppercase mt-1">Premium Crash</div>
                    </button>

                    <!-- 2. VIMAN -->
                    <button type="button" data-crash-game="VIMAN" class="crash-tile text-left bg-gradient-to-tr from-[#2d0912] via-[#5c0d1c] to-[#1a050a]">
                        <div class="flex items-center justify-between w-full mb-auto mt-1">
                            <i class="fa-solid fa-chart-line text-xl text-rose-300"></i>
                            <span class="text-xs font-black text-amber-300 bg-black/40 px-2 py-0.5 rounded">2.03x</span>
                        </div>
                        <div class="text-lg font-black italic tracking-wide text-white leading-none">Viman</div>
                        <div class="text-[10px] font-semibold text-rose-200/80 mt-1">Turbo Multiplier</div>
                    </button>

                    <!-- 3. JETX -->
                    <button type="button" data-crash-game="JETX" class="crash-tile text-left bg-gradient-to-br from-[#131c31] via-[#1e293b] to-[#090d16]">
                        <i class="fa-solid fa-jet-fighter text-3xl text-sky-400 mb-auto mt-1"></i>
                        <div class="text-xl font-black italic tracking-wider text-white leading-none">JetX</div>
                        <div class="text-[10px] font-bold text-sky-300 uppercase mt-1">Sky Rocket</div>
                    </button>

                    <!-- 4. TRAINX -->
                    <button type="button" data-crash-game="TRAINX" class="crash-tile text-left bg-gradient-to-br from-[#3b1d0c] via-[#5c2d12] to-[#1c0e06]">
                        <i class="fa-solid fa-train text-3xl text-amber-300 mb-auto mt-1"></i>
                        <div class="text-lg font-black tracking-wide text-white leading-none">Train<span class="text-red-400">X</span></div>
                        <div class="text-[10px] font-semibold text-amber-200/80 mt-1">High Speed Track</div>
                    </button>

                    <!-- 5. AVIATOR (BUILT BY US -> /aviator.html) -->
                    <a href="${aviatorHref}" id="aviator-play-btn" class="crash-tile crash-tile-ready text-left bg-gradient-to-br from-[#7f1d1d] via-[#991b1b] to-[#2b090c]">
                        <div class="flex items-center justify-between w-full mb-auto mt-1">
                            <i class="fa-solid fa-plane-up text-2xl text-red-200"></i>
                            <span class="text-[10px] font-black uppercase bg-emerald-500 text-slate-950 px-2 py-0.5 rounded">PLAY</span>
                        </div>
                        <div class="text-xl font-black italic tracking-wider text-white leading-none">Aviator</div>
                        <div class="text-[10px] font-bold text-emerald-300 mt-1">Live Ready &rarr;</div>
                    </a>

                    <!-- 6. CRASH -->
                    <button type="button" data-crash-game="CRASH" class="crash-tile text-left bg-gradient-to-br from-[#2e1065] via-[#4c1d95] to-[#170933]">
                        <i class="fa-solid fa-rocket text-3xl text-fuchsia-300 mb-auto mt-1"></i>
                        <div class="text-lg font-black italic tracking-wider text-fuchsia-200 leading-none">CRASH</div>
                        <div class="text-[10px] font-semibold text-purple-200/80 mt-1">Multiplier Blast</div>
                    </button>
                </div>

                <!-- NOTICE / TOAST AREA FOR NON-READY TILES -->
                <div id="crash-notice-box" class="hidden bg-[#16202c] border border-amber-500/40 text-amber-200 px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
                    <span id="crash-notice-text"></span>
                    <a href="${aviatorHref}" class="ml-3 shrink-0 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase">
                        Open Aviator
                    </a>
                </div>
            </div>
        </main>

        <footer class="bg-[#0b1118] border-t border-[#2b394a] p-3 text-center text-gray-500 text-[10px]">
            &copy; 2026 SONIEXCHANGE. All Rights Reserved.
        </footer>

        <script>
        (function () {
            function formatRemaining(ms) {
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

            function tickCountdowns() {
                const now = Date.now();
                document.querySelectorAll('[data-countdown]').forEach((el) => {
                    const target = Number(el.getAttribute('data-countdown'));
                    if (!target) {
                        el.textContent = '';
                        return;
                    }
                    el.textContent = formatRemaining(target - now);
                });
            }

            tickCountdowns();
            setInterval(tickCountdowns, 1000);

            const navCrashTab = document.getElementById('nav-crash-tab');
            const navSportsTab = document.getElementById('nav-sports-tab');
            const sportsView = document.getElementById('sports-matches-view');
            const sportsSubNav = document.getElementById('sports-sub-nav');
            const crashBannerBox = document.getElementById('crash-banner-box');
            const crashNoticeBox = document.getElementById('crash-notice-box');
            const crashNoticeText = document.getElementById('crash-notice-text');

            navCrashTab.addEventListener('click', (e) => {
                e.preventDefault();
                sportsView.classList.add('hidden');
                sportsSubNav.classList.add('hidden');
                crashBannerBox.classList.remove('hidden');
                navCrashTab.classList.add('crash-selected');
                navSportsTab.classList.remove('active-tab');
                navSportsTab.classList.add('text-gray-400');
            });

            navSportsTab.addEventListener('click', (e) => {
                e.preventDefault();
                crashBannerBox.classList.add('hidden');
                sportsView.classList.remove('hidden');
                sportsSubNav.classList.remove('hidden');
                navSportsTab.classList.add('active-tab');
                navSportsTab.classList.remove('text-gray-400');
                navCrashTab.classList.remove('crash-selected');
            });

            document.querySelectorAll('[data-crash-game]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const gameName = btn.getAttribute('data-crash-game') || 'Crash Game';
                    if (crashNoticeBox && crashNoticeText) {
                        crashNoticeText.textContent = gameName + ' is coming soon. Aviator is ready to play now.';
                        crashNoticeBox.classList.remove('hidden');
                    }
                });
            });
        })();
        </script>
    </body>
    </html>
    `;
}

module.exports = { renderDashboardPage };
