// 브라우저 테스트: index.html 을 file:// 로 직접 열어 확인 (playwright 필요)
const { chromium } = require('playwright');
const assert = require('assert');
const URL = 'file://' + require('path').resolve(__dirname, 'index.html');
const SHOT = process.argv[2] || require('os').tmpdir();
const A = require('./algorithm.js');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const ext = []; p.on('request', r => { if (!r.url().startsWith('file:')) ext.push(r.url()); });
  let n = 0; const ok = (m) => console.log('PASS', ++n, m);
  const names = (id) => p.getAttribute(`#res-${id} [data-k=list]`, 'data-names');
  const val = (id) => p.textContent(`#res-${id} [data-k=value]`);
  await p.goto(URL);
  assert.strictEqual(await p.inputValue('#cap'), '10');
  assert.deepStrictEqual(await p.$$eval('#jobs-body tr', rs => rs.map(r => [...r.querySelectorAll('input')].map(i => i.value).join('/'))), ['작업 A/6/30', '작업 B/5/24', '작업 C/5/24']);
  ok('file:// 직접 열기, 기본 예제 A 6h/30, B 5h/24, C 5h/24, 용량 10');
  assert.ok(await p.isHidden('#guide-body')); await p.click('#guide-toggle'); assert.ok(await p.isVisible('#guide-body')); await p.click('#guide-btn'); assert.ok(await p.isHidden('#guide-body')); ok('가이드 접기/펼치기 (카드·헤더 버튼)');
  // 첫 화면: 탐욕은 즉시 A·30, DP는 정답 비공개
  assert.strictEqual(await names('greedy'), '작업 A'); assert.strictEqual(await val('greedy'), '30');
  assert.strictEqual(await names('mine'), ''); assert.ok((await p.textContent('#res-dp')).includes('계산 진행 중')); assert.ok(!(await p.textContent('#res-dp')).includes('48')); ok('세 결과 분리, 탐욕 A·30, DP 정답 사전 비공개');
  await p.screenshot({ path: SHOT + '/first.png', fullPage: true });
  // 직접 선택 A+B
  await p.check('[data-sel="0"]'); await p.check('[data-sel="1"]');
  assert.ok((await p.textContent('#live-time')).includes('11 / 10')); assert.ok((await p.textContent('#live-left')).includes('-1')); assert.ok(await p.isVisible('#live-alert')); assert.ok((await p.textContent('#sel-badge')).includes('한도 초과')); ok('A+B 11시간 초과 경고');
  assert.ok((await p.textContent('#res-mine')).includes('무효')); assert.strictEqual(await names('mine'), '작업 A|작업 B'); assert.strictEqual(await names('greedy'), '작업 A'); ok('내 선택은 무효로 구분, 탐욕 결과는 덮어쓰지 않음');
  // DP 단계
  assert.ok((await p.textContent('#dp-progress')).includes('0 / 33')); assert.ok(await p.isDisabled('#dp-prev'));
  await p.click('#dp-next'); assert.ok((await p.textContent('#dp-progress')).includes('1 / 33'));
  assert.strictEqual(await p.locator('#dp-table td.cur').count(), 1); assert.ok((await p.textContent('#dp-explain')).includes('시간 부족')); ok('다음 단계 = 1칸, 현재 칸 1개, 시간 부족');
  assert.strictEqual(await p.locator('#dp-table tbody tr:nth-child(2) td:not(.empty)').count(), 1); ok('i=1 행은 채워진 칸 1개뿐');
  for (let k = 0; k < 6; k++) await p.click('#dp-next');
  assert.ok((await p.textContent('#dp-explain')).includes('dp[0][0]')); assert.strictEqual(await p.locator('#dp-table td.ref1').count(), 1); assert.strictEqual(await p.locator('#dp-table td.ref2').count(), 1); ok('7칸째: 위 칸(노랑)/이전 행 참조 칸(초록) 강조, 설명에 값 표시');
  await p.click('#dp-prev'); assert.ok((await p.textContent('#dp-progress')).includes('6 / 33')); ok('이전 단계');
  assert.ok((await p.textContent('#bt-log')).includes('계산이 완료되면')); ok('완료 전 역추적 비공개');
  await p.screenshot({ path: SHOT + '/mid.png', fullPage: true });
  // 입력 변경 -> 초기화
  await p.fill('[data-i="0"][data-f="value"]', '31'); assert.ok((await p.textContent('#dp-progress')).includes('0 / 33')); assert.ok((await p.textContent('#res-dp')).includes('계산 진행 중')); ok('입력 변경 시 진행 상태 초기화');
  await p.fill('[data-i="0"][data-f="value"]', '30');
  // 전체 실행
  await p.click('#dp-run'); assert.strictEqual(await names('dp'), '작업 B|작업 C'); assert.strictEqual(await val('dp'), '48');
  assert.ok((await p.textContent('#bt-final')).includes('총점 48점')); assert.strictEqual(await p.locator('#bt-log [data-pick="1"]').count(), 2); assert.ok(await p.locator('#dp-table td.path').count() >= 4);
  assert.ok((await p.textContent('#insight-diff')).includes('18점')); ok('DP 최적 B+C·48, 역추적 로그·경로 강조, 탐욕과 18점 차이');
  await p.screenshot({ path: SHOT + '/done.png', fullPage: true });
  await p.click('#dp-reset'); assert.ok((await p.textContent('#dp-progress')).includes('0 / 33')); assert.ok((await p.textContent('#res-dp')).includes('계산 진행 중')); ok('초기화');
  // 자동 재생
  await p.click('#dp-play'); await p.waitForFunction(() => /33 \/ 33/.test(document.getElementById('dp-progress').textContent), null, { timeout: 20000 }); assert.strictEqual(await names('dp'), '작업 B|작업 C'); ok('자동 재생이 끝까지 진행');
  // 프리셋 4+1
  for (const [key, cap, g, gv, d, dv] of [['10', 10, '작업 A', '30', '작업 B|작업 C', '48'], ['4', 4, '', '0', '', '0'], ['16', 16, '작업 A|작업 B|작업 C', '78', '작업 A|작업 B|작업 C', '78'], ['0', 0, '', '0', '', '0']]) {
    await p.click(`[data-preset="${key}"]`); assert.strictEqual(await p.inputValue('#cap'), String(cap)); await p.click('#dp-run');
    assert.strictEqual(await names('greedy'), g, 'greedy ' + key); assert.strictEqual(await val('greedy'), gv); assert.strictEqual(await names('dp'), d, 'dp ' + key); assert.strictEqual(await val('dp'), dv);
  } ok('프리셋 용량 10/4/16/0 : 탐욕·DP 값 일치');
  await p.click('[data-preset="ext"]'); await p.click('#dp-run');
  const E = A.validateInput([['작업 A', 6, 30], ['작업 B', 5, 24], ['작업 C', 5, 24], ['작업 D', 4, 20], ['작업 E', 3, 13], ['작업 F', 2, 9]].map(([name, time, value]) => ({ name, time, value })), 15);
  assert.strictEqual(await p.locator('#jobs-body tr').count(), 6); assert.strictEqual(await val('dp'), String(A.bruteForce(E.jobs, 15).best.value)); ok('확장 시나리오(6개, 용량 15): DP 값 = 완전탐색 값');
  // 잘못된 입력
  await p.click('[data-preset="10"]'); await p.fill('#cap', '31'); assert.ok((await p.textContent('#errors')).includes('30 이하')); assert.ok(await p.isDisabled('#dp-run')); assert.ok(await p.isDisabled('#dp-next'));
  for (const [v, msg] of [['', '빈칸'], ['-2', '음수'], ['2.5', '소수'], ['abc', '숫자만'], ['0', '1 이상']]) { await p.fill('[data-i="0"][data-f="time"]', v); assert.ok((await p.textContent('#errors')).includes(msg), v + msg); }
  ok('잘못된 입력 오류 (빈칸·음수·소수·문자·0시간·가용 31), 계산 버튼 비활성, 0을 1로 보정 안 함');
  await p.fill('#cap', '10'); await p.fill('[data-i="0"][data-f="time"]', '6');
  for (let k = 0; k < 7; k++) await p.click('#add-job'); assert.strictEqual(await p.locator('#jobs-body tr').count(), 10); assert.ok(await p.isDisabled('#add-job'));
  await p.click('#jobs-body tr:last-child .del'); assert.strictEqual(await p.locator('#jobs-body tr').count(), 9); ok('작업 추가(최대 10)·삭제');
  // 운영자
  await p.click('#tab-op'); assert.ok(await p.isVisible('#panel-op')); assert.ok(await p.isHidden('#panel-basic')); assert.ok((await p.textContent('#panel-op')).includes('한 대의 GPU를 가정한 운영 의사결정 시뮬레이터'));
  await p.click('#op-run'); const run = await p.textContent('#op-run-box'); assert.ok(run.includes('결제 정산') && run.includes('추천모델')); assert.ok((await p.textContent('#op-defer-box')).includes('보류'));
  const sum = await p.textContent('#op-sum'); assert.ok(sum.includes('사용 8시간') && sum.includes('88점')); ok('운영자: 필수 먼저 확보 후 DP, 실행/미룸/보류 이유, 8h·88점');
  assert.ok((await p.textContent('#panel-op')).includes('여러 GPU') ); await p.screenshot({ path: SHOT + '/op.png', fullPage: true });
  await p.click('#op-demo-over'); await p.click('#op-run'); const w = await p.textContent('#op-warn'); assert.ok(w.includes('실행 가능한 계획이 없습니다') && w.includes('11시간') && w.includes('초과')); ok('운영자: 필수 작업 초과 경고와 원인');
  await p.click('#tab-basic'); assert.ok(await p.isVisible('#panel-basic')); ok('탭 전환');
  assert.deepStrictEqual(errs, [], '콘솔 오류: ' + errs); assert.deepStrictEqual(ext, [], '외부 요청: ' + ext); ok('콘솔 오류 0, 외부 요청 0');
  // 모바일 폭
  await p.setViewportSize({ width: 390, height: 800 }); await p.screenshot({ path: SHOT + '/mobile.png', fullPage: true });
  const ovf = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); console.log('INFO 모바일 가로 넘침(px):', ovf);
  await b.close(); console.log('ALL', n, 'BROWSER CHECKS PASSED');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
