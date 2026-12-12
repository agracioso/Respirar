import {
  PHASES, PRESETS, parseSeconds, clampDs, clampRest, formatDs,
  breathsPerMinute, buildPlan, planAt, planBoundaries, lungLevel,
} from './engine.js';

const $ = (id) => document.getElementById(id);
const STORE = 'respirar.v1';
const COLORS = { inhale: '--inhale', holdIn: '--holdIn', exhale: '--exhale', holdOut: '--holdOut', rest: '--rest' };

// ---------- Estado ----------
const saved = loadStore();
let pattern = { inhale: 55, holdIn: 0, exhale: 55, holdOut: 0, ...saved.pattern };
let customs = saved.customs ?? [];
const fromHash = readHash();
if (fromHash) pattern = fromHash.pattern;

let run = null; // { plan, leadMs, anchorPerf, anchorAudio, pausedAt, scheduledTo, lastPhase }
let audio = null;
let wakeLock = null;

// ---------- Persistência ----------
function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; }
}
function saveStore() {
  const s = {
    pattern, customs,
    exhaleFirst: $('exhaleFirst').checked, mode: $('mode').value,
    strokes: $('strokes').value, rest: $('rest').value, rounds: $('rounds').value,
    minutes: $('minutes').value, lead: $('lead').value,
    sound: $('sound').checked, tick: $('tick').checked, vibrate: $('vibrate').checked,
    inhaleCue: $('inhaleCue').checked, volume: $('volume').value,
  };
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* modo privado */ }
}
// Link com o ritmo, valores em décimos de segundo:
// i, hi, e, ho = fases; x=1 começa pela expiração; m = minutos;
// g, r, n = golpes por rodada, recuperação (ds) e rodadas (ativa o modo em rodadas).
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('i') && !h.has('e')) return null;
  const n = (k) => clampDs(parseInt(h.get(k) ?? '0', 10));
  const p = { inhale: n('i'), holdIn: n('hi'), exhale: n('e'), holdOut: n('ho') };
  if (h.has('m')) $('minutes').value = h.get('m');
  $('exhaleFirst').checked = h.get('x') === '1';
  if (h.has('g')) {
    $('mode').value = 'rounds';
    $('strokes').value = h.get('g');
    $('rest').value = formatDs(clampRest(parseInt(h.get('r') ?? '0', 10)));
    $('rounds').value = h.get('n') ?? '1';
  }
  return { pattern: p };
}

// ---------- Campos da sessão ----------
function restDs() {
  const v = parseFloat(String($('rest').value).trim().replace(',', '.'));
  return clampRest(Number.isFinite(v) ? v * 10 : 0);
}
function sessionOpts() {
  return {
    exhaleFirst: $('exhaleFirst').checked,
    mode: $('mode').value,
    minutes: parseFloat($('minutes').value) || 0,
    strokes: parseInt($('strokes').value, 10) || 1,
    restDs: restDs(),
    rounds: parseInt($('rounds').value, 10) || 1,
  };
}

