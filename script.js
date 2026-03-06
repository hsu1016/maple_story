// Game Constants & Configuration
const CONSTANTS = {
    MAX_TIME: 12 * 60, // 12:00 in minutes
    MIN_TIME: 0,       // 0:00 in minutes
    TICK_INTERVAL_SEC: 10,
    MOB_LIFESPAN_SEC: 40,
    TOTAL_WINDOW_SEC: 50,
    ORB_LIFESPAN_SEC: 10,
};

const HP_RANGES = [
    { label: "89% - 84%", penalty: 20 },
    { label: "84% - 69%", penalty: 30 },
    { label: "69% - 49%", penalty: 40 },
    { label: "49% - 19%", penalty: 50 },
    { label: "< 19%", penalty: 60 }
];

const ITEM_TYPES = [
    { id: "10m", name: "10分", value: 10, type: "add" },
    { id: "30m", name: "30分", value: 30, type: "add" },
    { id: "50m", name: "50分", value: 50, type: "add" },
    { id: "1h", name: "1小時", value: 60, type: "add" },
    { id: "2h", name: "2小時", value: 120, type: "add" },
    { id: "4h", name: "4小時", value: 240, type: "add" },
    { id: "9h", name: "9小時", value: 540, type: "add" },
    { id: "x2", name: "乘 2", value: 2, type: "multiply" }
];

const ORB_PENALTIES = {
    top: 60,    // 1 hour
    left: 120,  // 2 hours
    right: 120  // 2 hours
};

