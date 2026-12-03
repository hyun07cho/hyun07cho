const assert = require('assert');
const A = require('./algorithm.js');
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('  ok -', name); };
const J = (arr) => arr.map(([name, time, value], index) => ({ name, time, value, index }));
const ABC = J([['A', 6, 30], ['B', 5, 24], ['C', 5, 24]]);

t('10시간: 탐욕 A·30, DP B+C·48', () => {
  const g = A.greedy(ABC, 10), d = A.solveDP(ABC, 10);
  assert.deepStrictEqual(g.names, ['A']); assert.strictEqual(g.value, 30);
  assert.deepStrictEqual(d.names, ['B', 'C']); assert.strictEqual(d.value, 48);
});
t('4시간: 없음·0', () => { const g = A.greedy(ABC, 4), d = A.solveDP(ABC, 4); assert.strictEqual(g.value, 0); assert.strictEqual(d.value, 0); assert.strictEqual(d.names.length, 0); });
t('16시간: A+B+C·78', () => { const d = A.solveDP(ABC, 16), g = A.greedy(ABC, 16); assert.deepStrictEqual(d.names, ['A', 'B', 'C']); assert.strictEqual(d.value, 78); assert.strictEqual(g.value, 78); });
t('0시간: 없음·0 (0을 1로 보정하지 않음)', () => { const d = A.solveDP(ABC, 0); assert.strictEqual(d.value, 0); assert.strictEqual(d.names.length, 0); assert.strictEqual(d.model.table[0].length, 1); });
t('10시간 8개 조합 전수 확인', () => {
  const { best, all } = A.bruteForce(ABC, 10);
  assert.strictEqual(all.length, 8);
  const exp = { '': [0, 0], A: [6, 30], B: [5, 24], C: [5, 24], 'A,B': [11, 54], 'A,C': [11, 54], 'B,C': [10, 48], 'A,B,C': [16, 78] };
  all.forEach(e => { const k = e.names.join(','); assert.deepStrictEqual([e.time, e.value], exp[k], k); assert.strictEqual(e.valid, e.time <= 10); });
  assert.strictEqual(best.value, 48); assert.deepStrictEqual(best.names, ['B', 'C']);
});
t('A+B 직접 선택(11시간) 초과 경고', () => { const e = A.evaluateSelection(ABC, [0, 1], 10); assert.strictEqual(e.time, 11); assert.strictEqual(e.valid, false); assert.strictEqual(e.over, 1); assert.strictEqual(e.remaining, -1); });
t('역추적 결과: 중복 없음, 시간·점수 합 일치', () => {
  const d = A.solveDP(ABC, 10); assert.strictEqual(new Set(d.indices).size, d.indices.length);
  assert.strictEqual(d.indices.reduce((s, i) => s + ABC[i].time, 0), d.time); assert.strictEqual(d.indices.reduce((s, i) => s + ABC[i].value, 0), d.value);
  assert.strictEqual(d.value, d.model.table[3][10]); assert.deepStrictEqual(d.path[0], [3, 10]); assert.deepStrictEqual(d.path[d.path.length - 1][0], 0);
});
t('동점이면 현재 작업 제외 / 시간 부족 표시', () => {
  const m = A.buildDP(J([['X', 2, 5], ['Y', 2, 5]]), 2); const s = m.steps.find(x => x.i === 2 && x.w === 2);
  assert.strictEqual(s.skip, 5); assert.strictEqual(s.take, 5); assert.strictEqual(s.chosen, false);
  assert.strictEqual(m.steps.find(x => x.i === 1 && x.w === 1).fits, false);
});
t('탐욕: 동률은 입력 순서, 안 맞으면 건너뜀', () => {
  const g = A.greedy(J([['P', 3, 6], ['Q', 5, 10], ['R', 4, 8]]), 8); assert.deepStrictEqual(g.log.map(l => l.index), [0, 1, 2]);
  assert.deepStrictEqual(g.names, ['P', 'Q']); assert.strictEqual(g.log[2].taken, false);
});
t('무작위 200건: DP == 완전탐색, 역추적 일관', () => {
  let seed = 12345; const r = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let k = 0; k < 200; k++) {
    const n = 1 + r(10), W = r(31), jobs = J(Array.from({ length: n }, (_, i) => ['J' + i, 1 + r(30), r(60)]));
    const d = A.solveDP(jobs, W), b = A.bruteForce(jobs, W).best;
    assert.strictEqual(d.value, b.value); assert.ok(d.valid); assert.ok(A.greedy(jobs, W).value <= d.value);
    assert.strictEqual(d.indices.reduce((s, i) => s + jobs[i].value, 0), d.value);
  }
});
t('입력 검증: 빈칸·음수·소수·범위 초과', () => {
  const bad = (time, value, cap) => A.validateInput([{ name: 'a', time, value }], cap);
  assert.ok(bad('', '1', '5').errors.length); assert.ok(bad('-1', '1', '5').errors.length); assert.ok(bad('1.5', '1', '5').errors.length);
  assert.ok(bad('0', '1', '5').errors.length); assert.ok(bad('31', '1', '5').errors.length); assert.ok(bad('1', '-3', '5').errors.length);
  assert.ok(bad('1', '1', '31').errors.length); assert.ok(bad('1', '1', '').errors.length); assert.ok(bad('1', '1', '2.5').errors.length);
  assert.ok(bad('abc', '1', '5').errors.length);
  assert.ok(bad('1', '0', '0').ok); assert.ok(A.validateInput([], '5').errors.length);
  assert.ok(A.validateInput(Array.from({ length: 11 }, () => ({ name: 'a', time: 1, value: 1 })), '5').errors.length);
});
t('운영자: 필수 먼저, 나머지 DP / 필수 초과 시 계획 없음', () => {
  const jobs = J([['R', 2, 30], ['F1', 4, 40], ['F2', 3, 27], ['F3', 1, 6], ['H', 1, 99]]);
  jobs[0].status = 'required'; jobs[1].status = 'free'; jobs[2].status = 'free'; jobs[3].status = 'free'; jobs[4].status = 'hold';
  const p = A.operatorPlan(jobs, 6); assert.ok(p.feasible); assert.strictEqual(p.reqTime, 2);
  assert.deepStrictEqual(p.run.map(j => j.name), ['R', 'F1']); assert.strictEqual(p.score, 70); assert.strictEqual(p.remaining, 0);
  assert.ok(p.deferred.some(d => d.job.name === 'H' && /보류/.test(d.reason)));
  jobs[1].status = 'required'; jobs[2].status = 'required';
  const q = A.operatorPlan(jobs, 6); assert.strictEqual(q.feasible, false); assert.strictEqual(q.over, 3);
});
console.log('\n' + pass + ' tests passed');
