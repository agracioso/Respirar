import {
  PHASES, PRESETS, MAX_DS, parseSeconds, clampDs, formatDs, buildCycle,
  breathsPerMinute, cyclesForMinutes, stateAt, lungLevel, boundariesBetween,
} from './engine.js';

const $ = (id) => document.getElementById(id);
const STORE = 'respirar.v1';
const COLORS = { inhale: '--inhale', holdIn: '--holdIn', exhale: '--exhale', holdOut: '--holdOut' };

// ---------- Estado ----------
const saved = loadStore();
let pattern = { inhale: 55, holdIn: 0, exhale: 55, holdOut: 0, ...saved.pattern };
let customs = saved.customs ?? [];
const fromHash = readHash();
if (fromHash) pattern = fromHash.pattern;

let run = null; // { cycle, totalCycles, leadMs, anchorPerf, anchorAudio, pausedAt, scheduledTo, lastPhase }
let audio = null;
let wakeLock = null;

// ---------- Persistência ----------
function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; }
}
function saveStore() {
  const s = {
    pattern, customs,
    minutes: $('minutes').value, lead: $('lead').value,
    sound: $('sound').checked, tick: $('tick').checked, vibrate: $('vibrate').checked,
    volume: $('volume').value,
  };
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* modo privado */ }
}
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('i') && !h.has('e')) return null;
  const n = (k) => clampDs(parseInt(h.get(k) ?? '0', 10));
  const p = { inhale: n('i'), holdIn: n('hi'), exhale: n('e'), holdOut: n('ho') };
  if (h.has('m')) $('minutes').value = h.get('m');
  return { pattern: p };
}

// ---------- Interface de fases ----------
function renderPhaseInputs() {
  const box = $('phaseInputs');
  box.innerHTML = '';
  for (const p of PHASES) {
    const el = document.createElement('div');
    el.className = 'ph';
    el.style.setProperty('--c', `var(${COLORS[p.key]})`);
    const n = String(PHASES.indexOf(p) + 1).padStart(2, '0');
    el.innerHTML = `
      <div class="num-label">${n}</div>
      <div class="name"><span class="swatch" aria-hidden="true"></span>${p.label}</div>
      <input class="ag-form-input" type="text" inputmode="decimal" aria-label="${p.label} em segundos" data-k="${p.key}">
      <div class="steps">
        <button data-k="${p.key}" data-d="-10" aria-label="menos 1 segundo">−1</button>
        <button data-k="${p.key}" data-d="-1" aria-label="menos 0,1 segundo">−0,1</button>
        <button data-k="${p.key}" data-d="1" aria-label="mais 0,1 segundo">+0,1</button>
        <button data-k="${p.key}" data-d="10" aria-label="mais 1 segundo">+1</button>
      </div>`;
    box.appendChild(el);
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-d]');
    if (!b) return;
    setPhase(b.dataset.k, pattern[b.dataset.k] + parseInt(b.dataset.d, 10));
  });
  box.addEventListener('change', (e) => {
    const inp = e.target.closest('input[data-k]');
    if (!inp) return;
    const ds = parseSeconds(inp.value);
    setPhase(inp.dataset.k, ds ?? pattern[inp.dataset.k]);
  });
  box.addEventListener('keydown', (e) => {
    const inp = e.target.closest('input[data-k]');
    if (!inp || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    setPhase(inp.dataset.k, pattern[inp.dataset.k] + step);
  });
}
function setPhase(key, ds) {
  pattern[key] = clampDs(ds);
  $('presetSelect').value = matchPreset() ?? '';
  refresh();
}
function refresh() {
  for (const inp of document.querySelectorAll('#phaseInputs input')) {
    inp.value = formatDs(pattern[inp.dataset.k]);
  }
  const { cycleDs } = buildCycle(pattern);
  const bpm = breathsPerMinute(pattern);
  const mins = parseFloat($('minutes').value) || 0;
  const cycles = cyclesForMinutes(pattern, mins);
  $('rate').textContent = cycleDs === 0
    ? 'Defina ao menos uma fase com duração maior que zero.'
    : `Ciclo de ${formatDs(cycleDs)} s · ${bpm.toFixed(2).replace('.', ',')} respirações/min · ` +
      `${cycles} ciclos ≈ ${fmtClock(cycles * cycleDs * 100)}`;
  $('startBtn').disabled = cycleDs === 0 && !run;
  const sel = $('presetSelect');
  const opt = sel.selectedOptions[0];
  $('presetNote').textContent = opt?.dataset.note ?? '';
  saveStore();
}
function fmtClock(ms) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- Predefinições ----------
function allPresets() {
  return [...PRESETS, ...customs.map((c) => ({ ...c, custom: true }))];
}
function renderPresets() {
  const sel = $('presetSelect');
  sel.innerHTML = '<option value="">Personalizado</option>';
  for (const p of allPresets()) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.custom ? `Meu ritmo: ${p.name}` : p.name;
    o.dataset.note = p.note ?? '';
    sel.appendChild(o);
  }
  sel.value = matchPreset() ?? '';
}
function matchPreset() {
  const p = allPresets().find((x) => PHASES.every((ph) => x[ph.key] === pattern[ph.key]));
  return p?.id;
}

