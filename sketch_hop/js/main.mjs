import { loadManifest } from './manifest.mjs';
import { createSimulation, VIRTUAL_HEIGHT } from './simulation.mjs';
import { createRenderer } from './renderer.mjs';
import { createAudio } from './audio.mjs';
import { loadPrefs, savePrefs, loadOverallBest, recordScore } from './storage.mjs';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

async function init() {
  const manifest = await loadManifest('sketch_hop/manifest.json');
  const prefs = loadPrefs();
  const audio = createAudio(prefs.muted);

  const canvas = document.getElementById('game-canvas');
  const stageEl = document.getElementById('stage');
  const startOverlay = document.getElementById('start-overlay');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const pickerGrid = document.getElementById('character-picker');
  const startBtn = document.getElementById('start-btn');
  const replayBtn = document.getElementById('replay-btn');
  const switchCharBtn = document.getElementById('switch-char-btn');
  const selectedTraitLine = document.getElementById('selected-trait-line');
  const controlHint = document.getElementById('control-hint');
  const scoreEl = document.getElementById('score-display');
  const bestEl = document.getElementById('best-display');
  const boostEl = document.getElementById('boost-display');
  const activeAvatar = document.getElementById('active-avatar');
  const activeName = document.getElementById('active-name');
  const muteBtn = document.getElementById('mute-btn');
  const muteIcon = document.getElementById('mute-icon');
  const homeBtn = document.getElementById('home-btn');
  const goScore = document.getElementById('go-score');
  const goBest = document.getElementById('go-best');
  const goCharBest = document.getElementById('go-char-best');
  const goReason = document.getElementById('go-reason');
  const goBadge = document.getElementById('go-new-best');

  const renderer = createRenderer(canvas, { manifest });

  let selectedId = manifest.characters.some((c) => c.id === prefs.selectedCharacterId)
    ? prefs.selectedCharacterId
    : manifest.characters[0].id;
  let overallBest = loadOverallBest();
  let mode = 'picker'; // 'picker' | 'playing' | 'gameover'
  let sim = null;
  let rafId = null;
  let lastFrame = 0;

  function computeViewport() {
    const rect = stageEl.getBoundingClientRect();
    const aspect = rect.height > 0 ? rect.width / rect.height : 1.1;
    const width = clamp(Math.round(VIRTUAL_HEIGHT * aspect), 420, 1000);
    return { width, height: VIRTUAL_HEIGHT };
  }

  function currentCharacter() {
    return (
      manifest.characters.find((c) => c.id === selectedId) || manifest.characters[0]
    );
  }

  function updateMuteUI() {
    const muted = audio.isMuted();
    muteIcon.className = muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sounds' : 'Mute sounds');
    muteBtn.title = muted ? 'Unmute sounds' : 'Mute sounds';
  }

  function updateBoostUI(boostRing, maxSegs, dashTimer) {
    if (!boostEl) return;
    const ch = currentCharacter();
    const hex = ch.accentColor || '#0ea5e9';
    const max = maxSegs || ch.trait.boostSegments || 8;
    if (dashTimer > 0) {
      boostEl.textContent = '\u26A1 DASH!';
      boostEl.style.backgroundColor = hex;
      boostEl.style.color = '#ffffff';
      boostEl.style.borderColor = '#3a2218';
    } else {
      boostEl.textContent = `\u26A1 ${boostRing}/${max}`;
      boostEl.style.backgroundColor = boostRing > 0 ? `${hex}22` : '#ffffff';
      boostEl.style.color = boostRing > 0 ? hex : '#3a2218';
      boostEl.style.borderColor = boostRing > 0 ? hex : 'rgba(58, 34, 24, 0.2)';
    }
  }

  function updateHudHeader() {
    const ch = currentCharacter();
    activeAvatar.src = ch.sprite;
    activeAvatar.alt = ch.name;
    activeName.textContent = ch.name;
    bestEl.textContent = String(overallBest);
    const st = sim ? sim.getState() : null;
    updateBoostUI(st ? st.boostRing : 0, st ? st.maxBoostSegments : ch.trait.boostSegments || 8, st ? st.dashTimer : 0);
  }

  function renderCharacterPicker() {
    const latestPrefs = loadPrefs();
    pickerGrid.innerHTML = '';
    const tilts = ['-rotate-1', 'rotate-0', 'rotate-1', '-rotate-1', 'rotate-1'];

    manifest.characters.forEach((ch, idx) => {
      const hex = ch.accentColor;
      const isSelected = ch.id === selectedId;
      const charBest = latestPrefs.perCharacterBest[ch.id] || 0;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = [
        'picker-card text-left rounded-2xl p-2 sm:p-2.5 border-2 transition-all flex flex-col items-center gap-1 bg-[#fffdf7] shadow-sm',
        tilts[idx % tilts.length],
        isSelected
          ? 'border-[#3a2218] ring-4 scale-[1.03] shadow-md'
          : 'border-amber-900/15 hover:border-amber-900/40',
      ].join(' ');
      if (isSelected) {
        card.style.setProperty('--tw-ring-color', `${hex}55`);
      }

      card.innerHTML = `
        <div class="w-12 h-14 sm:w-14 sm:h-16 flex items-center justify-center">
          <img src="${ch.sprite}" alt="${ch.name}" class="max-w-full max-h-full object-contain drop-shadow-sm select-none pointer-events-none" />
        </div>
        <div class="text-center w-full">
          <div class="font-black text-[#3a2218] text-[11px] sm:text-xs leading-tight truncate">${ch.name}</div>
          <div class="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold border border-black/10 max-w-full truncate" style="background:${hex}20; color:${hex}">
            <span class="w-1.5 h-1.5 rounded-full inline-block flex-none" style="background:${hex}"></span>
            <span class="truncate">${ch.trait.name}</span>
          </div>
          <div class="text-[9px] font-bold text-amber-900/60 mt-0.5">Best: ${charBest}</div>
        </div>
      `;

      card.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.unlock();
        selectedId = ch.id;
        const p = loadPrefs();
        p.selectedCharacterId = selectedId;
        savePrefs(p);
        renderCharacterPicker();
        updateHudHeader();
        refreshIdlePreview();
      });

      pickerGrid.appendChild(card);
    });

    const active = currentCharacter();
    if (selectedTraitLine) {
      selectedTraitLine.innerHTML = `<span class="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style="background:${active.accentColor}"></span><span>${active.name} — ${active.trait.name}:</span> <span class="font-semibold text-slate-700">${active.trait.summary}</span>`;
    }
    if (active.trait.airAction === 'glide') {
      controlHint.textContent = 'Tap anywhere to Jump \u00B7 Hold mid-air to Glide!';
    } else if (active.trait.airAction === 'triple-hop') {
      controlHint.textContent = 'Tap anywhere to Jump \u00B7 Tap up to 2\u00D7 mid-air for Triple-Hop!';
    } else {
      controlHint.textContent = 'Tap anywhere to Jump \u00B7 Tap mid-air for Double-Hop!';
    }
  }

  function refreshIdlePreview() {
    sim = createSimulation({
      manifest,
      characterId: selectedId,
      seed: 2026,
      viewport: computeViewport(),
    });
    renderer.resetEffects();
    renderer.render(sim.getState(), 0, []);
  }

  function startRun() {
    audio.unlock();
    mode = 'playing';
    startOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');
    scoreEl.textContent = '0';

    sim = createSimulation({
      manifest,
      characterId: selectedId,
      seed: Math.floor(Math.random() * 1_000_000),
      viewport: computeViewport(),
    });
    renderer.resetEffects();
    updateHudHeader();
    lastFrame = performance.now();
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  function showGameOver(finalState) {
    mode = 'gameover';
    const res = recordScore(selectedId, finalState.score);
    overallBest = res.overallBest;
    bestEl.textContent = String(overallBest);

    goScore.textContent = String(finalState.score);
    goBest.textContent = String(res.overallBest);
    goCharBest.textContent = `${currentCharacter().name} Best: ${res.characterBest}`;
    goReason.textContent =
      finalState.gameOverReason === 'pushed-left'
        ? 'Slipped off the edge of the page!'
        : 'Hopped right off the page!';
    goBadge.classList.toggle('hidden', !res.isNewOverallBest && !res.isNewCharBest);
    goBadge.textContent = res.isNewOverallBest ? 'New High Score!' : 'New Personal Best!';

    renderCharacterPicker();
    gameoverOverlay.classList.remove('hidden');
  }

  function loop(now) {
    rafId = requestAnimationFrame(loop);
    const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;

    if (!sim) return;
    if (mode === 'playing') {
      const { state, events } = sim.step(dt);
      scoreEl.textContent = String(state.score);
      updateBoostUI(state.boostRing, state.maxBoostSegments, state.dashTimer);
      for (const ev of events) audio.playEvent(ev);
      renderer.render(state, dt, events);
      if (state.status === 'gameover') {
        showGameOver(state);
      }
    } else {
      renderer.render(sim.getState(), dt, []);
    }
  }

  for (const hudEl of [homeBtn, muteBtn]) {
    ['pointerdown', 'touchstart', 'mousedown'].forEach((evt) => {
      hudEl.addEventListener(evt, (e) => e.stopPropagation());
    });
  }

  homeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'EXIT_GAME' }, '*');
    }
    window.location.href = 'index.html';
  });

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const muted = audio.toggleMute();
    const p = loadPrefs();
    p.muted = muted;
    savePrefs(p);
    updateMuteUI();
  });

  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startRun();
  });

  replayBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startRun();
  });

  switchCharBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    mode = 'picker';
    gameoverOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
    renderCharacterPicker();
    refreshIdlePreview();
  });

  stageEl.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing' || !sim) return;
    e.preventDefault();
    audio.unlock();
    sim.pressInput();
  });
  window.addEventListener('pointerup', () => {
    if (sim) sim.releaseInput();
  });
  window.addEventListener('pointercancel', () => {
    if (sim) sim.releaseInput();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
    e.preventDefault();
    if (e.repeat) return;
    if (mode === 'playing' && sim) {
      audio.unlock();
      sim.pressInput();
    } else if (mode === 'picker' || mode === 'gameover') {
      startRun();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
    if (sim) sim.releaseInput();
  });

  window.addEventListener('resize', () => {
    if (mode !== 'playing') refreshIdlePreview();
  });

  updateMuteUI();
  updateHudHeader();
  renderCharacterPicker();
  refreshIdlePreview();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(loop);
}

init().catch((err) => {
  console.error('Sketch-Hop Runner failed to initialize:', err);
  const el = document.getElementById('character-picker');
  if (el) {
    el.innerHTML = `<div class="col-span-full text-center text-rose-700 font-bold p-4">Could not load Sketch-Hop Runner: ${err.message}</div>`;
  }
});