// ---------- Anel dividido nas fases ativas ----------
// Cada fase ativa ocupa um arco proporcional à sua duração, na ordem do ciclo,
// começando no topo e seguindo no sentido horário. Um marcador percorre o anel.
const R = 48;
const pt = (frac, r = R) => {
  const a = 2 * Math.PI * frac;
  return [50 + r * Math.sin(a), 50 - r * Math.cos(a)];
};
function arcPath(f0, f1) {
  const [x0, y0] = pt(f0);
  const [x1, y1] = pt(f1);
  const large = f1 - f0 > 0.5 ? 1 : 0;
  return `M${x0.toFixed(3)} ${y0.toFixed(3)} A${R} ${R} 0 ${large} 1 ${x1.toFixed(3)} ${y1.toFixed(3)}`;
}
let ringKey = '';
function drawRing(cycle) {
  const key = cycle.phases.map((p) => `${p.key}${p.ds}`).join('|');
  if (key === ringKey) return;
  ringKey = key;
  const svg = $('ring');
  const wrap = svg.parentElement;
  wrap.querySelectorAll('.ring-lbl').forEach((n) => n.remove());
  const gap = cycle.phases.length > 1 ? 0.006 : 0;
  let html = `<circle class="base" cx="50" cy="50" r="${R}"></circle>`;
  for (const p of cycle.phases) {
    const f0 = p.startMs / cycle.cycleMs;
    const f1 = p.endMs / cycle.cycleMs;
    const color = `var(${COLORS[p.key]})`;
    html += cycle.phases.length === 1
      ? `<circle class="arc" cx="50" cy="50" r="${R}" style="stroke:${color}"></circle>`
      : `<path class="arc" d="${arcPath(f0 + gap, f1 - gap)}" style="stroke:${color}"></path>`;
    // Rótulo fora do anel, no meio do arco
    const mid = (f0 + f1) / 2;
    const [lx, ly] = pt(mid, 53);
    const lbl = document.createElement('span');
    lbl.className = 'ring-lbl';
    lbl.dataset.k = p.key;
    lbl.style.left = `${lx}%`;
    lbl.style.top = `${ly}%`;
    // Ancora o rótulo pela borda voltada para o anel, para não invadir o círculo
    const sx = Math.sin(2 * Math.PI * mid);
    const cy = Math.cos(2 * Math.PI * mid);
    const tx = sx > 0.3 ? '0%' : sx < -0.3 ? '-100%' : '-50%';
    const ty = cy > 0.3 ? '-100%' : cy < -0.3 ? '0%' : '-50%';
    lbl.style.transform = `translate(${tx}, ${ty})`;
    lbl.style.textAlign = sx > 0.3 ? 'left' : sx < -0.3 ? 'right' : 'center';
    const name = document.createElement('span');
    name.textContent = p.label;
    const val = document.createElement('b');
    val.textContent = `${formatDs(p.ds)} s`;
    lbl.append(name, val);
    wrap.appendChild(lbl);
  }
  html += '<circle class="hand" id="hand" r="2.6" cx="50" cy="2"></circle>';
  svg.innerHTML = html;
}
function moveHand(frac) {
  const [x, y] = pt(frac);
  const h = $('hand');
  if (!h) return;
  h.setAttribute('cx', x.toFixed(3));
  h.setAttribute('cy', y.toFixed(3));
}
function markLabel(key) {
  for (const l of document.querySelectorAll('.ring-lbl')) l.classList.toggle('on', l.dataset.k === key);
}

// ---------- Campos das fases ----------
function renderPhaseInputs() {
  const box = $('phaseInputs');
  box.innerHTML = '';
  PHASES.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'ph';
    el.style.setProperty('--c', `var(${COLORS[p.key]})`);
    el.innerHTML = `
      <div class="num-label">${String(i + 1).padStart(2, '0')}</div>
      <div class="name"><span class="swatch" aria-hidden="true"></span>${p.label}</div>
      <input class="ag-form-input" type="text" inputmode="decimal" aria-label="${p.label} em segundos" data-k="${p.key}">
      <div class="steps">
        <button data-k="${p.key}" data-d="-10" aria-label="menos 1 segundo">−1</button>
        <button data-k="${p.key}" data-d="-1" aria-label="menos 0,1 segundo">−0,1</button>
        <button data-k="${p.key}" data-d="1" aria-label="mais 0,1 segundo">+0,1</button>
        <button data-k="${p.key}" data-d="10" aria-label="mais 1 segundo">+1</button>
      </div>`;
    box.appendChild(el);
  });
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
const fmtNum = (x) => x.toFixed(2).replace('.', ',');
const fmtSec = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
function fmtClock(ms) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function refresh() {
  for (const inp of document.querySelectorAll('#phaseInputs input')) {
    inp.value = formatDs(pattern[inp.dataset.k]);
  }
  const rounds = $('mode').value === 'rounds';
  $('roundsRow').hidden = !rounds;
  $('minutesBox').hidden = rounds;
  $('rest').value = formatDs(restDs());

  const plan = buildPlan(pattern, sessionOpts());
  const { cycleDs } = plan.cycle;
  const unit = plan.fast && !$('inhaleCue').checked ? 'golpes/min' : 'respirações/min';
  const each = plan.fast && !$('inhaleCue').checked ? 'golpes' : 'respirações';
  const head = `Ciclo de ${formatDs(cycleDs)} s · ${fmtNum(breathsPerMinute(pattern))} ${unit}`;
  $('rate').textContent = cycleDs === 0
    ? 'Defina ao menos uma fase com duração maior que zero.'
    : rounds
      ? `${head} · ${plan.rounds} × ${plan.strokes} ${each} (${fmtSec(plan.workMs)} cada) · total ≈ ${fmtClock(plan.totalMs)}`
      : `${head} · ${plan.totalCycles} ciclos ≈ ${fmtClock(plan.totalMs)}`;
  $('startBtn').disabled = cycleDs === 0 && !run;
  $('presetNote').textContent = $('presetSelect').selectedOptions[0]?.dataset.note ?? '';
  if (!run) { drawRing(plan.cycle); moveHand(0); markLabel(null); }
  saveStore();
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
  const xf = $('exhaleFirst').checked;
  const p = allPresets().find((x) => PHASES.every((ph) => x[ph.key] === pattern[ph.key]) && !!x.exhaleFirst === xf);
  return p?.id;
}
function applyPreset(p) {
  for (const ph of PHASES) pattern[ph.key] = p[ph.key];
  $('exhaleFirst').checked = !!p.exhaleFirst;
  if (p.inhaleCue !== undefined || p.exhaleFirst) $('inhaleCue').checked = !!p.inhaleCue;
  const s = p.session;
  if (!s) return;
  $('mode').value = s.mode;
  if (s.mode === 'rounds') {
    $('strokes').value = s.strokes;
    $('rest').value = formatDs(clampRest(s.restDs));
    $('rounds').value = s.rounds;
  } else if (s.minutes) $('minutes').value = s.minutes;
}

