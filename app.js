(function () {
  'use strict';

  const {
    DIFFICULTIES,
    PUZZLES_BY_DIFFICULTY,
    evaluatePuzzle,
    formatOperationText
  } = window.MathsTrainerData;

  const STORAGE_BEST_PREFIX = 'mental-chain-best-v1:';
  const STORAGE_DIFF_KEY = 'mental-chain-difficulty-v1';
  const STORAGE_PUZZLE_PREFIX = 'mental-chain-last-puzzle-v1:';
  const TAP_DEBOUNCE_MS = 160;

  function loadDifficulty() {
    try {
      const saved = localStorage.getItem(STORAGE_DIFF_KEY);
      if (saved && PUZZLES_BY_DIFFICULTY[saved]) return saved;
    } catch (_err) {
      // ignore
    }
    return 'easy';
  }

  function saveDifficulty(diff) {
    try {
      localStorage.setItem(STORAGE_DIFF_KEY, diff);
    } catch (_err) {
      // ignore
    }
  }

  function loadPuzzleIndex(diff) {
    const list = PUZZLES_BY_DIFFICULTY[diff];
    try {
      const saved = Number(localStorage.getItem(STORAGE_PUZZLE_PREFIX + diff));
      if (Number.isInteger(saved) && saved >= 0 && saved < list.length) {
        return saved;
      }
    } catch (_err) {
      // ignore
    }
    return 0;
  }

  function savePuzzleIndex(diff, index) {
    try {
      localStorage.setItem(STORAGE_PUZZLE_PREFIX + diff, String(index));
    } catch (_err) {
      // ignore
    }
  }

  function getBestTime(puzzleId) {
    try {
      const raw = localStorage.getItem(STORAGE_BEST_PREFIX + puzzleId);
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? num : null;
    } catch (_err) {
      return null;
    }
  }

  function saveBestTime(puzzleId, ms) {
    try {
      localStorage.setItem(STORAGE_BEST_PREFIX + puzzleId, String(Math.round(ms)));
    } catch (_err) {
      // ignore
    }
  }

  function getDifficultyLabel(diffId) {
    const found = DIFFICULTIES.find(function (d) { return d.id === diffId; });
    return found ? found.label : diffId;
  }

  function countCompleted(diffId) {
    const list = PUZZLES_BY_DIFFICULTY[diffId] || [];
    let count = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (getBestTime(list[i].id) !== null) count += 1;
    }
    return count;
  }

  // App state
  const initialDiff = loadDifficulty();
  const initialIndex = loadPuzzleIndex(initialDiff);
  const initialPuzzle = PUZZLES_BY_DIFFICULTY[initialDiff][initialIndex];

  const state = {
    difficulty: initialDiff,
    puzzleIndex: initialIndex,
    puzzle: initialPuzzle,
    evaluation: evaluatePuzzle(initialPuzzle),
    view: 'intro', // 'intro' | 'step' | 'answer' | 'result'
    stepIndex: -1, // -1 = showing starting number, 0..n-1 = showing operation
    startedAt: 0,
    lastTapAt: 0,
    stepDurations: [], // ms spent on start number, then each operation
    attempts: 0,
    elapsedMs: 0,
    revealed: false
  };

  // DOM references
  const els = {
    puzzleTitleBadge: document.getElementById('puzzle-title-badge'),
    menuHeaderBtn: document.getElementById('menu-header-btn'),
    restartHeaderBtn: document.getElementById('restart-header-btn'),

    viewIntro: document.getElementById('view-intro'),
    diffBtns: Array.from(document.querySelectorAll('.diff-btn')),
    diffProgressEasy: document.getElementById('diff-progress-easy'),
    diffProgressMedium: document.getElementById('diff-progress-medium'),
    diffProgressHard: document.getElementById('diff-progress-hard'),
    prevPuzzleBtn: document.getElementById('prev-puzzle-btn'),
    nextPuzzleBtn: document.getElementById('next-puzzle-btn'),
    puzzleSelect: document.getElementById('puzzle-select'),
    randomPuzzleBtn: document.getElementById('random-puzzle-btn'),
    introStepCount: document.getElementById('intro-step-count'),
    introBestChip: document.getElementById('intro-best-chip'),
    introBestTime: document.getElementById('intro-best-time'),
    startBtn: document.getElementById('start-btn'),

    viewStep: document.getElementById('view-step'),
    stepCounter: document.getElementById('step-counter'),
    stepContent: document.getElementById('step-content'),
    progressDots: document.getElementById('progress-dots'),
    stepPrompt: document.getElementById('step-prompt'),

    viewAnswer: document.getElementById('view-answer'),
    answerForm: document.getElementById('answer-form'),
    answerInput: document.getElementById('answer-input'),
    answerFeedback: document.getElementById('answer-feedback'),
    retryRestartBtn: document.getElementById('retry-restart-btn'),
    revealBtn: document.getElementById('reveal-btn'),

    viewResult: document.getElementById('view-result'),
    resultBadge: document.getElementById('result-badge'),
    resultHeading: document.getElementById('result-heading'),
    resultFinalAnswer: document.getElementById('result-final-answer'),
    resultTime: document.getElementById('result-time'),
    resultAttempts: document.getElementById('result-attempts'),
    resultBest: document.getElementById('result-best'),
    resultRecordNote: document.getElementById('result-record-note'),
    toggleBreakdownBtn: document.getElementById('toggle-breakdown-btn'),
    breakdownPanel: document.getElementById('breakdown-panel'),
    breakdownList: document.getElementById('breakdown-list'),
    nextAfterResultBtn: document.getElementById('next-after-result-btn'),
    playAgainBtn: document.getElementById('play-again-btn'),
    choosePuzzleBtn: document.getElementById('choose-puzzle-btn')
  };

  function formatDuration(ms) {
    const totalSeconds = Math.max(0, ms / 1000);
    if (totalSeconds < 60) {
      return totalSeconds.toFixed(1) + 's';
    }
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds - mins * 60;
    const secsStr = secs < 10 ? '0' + secs.toFixed(1) : secs.toFixed(1);
    return mins + ':' + secsStr;
  }

  function selectPuzzle(diff, index) {
    const list = PUZZLES_BY_DIFFICULTY[diff];
    const safeIndex = ((index % list.length) + list.length) % list.length;

    state.difficulty = diff;
    state.puzzleIndex = safeIndex;
    state.puzzle = list[safeIndex];
    state.evaluation = evaluatePuzzle(state.puzzle);

    saveDifficulty(diff);
    savePuzzleIndex(diff, safeIndex);
    updateBadge();
  }

  function updateBadge() {
    els.puzzleTitleBadge.textContent =
      getDifficultyLabel(state.difficulty) + ' \u00b7 ' + state.puzzle.title;
  }

  function setView(viewName) {
    state.view = viewName;
    els.viewIntro.classList.toggle('hidden', viewName !== 'intro');
    els.viewStep.classList.toggle('hidden', viewName !== 'step');
    els.viewAnswer.classList.toggle('hidden', viewName !== 'answer');
    els.viewResult.classList.toggle('hidden', viewName !== 'result');

    const inActivePuzzle = viewName === 'step' || viewName === 'answer';
    els.restartHeaderBtn.classList.toggle('hidden', !inActivePuzzle);
    els.menuHeaderBtn.classList.toggle('hidden', viewName === 'intro');
  }

  function renderDifficultyProgress() {
    els.diffProgressEasy.textContent =
      countCompleted('easy') + ' / ' + PUZZLES_BY_DIFFICULTY.easy.length;
    els.diffProgressMedium.textContent =
      countCompleted('medium') + ' / ' + PUZZLES_BY_DIFFICULTY.medium.length;
    els.diffProgressHard.textContent =
      countCompleted('hard') + ' / ' + PUZZLES_BY_DIFFICULTY.hard.length;

    els.diffBtns.forEach(function (btn) {
      const isActive = btn.dataset.difficulty === state.difficulty;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    });
  }

  function renderPuzzleDropdown() {
    const list = PUZZLES_BY_DIFFICULTY[state.difficulty];
    els.puzzleSelect.innerHTML = '';

    list.forEach(function (p, idx) {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const done = getBestTime(p.id) !== null;
      opt.textContent = p.title + (done ? ' \u2713' : '');
      if (idx === state.puzzleIndex) opt.selected = true;
      els.puzzleSelect.appendChild(opt);
    });
  }

  function renderIntro() {
    updateBadge();
    renderDifficultyProgress();
    renderPuzzleDropdown();

    els.introStepCount.textContent = String(state.puzzle.steps.length);
    const best = getBestTime(state.puzzle.id);
    if (best !== null) {
      els.introBestChip.classList.remove('hidden');
      els.introBestTime.textContent = formatDuration(best);
    } else {
      els.introBestChip.classList.add('hidden');
    }
    setView('intro');
  }

  function renderProgressDots() {
    const totalSteps = state.puzzle.steps.length;
    els.progressDots.innerHTML = '';

    for (let i = 0; i < totalSteps; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      if (state.stepIndex >= 0) {
        if (i < state.stepIndex) {
          dot.classList.add('is-done');
        } else if (i === state.stepIndex) {
          dot.classList.add('is-current');
        }
      }
      els.progressDots.appendChild(dot);
    }
  }

  function buildFractionNode(numerator, denominator) {
    const frac = document.createElement('span');
    frac.className = 'fraction';
    frac.setAttribute('aria-label', numerator + ' over ' + denominator);

    const num = document.createElement('span');
    num.className = 'fraction-num';
    num.textContent = String(numerator);

    const bar = document.createElement('span');
    bar.className = 'fraction-bar';
    bar.setAttribute('aria-hidden', 'true');

    const den = document.createElement('span');
    den.className = 'fraction-den';
    den.textContent = String(denominator);

    frac.appendChild(num);
    frac.appendChild(bar);
    frac.appendChild(den);
    return frac;
  }

  function createOperationNode(op) {
    const wrap = document.createElement('div');
    wrap.className = 'op-display step-enter';

    if (op.type === 'add' || op.type === 'sub' || op.type === 'mul' || op.type === 'div') {
      const symbolMap = {
        add: '+',
        sub: '\u2212',
        mul: '\u00d7',
        div: '\u00f7'
      };
      const sym = document.createElement('span');
      sym.className = 'op-symbol';
      sym.textContent = symbolMap[op.type];

      const val = document.createElement('span');
      val.textContent = String(op.value);

      wrap.appendChild(sym);
      wrap.appendChild(val);
      return wrap;
    }

    if (op.type === 'square') {
      wrap.classList.add('is-word');
      wrap.textContent = 'square it';
      return wrap;
    }

    wrap.classList.add('is-phrase');

    if (op.type === 'percent') {
      const val = document.createElement('span');
      val.textContent = op.value + '%';
      const suffix = document.createElement('span');
      suffix.className = 'op-phrase-suffix';
      suffix.textContent = 'of it';
      wrap.appendChild(val);
      wrap.appendChild(suffix);
      return wrap;
    }

    if (op.type === 'fraction') {
      const suffix = document.createElement('span');
      suffix.className = 'op-phrase-suffix';
      suffix.textContent = 'of it';
      wrap.appendChild(buildFractionNode(op.numerator, op.denominator));
      wrap.appendChild(suffix);
      return wrap;
    }

    if (op.type === 'add_fraction') {
      const sym = document.createElement('span');
      sym.className = 'op-symbol';
      sym.textContent = '+';
      const suffix = document.createElement('span');
      suffix.className = 'op-phrase-suffix';
      suffix.textContent = 'of it';
      wrap.appendChild(sym);
      wrap.appendChild(buildFractionNode(op.numerator, op.denominator));
      wrap.appendChild(suffix);
      return wrap;
    }

    wrap.textContent = formatOperationText(op);
    return wrap;
  }

  function renderCurrentStep() {
    const total = state.puzzle.steps.length;
    els.stepContent.innerHTML = '';

    if (state.stepIndex === -1) {
      els.stepCounter.textContent = 'Start';
      const kicker = document.createElement('div');
      kicker.className = 'step-kicker step-enter';
      kicker.textContent = 'Start with';

      const num = document.createElement('div');
      num.className = 'op-display is-start step-enter';
      num.textContent = String(state.puzzle.start);

      els.stepContent.appendChild(kicker);
      els.stepContent.appendChild(num);
      els.stepPrompt.textContent = 'Tap anywhere when ready';
    } else {
      const op = state.puzzle.steps[state.stepIndex];
      els.stepCounter.textContent = 'Step ' + (state.stepIndex + 1) + ' of ' + total;
      els.stepContent.appendChild(createOperationNode(op));
      els.stepPrompt.textContent =
        state.stepIndex === total - 1
          ? 'Tap to enter your answer'
          : 'Tap when you have the total';
    }

    renderProgressDots();
  }

  function startPuzzle() {
    state.stepIndex = -1;
    state.stepDurations = [];
    state.attempts = 0;
    state.elapsedMs = 0;
    state.revealed = false;
    state.startedAt = performance.now();
    state.lastTapAt = state.startedAt;

    updateBadge();
    resetAnswerUI();
    renderCurrentStep();
    setView('step');
    els.viewStep.focus({ preventScroll: true });
  }

  function startNextPuzzle() {
    selectPuzzle(state.difficulty, state.puzzleIndex + 1);
    startPuzzle();
  }

  function advanceStep() {
    if (state.view !== 'step') return;

    const now = performance.now();
    if (now - state.lastTapAt < TAP_DEBOUNCE_MS) return;

    state.stepDurations.push(now - state.lastTapAt);
    state.lastTapAt = now;

    els.viewStep.classList.add('is-tapped');
    setTimeout(function () {
      els.viewStep.classList.remove('is-tapped');
    }, 90);

    if (state.stepIndex < state.puzzle.steps.length - 1) {
      state.stepIndex += 1;
      renderCurrentStep();
    } else {
      setView('answer');
      requestAnimationFrame(function () {
        els.answerInput.focus();
      });
    }
  }

  function resetAnswerUI() {
    els.answerInput.value = '';
    els.answerInput.classList.remove('is-error');
    els.answerFeedback.textContent = '';
    els.answerFeedback.classList.add('hidden');
    els.revealBtn.classList.add('hidden');
  }

  function showAnswerError(message) {
    els.answerFeedback.textContent = message;
    els.answerFeedback.classList.remove('hidden');

    els.answerInput.classList.remove('is-error');
    void els.answerInput.offsetWidth;
    els.answerInput.classList.add('is-error');

    els.answerInput.select();
    els.answerInput.focus();
  }

  function handleAnswerSubmit(event) {
    event.preventDefault();
    if (state.view !== 'answer') return;

    const raw = els.answerInput.value.trim().replace(/,/g, '');
    if (raw === '') {
      showAnswerError('Enter a number first.');
      return;
    }

    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) {
      showAnswerError('Please enter a valid number.');
      return;
    }

    state.attempts += 1;
    const expected = state.evaluation.answer;

    if (Math.abs(numeric - expected) < 1e-9) {
      state.elapsedMs = performance.now() - state.startedAt;
      state.revealed = false;
      renderResult();
    } else {
      const attemptLabel = state.attempts === 1 ? 'Not quite' : 'Still not quite';
      showAnswerError(attemptLabel + ' \u2014 ' + raw + ' isn\u2019t right. Try again!');
      els.revealBtn.classList.remove('hidden');
    }
  }

  function handleRevealSolution() {
    if (state.view !== 'answer') return;
    state.elapsedMs = performance.now() - state.startedAt;
    state.revealed = true;
    renderResult();
  }

  function renderBreakdown() {
    els.breakdownList.innerHTML = '';

    const startRow = document.createElement('li');
    startRow.className = 'breakdown-row';
    const startExpr = document.createElement('span');
    startExpr.className = 'breakdown-expr';
    startExpr.textContent = 'Start';
    const startTotal = document.createElement('span');
    startTotal.className = 'breakdown-total';
    startTotal.textContent = String(state.evaluation.start);
    const startSplit = document.createElement('span');
    startSplit.className = 'breakdown-split';
    startSplit.textContent =
      state.stepDurations[0] !== undefined ? formatDuration(state.stepDurations[0]) : '';
    startRow.appendChild(startExpr);
    startRow.appendChild(startTotal);
    startRow.appendChild(startSplit);
    els.breakdownList.appendChild(startRow);

    state.evaluation.steps.forEach(function (item, idx) {
      const row = document.createElement('li');
      row.className = 'breakdown-row';

      const expr = document.createElement('span');
      expr.className = 'breakdown-expr';
      expr.textContent = item.before + '  \u2192  ';
      const opStrong = document.createElement('strong');
      opStrong.textContent = item.label;
      expr.appendChild(opStrong);

      const total = document.createElement('span');
      total.className = 'breakdown-total';
      total.textContent = '= ' + item.after;

      const split = document.createElement('span');
      split.className = 'breakdown-split';
      const duration = state.stepDurations[idx + 1];
      split.textContent = duration !== undefined ? formatDuration(duration) : '';

      row.appendChild(expr);
      row.appendChild(total);
      row.appendChild(split);
      els.breakdownList.appendChild(row);
    });
  }

  function renderResult() {
    const previousBest = getBestTime(state.puzzle.id);
    let isNewBest = false;

    if (!state.revealed) {
      if (previousBest === null || state.elapsedMs < previousBest) {
        saveBestTime(state.puzzle.id, state.elapsedMs);
        isNewBest = true;
      }
    }

    const displayBest = getBestTime(state.puzzle.id);
    const list = PUZZLES_BY_DIFFICULTY[state.difficulty];
    const isLast = state.puzzleIndex === list.length - 1;

    els.resultFinalAnswer.textContent = String(state.evaluation.answer);
    els.resultTime.textContent = formatDuration(state.elapsedMs);
    els.resultAttempts.textContent = String(state.attempts);
    els.resultBest.textContent = displayBest !== null ? formatDuration(displayBest) : '\u2014';
    els.nextAfterResultBtn.textContent = isLast ? 'Back to Puzzle 1' : 'Next Puzzle';

    if (state.revealed) {
      els.resultBadge.className = 'result-badge is-revealed';
      els.resultBadge.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
      els.resultHeading.textContent = 'Here\u2019s the solution';
      els.resultRecordNote.classList.add('hidden');
    } else {
      els.resultBadge.className = 'result-badge is-correct';
      els.resultBadge.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
      els.resultHeading.textContent = state.attempts === 1 ? 'Spot on!' : 'You got it!';
      els.resultRecordNote.classList.toggle('hidden', !isNewBest);
    }

    els.toggleBreakdownBtn.setAttribute('aria-expanded', 'true');
    els.breakdownPanel.classList.remove('hidden');
    renderBreakdown();

    setView('result');
    els.nextAfterResultBtn.focus({ preventScroll: true });
  }

  function toggleBreakdown() {
    const expanded = els.toggleBreakdownBtn.getAttribute('aria-expanded') === 'true';
    els.toggleBreakdownBtn.setAttribute('aria-expanded', String(!expanded));
    els.breakdownPanel.classList.toggle('hidden', expanded);
  }

  // Event wiring
  els.diffBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const diff = btn.dataset.difficulty;
      if (!diff || diff === state.difficulty) return;
      selectPuzzle(diff, loadPuzzleIndex(diff));
      renderIntro();
    });
  });

  els.prevPuzzleBtn.addEventListener('click', function () {
    selectPuzzle(state.difficulty, state.puzzleIndex - 1);
    renderIntro();
  });

  els.nextPuzzleBtn.addEventListener('click', function () {
    selectPuzzle(state.difficulty, state.puzzleIndex + 1);
    renderIntro();
  });

  els.puzzleSelect.addEventListener('change', function () {
    selectPuzzle(state.difficulty, Number(els.puzzleSelect.value));
    renderIntro();
  });

  els.randomPuzzleBtn.addEventListener('click', function () {
    const list = PUZZLES_BY_DIFFICULTY[state.difficulty];
    let next = Math.floor(Math.random() * list.length);
    if (list.length > 1 && next === state.puzzleIndex) {
      next = (next + 1) % list.length;
    }
    selectPuzzle(state.difficulty, next);
    renderIntro();
  });

  els.startBtn.addEventListener('click', startPuzzle);
  els.playAgainBtn.addEventListener('click', startPuzzle);
  els.nextAfterResultBtn.addEventListener('click', startNextPuzzle);
  els.restartHeaderBtn.addEventListener('click', startPuzzle);
  els.retryRestartBtn.addEventListener('click', startPuzzle);
  els.menuHeaderBtn.addEventListener('click', renderIntro);
  els.choosePuzzleBtn.addEventListener('click', renderIntro);
  els.revealBtn.addEventListener('click', handleRevealSolution);
  els.toggleBreakdownBtn.addEventListener('click', toggleBreakdown);

  els.viewStep.addEventListener('click', advanceStep);
  els.answerForm.addEventListener('submit', handleAnswerSubmit);

  els.answerInput.addEventListener('input', function () {
    els.answerInput.classList.remove('is-error');
  });

  document.addEventListener('keydown', function (event) {
    const key = event.key;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    const isInteractive = tag === 'BUTTON' || tag === 'SELECT' || tag === 'INPUT';

    if (state.view === 'intro' && !isInteractive && (key === ' ' || key === 'Enter')) {
      event.preventDefault();
      startPuzzle();
      return;
    }

    if (state.view === 'step' && !isInteractive && (key === ' ' || key === 'Enter' || key === 'ArrowRight')) {
      event.preventDefault();
      advanceStep();
      return;
    }

    if (state.view === 'result' && !isInteractive && (key === ' ' || key === 'Enter')) {
      event.preventDefault();
      startNextPuzzle();
    }
  });

  // Boot
  renderIntro();
})();
