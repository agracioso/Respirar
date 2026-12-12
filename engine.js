// Motor de temporização do Respirar.
//
// Todas as durações são guardadas como números inteiros de DÉCIMOS de segundo
// (ds). Ex.: 5,5 s = 55 ds. Isso evita erros de ponto flutuante (0,1 + 0,2 ≠ 0,3)
// que, somados ao longo de muitos ciclos, desalinhariam o ritmo.
//
// O estado da sessão é uma FUNÇÃO PURA do tempo decorrido: não há contador que
// acumula incrementos a cada quadro. Por isso o ritmo não "deriva" mesmo que o
// navegador atrase quadros ou a aba fique lenta.

export const PHASES = [
  { key: 'inhale', label: 'Inspirar' },
  { key: 'holdIn', label: 'Reter' },
  { key: 'exhale', label: 'Expirar' },
  { key: 'holdOut', label: 'Suster' },
];

export const MAX_DS = 600; // 60,0 s por fase

/** Converte texto como "5,5", "5.5" ou "5" em décimos de segundo inteiros. */
export function parseSeconds(text) {
  if (typeof text === 'number') return clampDs(Math.round(text * 10));
  const clean = String(text).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(clean)) return null;
  return clampDs(Math.round(parseFloat(clean) * 10));
}

export function clampDs(ds) {
  if (!Number.isFinite(ds)) return 0;
  return Math.min(MAX_DS, Math.max(0, Math.round(ds)));
}

/** Formata décimos de segundo como "5,5". */
export function formatDs(ds) {
  const s = Math.floor(ds / 10);
  const d = ds % 10;
  return `${s},${d}`;
}

const EXHALE_FIRST = ['exhale', 'holdOut', 'inhale', 'holdIn'];

/**
 * Lista de fases ativas (duração > 0) com início e fim em ms dentro do ciclo.
 * Com exhaleFirst, o ciclo começa pela expiração (Kapalabhati, Bhastrika).
 */
export function buildCycle(pattern, exhaleFirst = false) {
  const out = [];
  let t = 0;
  const order = exhaleFirst ? EXHALE_FIRST.map((k) => PHASES.find((p) => p.key === k)) : PHASES;
  for (const p of order) {
    const ds = clampDs(pattern[p.key] ?? 0);
    if (ds === 0) continue;
    out.push({ ...p, ds, startMs: t * 100, endMs: (t + ds) * 100 });
    t += ds;
  }
  return { phases: out, cycleDs: t, cycleMs: t * 100 };
}

/** Respirações por minuto, com duas casas. */
export function breathsPerMinute(pattern) {
  const { cycleDs } = buildCycle(pattern);
  return cycleDs === 0 ? 0 : 600 / cycleDs;
}

/** Número de ciclos para uma duração em minutos (arredonda para cima). */
export function cyclesForMinutes(pattern, minutes) {
  const { cycleMs } = buildCycle(pattern);
  if (cycleMs === 0) return 0;
  return Math.max(1, Math.ceil((minutes * 60000) / cycleMs));
}

/**
 * Estado da sessão em um instante.
 * @param cycle   resultado de buildCycle
 * @param elapsedMs tempo decorrido desde o início (já descontadas as pausas)
 * @param totalCycles número de ciclos da sessão (0 = sem fim)
 */
export function stateAt(cycle, elapsedMs, totalCycles = 0) {
  const { phases, cycleMs } = cycle;
  if (cycleMs === 0 || phases.length === 0) return { done: true };
  const t = Math.max(0, elapsedMs);
  if (totalCycles > 0 && t >= totalCycles * cycleMs) {
    return { done: true, cycleIndex: totalCycles, elapsedMs: totalCycles * cycleMs };
  }
  const cycleIndex = Math.floor(t / cycleMs);
  const within = t - cycleIndex * cycleMs;
  let i = phases.findIndex((p) => within < p.endMs);
  if (i === -1) i = phases.length - 1;
  const phase = phases[i];
  const phaseElapsedMs = within - phase.startMs;
  const phaseMs = phase.endMs - phase.startMs;
  const remainingMs = phaseMs - phaseElapsedMs;
  return {
    done: false,
    cycleIndex,
    phaseIndex: i,
    phase,
    phaseElapsedMs,
    remainingMs,
    // Contagem regressiva em décimos, arredondada para cima: começa em "5,5"
    // e termina em "0,1", nunca mostra "0,0" durante a fase.
    remainingDs: Math.ceil(remainingMs / 100),
    progress: phaseElapsedMs / phaseMs,
    elapsedMs: t,
  };
}