// Utilities
function formatTime(minutes) {
    if (minutes <= 0) return "00:00 (死亡)";
    if (minutes >= CONSTANTS.MAX_TIME) return "12:00 (爆鐘死亡)";

    const h = Math.floor(minutes / 60);
    const m = Math.floor(minutes % 60);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

// State
let currentScenario = null;
let playerSequence = [];

// ==========================================
// Scenario Generation
// ==========================================
function generateRandomScenario() {
    // 1. Initial Time (Random between 1:00 and 8:00, must be in multiples of 10 minutes)
    // 60 minutes = 1:00, 480 minutes = 8:00
    // (480 - 60) / 10 = 42 units of 10.
    const tensOfMinutes = Math.floor(Math.random() * 43); // 0 to 42
    const initialTimeMinutes = 60 + (tensOfMinutes * 10);

    // 2. HP Range
    const hpRange = HP_RANGES[Math.floor(Math.random() * HP_RANGES.length)];

    // 3. Mobs & Items
    const mobs = [];
    for (let i = 0; i < 4; i++) {
        // Higher chance for basic items, lower for x2
        let randomItem;
        const roll = Math.random();
        if (roll < 0.1) randomItem = ITEM_TYPES.find(i => i.id === 'x2');
        else if (roll < 0.15) randomItem = ITEM_TYPES.find(i => i.id === '9h');
        else if (roll < 0.25) randomItem = ITEM_TYPES.find(i => i.id === '4h');
        else if (roll < 0.4) randomItem = ITEM_TYPES.find(i => i.id === '2h');
        else if (roll < 0.6) randomItem = ITEM_TYPES.find(i => i.id === '1h');
        else randomItem = ITEM_TYPES[Math.floor(Math.random() * 3)]; // 10m, 30m, 50m

        mobs.push({
            id: `mob-${i + 1}`,
            name: `怪物 ${i + 1}`,
            item: randomItem
        });
    }

    // 4. Orbs (All or nothing)
    const hasOrbs = Math.random() > 0.4;
    const orbs = {
        top: hasOrbs,
        left: hasOrbs,
        right: hasOrbs
    };

    currentScenario = {
        time: initialTimeMinutes,
        hpRange: hpRange,
        mobs: mobs,
        orbs: hasOrbs ? orbs : { top: false, left: false, right: false }
    };

    renderDashboard();
    resetSequence();
}

// ==========================================
// UI Rendering
// ==========================================
function renderDashboard() {
    document.getElementById('current-time').innerText = formatTime(currentScenario.time);
    document.getElementById('boss-hp').innerText = `${currentScenario.hpRange.label} (-${currentScenario.hpRange.penalty}m/10s)`;
    document.getElementById('mob-type').innerText = ``; // Cleared out type

    // Render Mobs
    const mobList = document.getElementById('mob-list');
    mobList.innerHTML = '';
    currentScenario.mobs.forEach(mob => {
        const span = document.createElement('span');
        span.className = 'mob-badge';
        span.id = `mob-dash-${mob.id}`;
        span.innerHTML = `${mob.name} <strong>[${mob.item.name}]</strong>`;
        span.addEventListener('click', () => {
            if (!span.classList.contains('disabled')) {
                addActionToSequence('kill-mob', mob.id, `<i class="fa-solid fa-ghost"></i> 擊殺 ${mob.name} [${mob.item.name}]`);
            }
        });
        mobList.appendChild(span);
    });

    // Render Orbs
    document.getElementById('orb-top').classList.toggle('active', currentScenario.orbs.top);
    document.getElementById('orb-left').classList.toggle('active', currentScenario.orbs.left);
    document.getElementById('orb-right').classList.toggle('active', currentScenario.orbs.right);

    // Update wait button text
    const waitBtn = document.getElementById('wait-btn');
    if (waitBtn) {
        waitBtn.innerHTML = `<i class="fa-regular fa-hourglass-half"></i> 等待 1 次自然扣時 (-${currentScenario.hpRange.penalty}分)`;
    }

    document.getElementById('result-panel').classList.add('hidden');
}

// ==========================================
// Sequence Builder Logic
// ==========================================
function addActionToSequence(actionType, param, labelHtml) {
    // Check constraints before adding
    let currentTimeElapsed = calculateTimeElapsedInSequence();

    if (actionType === 'wait') {
        if (currentTimeElapsed >= CONSTANTS.TOTAL_WINDOW_SEC) {
            alert("已經達到 50 秒結算點，無法再等待！");
            return;
        }
    } else if (actionType === 'clear-orb') {
        if (currentTimeElapsed >= CONSTANTS.ORB_LIFESPAN_SEC) {
            alert("黑球只存在 10 秒！現在清已經太遲了 (黑球已爆炸)。");
            return;
        }
        // Check if already cleared
        if (playerSequence.some(a => a.type === 'clear-orb' && a.param === param)) return;
    } else if (actionType === 'kill-mob') {
        if (currentTimeElapsed >= CONSTANTS.MOB_LIFESPAN_SEC) {
            alert("40 秒已過，小怪已經消失了！");
            return;
        }
        // Check if already killed
        if (playerSequence.some(a => a.type === 'kill-mob' && a.param === param)) return;
    }

    const action = { type: actionType, param: param, label: labelHtml };
    playerSequence.push(action);
    renderSequence();
    updatePaletteButtonStates();
}

function calculateTimeElapsedInSequence(seq = playerSequence) {
    let elapsed = 0;
    seq.forEach(a => {
        if (a.type === 'wait') elapsed += CONSTANTS.TICK_INTERVAL_SEC;
    });
    return elapsed;
}

function removeActionFromSequence(index) {
    playerSequence.splice(index, 1);
    renderSequence();
    updatePaletteButtonStates();
}

function resetSequence() {
    playerSequence = [];
    renderSequence();
    updatePaletteButtonStates();
}

function renderSequence() {
    const container = document.getElementById('sequence-builder');
    if (playerSequence.length === 0) {
        container.innerHTML = '<div class="empty-state">點擊下方積木排入順序...</div>';
        return;
    }

    container.innerHTML = '';
    playerSequence.forEach((action, index) => {
        const div = document.createElement('div');
        div.className = `seq-block ${getStyleClassForAction(action.type)}`;
        div.innerHTML = action.label;
        div.title = "點擊移除";
        div.addEventListener('click', () => removeActionFromSequence(index));
        container.appendChild(div);
    });
}

function getStyleClassForAction(type) {
    if (type === 'wait') return 'timing-wait';
    if (type === 'clear-orb') return 'orb-clear';
    if (type === 'kill-mob') return 'mob-kill';
    return '';
}

function updatePaletteButtonStates() {
    const elapsed = calculateTimeElapsedInSequence();

    // Disable wait if 40s reached
    const waitBtn = document.getElementById('wait-btn');
    if (waitBtn) waitBtn.disabled = elapsed >= CONSTANTS.TOTAL_WINDOW_SEC;

    // Disable orb dashboard elements if past 10s, already in sequence, or doesn't exist
    const orbKeys = ['top', 'left', 'right'];
    orbKeys.forEach(pos => {
        const orbDash = document.getElementById(`orb-${pos}`);
        const isAlreadyIn = playerSequence.some(a => a.type === 'clear-orb' && a.param === pos);
        const shouldDisable = !currentScenario.orbs[pos] || elapsed >= CONSTANTS.ORB_LIFESPAN_SEC || isAlreadyIn;
        if (orbDash) orbDash.classList.toggle('disabled', shouldDisable);
    });

    // Disable mob dashboard elements if past 40s or already in sequence
    currentScenario.mobs.forEach(mob => {
        const mobDash = document.getElementById(`mob-dash-${mob.id}`);
        if (mobDash) {
            const isAlreadyIn = playerSequence.some(a => a.type === 'kill-mob' && a.param === mob.id);
            mobDash.classList.toggle('disabled', elapsed >= CONSTANTS.MOB_LIFESPAN_SEC || isAlreadyIn);
        }
    });
}

// ==========================================
// Simulation Engine & Solver
// ==========================================
function evaluateSequence(sequence, scenario, isPartial = false) {
    let time = scenario.time;
    let elapsed = 0;
    const log = [];
    let isDead = false;
    let usedResurrect = false;
    let accumulatedTime = 0;

    // Create tracking set
    const clearedOrbs = new Set();
    const killedMobs = new Set();

    // Process Actions
    for (const action of sequence) {
        if (action.type === 'resurrect') {
            usedResurrect = true;
            log.push({ text: `選擇使用復活術 (放棄當前時間)`, class: 'black-orb' });
            break;
        }

        if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) {
            isDead = true;
            break;
        }

        if (action.type === 'wait') {
            elapsed += CONSTANTS.TICK_INTERVAL_SEC;
            time -= scenario.hpRange.penalty;
            log.push({ text: `等待自然扣時 (-${scenario.hpRange.penalty}分) -> ` + formatTime(time), class: 'wait' });
            accumulatedTime += time;
            if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

            // Check if orbs exploded exactly at 10s mark
            if (elapsed === CONSTANTS.ORB_LIFESPAN_SEC) {
                if (scenario.orbs.top && !clearedOrbs.has('top')) {
                    time -= ORB_PENALTIES.top;
                    log.push({ text: `[爆炸] 漏掉上方黑球 (-60分) -> ` + formatTime(time), class: 'negative' });
                    accumulatedTime += time;
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

                if (scenario.orbs.left && !clearedOrbs.has('left')) {
                    time -= ORB_PENALTIES.left;
                    log.push({ text: `[爆炸] 漏掉左方黑球 (-120分) -> ` + formatTime(time), class: 'negative' });
                    accumulatedTime += time;
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

                if (scenario.orbs.right && !clearedOrbs.has('right')) {
                    time -= ORB_PENALTIES.right;
                    log.push({ text: `[爆炸] 漏掉右方黑球 (-120分) -> ` + formatTime(time), class: 'negative' });
                    accumulatedTime += time;
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }
            }

        } else if (action.type === 'clear-orb') {
            clearedOrbs.add(action.param);
            let direction = action.param === 'top' ? '上' : action.param === 'left' ? '左' : '右';
            log.push({ text: `清除${direction}方黑球 (避免扣分)`, class: 'black-orb' });
        } else if (action.type === 'kill-mob') {
            killedMobs.add(action.param);
            const mob = scenario.mobs.find(m => m.id === action.param);
            if (mob.item.type === 'add') {
                time += mob.item.value;
                log.push({ text: `吃道具 [${mob.item.name}] (+${mob.item.value}分) -> ` + formatTime(time), class: 'positive' });
                accumulatedTime += time;
            } else if (mob.item.type === 'multiply') {
                time *= mob.item.value;
                log.push({ text: `吃道具 [${mob.item.name}] (x${mob.item.value}) -> ` + formatTime(time), class: 'positive' });
                accumulatedTime += time;
            }
            if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }
        }
    }

    if (!isDead && !isPartial && !usedResurrect) {
        // Process End of Window (what happens to remaining things)
        while (elapsed < CONSTANTS.TOTAL_WINDOW_SEC) {
            elapsed += CONSTANTS.TICK_INTERVAL_SEC;
            time -= scenario.hpRange.penalty;
            log.push({ text: `[結算] 自然扣時 (-${scenario.hpRange.penalty}分) -> ` + formatTime(time), class: 'wait' });
            if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

            if (elapsed === CONSTANTS.ORB_LIFESPAN_SEC) {
                if (scenario.orbs.top && !clearedOrbs.has('top')) {
                    time -= ORB_PENALTIES.top;
                    log.push({ text: `[爆炸結算] 漏掉上方黑球 (-60分) -> ` + formatTime(time), class: 'negative' });
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

                if (scenario.orbs.left && !clearedOrbs.has('left')) {
                    time -= ORB_PENALTIES.left;
                    log.push({ text: `[爆炸結算] 漏掉左方黑球 (-120分) -> ` + formatTime(time), class: 'negative' });
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }

                if (scenario.orbs.right && !clearedOrbs.has('right')) {
                    time -= ORB_PENALTIES.right;
                    log.push({ text: `[爆炸結算] 漏掉右方黑球 (-120分) -> ` + formatTime(time), class: 'negative' });
                }
                if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) { isDead = true; break; }
            }
        }
    }

    if (time <= CONSTANTS.MIN_TIME || time >= CONSTANTS.MAX_TIME) {
        if (!usedResurrect) isDead = true;
    }

    // Score based on how close to 11:50 (710 mins) we are. Target is 710.
    let score = -999999;
    if (!isDead && !isPartial && !usedResurrect) {
        let dist = Math.abs(710 - time);
        score = 1000 - dist;
    } else if (usedResurrect) {
        score = 500; // Arbitrary mid-tier score so resurrect beats death
    }

    return {
        finalTime: time,
        isDead: isDead,
        log: log,
        score: score,
        sequence: [...sequence],
        elapsed: elapsed,
        usedResurrect: usedResurrect,
        accumulatedTime: accumulatedTime
    };
}

// DFS to find absolute optimal
function findOptimalSequence(scenario) {
    let bestResult = { score: -Infinity, finalTime: 0, log: [], isDead: true, sequence: [], usedResurrect: false, accumulatedTime: -Infinity };

    // Available actions generator for a given state
    function getAvailableActions(state) {
        const actions = [];
        // 1. Wait (if under 40s)
        if (state.elapsed < CONSTANTS.TOTAL_WINDOW_SEC) {
            actions.push({ type: 'wait', param: 1, label: '等待 1 次扣時' });
        }

        // 2. Clear Orbs (if under 10s and tracking says exists and not cleared)
        if (state.elapsed < CONSTANTS.ORB_LIFESPAN_SEC) {
            if (scenario.orbs.top && !state.clearedOrbs.has('top')) actions.push({ type: 'clear-orb', param: 'top', label: '清上黑球' });
            if (scenario.orbs.left && !state.clearedOrbs.has('left')) actions.push({ type: 'clear-orb', param: 'left', label: '清左黑球' });
            if (scenario.orbs.right && !state.clearedOrbs.has('right')) actions.push({ type: 'clear-orb', param: 'right', label: '清右黑球' });
        }

        // 3. Kill Mobs (if under 40s and not killed)
        if (state.elapsed < CONSTANTS.MOB_LIFESPAN_SEC) {
            scenario.mobs.forEach(mob => {
                if (!state.killedMobs.has(mob.id)) {
                    actions.push({ type: 'kill-mob', param: mob.id, label: `擊殺並吃 [${mob.item.name}]` });
                }
            });
        }
        return actions;
    }

    // Since action sequence can be of any length (up to all possible actions), 
    // we use a recursive DFS to try all permutations.
    function dfs(currentSeq) {
        // Evaluate current sequence
        const result = evaluateSequence(currentSeq, scenario);

        // We only care about states at the END of the 40s window, which evaluateSequence handles by padding waits.
        if (result.score > bestResult.score || (result.score === bestResult.score && result.accumulatedTime > bestResult.accumulatedTime)) {
            bestResult = result;
        }

        // Calculate current state from sequence to know what to try next
        let elapsed = 0;
        let cleared = new Set();
        let killed = new Set();
        let hasResurrect = false;
        currentSeq.forEach(a => {
            if (a.type === 'wait') elapsed += 10;
            if (a.type === 'clear-orb') cleared.add(a.param);
            if (a.type === 'kill-mob') killed.add(a.param);
            if (a.type === 'resurrect') hasResurrect = true;
        });

        // If resurrect was used, no further actions are possible in this branch
        if (hasResurrect) return;

        if (elapsed < CONSTANTS.TOTAL_WINDOW_SEC && currentSeq.length < 15) { // Depth limit
            const available = getAvailableActions({ elapsed: elapsed, clearedOrbs: cleared, killedMobs: killed });

            for (const action of available) {
                currentSeq.push(action);
                dfs(currentSeq);
                currentSeq.pop();
            }
        }
    }

    dfs([]); // Start with empty sequence

    // If all possible paths lead to death, consider resurrect
    if (bestResult.isDead) {
        const resurrectResult = evaluateSequence([{ type: 'resurrect', param: null, label: '宣告無解 (使用復活術)' }], scenario);
        if (resurrectResult.score > bestResult.score) {
            bestResult = resurrectResult;
        }
    }

    return bestResult;
}

// ==========================================
// Event Bindings
// ==========================================

const orbNames = { 'top': '上', 'left': '左', 'right': '右' };
['top', 'left', 'right'].forEach(pos => {
    const orbDash = document.getElementById(`orb-${pos}`);
    if (orbDash) {
        orbDash.addEventListener('click', () => {
            if (!orbDash.classList.contains('disabled')) {
                addActionToSequence('clear-orb', pos, `清${orbNames[pos]}黑球`);
            }
        });
    }
});

const waitBtn = document.getElementById('wait-btn');
if (waitBtn) {
    waitBtn.addEventListener('click', () => {
        if (!currentScenario) return;
        addActionToSequence('wait', 1, `<i class="fa-regular fa-hourglass-half"></i> 等待 1 次自然扣時 (-${currentScenario.hpRange.penalty}分)`);
    });
}

function updateRealtimePreview() {
    if (!currentScenario) return;

    document.getElementById('result-panel').classList.remove('hidden');

    // 1. Evaluate Player's current sequence (isPartial = true)
    const playerResult = evaluateSequence(playerSequence, currentScenario, true);

    document.getElementById('player-final-time').innerText = formatTime(playerResult.finalTime);
    const pBadge = document.getElementById('player-eval-badge');

    if (playerResult.usedResurrect) {
        pBadge.className = 'eval-badge warning';
        pBadge.innerText = '已宣告無解 (復活術)';
    } else if (playerResult.isDead) {
        pBadge.className = 'eval-badge death';
        pBadge.innerText = '滅團預警 (已死)';
    } else {
        const used = playerResult.elapsed / 10;
        if (used < 5) {
            pBadge.className = 'eval-badge warning';
            pBadge.innerText = `排定中 (已用 ${used}/5 次扣時)`;
        } else {
            pBadge.className = 'eval-badge warning';
            pBadge.innerText = `存活 (目前時間差: ${Math.abs(710 - playerResult.finalTime)}分)`;
        }
    }

    // Render Player's current log
    const logList = document.getElementById('optimal-log-list');
    logList.innerHTML = '';

    playerResult.log.forEach(entry => {
        const li = document.createElement('li');
        const color = entry.class === 'wait' ? '#ff9800' :
            entry.class === 'negative' ? '#f44336' :
                entry.class === 'positive' ? '#2196f3' :
                    entry.class === 'black-orb' ? '#e91e63' : '#fff';
        li.innerHTML = `<span style="color: ${color}">${entry.text}</span>`;
        logList.appendChild(li);
    });

    // Only run the optimal solver and full evaluation if they are done or dead
    if (playerResult.elapsed >= CONSTANTS.TOTAL_WINDOW_SEC || playerResult.isDead || playerResult.usedResurrect) {
        const optimalResult = findOptimalSequence(currentScenario);

        if (optimalResult.usedResurrect) {
            document.getElementById('optimal-final-time').innerText = '無解 (復活術)';
            document.getElementById('optimal-final-time').style.color = '#e91e63';
        } else {
            document.getElementById('optimal-final-time').innerText = formatTime(optimalResult.finalTime);
            document.getElementById('optimal-final-time').style.color = '#4caf50';
        }

        if (playerResult.usedResurrect) {
            if (optimalResult.usedResurrect) {
                pBadge.className = 'eval-badge optimal';
                pBadge.innerText = '判斷正確！(確實無解)';
            } else {
                pBadge.className = 'eval-badge death';
                pBadge.innerText = '錯誤！(其實有解)';
            }
        } else if (!playerResult.isDead && playerResult.elapsed >= CONSTANTS.TOTAL_WINDOW_SEC) {
            const fullEval = evaluateSequence(playerSequence, currentScenario, false);
            if (fullEval.score === optimalResult.score) {
                pBadge.className = 'eval-badge optimal';
                pBadge.innerText = '完美達標！';
            } else {
                pBadge.className = 'eval-badge warning';
                pBadge.innerText = `存活 (與最佳解差距: ${Math.abs(optimalResult.finalTime - fullEval.finalTime)}分)`;
            }
        }

        // Render Optimal Log
        const sysLogList = document.getElementById('system-optimal-log-list');
        sysLogList.innerHTML = '';

        const seqLabel = document.createElement('li');
        seqLabel.innerHTML = `<strong>最佳操作順序：</strong><br>` +
            (optimalResult.sequence.length > 0 ?
                optimalResult.sequence.map((s, i) => `${i + 1}. ${s.label}`).join("<br>") :
                "什麼都不做 (全部放生)");
        seqLabel.style.color = '#4caf50';
        seqLabel.style.marginBottom = '15px';
        sysLogList.appendChild(seqLabel);

        optimalResult.log.forEach(entry => {
            const li = document.createElement('li');
            const color = entry.class === 'wait' ? '#ff9800' :
                entry.class === 'negative' ? '#f44336' :
                    entry.class === 'positive' ? '#2196f3' :
                        entry.class === 'black-orb' ? '#e91e63' : '#fff';
            li.innerHTML = `<span style="color: ${color}">${entry.text}</span>`;
            sysLogList.appendChild(li);
        });

        document.getElementById('system-optimal-log-container').classList.remove('hidden');

    } else {
        document.getElementById('optimal-final-time').innerText = '需排定 50 秒...';
        document.getElementById('optimal-final-time').style.color = '#888';
        document.getElementById('system-optimal-log-container').classList.add('hidden');
    }
}

// Ensure resetting and adding triggers real-time updates
const originalAddActionToSequence = addActionToSequence;
addActionToSequence = function (type, param, label) {
    originalAddActionToSequence(type, param, label);
    updateRealtimePreview();
};

const originalRemoveActionFromSequence = removeActionFromSequence;
removeActionFromSequence = function (index) {
    originalRemoveActionFromSequence(index);
    updateRealtimePreview();
};

const originalResetSequence = resetSequence;
resetSequence = function () {
    originalResetSequence();
    updateRealtimePreview();
};

const resBtn = document.getElementById('resurrect-btn');
if (resBtn) {
    resBtn.addEventListener('click', () => {
        if (!currentScenario) return;
        playerSequence = [{ type: 'resurrect', param: null, label: `<i class="fa-solid fa-cross"></i> 宣告無解 (使用復活術)` }];
        renderSequence();
        updatePaletteButtonStates();
        updateRealtimePreview();
    });
}

const submitBtn = document.getElementById('submit-btn');
if (submitBtn) {
    submitBtn.addEventListener('click', () => {
        if (playerSequence.length === 0) {
            alert("請至少排入一個動作或是等待！");
            return;
        }

        const playerResultPartial = evaluateSequence(playerSequence, currentScenario, true);
        if (playerResultPartial.usedResurrect || playerResultPartial.isDead) {
            return; // No need to auto fill
        }

        const elapsed = calculateTimeElapsedInSequence(playerSequence); // Pass playerSequence
        if (elapsed < CONSTANTS.TOTAL_WINDOW_SEC) {
            const remainingTicks = (CONSTANTS.TOTAL_WINDOW_SEC - elapsed) / CONSTANTS.TICK_INTERVAL_SEC;
            for (let i = 0; i < remainingTicks; i++) {
                addActionToSequence('wait', 1, `<i class="fa-regular fa-hourglass-half"></i> 等待 1 次自然扣時 (-${currentScenario.hpRange.penalty}分)`);
            }
        }
    });
}

document.getElementById('reset-seq-btn').addEventListener('click', () => {
    resetSequence();
    document.getElementById('result-panel').classList.add('hidden');
    document.getElementById('system-optimal-log-container').classList.add('hidden');
});

document.getElementById('next-scenario-btn').addEventListener('click', () => {
    generateRandomScenario();
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

// Initialize on load
generateRandomScenario();