// ---------- Áudio (relógio do Web Audio = agendamento preciso) ----------
function ensureAudio() {
  if (audio) return audio;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audio = new Ctx();
  return audio;
}
const TONES = { inhale: 660, holdIn: 550, exhale: 440, holdOut: 370, end: 523, tick: 1200 };
function beep(atSec, key) {
  if (!audio) return;
  const vol = parseFloat($('volume').value);
  if (vol <= 0) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  const isTick = key === 'tick';
  const dur = isTick ? 0.03 : key === 'end' ? 0.6 : 0.18;
  const peak = (isTick ? 0.15 : 0.5) * vol;
  o.type = 'sine';
  o.frequency.setValueAtTime(TONES[key] ?? 500, atSec);
  if (key === 'inhale') o.frequency.linearRampToValueAtTime(TONES.inhale * 1.12, atSec + dur);
  if (key === 'exhale') o.frequency.linearRampToValueAtTime(TONES.exhale * 0.88, atSec + dur);
  g.gain.setValueAtTime(0.0001, atSec);
  g.gain.exponentialRampToValueAtTime(peak, atSec + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, atSec + dur);
  o.connect(g).connect(audio.destination);
  o.start(atSec);
  o.stop(atSec + dur + 0.02);
}

const LOOKAHEAD_MS = 400;
function scheduleAudio(elapsedMs) {
  if (!audio || !run) return;
  const from = run.scheduledTo;
  const to = elapsedMs + LOOKAHEAD_MS;
  if (to <= from) return;
  const toAudio = (ms) => run.anchorAudio + ms / 1000;
  const now = audio.currentTime;
  // Contagem inicial (tempos negativos): um bipe por segundo
  for (let s = -run.leadMs; s < 0; s += 1000) {
    if (s >= from && s < to && toAudio(s) >= now) beep(toAudio(s), 'tick');
  }
  if ($('sound').checked) {
    for (const b of boundariesBetween(run.cycle, Math.max(0, from), Math.max(0, to), run.totalCycles)) {
      if (toAudio(b.atMs) >= now - 0.005) beep(toAudio(b.atMs), b.phase.key);
    }
  }
  if ($('tick').checked) {
    const c = run.cycle;
    const first = Math.max(0, Math.floor(Math.max(0, from) / c.cycleMs));
    for (let k = first; k * c.cycleMs < to; k++) {
      if (run.totalCycles && k >= run.totalCycles) break;
      for (const p of c.phases) {
        for (let t = p.startMs + 1000; t < p.endMs; t += 1000) {
          const at = k * c.cycleMs + t;
          if (at >= from && at < to && toAudio(at) >= now) beep(toAudio(at), 'tick');
        }
      }
    }
  }
  run.scheduledTo = to;
}

