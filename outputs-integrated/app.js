(function () {
  'use strict';
  var A = window.OptiPack;
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  var BASE_JOBS = function () { return [
    { name: '작업 A', desc: '이미지 추론 배치', time: '6', value: '30' },
    { name: '작업 B', desc: '모델 파인튜닝', time: '5', value: '24' },
    { name: '작업 C', desc: '영상 객체 탐지', time: '5', value: '24' }]; };
  // 데이터센터 확장 시나리오: 팀이 만든 가상 데이터 (6개 작업, 용량 15)
  var EXT_JOBS = function () { return BASE_JOBS().concat([
    { name: '작업 D', desc: '음성 인식 서빙', time: '4', value: '20' },
    { name: '작업 E', desc: '추천 임베딩 갱신', time: '3', value: '13' },
    { name: '작업 F', desc: '로그 이상 탐지', time: '2', value: '9' }]); };
  var PRESETS = [
    { key: '10', cap: '10', jobs: BASE_JOBS, label: '기본 예제 (용량 10 · 탐욕법 한계)' },
    { key: '4', cap: '4', jobs: BASE_JOBS, label: '테스트: 용량 4 (선택 불가)' },
    { key: '16', cap: '16', jobs: BASE_JOBS, label: '테스트: 용량 16 (전체 선택)' },
    { key: '0', cap: '0', jobs: BASE_JOBS, label: '테스트: 용량 0 (경계 조건)' },
    { key: 'ext', cap: '15', jobs: EXT_JOBS, label: '데이터센터 확장 시나리오 (6개 작업, 용량 15)' }];
  var state = { cap: '10', jobs: BASE_JOBS(), selected: [], dp: null, step: 0 };
  var timer = null;

  function check() { return A.validateInput(state.jobs, state.cap); }
  function lab(i, jobs) { var j = (jobs || state.jobs)[i]; var n = String(j.name).trim(); return j.desc ? n + ' (' + j.desc + ')' : n; }
  function stopPlay() { if (timer) { clearInterval(timer); timer = null; } $('dp-play').textContent = '자동 재생 ▶▶'; }
  function resetCalc() { stopPlay(); state.dp = null; state.step = 0; }

  /* ---------- 입력 표 ---------- */
  function buildJobRows() {
    var body = $('jobs-body'); body.textContent = '';
    state.jobs.forEach(function (j, i) {
      function inp(f) {
        var el = h('input', { type: 'text', autocomplete: 'off', 'data-i': i, 'data-f': f, 'aria-label': '작업 ' + (i + 1) + ' ' + f }); el.value = j[f];
        el.addEventListener('input', function () { j[f] = el.value; onInput(); }); return el;
      }
      body.appendChild(h('tr', {}, [h('td', { text: String(i + 1) }), h('td', {}, [inp('name')]), h('td', {}, [inp('time')]), h('td', {}, [inp('value')]),
        h('td', { class: 'ratio', 'data-ratio': i }), h('td', {}, [h('button', { class: 'del', 'aria-label': '작업 ' + (i + 1) + ' 삭제', text: '삭제', onclick: function () { removeJob(i); } })])]));
    });
    $('job-title').textContent = '대기 중인 AI 연산 작업 (' + state.jobs.length + '/10개)';
    $('add-job').disabled = state.jobs.length >= 10;
  }
  function removeJob(i) {
    state.jobs.splice(i, 1);
    state.selected = state.selected.filter(function (k) { return k !== i; }).map(function (k) { return k > i ? k - 1 : k; });
    resetCalc(); buildJobRows(); renderAll();
  }
  function onInput() { resetCalc(); renderAll(); }
  function markInvalid(res) {
    document.querySelectorAll('#panel-basic input[type=text]').forEach(function (el) { el.classList.remove('invalid'); });
    res.errors.forEach(function (e) {
      var el = e.scope === 'cap' ? $('cap') : e.scope === 'job' ? document.querySelector('[data-i="' + e.index + '"][data-f="' + e.field + '"]') : null;
      if (el) el.classList.add('invalid');
    });
    state.jobs.forEach(function (j, i) {
      var t = A.parseIntField(j.time, 1, 30, ''), v = A.parseIntField(j.value, 0, null, ''), c = document.querySelector('[data-ratio="' + i + '"]');
      if (c) { c.textContent = ''; c.appendChild(h('span', { text: (t.error || v.error) ? '-' : (v.value / t.value).toFixed(2) })); }
    });
  }
  function renderErrors(ul, res) { ul.textContent = ''; res.errors.forEach(function (e) { ul.appendChild(h('li', { text: e.message })); }); }

  /* ---------- 2. 직접 선택 ---------- */
  function buildSelectList(res) {
    var box = $('select-list'); box.textContent = '';
    if (!res.ok) { box.appendChild(h('div', { class: 'pending', text: '입력 오류를 먼저 고치면 선택할 수 있습니다.' })); return; }
    res.jobs.forEach(function (j, i) {
      var cb = h('input', { type: 'checkbox', 'data-sel': i, 'aria-label': lab(i) + ' 선택' }); cb.checked = state.selected.indexOf(i) !== -1;
      var row = h('label', { class: 'selitem' + (cb.checked ? ' on' : '') }, [cb,
        h('span', { class: 't' }, [h('b', { text: '[' + (i + 1) + '] ' + lab(i) }), h('small', { text: '단위 시간당 가치: ' + (j.value / j.time).toFixed(2) + '점/시간' })]),
        h('span', { class: 'tag', text: j.time + '시간' }), h('span', { class: 'tag v', text: '가치 ' + j.value })]);
      cb.addEventListener('change', function () {
        var k = state.selected.indexOf(i);
        if (cb.checked && k === -1) state.selected.push(i);
        if (!cb.checked && k !== -1) state.selected.splice(k, 1);
        row.classList.toggle('on', cb.checked); var r = check(); updateSummary(r); renderCompare(r);
      });
      box.appendChild(row);
    });
  }
  function updateSummary(res) {
    var sum = $('sel-sum'), bad = $('live-alert'), badge = $('sel-badge'); sum.textContent = '';
    if (!res.ok) { badge.className = 'chip gray'; badge.textContent = '입력 확인 필요'; bad.hidden = true; return; }
    var ev = A.evaluateSelection(res.jobs, state.selected, res.W);
    badge.className = 'chip ' + (ev.valid ? 'green' : 'red'); badge.textContent = ev.valid ? '유효한 조합' : '한도 초과';
    function cell(id, label, text, cls) { return h('div', { id: id }, [h('small', { text: label }), h('b', { class: cls, text: text })]); }
    sum.appendChild(cell('live-time', '총 필요 GPU 시간', ev.time + ' / ' + res.W + '시간', ev.valid ? '' : 'bad'));
    sum.appendChild(cell('live-left', '남은 GPU 시간', ev.remaining + '시간', ev.valid ? 'ok' : 'bad'));
    sum.appendChild(cell('live-value', '총 예상 가치', String(ev.value), ev.valid ? 'vv' : 'bad'));
    bad.hidden = ev.valid; bad.textContent = ev.valid ? '' : '⚠ 가용 GPU 시간 ' + res.W + '시간을 ' + ev.over + '시간 초과했습니다. 실행할 수 없는 선택입니다(유효한 결과가 아님).';
  }

  /* ---------- 4. 결과 비교 ---------- */
  function resCard(cls, title, badge, badgeCls, ev, W, pendingText, jobs) {
    var c = h('div', { class: 'res ' + cls + (ev && ev.valid === false ? ' invalid' : ''), id: 'res-' + cls });
    c.appendChild(h('div', { class: 'rh' }, [h('h3', { text: title }), h('span', { class: 'chip ' + badgeCls, text: badge })]));
    var list = h('div', { class: 'listbox', 'data-k': 'list' });
    if (!ev) {
      c.appendChild(h('div', { class: 'line' }, [h('span', { text: '총 소요 GPU 시간' }), h('b', { text: '계산 진행 중...' })]));
      c.appendChild(h('div', { class: 'line' }, [h('span', { text: '최대 총가치 dp[n][W]' }), h('b', { class: 'big', text: '계산 진행 중...' })]));
      list.appendChild(h('div', { class: 'pending', text: pendingText })); list.setAttribute('data-names', '');
    } else {
      c.appendChild(h('div', { class: 'line' }, [h('span', { text: '총 소요 GPU 시간' }), h('b', { 'data-k': 'time', text: ev.time + ' / ' + W + '시간' })]));
      c.appendChild(h('div', { class: 'line' }, [h('span', { text: '총 예상 가치' }), h('b', { class: 'big', 'data-k': 'value', text: String(ev.value) })]));
      list.setAttribute('data-names', ev.names.join('|'));
      if (!ev.indices.length) list.appendChild(h('div', { text: '선택된 작업 없음' }));
      ev.indices.forEach(function (i) { list.appendChild(h('div', { text: '[' + (i + 1) + '] ' + lab(i, jobs) + ' (' + jobs[i].time + 'h, 가치 ' + jobs[i].value + ')' })); });
    }
    c.appendChild(list); return c;
  }
  function renderCompare(res) {
    var box = $('compare'); box.textContent = '';
    if (!res.ok) { box.appendChild(h('span', { class: 'pending', text: '입력 오류를 먼저 고쳐 주세요.' })); $('insight').textContent = ''; renderLogs(res, null); return; }
    var mine = A.evaluateSelection(res.jobs, state.selected, res.W), g = A.greedy(res.jobs, res.W);
    var done = state.dp && state.step >= state.dp.model.steps.length, dpRes = done ? state.dp.result : null;
    box.appendChild(resCard('mine', '👤 1. 사용자 직접 선택', mine.valid ? '유효한 해' : '한도 초과(무효)', mine.valid ? 'blue' : 'red', mine, res.W, '', res.jobs));
    box.appendChild(resCard('greedy', '⚡ 2. 비율 기준 탐욕법 (Greedy)', '비교용 휴리스틱', 'yellow', g, res.W, '', res.jobs));
    box.appendChild(resCard('dp', '🏆 3. 동적 계획법 (DP 최적해)', '전역 최적 보장', 'purple', dpRes, res.W, '[전체 실행] 또는 마지막 단계까지 진행하면 최적 조합이 표시됩니다.', res.jobs));
    // 분석 리포트
    var ins = $('insight'); ins.textContent = ''; ins.appendChild(h('h3', { text: '💡 분석 리포트: 왜 탐욕법과 DP 최적해의 차이가 발생할까요?' }));
    ins.appendChild(h('p', { text: '현재 입력에 대해 비율 기준 탐욕법은 총가치 ' + g.value + ' (소요 시간 ' + g.time + '/' + res.W + '시간)을 선택했습니다.' }));
    if (!dpRes) ins.appendChild(h('p', { text: '상단의 [전체 실행 (최적해 즉시 계산)] 버튼을 눌러 동적 계획법(DP)의 최적해와 비교해 보세요.' }));
    else if (dpRes.value > g.value) ins.appendChild(h('p', { id: 'insight-diff', text: 'DP 최적해는 총가치 ' + dpRes.value + '으로 탐욕법보다 ' + (dpRes.value - g.value) + '점 높습니다. 탐욕법은 비율이 높은 작업을 먼저 담다가 남은 시간이 어중간하게 남아, 더 좋은 조합을 놓쳤습니다. DP는 모든 시간 조건(w)에서 작업을 넣을 때와 뺄 때를 비교해 전역 최적을 찾습니다.' }));
    else ins.appendChild(h('p', { id: 'insight-diff', text: 'DP 최적해도 총가치 ' + dpRes.value + '으로 탐욕법과 같습니다. 이 입력에서는 탐욕법도 우연히 최적이지만, 항상 그런 것은 아닙니다(기본 예제 용량 10에서 비교해 보세요).' }));
    renderLogs(res, g);
  }
  function renderLogs(res, g) {
    var gl = $('greedy-log'), bt = $('bt-log'); gl.textContent = ''; bt.textContent = '';
    $('bt-rule').textContent = '복원 규칙: dp[n][W]에서 시작해 dp[i][w] ≠ dp[i-1][w]이면 선택, 동점이면 제외';
    if (!res.ok || !g) { gl.appendChild(h('div', { class: 'pending', text: '입력 오류를 먼저 고쳐 주세요.' })); return; }
    var left = res.W;
    g.log.forEach(function (l, k) {
      var j = res.jobs[l.index], before = l.taken ? l.leftAfter + j.time : l.leftAfter;
      gl.appendChild(h('div', { class: 'logitem' + (l.taken ? '' : ' no'), 'data-taken': l.taken ? '1' : '0' }, [
        h('span', { text: (l.taken ? '✅ ' : '❌ ') + (k + 1) + '순위 [' + lab(l.index) + '] (비율 ' + l.ratio.toFixed(2) + ', ' + j.time + '시간, 가치 ' + j.value + ') → ' +
          (l.taken ? '남은 시간(' + before + '시간)에 배정 가능하므로 선택 (잔여: ' + l.leftAfter + '시간)' : '남은 시간(' + before + '시간) 부족으로 건너뜀') })]));
    });
    if (!(state.dp && state.step >= state.dp.model.steps.length)) { bt.appendChild(h('div', { class: 'logitem', text: 'DP 표 계산이 완료되면 dp[' + res.jobs.length + '][' + res.W + ']에서 역추적한 로그가 표시됩니다.' })); return; }
    var m = state.dp.model, jobs = state.dp.jobs, w = m.W;
    for (var i = m.n; i >= 1; i--) {
      var a = m.table[i][w], b = m.table[i - 1][w], pick = a !== b;
      bt.appendChild(h('div', { class: 'logitem' + (pick ? '' : ' no'), 'data-pick': pick ? '1' : '0', text: (pick ? '✅ ' : '➖ ') + 'dp[' + i + '][' + w + '] = ' + a + (pick ? ' ≠ ' : ' = ') + 'dp[' + (i - 1) + '][' + w + '] = ' + b + ' → [' + lab(i - 1, jobs) + '] ' + (pick ? '선택 (w = ' + w + ' − ' + jobs[i - 1].time + ' = ' + (w - jobs[i - 1].time) + ')' : '제외') }));
      if (pick) w -= jobs[i - 1].time;
    }
    var r = state.dp.result;
    bt.appendChild(h('div', { class: 'logitem', id: 'bt-final', text: '복원 결과: ' + (r.names.length ? r.names.join(' + ') : '없음') + ' · 총시간 ' + r.time + '시간 · 총점 ' + r.value + '점' }));
  }

  /* ---------- 3. DP 시각화 ---------- */
  function ensureDP() {
    var res = check(); if (!res.ok) return false;
    if (!state.dp) { var m = A.buildDP(res.jobs, res.W); state.dp = { model: m, jobs: res.jobs, W: res.W, result: A.backtrack(m, res.jobs) }; state.step = 0; }
    return true;
  }
  function refresh() { var r = check(); renderDP(r); renderCompare(r); }
  function stepNext() { if (!ensureDP()) return; if (state.step < state.dp.model.steps.length) state.step++; if (state.step >= state.dp.model.steps.length) stopPlay(); refresh(); }
  function stepPrev() { stopPlay(); if (state.dp && state.step > 0) state.step--; refresh(); }
  function stepAll() { stopPlay(); if (!ensureDP()) return; state.step = state.dp.model.steps.length; refresh(); }
  function stepReset() { resetCalc(); refresh(); }
  function togglePlay() {
    if (timer) { stopPlay(); return; } if (!ensureDP()) return;
    if (state.step >= state.dp.model.steps.length) state.step = 0;
    $('dp-play').textContent = '일시정지 ⏸'; timer = setInterval(stepNext, 450); stepNext();
  }

  function renderDP(res) {
    var tb = $('dp-table'), ex = $('dp-explain'); tb.textContent = ''; ex.textContent = '';
    var st = $('dp-status');
    if (!res.ok) {
      ['dp-prev', 'dp-next', 'dp-play', 'dp-run'].forEach(function (id) { $(id).disabled = true; });
      st.textContent = '입력 확인 필요'; st.className = 'chip red'; $('dp-progress').textContent = '';
      ex.appendChild(h('p', { class: 'warn', text: '입력 오류를 먼저 고쳐 주세요. (오류 내용은 왼쪽 입력 영역에 표시됩니다)' })); return;
    }
    var jobs = state.dp ? state.dp.jobs : res.jobs, W = state.dp ? state.dp.W : res.W, n = jobs.length;
    var total = n * (W + 1), done = state.dp ? state.step : 0, finished = !!state.dp && done >= total;
    $('dp-prev').disabled = done === 0; $('dp-next').disabled = finished; $('dp-play').disabled = false; $('dp-run').disabled = finished;
    $('dp-progress').textContent = '진행률: ' + done + ' / ' + total + ' 단계';
    var steps = state.dp ? state.dp.model.steps : [], cur = done > 0 ? steps[done - 1] : null;
    st.className = 'chip ' + (finished ? 'green' : cur ? 'blue' : 'gray');
    st.textContent = finished ? '계산 완료 (역추적 경로 표시)' : cur ? 'dp[' + cur.i + '][' + cur.w + '] 계산 중' : '초기화 상태 (0행·0열)';
    var cls = {}; function mark(rc, c) { if (rc) cls[rc[0] + ',' + rc[1]] = c; }
    if (finished) state.dp.result.path.forEach(function (p) { mark(p, 'path'); });
    else if (cur) { mark(cur.refSkip, 'ref1'); mark(cur.refTake, 'ref2'); mark([cur.i, cur.w], 'cur'); }
    var head = h('tr', {}, [h('th', { class: 'corner', text: '작업 (i) \\ 가용 시간 (w)' })]); for (var w = 0; w <= W; w++) head.appendChild(h('th', { text: 'w=' + w }));
    tb.appendChild(h('thead', {}, [head])); var body = h('tbody');
    for (var i = 0; i <= n; i++) {
      var rh = i === 0 ? [h('b', { text: 'i=0 (작업 없음)' }), h('small', { text: '초기값 행 (모두 0)' })] : [h('b', { text: 'i=' + i + ': ' + lab(i - 1, jobs) }), h('small', { text: '시간: ' + jobs[i - 1].time + 'h · 가치: ' + jobs[i - 1].value })];
      var tr = h('tr', {}, [h('th', { class: 'rowh' }, rh)]);
      for (w = 0; w <= W; w++) {
        var shown = i === 0 || (state.dp && ((i - 1) * (W + 1) + w) < done), c = cls[i + ',' + w] || '';
        tr.appendChild(h('td', { class: (shown ? '' : 'empty ') + c, 'data-i': i, 'data-w': w, text: shown ? String(state.dp ? state.dp.model.table[i][w] : 0) : '-' }));
      }
      body.appendChild(tr);
    }
    tb.appendChild(body);
    function badge(t, c) { return h('span', { class: 'chip ' + c, text: t }); }
    if (!cur) {
      ex.appendChild(h('div', { class: 'eh' }, [h('h4', { text: '초기 상태: dp[0][w] = 0 및 dp[i][0] = 0 설정 완료' }), badge('시작 전', 'blue')]));
      ex.appendChild(h('p', { text: '고려할 작업이 0개일 때(i = 0)와 가용 GPU 시간이 0시간일 때(w = 0)의 최대 가치는 모두 0입니다.' }));
      ex.appendChild(h('p', { text: '[다음 단계 (Step ▶)] 버튼을 눌러 dp[1][0]부터 한 칸씩 계산 과정을 확인해보세요. (i = 앞에서부터 고려한 작업 수, w = 쓸 수 있는 GPU 시간)' })); return;
    }
    var s = cur;
    ex.appendChild(h('div', { class: 'eh' }, [h('h4', { text: 'dp[' + s.i + '][' + s.w + '] 계산: ' + lab(s.i - 1, jobs) }), badge(finished ? '완료' : '계산 중', finished ? 'green' : 'blue')]));
    ex.appendChild(h('p', { text: 'i=' + s.i + ': 앞의 ' + s.i + '개 작업까지 고려 · w=' + s.w + ': 쓸 수 있는 GPU 시간 ' + s.w + '시간 · 이 작업은 ' + s.t + '시간 / 가치 ' + s.v }));
    ex.appendChild(h('p', { text: '🟨 뺐을 때(실행 안 함): dp[' + (s.i - 1) + '][' + s.w + '] = ' + s.skip + '점' }));
    if (!s.fits) ex.appendChild(h('p', { text: '🟩 넣었을 때: 시간 부족 – 작업 시간 ' + s.t + '시간이 w=' + s.w + '시간보다 커서 넣을 수 없습니다. → 뺀 값 ' + s.skip + '점을 그대로 씁니다.' }));
    else {
      ex.appendChild(h('p', { text: '🟩 넣었을 때(실행): 가치 ' + s.v + ' + dp[' + (s.i - 1) + '][' + (s.w - s.t) + '] (' + (s.take - s.v) + '점) = ' + s.take + '점' }));
      ex.appendChild(h('p', { text: s.chosen ? '→ ' + s.take + ' > ' + s.skip + ' 이므로 이 작업을 넣는 쪽이 더 좋습니다. dp[' + s.i + '][' + s.w + '] = ' + s.value : s.take === s.skip ? '→ 점수가 같아서 현재 작업을 제외합니다. dp[' + s.i + '][' + s.w + '] = ' + s.value : '→ 뺀 쪽 ' + s.skip + '점이 더 높아 제외합니다. dp[' + s.i + '][' + s.w + '] = ' + s.value }));
    }
    if (finished) ex.appendChild(h('p', { id: 'dp-done-msg', text: '✅ 표 계산이 끝났습니다. 보라색 칸이 dp[' + n + '][' + W + ']에서 거슬러 올라간 역추적 경로이며, 아래 역추적 로그에서 최적 조합을 확인하세요.' }));
  }

  function renderAll() { var res = check(); renderErrors($('errors'), res); markInvalid(res); buildSelectList(res); updateSummary(res); renderDP(res); renderCompare(res); }

  /* ---------- 프리셋·공통 이벤트 ---------- */
  PRESETS.forEach(function (p) {
    $('presets').appendChild(h('button', { type: 'button', 'data-preset': p.key, text: p.label, onclick: function () {
      state.jobs = p.jobs(); state.cap = p.cap; state.selected = []; $('cap').value = p.cap; resetCalc(); buildJobRows(); renderAll(); } }));
  });
  $('cap').addEventListener('input', function () { state.cap = $('cap').value; onInput(); });
  $('add-job').addEventListener('click', function () {
    if (state.jobs.length >= 10) return; state.jobs.push({ name: '작업 ' + String.fromCharCode(65 + state.jobs.length), desc: '', time: '1', value: '1' });
    resetCalc(); buildJobRows(); renderAll();
  });
  $('dp-next').addEventListener('click', function () { stopPlay(); stepNext(); }); $('dp-prev').addEventListener('click', stepPrev); $('dp-play').addEventListener('click', togglePlay);
  $('dp-run').addEventListener('click', stepAll); $('dp-reset').addEventListener('click', stepReset);
  function toggleGuide() { var b = $('guide-body'); b.hidden = !b.hidden; $('guide-state').textContent = b.hidden ? '▼ 펼치기' : '▲ 접기'; $('guide-toggle').setAttribute('aria-expanded', String(!b.hidden)); }
  $('guide-toggle').addEventListener('click', toggleGuide); $('guide-btn').addEventListener('click', toggleGuide);
  function setTab(t) { ['basic', 'op'].forEach(function (k) { var on = k === t; $('panel-' + k).hidden = !on; $('tab-' + k).classList.toggle('active', on); $('tab-' + k).setAttribute('aria-selected', on); }); }
  document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); });

  /* ---------- 운영자 모드 ---------- */
  var OP_BASE = function () { return [
    { name: '결제 정산 배치', time: '2', value: '30', status: 'required' }, { name: '데이터 백업', time: '2', value: '18', status: 'required' },
    { name: '추천모델 재학습', time: '4', value: '40', status: 'free' }, { name: '임베딩 갱신', time: '3', value: '27', status: 'free' },
    { name: '리포트 생성', time: '2', value: '14', status: 'free' }, { name: '썸네일 재생성', time: '3', value: '12', status: 'free' },
    { name: '로그 압축', time: '1', value: '6', status: 'free' }, { name: '모델 성능 평가', time: '1', value: '10', status: 'hold' }]; };
  var op = { cap: '8', jobs: OP_BASE(), result: null };
  var LABEL = { free: '자유', required: '필수', hold: '보류' };
  function opCheck() { return A.validateInput(op.jobs, op.cap); }
  function buildOp() {
    var body = $('op-body'); body.textContent = '';
    op.jobs.forEach(function (j, i) {
      function inp(f) { var el = h('input', { type: 'text', autocomplete: 'off', 'data-oi': i, 'data-of': f, 'aria-label': '운영 작업 ' + (i + 1) + ' ' + f }); el.value = j[f]; el.addEventListener('input', function () { j[f] = el.value; opChanged(); }); return el; }
      var sel = h('select', { 'data-os': i, 'aria-label': '운영 작업 ' + (i + 1) + ' 지정' }, Object.keys(LABEL).map(function (k) { var o = h('option', { value: k, text: LABEL[k] }); if (j.status === k) o.selected = true; return o; }));
      sel.addEventListener('change', function () { j.status = sel.value; opChanged(); });
      body.appendChild(h('tr', {}, [h('td', {}, [inp('name')]), h('td', {}, [inp('time')]), h('td', {}, [inp('value')]), h('td', {}, [sel])]));
    });
    $('op-cap').value = op.cap;
  }
  function opChanged() { op.result = null; var r = opCheck(); renderErrors($('op-errors'), r); $('op-run').disabled = !r.ok; renderOpResult(); }
  function jl(arr) { return arr.length ? arr.map(function (j) { return j.name + ' (' + j.time + 'h/' + j.value + '점)'; }) : ['없음']; }
  function renderOpResult() {
    var box = $('op-result'); box.textContent = ''; var p = op.result; if (!p) return;
    var g = h('div', { class: 'opres' });
    if (!p.feasible) {
      g.appendChild(h('div', { class: 'res warnbox', id: 'op-warn' }, [h('h3', { text: '⚠ 실행 가능한 계획이 없습니다' }), h('p', { text: p.cause }),
        h('p', { text: '해결 방법: 필수 지정을 일부 풀거나, 가용 시간을 늘리거나, 작업 시간을 줄여야 합니다. 자유 작업 최적화는 수행하지 않았습니다.' })]));
    } else {
      g.appendChild(h('div', { class: 'res dp', id: 'op-run-box' }, [h('h3', { text: '이번 시간대에 실행할 작업' }), h('ul', {}, jl(p.run).map(function (t) { return h('li', { text: t }); })),
        h('p', { text: '필수 ' + p.required.length + '개(' + p.reqTime + '시간)를 먼저 확보 → 남은 ' + p.restTime + '시간에서 DP로 자유 작업 최적화' })]));
      g.appendChild(h('div', { class: 'res greedy', id: 'op-defer-box' }, [h('h3', { text: '다음 시간대로 미룰 작업' }), h('ul', {}, p.deferred.length ? p.deferred.map(function (d) { return h('li', { text: d.job.name + ' (' + d.job.time + 'h/' + d.job.value + '점) – ' + d.reason }); }) : [h('li', { text: '없음' })])]));
      g.appendChild(h('div', { class: 'res mine', id: 'op-sum' }, [h('h3', { text: '요약' }), h('div', { class: 'line' }, [h('span', { text: '사용 시간' }), h('b', { text: '사용 ' + p.usedTime + '시간 / 남은 ' + p.remaining + '시간' })]), h('div', { class: 'line' }, [h('span', { text: '총점' }), h('b', { class: 'big', text: '총점 ' + p.score + '점 (가용 ' + p.W + '시간)' })])]));
    }
    box.appendChild(g);
  }
  $('op-cap').addEventListener('input', function () { op.cap = $('op-cap').value; opChanged(); });
  $('op-run').addEventListener('click', function () { var r = opCheck(); if (!r.ok) return; op.result = A.operatorPlan(r.jobs, r.W); renderOpResult(); });
  $('op-demo-ok').addEventListener('click', function () { op = { cap: '8', jobs: OP_BASE(), result: null }; buildOp(); opChanged(); });
  $('op-demo-over').addEventListener('click', function () { op = { cap: '8', jobs: OP_BASE(), result: null }; op.jobs[2].status = 'required'; op.jobs[3].status = 'required'; buildOp(); opChanged(); });

  $('cap').value = state.cap; buildJobRows(); renderAll(); buildOp(); opChanged();
})();
