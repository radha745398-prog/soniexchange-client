// games/coralRoulette.js
const express = require('express');
const path = require('path');

const CORAL_OPEN_BET_MS = 19 * 1000;
const CORAL_SPIN_MS = 20 * 1000;
const CORAL_CYCLE_MS = CORAL_OPEN_BET_MS + CORAL_SPIN_MS;
const CORAL_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0, 0);
const MAX_CATCHUP_CYCLES = 2200;

const CORAL_CLIP_WINNERS = [
    16, 3, 31, 17, 2, 27, 20, 31, 28, 17, 3, 0,
    18, 25, 13, 10, 17, 2, 12, 15, 1, 23, 25
];

function pickLeastExposedNumber(betsByNumber = {}, roundIdx = 0) {
    let minExp = Infinity;
    let candidates = [];

    for (let n = 0; n <= 36; n++) {
        const exp = Number(betsByNumber[String(n)] ?? betsByNumber[n] ?? 0) || 0;
        if (exp < minExp) {
            minExp = exp;
            candidates = [n];
        } else if (exp === minExp) {
            candidates.push(n);
        }
    }

    const idx = Math.abs(Number(roundIdx) || 0) % candidates.length;
    return candidates[idx];
}

function createCoralRouletteModule({
    rootDir,
    loadLocalResults,
    saveLocalResult,
    getTodayDateStr,
    sendGameHtmlWithWallet,
    getExposureForRound
}) {
    const router = express.Router();
    const coralDir = path.join(rootDir, 'coral-roulette');

    router.use('/coral-roulette', express.static(coralDir));
    router.use('/coral-clip', express.static(path.join(coralDir, 'coral-clip')));
    router.use('/bottom-clip', express.static(path.join(coralDir, 'bottom-clip')));

    router.get('/coral-roulette', (req, res) => {
        sendGameHtmlWithWallet(res, path.join(coralDir, 'coral.html'));
    });

    router.get('/coral-roulette/state', (req, res) => {
        const now = Date.now();
        const elapsed = Math.max(0, now - CORAL_EPOCH_MS);
        const roundIdx = Math.floor(elapsed / CORAL_CYCLE_MS);
        const intoCycle = elapsed % CORAL_CYCLE_MS;
        const phase = intoCycle < CORAL_OPEN_BET_MS ? 'BETTING' : 'SPINNING';
        const timeLeftSec = Math.ceil(
            (phase === 'BETTING' ? CORAL_OPEN_BET_MS - intoCycle : CORAL_CYCLE_MS - intoCycle) / 1000
        );

        res.setHeader('Cache-Control', 'no-store');
        res.json({
            success: true,
            game: 'Coral Roulette',
            roundId: String(roundIdx),
            phase,
            timeLeftSec,
            serverNow: now
        });
    });

    const settledIds = new Set();
    let lastObservedCycle = null;
    let seeded = false;
    let running = false;

    function seedIds() {
        if (seeded) return;
        seeded = true;
        try {
            const rows = loadLocalResults();
            rows.forEach((item) => {
                const g = String(item?.game || '').toLowerCase();
                if (g === 'coral roulette' && item?.roundId !== undefined) {
                    settledIds.add(String(item.roundId).trim());
                }
            });
        } catch (_) {}
    }

    async function persistCycle(cycleIdx) {
        const clean = Math.max(0, Math.trunc(Number(cycleIdx) || 0));
        const roundId = String(clean);
        if (settledIds.has(roundId)) return;
        settledIds.add(roundId);

        const betsMap = typeof getExposureForRound === 'function'
            ? (await getExposureForRound(roundId)) || {}
            : {};

        const hasBets = Object.values(betsMap).some((v) => (Number(v) || 0) > 0);
        const winnerNum = hasBets
            ? pickLeastExposedNumber(betsMap, clean)
            : CORAL_CLIP_WINNERS[Math.abs(clean) % CORAL_CLIP_WINNERS.length];

        const settledMs = CORAL_EPOCH_MS + (clean + 1) * CORAL_CYCLE_MS;
        const dateStr = getTodayDateStr(settledMs);

        await saveLocalResult({
            id: `Coral Roulette_${dateStr}_${roundId}`,
            roundId,
            winner: String(winnerNum).padStart(2, '0'),
            winnerNumber: winnerNum,
            game: 'Coral Roulette',
            date: dateStr,
            source: hasBets ? 'coral-least-exposure' : 'coral-24x7-worker',
            createdAt: new Date(settledMs).toISOString(),
            timestamp: settledMs
        });
    }

    function startSettler() {
        const tick = async () => {
            if (running) return;
            running = true;
            try {
                seedIds();
                const now = Date.now();
                const activeCycle = Math.floor(Math.max(0, now - CORAL_EPOCH_MS) / CORAL_CYCLE_MS);

                if (lastObservedCycle === null) {
                    const start = Math.max(0, activeCycle - MAX_CATCHUP_CYCLES);
                    for (let c = start; c < activeCycle; c++) await persistCycle(c);
                    lastObservedCycle = activeCycle;
                    return;
                }

                if (activeCycle > lastObservedCycle) {
                    const start = Math.max(0, Math.max(lastObservedCycle, activeCycle - MAX_CATCHUP_CYCLES));
                    for (let c = start; c < activeCycle; c++) await persistCycle(c);
                    lastObservedCycle = activeCycle;
                }
            } catch (err) {
                console.error('[CORAL_24X7] Loop error:', err.message);
            } finally {
                running = false;
            }
        };

        tick();
        setInterval(tick, 1000);
    }

    return { router, startSettler, pickLeastExposedNumber };
}

module.exports = { createCoralRouletteModule, pickLeastExposedNumber };
