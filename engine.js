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
  { key: 'inhale', label: 'Inspire' },
  { key: 'holdIn', label: 'Segure (cheio)' },
  { key: 'exhale', label: 'Expire' },
  { key: 'holdOut', label: 'Segure (vazio)' },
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

/** Lista de fases ativas (duração > 0) com início e fim em ms dentro do ciclo. */
export function buildCycle(pattern) {
  const out = [];
  let t = 0;
  for (const p of PHASES) {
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

export const PRESETS = [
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
