// clientViews/dashboardView.js

function renderDashboardPage(user = {}, liveMatches = [], upcomingMatches = []) {
    const username = user.username || 'Client';
    const rawBalance = user.balance !== undefined && user.balance !== null && user.balance !== ''
        ? Number(user.balance)
        : (user.points !== undefined && user.points !== null && user.points !== '' ? Number(user.points) : 0);
    const initialBalance = Number.isFinite(rawBalance) && rawBalance >= 0 ? rawBalance : 0;

    const rawExposure = user.exposure !== undefined && user.exposure !== null ? Number(user.exposure) : 0;
    const initialExposure = Number.isFinite(rawExposure) && rawExposure >= 0 ? rawExposure : 0;

    const balanceText = initialBalance.toLocaleString();
    const exposureText = initialExposure.toLocaleString();

    const aviatorHref = `/aviator.html?user=${encodeURIComponent(username)}&balance=${encodeURIComponent(initialBalance)}&points=${encodeURIComponent(initialBalance)}&exposure=${encodeURIComponent(initialExposure)}`;
    const diamondxHref = `/diamondx.html?user=${encodeURIComponent(username)}&balance=${encodeURIComponent(initialBalance)}&points=${encodeURIComponent(initialBalance)}&exposure=${encodeURIComponent(initialExposure)}`;
    const beachRouletteHref = `/beach-roulette.html?user=${encodeURIComponent(username)}&balance=${encodeURIComponent(initialBalance)}&points=${encodeURIComponent(initialBalance)}&exposure=${encodeURIComponent(initialExposure)}`;
    const coralRouletteHref = `/coral-roulette?user=${encodeURIComponent(username)}&balance=${encodeURIComponent(initialBalance)}&points=${encodeURIComponent(initialBalance)}&exposure=${encodeURIComponent(initialExposure)}`;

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
        <script src="/soni-wallet-bridge.js"></script>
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

            .arcade-grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 2px;
                background: #05080f;
                border: 1px solid #1e293b;
            }

            .arcade-poster {
                position: relative;
                aspect-ratio: 1.48 / 1;
                overflow: hidden;
                cursor: pointer;
                display: block;
                text-align: left;
                user-select: none;
            }

            .arcade-poster svg.poster-bg {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                object-fit: cover;
            }

            .arcade-poster:hover .poster-bg {
                transform: scale(1.04);
                transition: transform 0.2s ease;
            }

            .casino-lobby-row {
                display: flex;
                flex-wrap: wrap;
                gap: 12px;
                align-items: flex-start;
            }

            .beach-roulette-card {
                width: 170px;
                max-width: 100%;
                aspect-ratio: 1 / 1;
                border-radius: 8px;
                overflow: hidden;
                border: 2px solid #00c0FF;
                background: #0b1118;
                position: relative;
                display: block;
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
            }

            .beach-roulette-card img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                display: block;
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
                    <div class="text-gray-300">Balance: <span id="dash-balance-val" class="font-bold text-green-400">${balanceText}</span></div>
                    <div class="text-gray-400">Exp: <span id="dash-exposure-val" class="font-bold text-red-400">${exposureText}</span></div>
                </div>
                <div class="bg-[#1f2937] px-2.5 py-1 rounded border border-gray-700 font-bold text-white flex items-center space-x-1">
                    <i class="fa-solid fa-user text-[#00c0FF]"></i>
                    <span id="dash-username-val">${username}</span>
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
            <a href="#live-casino" id="nav-live-casino-tab" class="py-2.5 text-gray-400 hover:text-white">Live Casino</a>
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
        <main class="flex-1 p-2 sm:p-4 max-w-7xl mx-auto w-full flex flex-col items-start justify-start">
            <div id="sports-matches-view" class="w-full">
                ${liveMatchesHTML}
                ${upcomingMatchesHTML}
            </div>

            <!-- LIVE CASINO LOBBY (Beach Roulette + Coral Roulette) -->
            <div id="live-casino-lobby-box" class="hidden w-full">
                <div class="bg-custom-navy border border-[#2b394a] rounded-lg p-3">
                    <div class="text-xs font-black uppercase tracking-wider text-[#00c0FF] mb-3">
                        Live Casino Lobby
                    </div>
                    <div class="casino-lobby-row">
                        <a href="${beachRouletteHref}" id="beach-roulette-play-btn" class="beach-roulette-card" title="Beach Roulette">
                            <img
                                src="/beach-roulette.jpg"
                                alt="Beach Roulette"
                                onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
                            />
                            <div style="display:none;" class="w-full h-full items-center justify-center bg-[#16202c] text-[#00c0FF] font-black text-xs text-center p-2">
                                BEACH ROULETTE
                            </div>
                        </a>

                        <a href="${coralRouletteHref}" id="coral-roulette-play-btn" class="beach-roulette-card" title="Coral Roulette">
                            <img
                                src="/coral-roulette/coral-roulette.jpg"
                                alt="Coral Roulette"
                                onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
                            />
                            <div style="display:none;" class="w-full h-full items-center justify-center bg-[#16202c] text-[#00c0FF] font-black text-xs text-center p-2">
                                CORAL ROULETTE
                            </div>
                        </a>
                    </div>
                </div>
            </div>

            <!-- CRASH LOBBY POSTER GRID (Opens when CRASH tab is clicked) -->
            <div id="crash-banner-box" class="hidden w-full">
                <div class="arcade-grid">

                    <!-- 1. DIAMONDX -> /diamondx.html -->
                    <a href="${diamondxHref}" id="diamondx-play-btn" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="dmBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#041024"/>
                                    <stop offset="50%" stop-color="#0b3b78"/>
                                    <stop offset="100%" stop-color="#040c1a"/>
                                </linearGradient>
                                <linearGradient id="dmGem" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#7dd3fc"/>
                                    <stop offset="45%" stop-color="#2563eb"/>
                                    <stop offset="100%" stop-color="#172554"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#dmBg)"/>
                            <polygon points="168,18 206,48 184,116 146,116 124,48" fill="url(#dmGem)" stroke="#93c5fd" stroke-width="1.5"/>
                            <polygon points="168,18 168,116 124,48" fill="#e0f2fe" opacity="0.32"/>
                            <polyline points="124,48 206,48" fill="none" stroke="#bae6fd" stroke-width="1.5"/>
                            <path d="M18 130 Q 108 92 188 32" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="4 3"/>
                            <g transform="translate(184,28) rotate(-28)">
                                <polygon points="-14,0 14,-3 18,0 14,3" fill="#ffffff"/>
                                <polygon points="-4,0 -10,-11 2,-2" fill="#7dd3fc"/>
                                <polygon points="-4,0 -10,11 2,2" fill="#38bdf8"/>
                            </g>
                            <circle cx="136" cy="136" r="2.2" fill="#7dd3fc"/>
                            <circle cx="172" cy="142" r="1.8" fill="#bae6fd"/>
                            <circle cx="204" cy="128" r="2.5" fill="#38bdf8"/>
                            <text x="8" y="88" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-weight="900" font-size="29" stroke="#030712" stroke-width="1.2">DIAMONDX</text>
                            <text x="10" y="106" fill="#38bdf8" font-family="Arial Black, sans-serif" font-weight="bold" font-size="12" letter-spacing="0.8">PREMIUM CRASH</text>
                        </svg>
                    </a>

                    <!-- 2. VIMAN -->
                    <button type="button" data-crash-game="VIMAN" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="vmBg" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stop-color="#140306"/>
                                    <stop offset="55%" stop-color="#4c0814"/>
                                    <stop offset="100%" stop-color="#7f1d1d"/>
                                </linearGradient>
                                <linearGradient id="vmArea" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stop-color="#991b1b" stop-opacity="0.15"/>
                                    <stop offset="100%" stop-color="#ef4444" stop-opacity="0.75"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#vmBg)"/>
                            <path d="M0 160 Q 112 146 196 54 L196 160 Z" fill="url(#vmArea)"/>
                            <path d="M4 154 Q 114 142 194 56" fill="none" stroke="#f87171" stroke-width="3.5"/>
                            <g transform="translate(194,54) rotate(-32)">
                                <polygon points="-16,0 16,-3 20,0 16,3" fill="#ef4444" stroke="#fecaca" stroke-width="1"/>
                                <polygon points="-4,0 -11,-12 3,-2" fill="#dc2626"/>
                                <polygon points="-4,0 -11,12 3,2" fill="#b91c1c"/>
                            </g>
                            <text x="118" y="36" text-anchor="middle" fill="#ffffff" font-family="Georgia, serif" font-style="italic" font-weight="bold" font-size="27">Viman</text>
                            <text x="118" y="56" text-anchor="middle" fill="#fecaca" font-family="Arial Black, sans-serif" font-weight="bold" font-size="16">1.64x</text>
                        </svg>
                    </button>

                    <!-- 3. JETX -->
                    <button type="button" data-crash-game="JETX" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="jxBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#050914"/>
                                    <stop offset="55%" stop-color="#0f1e36"/>
                                    <stop offset="100%" stop-color="#050811"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#jxBg)"/>
                            <circle cx="38" cy="24" r="1.5" fill="#e2e8f0" opacity="0.75"/>
                            <circle cx="206" cy="22" r="2" fill="#7dd3fc" opacity="0.85"/>
                            <circle cx="182" cy="46" r="1.3" fill="#fff" opacity="0.6"/>
                            <g transform="translate(118,64) rotate(-22)">
                                <polygon points="-56,0 44,-6 62,0 44,6 -56,5" fill="#f1f5f9"/>
                                <polygon points="-16,-4 12,-34 22,-4" fill="#cbd5e1"/>
                                <polygon points="-24,4 16,32 28,4" fill="#94a3b8"/>
                                <polygon points="-54,0 -68,-14 -44,0" fill="#38bdf8"/>
                                <polygon points="6,-5 22,-7 14,-2" fill="#0284c7"/>
                                <polygon points="-56,0 -76,-4 -72,0 -76,4" fill="#fb923c"/>
                            </g>
                            <text x="122" y="136" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-weight="900" font-size="35" stroke="#090d16" stroke-width="1.5">JetX</text>
                        </svg>
                    </button>

                    <!-- 4. TRAINX -->
                    <button type="button" data-crash-game="TRAINX" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="txSky" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stop-color="#451a03"/>
                                    <stop offset="65%" stop-color="#9a3412"/>
                                    <stop offset="100%" stop-color="#291206"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#txSky)"/>
                            <text x="10" y="34" fill="#ffffff" font-family="Arial Black, sans-serif" font-weight="900" font-size="27" stroke="#1c1917" stroke-width="1">Train<tspan fill="#ef4444">X</tspan></text>
                            <rect x="0" y="132" width="240" height="28" fill="#1c1917"/>
                            <line x1="0" y1="135" x2="240" y2="135" stroke="#f59e0b" stroke-width="2.5"/>
                            <rect x="14" y="88" width="54" height="36" rx="4" fill="#b45309" stroke="#fde68a" stroke-width="1.5"/>
                            <rect x="21" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="36" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="51" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="74" y="88" width="54" height="36" rx="4" fill="#991b1b" stroke="#fde68a" stroke-width="1.5"/>
                            <rect x="81" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="96" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="111" y="95" width="11" height="11" rx="1.5" fill="#fef3c7"/>
                            <rect x="134" y="76" width="76" height="48" rx="6" fill="#dc2626" stroke="#fbbf24" stroke-width="1.8"/>
                            <rect x="184" y="50" width="16" height="28" fill="#292524"/>
                            <circle cx="192" cy="39" r="8" fill="#f5f5f4" opacity="0.55"/>
                            <circle cx="204" cy="27" r="11" fill="#f5f5f4" opacity="0.35"/>
                            <circle cx="34" cy="129" r="8" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                            <circle cx="56" cy="129" r="8" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                            <circle cx="92" cy="129" r="8" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                            <circle cx="114" cy="129" r="8" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                            <circle cx="152" cy="129" r="9" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                            <circle cx="188" cy="129" r="9" fill="#090d16" stroke="#fbbf24" stroke-width="2"/>
                        </svg>
                    </button>

                    <!-- 5. AVIATOR (OUR BUILT GAME -> /aviator.html) -->
                    <a href="${aviatorHref}" id="aviator-play-btn" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <radialGradient id="avGlow" cx="62%" cy="42%" r="68%">
                                    <stop offset="0%" stop-color="#dc2626"/>
                                    <stop offset="55%" stop-color="#5c0b14"/>
                                    <stop offset="100%" stop-color="#120205"/>
                                </radialGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#avGlow)"/>
                            <path d="M8 148 Q 105 124 192 34" fill="none" stroke="#fb7185" stroke-width="2.5" stroke-dasharray="4 4"/>
                            <g transform="translate(152,58) rotate(-26)">
                                <path d="M-38,0 L24,-5 L38,0 L24,5 L-38,4 Z" fill="#e11d48" stroke="#fecdd3" stroke-width="1.5"/>
                                <polygon points="-8,-4 -24,-24 6,-4" fill="#f43f5e" stroke="#fecdd3" stroke-width="1.2"/>
                                <polygon points="-8,4 -24,24 6,4" fill="#be123c" stroke="#fecdd3" stroke-width="1.2"/>
                                <polygon points="-34,0 -46,-13 -26,0" fill="#fb7185"/>
                                <line x1="39" y1="-12" x2="39" y2="12" stroke="#ffe4e6" stroke-width="2"/>
                            </g>
                            <text x="12" y="138" fill="#f43f5e" font-family="Georgia, serif" font-style="italic" font-weight="bold" font-size="35">Aviator</text>
                        </svg>
                    </a>

                    <!-- 6. CRASH -->
                    <button type="button" data-crash-game="CRASH" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="crBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#1e1b4b"/>
                                    <stop offset="55%" stop-color="#5b21b6"/>
                                    <stop offset="100%" stop-color="#170933"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#crBg)"/>
                            <ellipse cx="152" cy="68" rx="46" ry="16" transform="rotate(-25 152 68)" fill="none" stroke="#f472b6" stroke-width="2.5" opacity="0.8"/>
                            <g transform="translate(152,66) rotate(-35)">
                                <polygon points="0,-28 14,8 0,4 -14,8" fill="#f8fafc" stroke="#e879f9" stroke-width="1.5"/>
                                <circle cx="0" cy="-5" r="5.5" fill="#38bdf8"/>
                                <polygon points="-13,6 -22,18 -8,12" fill="#ec4899"/>
                                <polygon points="13,6 22,18 8,12" fill="#ec4899"/>
                                <polygon points="-6,6 0,24 6,6" fill="#facc15"/>
                            </g>
                            <text x="10" y="132" fill="#f0abfc" font-family="Arial Black, sans-serif" font-style="italic" font-weight="900" font-size="32" stroke="#3b0764" stroke-width="1.3">CRASH</text>
                        </svg>
                    </button>

                    <!-- 7. SPRIBE -->
                    <button type="button" data-crash-game="SPRIBE" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <rect width="240" height="160" fill="#991b1b"/>
                            <polygon points="0,0 240,0 240,160" fill="#7f1d1d"/>
                            <g transform="translate(132,58) rotate(-22)">
                                <path d="M-36,0 L24,-4 L36,0 L24,4 L-36,3 Z" fill="#ffffff"/>
                                <polygon points="-8,-3 -22,-20 5,-3" fill="#fecaca"/>
                                <polygon points="-8,3 -22,20 5,3" fill="#fca5a5"/>
                            </g>
                            <text x="18" y="134" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-weight="900" font-size="31" letter-spacing="0.8">SPRIBE</text>
                        </svg>
                    </button>

                    <!-- 8. MINES -->
                    <button type="button" data-crash-game="MINES" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="mnBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#0c4a6e"/>
                                    <stop offset="100%" stop-color="#082f49"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#mnBg)"/>
                            <text x="10" y="76" fill="#facc15" font-family="Arial Black, sans-serif" font-weight="900" font-size="29" stroke="#082f49" stroke-width="1">MINES</text>
                            <rect x="12" y="84" width="68" height="4" rx="2" fill="#38bdf8"/>
                            <rect x="118" y="22" width="32" height="32" rx="4" fill="#2563eb" stroke="#93c5fd" stroke-width="1.5"/>
                            <rect x="156" y="22" width="32" height="32" rx="4" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1.5"/>
                            <rect x="194" y="22" width="32" height="32" rx="4" fill="#2563eb" stroke="#93c5fd" stroke-width="1.5"/>
                            <rect x="118" y="60" width="32" height="32" rx="4" fill="#1e40af" stroke="#60a5fa" stroke-width="1.5"/>
                            <rect x="156" y="60" width="32" height="32" rx="4" fill="#3b82f6" stroke="#bfdbfe" stroke-width="1.5"/>
                            <rect x="194" y="60" width="32" height="32" rx="4" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1.5"/>
                            <rect x="118" y="98" width="32" height="32" rx="4" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1.5"/>
                            <rect x="156" y="98" width="32" height="32" rx="4" fill="#1e40af" stroke="#60a5fa" stroke-width="1.5"/>
                            <rect x="194" y="98" width="32" height="32" rx="4" fill="#2563eb" stroke="#93c5fd" stroke-width="1.5"/>
                        </svg>
                    </button>

                </div>

                <!-- NOTICE / TOAST AREA FOR NON-READY TILES -->
                <div id="crash-notice-box" class="hidden mt-3 bg-[#16202c] border border-amber-500/40 text-amber-200 px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
                    <span id="crash-notice-text"></span>
                    <a id="crash-notice-aviator-link" href="${aviatorHref}" class="ml-3 shrink-0 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase">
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
            const WALLET_API_BASE = (window.location.origin && window.location.origin.startsWith('http'))
                ? window.location.origin
                : 'https://soniexchange-1.onrender.com';

            const urlParams = new URLSearchParams(window.location.search);
            const activeUser = String(urlParams.get('user') || ${JSON.stringify(username)} || 'Client').trim() || 'Client';
            const defaultServerBal = ${JSON.stringify(initialBalance)};
            const defaultServerExp = ${JSON.stringify(initialExposure)};
            const userKeyLow = activeUser.toLowerCase();
            const balKey = 'soniexchange_bal_' + userKeyLow;
            const expKey = 'soniexchange_exp_' + userKeyLow;

            function formatNum(val) {
                const safe = Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : 0;
                return safe.toLocaleString(undefined, {
                    minimumFractionDigits: Number.isInteger(safe) ? 0 : 2,
                    maximumFractionDigits: 2
                });
            }

            function applyWalletToUI(bal, exp) {
                const safeBal = Number.isFinite(bal) && bal >= 0 ? Number(bal.toFixed(2)) : 0;
                const safeExp = Number.isFinite(exp) && exp >= 0 ? Number(exp.toFixed(2)) : 0;

                try {
                    localStorage.setItem('soni_active_user', activeUser);
                    localStorage.setItem(balKey, String(safeBal));
                    localStorage.setItem(expKey, String(safeExp));
                    localStorage.setItem('userPoints', String(safeBal));
                    localStorage.setItem('points', String(safeBal));
                } catch (_) {}

                const userEl = document.getElementById('dash-username-val');
                if (userEl) userEl.textContent = activeUser;

                const balEl = document.getElementById('dash-balance-val');
                if (balEl) balEl.textContent = formatNum(safeBal);

                const expEl = document.getElementById('dash-exposure-val');
                if (expEl) expEl.textContent = formatNum(safeExp);

                const querySuffix = '&balance=' + encodeURIComponent(safeBal) + '&points=' + encodeURIComponent(safeBal) + '&exposure=' + encodeURIComponent(safeExp);

                const dxBtn = document.getElementById('diamondx-play-btn');
                if (dxBtn) dxBtn.href = '/diamondx.html?user=' + encodeURIComponent(activeUser) + querySuffix;

                const avBtn = document.getElementById('aviator-play-btn');
                if (avBtn) avBtn.href = '/aviator.html?user=' + encodeURIComponent(activeUser) + querySuffix;

                const brBtn = document.getElementById('beach-roulette-play-btn');
                if (brBtn) brBtn.href = '/beach-roulette.html?user=' + encodeURIComponent(activeUser) + querySuffix;

                const crBtn = document.getElementById('coral-roulette-play-btn');
                if (crBtn) crBtn.href = '/coral-roulette?user=' + encodeURIComponent(activeUser) + querySuffix;

                const noticeAvLink = document.getElementById('crash-notice-aviator-link');
                if (noticeAvLink) noticeAvLink.href = '/aviator.html?user=' + encodeURIComponent(activeUser) + querySuffix;
            }

            async function syncWalletFromBackend() {
                try {
                    if (window.SoniWallet && typeof window.SoniWallet.refreshFromServer === 'function') {
                        const w = await window.SoniWallet.refreshFromServer(activeUser);
                        if (w && typeof w.balance === 'number') {
                            applyWalletToUI(Number(w.balance), Number(w.exposure || 0));
                            return;
                        }
                    }

                    const res = await fetch(WALLET_API_BASE + '/api/wallet/' + encodeURIComponent(activeUser) + '?t=' + Date.now(), {
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.success && data.wallet) {
                            const b = Number(data.wallet.balance || 0);
                            const e = Number(data.wallet.exposure || 0);
                            applyWalletToUI(b, e);
                            if (window.SoniWallet && typeof window.SoniWallet.setUserAndBalance === 'function') {
                                await window.SoniWallet.setUserAndBalance(activeUser, b, e, { syncServer: false });
                            }
                            return;
                        }
                    }
                } catch (_) {}

                const savedBal = Number(localStorage.getItem(balKey));
                const savedExp = Number(localStorage.getItem(expKey));
                const startBal = Number.isFinite(savedBal) && savedBal >= 0 ? savedBal : defaultServerBal;
                const startExp = Number.isFinite(savedExp) && savedExp >= 0 ? savedExp : defaultServerExp;
                applyWalletToUI(startBal, startExp);
                if (window.SoniWallet && typeof window.SoniWallet.setUserAndBalance === 'function') {
                    await window.SoniWallet.setUserAndBalance(activeUser, startBal, startExp, { syncServer: false });
                }
            }

            if (window.SoniWallet && typeof window.SoniWallet.subscribe === 'function') {
                window.SoniWallet.subscribe((st) => {
                    if (!st) return;
                    if (st.username && String(st.username).toLowerCase() !== userKeyLow) return;
                    applyWalletToUI(Number(st.balance || 0), Number(st.exposure || 0));
                });
            }

            applyWalletToUI(defaultServerBal, defaultServerExp);
            syncWalletFromBackend();
            setInterval(syncWalletFromBackend, 5000);

            window.addEventListener('pageshow', () => {
                syncWalletFromBackend();
            });

            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') {
                    syncWalletFromBackend();
                }
            });

            window.addEventListener('message', (event) => {
                const d = event.data;
                if (d && typeof d === 'object' && (d.type === 'EXCHANGE_USER' || 'balance' in d || 'exposure' in d)) {
                    const b = typeof d.balance === 'number' ? d.balance : Number(localStorage.getItem(balKey) || defaultServerBal);
                    const e = typeof d.exposure === 'number' ? d.exposure : Number(localStorage.getItem(expKey) || defaultServerExp);
                    applyWalletToUI(b, e);
                }
            });

            window.addEventListener('storage', (ev) => {
                if (ev.key === balKey || ev.key === expKey) {
                    const b = Number(localStorage.getItem(balKey));
                    const e = Number(localStorage.getItem(expKey));
                    applyWalletToUI(Number.isFinite(b) ? b : 0, Number.isFinite(e) ? e : 0);
                }
            });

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
            const navLiveCasinoTab = document.getElementById('nav-live-casino-tab');
            const sportsView = document.getElementById('sports-matches-view');
            const sportsSubNav = document.getElementById('sports-sub-nav');
            const crashBannerBox = document.getElementById('crash-banner-box');
            const liveCasinoLobbyBox = document.getElementById('live-casino-lobby-box');
            const crashNoticeBox = document.getElementById('crash-notice-box');
            const crashNoticeText = document.getElementById('crash-notice-text');

            function resetTopTabs() {
                navSportsTab.classList.remove('active-tab');
                navSportsTab.classList.add('text-gray-400');
                navCrashTab.classList.remove('crash-selected');
                if (navLiveCasinoTab) {
                    navLiveCasinoTab.classList.remove('active-tab');
                    navLiveCasinoTab.classList.add('text-gray-400');
                }
            }

            navCrashTab.addEventListener('click', (e) => {
                e.preventDefault();
                resetTopTabs();
                sportsView.classList.add('hidden');
                sportsSubNav.classList.add('hidden');
                liveCasinoLobbyBox.classList.add('hidden');
                crashBannerBox.classList.remove('hidden');
                navCrashTab.classList.add('crash-selected');
            });

            navSportsTab.addEventListener('click', (e) => {
                e.preventDefault();
                resetTopTabs();
                crashBannerBox.classList.add('hidden');
                liveCasinoLobbyBox.classList.add('hidden');
                sportsView.classList.remove('hidden');
                sportsSubNav.classList.remove('hidden');
                navSportsTab.classList.add('active-tab');
                navSportsTab.classList.remove('text-gray-400');
            });

            if (navLiveCasinoTab) {
                navLiveCasinoTab.addEventListener('click', (e) => {
                    e.preventDefault();
                    resetTopTabs();
                    sportsView.classList.add('hidden');
                    sportsSubNav.classList.add('hidden');
                    crashBannerBox.classList.add('hidden');
                    liveCasinoLobbyBox.classList.remove('hidden');
                    navLiveCasinoTab.classList.add('active-tab');
                    navLiveCasinoTab.classList.remove('text-gray-400');
                });
            }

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
