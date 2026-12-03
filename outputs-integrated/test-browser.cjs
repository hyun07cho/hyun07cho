const { chromium } = require('playwright');
const assert = require('assert');
const URL = 'file://' + require('path').resolve(__dirname, 'index.html');
const SHOT = process.argv[2] || require('os').tmpdir();
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const req = []; p.on('request', r => { if (!r.url().startsWith('file:')) req.push(r.url()); });
  let n = 0; const ok = (m) => console.log('PASS', ++n, m);
  await p.goto(URL);
  assert.strictEqual(await p.inputValue('#cap'), '10'); assert.strictEqual(await p.locator('#jobs-body tr').count(), 3);
  assert.deepStrictEqual(await p.$$eval('#jobs-body tr', rs => rs.map(r => [...r.querySelectorAll('input[type=text]')].map(i => i.value).join('/'))), ['A/6/30', 'B/5/24', 'C/5/24']); ok('file:// 직접 열기, 기본 예제 A6/30 B5/24 C5/24');
  assert.ok((await p.textContent('#res-dp')).includes('정답을 미리 공개하지 않습니다')); assert.ok(!(await p.textContent('#res-dp')).includes('48')); ok('DP 정답 사전 비공개');
  // 직접 선택 A+B 초과
  await p.check('[data-sel="0"]'); await p.check('[data-sel="1"]');
  assert.ok((await p.textContent('#live-time')).includes('11')); assert.ok(await p.isVisible('#live-alert')); assert.ok((await p.textContent('#live-left')).includes('-1')); ok('A+B 11시간 초과 경고');
  assert.ok((await p.textContent('#res-mine')).includes('무효')); ok('내 선택 카드에 무효 표시');
  // 탐욕 실행이 내 선택을 덮어쓰지 않음
  await p.click('#run-greedy');
  assert.ok((await p.textContent('#res-greedy [data-k=list]')) === 'A'); assert.ok((await p.textContent('#res-greedy [data-k=sum]')).includes('30점'));
  assert.strictEqual(await p.textContent('#res-mine [data-k=list]'), 'A + B'); assert.ok(await p.isChecked('[data-sel="0"]') && await p.isChecked('[data-sel="1"]')); ok('세 결과 분리, 탐욕 A·30점, 내 선택 유지');
  // DP 한 칸씩
  assert.ok((await p.textContent('#dp-progress')).includes('0 / 33'));
  await p.click('#dp-next'); assert.ok((await p.textContent('#dp-progress')).includes('1 / 33'));
  assert.strictEqual(await p.locator('#dp-table td.cur').count(), 1); assert.ok((await p.textContent('#dp-explain')).includes('시간 부족')); ok('다음 단계 = 1칸, 현재 칸 1개, 시간 부족 표시');
  assert.strictEqual(await p.locator('#dp-table tbody tr:nth-child(2) td:not(.empty)').count(), 1); ok('i=1 행에 채워진 칸 1개뿐');
  for (let k = 0; k < 6; k++) await p.click('#dp-next'); // 7칸 -> i=1,w=6 (넣을 수 있음)
  assert.ok((await p.textContent('#dp-explain')).includes('이전 행')); ok('넣을 수 있는 칸: 참조 칸 설명 (7/33)');
  assert.ok(await p.locator('#dp-table td.ref2').count() === 1 && await p.locator('#dp-table td.ref1').count() === 1); ok('위 칸/이전 행 참조 칸 강조');
  await p.screenshot({ path: SHOT + '/mid.png', fullPage: true });
  // 입력 변경 -> 초기화
  await p.fill('[data-i="0"][data-f="value"]', '31');
  assert.ok((await p.textContent('#dp-progress')).includes('0 / 33')); assert.ok(await p.isVisible('#res-greedy .pending')); ok('입력 변경 시 DP·탐욕 초기화');
  await p.fill('[data-i="0"][data-f="value"]', '30');
  // 끝까지 실행
  await p.click('#dp-run');
  const bt = await p.textContent('#dp-backtrack'); assert.ok(bt.includes('B + C') && bt.includes('48점')); assert.ok((await p.textContent('#res-dp [data-k=list]')) === 'B + C'); assert.ok(await p.locator('#dp-table td.path').count() >= 4); ok('DP 최적 B+C·48점, 역추적 경로 강조');
  await p.screenshot({ path: SHOT + '/done.png', fullPage: true });
  await p.click('#dp-reset'); assert.ok((await p.textContent('#dp-progress')).includes('0 / 33')); ok('초기화');
  // 프리셋
  for (const [cap, g, d] of [['10', 'A·30', 'B + C·48'], ['4', '없음·0', '없음·0'], ['16', 'A + B + C·78', 'A + B + C·78'], ['0', '없음·0', '없음·0']]) {
    await p.click(`[data-preset="${cap}"]`); await p.click('#run-greedy'); await p.click('#dp-run');
    const gl = await p.textContent('#res-greedy [data-k=list]'), gs = await p.textContent('#res-greedy [data-k=sum]'), dl = await p.textContent('#res-dp [data-k=list]'), ds = await p.textContent('#res-dp [data-k=sum]');
    const gv = gs.match(/총점 (\d+)점/)[1], dv = ds.match(/총점 (\d+)점/)[1];
    assert.strictEqual(gl + '·' + gv, g, 'greedy ' + cap); assert.strictEqual(dl + '·' + dv, d, 'dp ' + cap);
  } ok('프리셋 4개 (10/4/16/0시간) 탐욕·DP 값 일치');
  // 잘못된 입력
  await p.fill('#cap', '31'); assert.ok((await p.textContent('#errors')).includes('30 이하')); assert.ok(await p.isDisabled('#run-greedy'));
  for (const [v, msg] of [['', '빈칸'], ['-2', '음수'], ['2.5', '소수'], ['abc', '숫자만'], ['0', '1 이상']]) {
    await p.fill('[data-i="0"][data-f="time"]', v); assert.ok((await p.textContent('#errors')).includes(msg), v + ' ' + msg);
  } ok('잘못된 입력 오류 표시 (빈칸/음수/소수/문자/0시간/가용 31)');
  await p.fill('[data-i="0"][data-f="time"]', '0'); assert.ok(await p.isDisabled('#dp-next')); ok('0시간 작업은 보정되지 않고 오류');
  // 추가/삭제
  await p.click('[data-preset="10"]'); for (let k = 0; k < 7; k++) await p.click("#add-job");
  assert.strictEqual(await p.locator('#jobs-body tr').count(), 10); assert.ok(await p.isDisabled('#add-job'));
  await p.click('#jobs-body tr:last-child .del'); assert.strictEqual(await p.locator('#jobs-body tr').count(), 9); ok('작업 추가(최대 10)·삭제');
  // 운영자 모드
  await p.click('#tab-op'); assert.ok(await p.isVisible('#panel-op')); assert.ok(!(await p.isVisible('#panel-basic')));
  assert.ok((await p.textContent('#panel-op')).includes('한 대의 GPU를 가정한 운영 의사결정 시뮬레이터'));
  await p.click('#op-run'); const run = await p.textContent('#op-run-box'); assert.ok(run.includes('결제 정산') && run.includes('추천모델')); assert.ok((await p.textContent('#op-defer-box')).includes('보류'));
  assert.ok((await p.textContent('#op-sum')).includes('사용 8시간') && (await p.textContent('#op-sum')).includes('88점')); ok('운영자: 필수 확보 후 DP, 실행/미룸/보류 이유, 사용 8h·88점');
  await p.screenshot({ path: SHOT + '/op.png', fullPage: true });
  await p.click('#op-demo-over'); await p.click('#op-run'); const w = await p.textContent('#op-warn'); assert.ok(w.includes('실행 가능한 계획이 없습니다') && w.includes('초과')); ok('운영자: 필수 작업 초과 경고와 원인');
  await p.click('#tab-basic'); assert.ok(await p.isVisible('#panel-basic')); ok('탭 전환');
  assert.deepStrictEqual(errs, [], 'console errors: ' + errs); assert.deepStrictEqual(req, [], 'external requests: ' + req); ok('콘솔 오류 0, 외부 요청 0');
  await b.close(); console.log('ALL', n, 'BROWSER CHECKS PASSED');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