// ---------- Sessão ----------
function nowElapsed() {
  return performance.now() - run.anchorPerf;
}
async function start() {
  const cycle = buildCycle(pattern);
  if (cycle.cycleMs === 0) return;
  const ctx = ensureAudio();
  if (ctx?.state === 'suspended') await ctx.resume();
  const leadMs = Math.max(0, Math.min(10, parseInt($('lead').value, 10) || 0)) * 1000;
  const mins = parseFloat($('minutes').value) || 0;
  run = {
    cycle, leadMs,
    totalCycles: cyclesForMinutes(pattern, mins),
    pausedAt: null, scheduledTo: -leadMs, lastPhase: null,
  };
  anchor(-leadMs);
  document.body.classList.add('running');
  $('startBtn').disabled = true;
  $('pauseBtn').disabled = false;
  $('stopBtn').disabled = false;
  $('pauseBtn').textContent = 'Pausar';
  requestWake();
  requestAnimationFrame(frame);
}
// Ancora os dois relógios (tela e áudio) no mesmo instante.
function anchor(elapsedMs) {
  run.anchorPerf = performance.now() - elapsedMs;
  run.anchorAudio = audio ? audio.currentTime - elapsedMs / 1000 : 0;
}
function togglePause() {
  if (!run) return;
  if (run.pausedAt === null) {
    run.pausedAt = nowElapsed();
    audio?.suspend();
    $('pauseBtn').textContent = 'Continuar';
    $('phaseLabel').textContent = 'Pausado';
  } else {
    const resumeAt = run.pausedAt;
    const go = () => {
      anchor(resumeAt);
      run.scheduledTo = resumeAt;
      run.pausedAt = null;
      $('pauseBtn').textContent = 'Pausar';
      requestAnimationFrame(frame);
    };
    if (audio) audio.resume().then(go); else go();
  }
}
function stop(finished = false) {
  if (!run) return;
  run = null;
  if (audio) { audio.close(); audio = null; }
  document.body.classList.remove('running');
  $('startBtn').disabled = false;
  $('pauseBtn').disabled = true;
  $('stopBtn').disabled = true;
  $('pauseBtn').textContent = 'Pausar';
  $('phaseLabel').textContent = finished ? 'Concluído' : 'Pronto';
  $('count').textContent = finished ? 'Fim' : '–';
  $('stage').classList.add('idle');
  $('orb').style.transform = 'scale(.45)';
  $('orb').style.removeProperty('--phase-color');
  $('bar').style.width = finished ? '100%' : '0';
  releaseWake();
  refresh();
}

function frame() {
  if (!run || run.pausedAt !== null) return;
  const e = nowElapsed();
  scheduleAudio(e);
  const orb = $('orb');
  const total = run.totalCycles * run.cycle.cycleMs;

  if (e < 0) {
    $('phaseLabel').textContent = 'Prepare-se';
    $('count').textContent = String(Math.ceil(-e / 1000));
    orb.style.transform = 'scale(.45)';
    $('stage').classList.add('idle');
    $('meta').textContent = `${run.totalCycles} ciclos · ${fmtClock(total)}`;
    requestAnimationFrame(frame);
    return;
  }
  const st = stateAt(run.cycle, e, run.totalCycles);
  if (st.done) {
    // Espera o som final tocar antes de fechar o áudio
    const r = run;
    setTimeout(() => { if (run === r) stop(true); }, 700);
    run.pausedAt = Infinity; // congela os quadros
    $('phaseLabel').textContent = 'Concluído';
    $('count').textContent = 'Fim';
    $('stage').classList.add('idle');
    $('bar').style.width = '100%';
    return;
  }
  const key = st.phase.key;
  orb.style.setProperty('--phase-color', `var(${COLORS[key]})`);
  orb.style.transform = `scale(${0.45 + 0.55 * lungLevel(st)})`;
  $('stage').classList.remove('idle');
  $('phaseLabel').textContent = st.phase.label;
  $('count').textContent = formatDs(st.remainingDs);
  $('meta').textContent =
    `Ciclo ${st.cycleIndex + 1} de ${run.totalCycles} · ${fmtClock(e)} / ${fmtClock(total)}`;
  $('bar').style.width = `${(100 * e) / total}%`;
  const phaseId = `${st.cycleIndex}:${st.phaseIndex}`;
  if (phaseId !== run.lastPhase) {
    run.lastPhase = phaseId;
    if ($('vibrate').checked && navigator.vibrate) navigator.vibrate(key === 'inhale' ? [60] : [30, 40, 30]);
  }
  requestAnimationFrame(frame);
}