/** Tamanho do círculo (0 = vazio, 1 = cheio) para um estado. */
export function lungLevel(state) {
  if (state.done) return 0;
  const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2; // suave nas pontas
  switch (state.phase.key) {
    case 'inhale': return ease(state.progress);
    case 'holdIn': return 1;
    case 'exhale': return 1 - ease(state.progress);
    default: return 0;
  }
}

/**
 * Instantes (ms, desde o início) em que cada fase começa, dentro de [fromMs, toMs).
 * Usado para agendar os sons com antecedência no relógio de áudio.
 */
export function boundariesBetween(cycle, fromMs, toMs, totalCycles = 0) {
  const { phases, cycleMs } = cycle;
  const out = [];
  if (cycleMs === 0) return out;
  const endMs = totalCycles > 0 ? totalCycles * cycleMs : Infinity;
  let c = Math.max(0, Math.floor(fromMs / cycleMs));
  for (; c * cycleMs < toMs; c++) {
    for (const p of phases) {
      const at = c * cycleMs + p.startMs;
      if (at >= fromMs && at < toMs && at < endMs) out.push({ atMs: at, phase: p });
    }
    if (endMs >= fromMs && endMs < toMs && c + 1 === totalCycles) {
      out.push({ atMs: endMs, phase: { key: 'end', label: 'Fim' } });
    }
  }
  return out;
}

// ---------- Sessão: contínua (por tempo) ou em rodadas ----------
//
// Rodadas: N golpes (ciclos), depois recuperação; repete R vezes. Não há
// recuperação depois da última rodada.

export const FAST_CYCLE_MS = 2000; // abaixo disso a contagem é de golpes, não de segundos

/**
 * @param pattern  durações em ds
 * @param opts { exhaleFirst, mode: 'time'|'rounds', minutes, strokes, restDs, rounds }
 */
export function buildPlan(pattern, opts = {}) {
  const cycle = buildCycle(pattern, !!opts.exhaleFirst);
  const fast = cycle.cycleMs > 0 && cycle.cycleMs < FAST_CYCLE_MS;
  if (opts.mode === 'rounds') {
    const strokes = Math.max(1, Math.round(opts.strokes || 1));
    const rounds = Math.max(1, Math.round(opts.rounds || 1));
    const restMs = clampRest(opts.restDs) * 100;
    const workMs = strokes * cycle.cycleMs;
    const roundMs = workMs + restMs;
    return { mode: 'rounds', cycle, fast, strokes, rounds, restMs, workMs, roundMs,
      totalMs: cycle.cycleMs === 0 ? 0 : rounds * roundMs - restMs };
  }
  const totalCycles = cyclesForMinutes(pattern, opts.minutes ?? 5);
  return { mode: 'time', cycle, fast, totalCycles, totalMs: totalCycles * cycle.cycleMs };
}

export function clampRest(ds) {
  if (!Number.isFinite(ds)) return 0;
  return Math.min(6000, Math.max(0, Math.round(ds))); // até 10 min
}

const REST = { key: 'rest', label: 'Recuperação' };

/** Estado da sessão (qualquer modo) em um instante. */
export function planAt(plan, elapsedMs) {
  const t = Math.max(0, elapsedMs);
  if (plan.cycle.cycleMs === 0 || t >= plan.totalMs) return { done: true, elapsedMs: plan.totalMs };
  if (plan.mode !== 'rounds') {
    return { ...stateAt(plan.cycle, t, plan.totalCycles), round: 0, stroke: null };
  }
  const round = Math.floor(t / plan.roundMs);
  const w = t - round * plan.roundMs;
  if (w < plan.workMs) {
    const s = stateAt(plan.cycle, w, plan.strokes);
    return { ...s, round, stroke: s.cycleIndex, elapsedMs: t };
  }
  const phaseElapsedMs = w - plan.workMs;
  const remainingMs = plan.restMs - phaseElapsedMs;
  return {
    done: false, round, stroke: plan.strokes - 1, phase: REST, phaseIndex: -1,
    cycleIndex: plan.strokes - 1, phaseElapsedMs, remainingMs,
    remainingDs: Math.ceil(remainingMs / 100), progress: phaseElapsedMs / plan.restMs, elapsedMs: t,
  };
}

