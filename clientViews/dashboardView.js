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
        <main class="flex-1 p-2 sm:p-4 max-w-7xl mx-auto w-full flex flex-col items-start justify-start">
            <div id="sports-matches-view" class="w-full">
                ${liveMatchesHTML}
                ${upcomingMatchesHTML}
            </div>

            <!-- CRASH LOBBY POSTER GRID (Opens when CRASH tab is clicked) -->
            <div id="crash-banner-box" class="hidden w-full">
                <div class="arcade-grid">

                    <!-- 1. DIAMONDX -->
                    <button type="button" data-crash-game="DIAMONDX" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="dmBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#051329"/>
                                    <stop offset="55%" stop-color="#0d3b75"/>
                                    <stop offset="100%" stop-color="#040b18"/>
                                </linearGradient>
                                <linearGradient id="dmGem" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#7dd3fc"/>
                                    <stop offset="50%" stop-color="#2563eb"/>
                                    <stop offset="100%" stop-color="#1e1b4b"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#dmBg)"/>
                            <polygon points="155,24 195,55 175,118 135,118 115,55" fill="url(#dmGem)" opacity="0.88"/>
                            <polygon points="155,24 155,118 115,55" fill="#bae6fd" opacity="0.35"/>
                            <path d="M24 128 L96 86 L132 96 L210 38" fill="none" stroke="#38bdf8" stroke-width="3"/>
                            <circle cx="210" cy="38" r="5" fill="#fff"/>
                            <text x="10" y="96" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-size="25" letter-spacing="0.5">DIAMONDX</text>
                            <text x="12" y="114" fill="#67e8f9" font-family="Arial, sans-serif" font-weight="bold" font-size="11" letter-spacing="1">PREMIUM CRASH</text>
                        </svg>
                    </button>

                    <!-- 2. VIMAN 2.03x -->
                    <button type="button" data-crash-game="VIMAN" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="vmBg" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stop-color="#180408"/>
                                    <stop offset="60%" stop-color="#5c0918"/>
                                    <stop offset="100%" stop-color="#991b1b"/>
                                </linearGradient>
                                <linearGradient id="vmCurve" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stop-color="#991b1b" stop-opacity="0.2"/>
                                    <stop offset="100%" stop-color="#ef4444" stop-opacity="0.85"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#vmBg)"/>
                            <path d="M0 160 Q 115 148 212 36 L212 160 Z" fill="url(#vmCurve)"/>
                            <path d="M8 152 Q 118 142 210 38" fill="none" stroke="#f87171" stroke-width="4"/>
                            <polygon points="205,33 220,30 214,45" fill="#fca5a5"/>
                            <text x="95" y="42" fill="#ffffff" font-family="Arial, sans-serif" font-style="italic" font-weight="bold" font-size="24">Viman</text>
                            <text x="108" y="62" fill="#fecaca" font-family="Arial, sans-serif" font-weight="bold" font-size="15">2.03x</text>
                        </svg>
                    </button>

                    <!-- 3. JETX -->
                    <button type="button" data-crash-game="JETX" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="jxBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#070d19"/>
                                    <stop offset="60%" stop-color="#132238"/>
                                    <stop offset="100%" stop-color="#060911"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#jxBg)"/>
                            <circle cx="48" cy="30" r="1.5" fill="#fff" opacity="0.7"/>
                            <circle cx="195" cy="24" r="2" fill="#7dd3fc" opacity="0.8"/>
                            <circle cx="176" cy="52" r="1.2" fill="#fff" opacity="0.6"/>
                            <polygon points="44,92 168,36 144,64 184,54 82,102 108,108 56,112" fill="#e2e8f0"/>
                            <polygon points="44,92 168,36 144,64" fill="#38bdf8" opacity="0.7"/>
                            <line x1="18" y1="114" x2="54" y2="96" stroke="#f97316" stroke-width="3"/>
                            <text x="102" y="136" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-size="31" stroke="#0f172a" stroke-width="1.2">JetX</text>
                        </svg>
                    </button>

                    <!-- 4. TRAINX -->
                    <button type="button" data-crash-game="TRAINX" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <linearGradient id="txBg" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#3b1808"/>
                                    <stop offset="55%" stop-color="#78350f"/>
                                    <stop offset="100%" stop-color="#271005"/>
                                </linearGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#txBg)"/>
                            <rect x="0" y="128" width="240" height="32" fill="#1c1917"/>
                            <line x1="0" y1="133" x2="240" y2="133" stroke="#d97706" stroke-width="2.5"/>
                            <rect x="52" y="74" width="136" height="52" rx="6" fill="#991b1b" stroke="#fbbf24" stroke-width="2"/>
                            <rect x="158" y="48" width="18" height="28" fill="#451a03"/>
                            <circle cx="167" cy="36" r="10" fill="#fde68a" opacity="0.35"/>
                            <circle cx="82" cy="126" r="11" fill="#111827" stroke="#f59e0b" stroke-width="2.5"/>
                            <circle cx="122" cy="126" r="11" fill="#111827" stroke="#f59e0b" stroke-width="2.5"/>
                            <circle cx="162" cy="126" r="11" fill="#111827" stroke="#f59e0b" stroke-width="2.5"/>
                            <text x="12" y="36" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="24">Train<tspan fill="#ef4444">X</tspan></text>
                        </svg>
                    </button>

                    <!-- 5. AVIATOR (OUR BUILT GAME -> /aviator.html) -->
                    <a href="${aviatorHref}" id="aviator-play-btn" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <radialGradient id="avGlow" cx="65%" cy="45%" r="65%">
                                    <stop offset="0%" stop-color="#dc2626"/>
                                    <stop offset="55%" stop-color="#5c0b14"/>
                                    <stop offset="100%" stop-color="#140306"/>
                                </radialGradient>
                            </defs>
                            <rect width="240" height="160" fill="url(#avGlow)"/>
                            <path d="M0 155 Q 110 135 205 32" fill="none" stroke="#fb7185" stroke-width="3" stroke-dasharray="5 4"/>
                            <path d="M58 76 L192 26 L152 62 L188 68 L92 92 L114 106 L74 104 Z" fill="#e11d48" stroke="#fecdd3" stroke-width="2"/>
                            <text x="14" y="138" fill="#f43f5e" font-family="Georgia, serif" font-style="italic" font-weight="bold" font-size="31">Aviator</text>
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
                            <ellipse cx="145" cy="78" rx="48" ry="18" transform="rotate(-28 145 78)" fill="none" stroke="#f472b6" stroke-width="3" opacity="0.75"/>
                            <polygon points="122,82 178,26 164,86 134,96" fill="#f8fafc" stroke="#c084fc" stroke-width="2"/>
                            <polygon points="122,82 108,108 134,96" fill="#fb7185"/>
                            <text x="12" y="128" fill="#e879f9" font-family="Arial Black, sans-serif" font-style="italic" font-size="28" stroke="#3b0764" stroke-width="1">CRASH</text>
                        </svg>
                    </button>

                    <!-- 7. SPRIBE STYLE -->
                    <button type="button" data-crash-game="SPRIBE" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <rect width="240" height="160" fill="#991b1b"/>
                            <polygon points="0,0 240,0 240,160" fill="#7f1d1d"/>
                            <path d="M46 78 L184 30 L146 66 L182 70 L88 94 Z" fill="#ffffff"/>
                            <text x="26" y="134" fill="#ffffff" font-family="Arial Black, sans-serif" font-style="italic" font-size="27" letter-spacing="1">SPRIBE</text>
                        </svg>
                    </button>

                    <!-- 8. MINES -->
                    <button type="button" data-crash-game="MINES" class="arcade-poster">
                        <svg class="poster-bg" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice">
                            <rect width="240" height="160" fill="#0f294a"/>
                            <rect x="116" y="24" width="32" height="32" rx="4" fill="#1d4ed8" stroke="#60a5fa"/>
                            <rect x="154" y="24" width="32" height="32" rx="4" fill="#1e3a8a" stroke="#60a5fa"/>
                            <rect x="192" y="24" width="32" height="32" rx="4" fill="#1d4ed8" stroke="#60a5fa"/>
                            <rect x="116" y="62" width="32" height="32" rx="4" fill="#1e3a8a" stroke="#60a5fa"/>
                            <rect x="154" y="62" width="32" height="32" rx="4" fill="#2563eb" stroke="#93c5fd"/>
                            <rect x="192" y="62" width="32" height="32" rx="4" fill="#1e3a8a" stroke="#60a5fa"/>
                            <text x="12" y="78" fill="#facc15" font-family="Arial Black, sans-serif" font-size="25">MINES</text>
                        </svg>
                    </button>

                </div>

                <!-- NOTICE / TOAST AREA FOR NON-READY TILES -->
                <div id="crash-notice-box" class="hidden mt-3 bg-[#16202c] border border-amber-500/40 text-amber-200 px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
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