// ---------- Tela ligada / tela cheia ----------
async function requestWake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* sem suporte */ }
}
function releaseWake() { wakeLock?.release?.(); wakeLock = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && run) requestWake();
});
function toggleFull() {
  const on = !document.body.classList.contains('full');
  document.body.classList.toggle('full', on);
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen?.();
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) document.body.classList.remove('full');
});

// ---------- Eventos ----------
function init() {
  if (saved.minutes && !fromHash) $('minutes').value = saved.minutes;
  if (saved.lead !== undefined) $('lead').value = saved.lead;
  for (const k of ['sound', 'tick', 'vibrate']) if (saved[k] !== undefined) $(k).checked = saved[k];
  if (saved.volume !== undefined) $('volume').value = saved.volume;
  if (!('vibrate' in navigator)) $('vibrate').closest('label').hidden = true;

  renderPhaseInputs();
  renderPresets();
  refresh();

  $('presetSelect').addEventListener('change', (e) => {
    const p = allPresets().find((x) => x.id === e.target.value);
    if (p) for (const ph of PHASES) pattern[ph.key] = p[ph.key];
    refresh();
  });
  for (const id of ['minutes', 'lead', 'sound', 'tick', 'vibrate', 'volume']) {
    $(id).addEventListener('change', refresh);
  }
  $('startBtn').addEventListener('click', start);
  $('pauseBtn').addEventListener('click', togglePause);
  $('stopBtn').addEventListener('click', () => stop(false));
  $('fullBtn').addEventListener('click', toggleFull);

  $('saveCustom').addEventListener('click', () => {
    const name = $('customName').value.trim() ||
      PHASES.map((p) => formatDs(pattern[p.key])).join(' · ');
    const id = `c${Date.now()}`;
    customs.push({ id, name, ...Object.fromEntries(PHASES.map((p) => [p.key, pattern[p.key]])) });
    $('customName').value = '';
    renderPresets();
    $('presetSelect').value = id;
    refresh();
  });
  $('deleteCustom').addEventListener('click', () => {
    const id = $('presetSelect').value;
    if (!customs.some((c) => c.id === id)) return;
    customs = customs.filter((c) => c.id !== id);
    renderPresets();
    refresh();
  });
  $('shareBtn').addEventListener('click', async () => {
    const q = new URLSearchParams({
      i: pattern.inhale, hi: pattern.holdIn, e: pattern.exhale, ho: pattern.holdOut, m: $('minutes').value,
    });
    const url = `${location.origin}${location.pathname}#${q}`;
    try { await navigator.clipboard.writeText(url); $('shareBtn').textContent = 'Link copiado'; }
    catch { $('shareBtn').textContent = `Copie: ${url}`; }
    setTimeout(() => { $('shareBtn').textContent = 'Copiar link com este ritmo →'; }, 6000);
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); run ? togglePause() : start(); }
    else if (e.key === 'Escape' && run) stop(false);
    else if (e.key === 'f' || e.key === 'F') toggleFull();
  });
}

init();
