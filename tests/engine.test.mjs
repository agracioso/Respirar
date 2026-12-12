import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSeconds, formatDs, buildCycle, breathsPerMinute, cyclesForMinutes,
  stateAt, boundariesBetween } from '../engine.js';

test('converte texto em décimos de segundo', () => {
  assert.equal(parseSeconds('5,5'), 55);
  assert.equal(parseSeconds('5.5'), 55);
  assert.equal(parseSeconds('4'), 40);
  assert.equal(parseSeconds('0,1'), 1);
  assert.equal(parseSeconds('5,55'), 56); // arredonda ao décimo
  assert.equal(parseSeconds('999'), 600); // limite de 60 s
  assert.equal(parseSeconds('abc'), null);
  assert.equal(formatDs(55), '5,5');
  assert.equal(formatDs(7), '0,7');
});

test('ciclo e frequência sem erro de ponto flutuante', () => {
  const p = { inhale: 1, holdIn: 2, exhale: 0, holdOut: 0 }; // 0,1 + 0,2
  assert.equal(buildCycle(p).cycleMs, 300);
  const c = { inhale: 55, holdIn: 0, exhale: 55, holdOut: 0 };
  assert.equal(buildCycle(c).phases.length, 2);
  assert.ok(Math.abs(breathsPerMinute(c) - 60 / 11) < 1e-12);
  assert.equal(breathsPerMinute({ inhale: 45, holdIn: 0, exhale: 55, holdOut: 0 }), 6);
  assert.equal(cyclesForMinutes(c, 5), 28); // 300 s / 11 s = 27,3 -> 28
});

test('estado ao longo do tempo, sem deriva após muitos ciclos', () => {
  const cyc = buildCycle({ inhale: 43, holdIn: 7, exhale: 61, holdOut: 9 }); // 12,0 s
  let s = stateAt(cyc, 0);
  assert.equal(s.phase.key, 'inhale'); assert.equal(s.remainingDs, 43);
  s = stateAt(cyc, 4299);
  assert.equal(s.phase.key, 'inhale'); assert.equal(s.remainingDs, 1);
  s = stateAt(cyc, 4300);
  assert.equal(s.phase.key, 'holdIn'); assert.equal(s.remainingDs, 7);
  // ciclo 1000: tudo deve continuar alinhado ao décimo
  s = stateAt(cyc, 1000 * 12000 + 5000 + 50);
  assert.equal(s.cycleIndex, 1000); assert.equal(s.phase.key, 'exhale');
  assert.equal(s.remainingMs, 11100 - 5050);
});

test('fim da sessão e marcos para o áudio', () => {
  const cyc = buildCycle({ inhale: 40, holdIn: 0, exhale: 60, holdOut: 0 });
  assert.equal(stateAt(cyc, 30000, 3).done, true);
  assert.equal(stateAt(cyc, 29999, 3).done, false);
  const b = boundariesBetween(cyc, 0, 30001, 3);
  assert.deepEqual(b.map((x) => x.atMs), [0, 4000, 10000, 14000, 20000, 24000, 30000]);
  assert.equal(b.at(-1).phase.key, 'end');
});

import { buildPlan, planAt, planBoundaries } from '../engine.js';

test('Kapalabhati: começa pela expiração de 0,1 s', () => {
  const plan = buildPlan({ inhale: 2, holdIn: 0, exhale: 1, holdOut: 0 },
    { exhaleFirst: true, mode: 'rounds', strokes: 30, restDs: 300, rounds: 3 });
  assert.equal(plan.cycle.cycleMs, 300);
  assert.equal(plan.fast, true);
  assert.deepEqual(plan.cycle.phases.map((p) => [p.key, p.startMs, p.endMs]),
    [['exhale', 0, 100], ['inhale', 100, 300]]);
  assert.equal(plan.totalMs, 3 * (9000 + 30000) - 30000); // sem recuperação no fim
  let s = planAt(plan, 50);   assert.equal(s.phase.key, 'exhale'); assert.equal(s.stroke, 0);
  s = planAt(plan, 150);      assert.equal(s.phase.key, 'inhale');
  s = planAt(plan, 8950);     assert.equal(s.stroke, 29);
  s = planAt(plan, 9000);     assert.equal(s.phase.key, 'rest'); assert.equal(s.remainingDs, 300);
  s = planAt(plan, 39000);    assert.equal(s.round, 1); assert.equal(s.phase.key, 'exhale'); assert.equal(s.stroke, 0);
  // golpe 1000 de uma sessão longa continua alinhado ao décimo
  const long = buildPlan({ inhale: 2, holdIn: 0, exhale: 1, holdOut: 0 },
    { exhaleFirst: true, mode: 'rounds', strokes: 2000, restDs: 0, rounds: 1 });
  s = planAt(long, 1000 * 300 + 99); assert.equal(s.stroke, 1000); assert.equal(s.phase.key, 'exhale');
  s = planAt(long, 1000 * 300 + 100); assert.equal(s.phase.key, 'inhale');
  assert.equal(planAt(plan, plan.totalMs).done, true);
});

test('Kapalabhati: marcos sonoros por golpe, recuperação e fim', () => {
  const plan = buildPlan({ inhale: 2, holdIn: 0, exhale: 1, holdOut: 0 },
    { exhaleFirst: true, mode: 'rounds', strokes: 3, restDs: 10, rounds: 2 });
  const b = planBoundaries(plan, 0, plan.totalMs + 1);
  assert.deepEqual(b.map((x) => `${x.atMs}:${x.phase.key}`), [
    '0:exhale', '100:inhale', '300:exhale', '400:inhale', '600:exhale', '700:inhale',
    '900:rest',
    '1900:exhale', '2000:inhale', '2200:exhale', '2300:inhale', '2500:exhale', '2600:inhale',
    '2800:end',
  ]);
});