/** Marcos sonoros da sessão (qualquer modo) dentro de [fromMs, toMs). */
export function planBoundaries(plan, fromMs, toMs) {
  if (plan.mode !== 'rounds') return boundariesBetween(plan.cycle, fromMs, toMs, plan.totalCycles);
  const out = [];
  if (plan.cycle.cycleMs === 0) return out;
  const r0 = Math.max(0, Math.floor(fromMs / plan.roundMs));
  for (let r = r0; r < plan.rounds && r * plan.roundMs < toMs; r++) {
    const off = r * plan.roundMs;
    for (const b of boundariesBetween(plan.cycle, fromMs - off, toMs - off, plan.strokes)) {
      const last = r === plan.rounds - 1;
      if (b.phase.key === 'end') {
        if (last) out.push({ atMs: off + b.atMs, phase: b.phase });
        else if (plan.restMs > 0) out.push({ atMs: off + b.atMs, phase: REST });
      } else {
        out.push({ atMs: off + b.atMs, phase: b.phase, roundStart: b.atMs === 0 });
      }
    }
  }
  return out.sort((a, b) => a.atMs - b.atMs);
}

export const PRESETS = [
  { id: 'kapalabhati', name: 'Kapalabhati 0,1 · 0,2 (200 golpes/min)', inhale: 2, holdIn: 0, exhale: 1, holdOut: 0,
    exhaleFirst: true, session: { mode: 'rounds', strokes: 30, restDs: 300, rounds: 3 },
    note: 'Expiração ativa de 0,1 s e inspiração passiva de 0,2 s. 3 rodadas de 30 golpes com 30 s de recuperação; ajuste à turma.' },
  { id: 'kapalabhati-lento', name: 'Kapalabhati iniciante 0,2 · 0,8 (60 golpes/min)', inhale: 8, holdIn: 0, exhale: 2, holdOut: 0,
    exhaleFirst: true, session: { mode: 'rounds', strokes: 20, restDs: 300, rounds: 3 },
    note: 'Um golpe por segundo, para aprender o movimento abdominal antes de acelerar.' },
  { id: 'bhastrika', name: 'Bhastrika 0,3 · 0,3 (100 respirações/min)', inhale: 3, holdIn: 0, exhale: 3, holdOut: 0,
    inhaleCue: true, session: { mode: 'rounds', strokes: 20, restDs: 300, rounds: 3 },
    note: 'Inspiração e expiração ativas e iguais, de 0,3 s. 3 rodadas de 20 respirações com 30 s de recuperação; ajuste à turma.' },
  { id: 'bhastrika-lento', name: 'Bhastrika iniciante 0,6 · 0,6 (50 respirações/min)', inhale: 6, holdIn: 0, exhale: 6, holdOut: 0,
    inhaleCue: true, session: { mode: 'rounds', strokes: 10, restDs: 300, rounds: 3 },
    note: 'Ritmo mais lento para aprender o fole: inspirar e expirar com a mesma força. 3 rodadas de 10 com 30 s de recuperação.' },
  { id: 'coerencia', name: 'Coerência cardíaca 5,5 · 5,5', inhale: 55, holdIn: 0, exhale: 55, holdOut: 0,
    note: '≈ 5,45 respirações/min, ritmo usado em biofeedback de VFC.' },
  { id: 'caixa', name: 'Respiração quadrada 4 · 4 · 4 · 4', inhale: 40, holdIn: 40, exhale: 40, holdOut: 40,
    note: 'Quatro fases iguais.' },
  { id: '478', name: '4 · 7 · 8', inhale: 40, holdIn: 70, exhale: 80, holdOut: 0,
    note: 'Expiração longa com retenção.' },
  { id: 'relax', name: 'Expiração alongada 4 · 6', inhale: 40, holdIn: 0, exhale: 60, holdOut: 0,
    note: 'Expiração 50% mais longa que a inspiração.' },
  { id: 'ressonante6', name: 'Ressonante 6 rpm · 4,5 · 5,5', inhale: 45, holdIn: 0, exhale: 55, holdOut: 0,
    note: 'Exatamente 6 respirações/min, com expiração mais longa.' },
];