// ---------- Áudio (relógio do Web Audio = agendamento preciso) ----------
function ensureAudio() {
  if (audio) return audio;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audio = new Ctx();
  return audio;
}
const TONES = { inhale: 660, holdIn: 550, exhale: 440, holdOut: 370, rest: 330, end: 523, tick: 1200, stroke: 900, strokeIn: 600 };
// maxDur: o som nunca invade a fase seguinte (fases de 0,1 s recebem um clique de poucos ms).
function beep(atSec, key, maxDur = 1) {
  if (!audio) return;
  const vol = parseFloat($('volume').value);
  if (vol <= 0) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  const click = key === 'stroke' || key === 'strokeIn';
  const short = key === 'tick' || click;
  const base = key === 'tick' ? 0.03 : click ? 0.025 : key === 'end' ? 0.6 : 0.18;
  const dur = Math.max(0.012, Math.min(base, maxDur));
  const peak = (key === 'tick' ? 0.15 : click ? 0.35 : 0.5) * vol;
  o.type = click ? 'triangle' : 'sine';
  o.frequency.setValueAtTime(TONES[key] ?? 500, atSec);
  if (key === 'inhale') o.frequency.linearRampToValueAtTime(TONES.inhale * 1.12, atSec + dur);
  if (key === 'exhale') o.frequency.linearRampToValueAtTime(TONES.exhale * 0.88, atSec + dur);
  g.gain.setValueAtTime(0.0001, atSec);
  g.gain.exponentialRampToValueAtTime(peak, atSec + (short ? 0.003 : 0.01));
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
  const { plan } = run;
  const toAudio = (ms) => run.anchorAudio + ms / 1000;
  const now = audio.currentTime;
  // Contagem inicial (tempos negativos): um bipe por segundo
  for (let s = -run.leadMs; s < 0; s += 1000) {
    if (s >= from && s < to && toAudio(s) >= now - 0.05) beep(Math.max(toAudio(s), now), 'tick');
  }
  if ($('sound').checked) {
    for (const b of planBoundaries(plan, Math.max(0, from), Math.max(0, to))) {
      // Um marco que caiu poucos ms antes deste quadro (ex.: o primeiro golpe) toca agora.
      if (toAudio(b.atMs) < now - 0.05) continue;
      const at = Math.max(toAudio(b.atMs), now);
      const k = b.phase.key;
      const maxDur = b.phase.ds ? b.phase.ds * 0.06 : 1; // até 60% da fase
      if (plan.fast && k !== 'rest' && k !== 'end') {
        // Ritmo rápido: clique curto no golpe (expiração ou, sem expiração, no início do ciclo).
        // Com a opção ligada (Bhastrika), a inspiração ganha um clique mais grave.
        const strokeKey = plan.cycle.phases.some((p) => p.key === 'exhale') ? 'exhale' : plan.cycle.phases[0].key;
        if (k === strokeKey) beep(at, 'stroke', maxDur);
        else if (k === 'inhale' && $('inhaleCue').checked) beep(at, 'strokeIn', maxDur);
      } else {
        beep(at, k, maxDur);
      }
    }
  }
  if ($('tick').checked && !plan.fast) scheduleTicks(from, to, toAudio, now);
  run.scheduledTo = to;
}
// Tique a cada segundo dentro de cada fase (só em ritmos lentos).
function scheduleTicks(from, to, toAudio, now) {
  const { plan } = run;
  const c = plan.cycle;
  const blocks = plan.mode === 'rounds'
    ? Array.from({ length: plan.rounds }, (_, r) => ({ off: r * plan.roundMs, n: plan.strokes }))
    : [{ off: 0, n: plan.totalCycles }];
  for (const { off, n } of blocks) {
    if (off >= to || off + n * c.cycleMs < from) continue;
    const first = Math.max(0, Math.floor((Math.max(0, from) - off) / c.cycleMs));
    for (let k = first; k < n && off + k * c.cycleMs < to; k++) {
      for (const p of c.phases) {
        for (let t = p.startMs + 1000; t < p.endMs; t += 1000) {
          const at = off + k * c.cycleMs + t;
          if (at >= from && at < to && toAudio(at) >= now) beep(toAudio(at), 'tick');
        }
      }
    }
  }
}

// ---------- Sessão ----------
const nowElapsed = () => performance.now() - run.anchorPerf;
async function start() {
  const plan = buildPlan(pattern, sessionOpts());
  if (plan.cycle.cycleMs === 0) return;
  const ctx = ensureAudio();
  if (ctx?.state === 'suspended') await ctx.resume();
  const leadMs = Math.max(0, Math.min(10, parseInt($('lead').value, 10) || 0)) * 1000;
  // Começa 0,1 s no futuro para que o primeiro som seja agendado antes da hora, não atrasado.
  const startAt = -(leadMs + 100);
  const word = plan.fast && !$('inhaleCue').checked ? 'golpe' : 'respiração';
  run = { plan, leadMs, word, pausedAt: null, scheduledTo: startAt, lastPhase: null };
  drawRing(plan.cycle);
  anchor(startAt);
  scheduleAudio(startAt);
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
  $('stage').classList.remove('resting');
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

function metaText(st) {
  const { plan } = run;
  const clock = `${fmtClock(st.elapsedMs)} / ${fmtClock(plan.totalMs)}`;
  if (plan.mode === 'rounds') {
    const r = `Rodada ${st.round + 1} de ${plan.rounds}`;
    return st.phase.key === 'rest'
      ? `${r} · recuperação · ${clock}`
      : `${r} · ${run.word} ${st.stroke + 1} de ${plan.strokes} · ${clock}`;
  }
  return `Ciclo ${st.cycleIndex + 1} de ${plan.totalCycles} · ${clock}`;
}

function frame() {
  if (!run || run.pausedAt !== null) return;
  const e = nowElapsed();
  scheduleAudio(e);
  const { plan } = run;
  const orb = $('orb');
  const stage = $('stage');

  if (e < 0) {
    $('phaseLabel').textContent = 'Prepare-se';
    $('count').textContent = String(Math.ceil(-e / 1000));
    orb.style.transform = 'scale(.45)';
    stage.classList.add('idle');
    moveHand(0);
    $('meta').textContent = plan.mode === 'rounds'
      ? `${plan.rounds} rodadas de ${plan.strokes} ${run.word === 'golpe' ? 'golpes' : 'respirações'} · ${fmtClock(plan.totalMs)}`
      : `${plan.totalCycles} ciclos · ${fmtClock(plan.totalMs)}`;
    requestAnimationFrame(frame);
    return;
  }
  const st = planAt(plan, e);
  if (st.done) {
    // Espera o som final tocar antes de fechar o áudio
    const r = run;
    setTimeout(() => { if (run === r) stop(true); }, 700);
    run.pausedAt = Infinity; // congela os quadros
    $('phaseLabel').textContent = 'Concluído';
    $('count').textContent = 'Fim';
    stage.classList.add('idle');
    $('bar').style.width = '100%';
    return;
  }
  const key = st.phase.key;
  const rest = key === 'rest';
  stage.classList.remove('idle');
  stage.classList.toggle('resting', rest);

  if (!rest) {
    const within = st.phase.startMs + st.phaseElapsedMs;
    moveHand(within / plan.cycle.cycleMs);
  }
  markLabel(rest ? null : key);

  if (plan.fast && !rest) {
    // Ritmo rápido: cor fixa e pulso pequeno no disco. Trocar cor e tamanho de uma área
    // grande mais de 3 vezes por segundo pode provocar crises em pessoas fotossensíveis
    // (WCAG 2.3.1). O anel e o marcador continuam mostrando cada fase.
    orb.style.setProperty('--phase-color', 'var(--inhale)');
    orb.style.transform = `scale(${0.82 + 0.08 * lungLevel(st)})`;
    $('phaseLabel').textContent = run.word === 'golpe' ? 'Golpes' : 'Respirações';
    $('count').textContent = String((st.stroke ?? st.cycleIndex) + 1);
  } else {
    orb.style.setProperty('--phase-color', `var(${COLORS[key]})`);
    orb.style.transform = rest ? 'scale(.7)' : `scale(${0.45 + 0.55 * lungLevel(st)})`;
    $('phaseLabel').textContent = rest ? 'Recuperação: respire livremente' : st.phase.label;
    $('count').textContent = formatDs(st.remainingDs);
  }
  $('meta').textContent = metaText(st);
  $('bar').style.width = `${(100 * e) / plan.totalMs}%`;

  const phaseId = `${st.round}:${st.cycleIndex}:${st.phaseIndex}`;
  if (phaseId !== run.lastPhase) {
    const prevRound = run.lastPhase?.split(':')[0];
    run.lastPhase = phaseId;
    const roundChange = prevRound !== String(st.round) || st.cycleIndex === 0 || rest;
    if ($('vibrate').checked && navigator.vibrate && (!plan.fast || (roundChange && st.phaseIndex <= 0))) {
      navigator.vibrate(key === 'inhale' ? [60] : [30, 40, 30]);
    }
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
  if (!fromHash) {
    if (saved.minutes) $('minutes').value = saved.minutes;
    if (saved.exhaleFirst !== undefined) $('exhaleFirst').checked = saved.exhaleFirst;
    if (saved.mode) $('mode').value = saved.mode;
    if (saved.strokes) $('strokes').value = saved.strokes;
    if (saved.rest) $('rest').value = saved.rest;
    if (saved.rounds) $('rounds').value = saved.rounds;
  }
  if (saved.lead !== undefined) $('lead').value = saved.lead;
  for (const k of ['sound', 'tick', 'vibrate', 'inhaleCue']) if (saved[k] !== undefined) $(k).checked = saved[k];
  if (saved.volume !== undefined) $('volume').value = saved.volume;
  if (!('vibrate' in navigator)) $('vibrate').closest('label').hidden = true;

  renderPhaseInputs();
  renderPresets();
  refresh();

  $('presetSelect').addEventListener('change', (e) => {
    const p = allPresets().find((x) => x.id === e.target.value);
    if (p) applyPreset(p);
    refresh();
  });
  $('exhaleFirst').addEventListener('change', () => {
    $('presetSelect').value = matchPreset() ?? '';
    refresh();
  });
  for (const id of ['mode', 'strokes', 'rest', 'rounds', 'minutes', 'lead', 'sound', 'tick', 'vibrate', 'inhaleCue', 'volume']) {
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
    const o = sessionOpts();
    const session = o.mode === 'rounds'
      ? { mode: 'rounds', strokes: o.strokes, restDs: o.restDs, rounds: o.rounds }
      : { mode: 'time', minutes: o.minutes };
    customs.push({ id, name, exhaleFirst: o.exhaleFirst, inhaleCue: $('inhaleCue').checked, session,
      ...Object.fromEntries(PHASES.map((p) => [p.key, pattern[p.key]])) });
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
    const o = sessionOpts();
    const q = new URLSearchParams({
      i: pattern.inhale, hi: pattern.holdIn, e: pattern.exhale, ho: pattern.holdOut,
      ...(o.exhaleFirst ? { x: 1 } : {}),
      ...(o.mode === 'rounds' ? { g: o.strokes, r: o.restDs, n: o.rounds } : { m: $('minutes').value }),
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
