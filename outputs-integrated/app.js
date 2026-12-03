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
  var DEFAULT_JOBS = function () { return [{ name: 'A', time: '6', value: '30' }, { name: 'B', time: '5', value: '24' }, { name: 'C', time: '5', value: '24' }]; };
  var PRESETS = [{ cap: '10', label: '10시간' }, { cap: '4', label: '4시간' }, { cap: '16', label: '16시간' }, { cap: '0', label: '0시간' }];
  var state = { cap: '10', jobs: DEFAULT_JOBS(), selected: [], greedy: null, dp: null, step: 0 };

  function check() { return A.validateInput(state.jobs, state.cap); }
  function resetCalc() { state.greedy = null; state.dp = null; state.step = 0; }

  /* ---------- 입력 영역 ---------- */
  function buildJobRows() {
    var body = $('jobs-body'); body.textContent = '';
    state.jobs.forEach(function (j, i) {
      var cb = h('input', { type: 'checkbox', 'aria-label': '작업 ' + (i + 1) + ' 선택', 'data-sel': i });
      cb.checked = state.selected.indexOf(i) !== -1;
      cb.addEventListener('change', function () {
        var k = state.selected.indexOf(i);
        if (cb.checked && k === -1) state.selected.push(i); if (!cb.checked && k !== -1) state.selected.splice(k, 1);
        renderLive(); renderCompare();
      });
      function inp(field) {
        var el = h('input', { type: 'text', autocomplete: 'off', 'data-i': i, 'data-f': field, 'aria-label': '작업 ' + (i + 1) + ' ' + field });
        el.value = j[field];
        el.addEventListener('input', function () { state.jobs[i][field] = el.value; onInputChanged(); });
        return el;
      }
      body.appendChild(h('tr', {}, [h('td', {}, [cb]), h('td', {}, [inp('name')]), h('td', {}, [inp('time')]), h('td', {}, [inp('value')]),
        h('td', { class: 'ratio', 'data-ratio': i }), h('td', {}, [h('button', { class: 'btn del', 'aria-label': '작업 ' + (i + 1) + ' 삭제', text: '삭제', onclick: function () { removeJob(i); } })])]));
    });
    $('job-count').textContent = state.jobs.length + ' / 10개';
    $('add-job').disabled = state.jobs.length >= 10;
  }
  function removeJob(i) {
    state.jobs.splice(i, 1);
    state.selected = state.selected.filter(function (k) { return k !== i; }).map(function (k) { return k > i ? k - 1 : k; });
    resetCalc(); buildJobRows(); renderAll();
  }
  function onInputChanged() { resetCalc(); renderAll(); }

  function markInvalid(res) {
    document.querySelectorAll('#panel-basic input[type=text]').forEach(function (el) { el.classList.remove('invalid'); });
    res.errors.forEach(function (e) {
      var el = e.scope === 'cap' ? $('cap') : e.scope === 'job' ? document.querySelector('[data-i="' + e.index + '"][data-f="' + e.field + '"]') : null;
      if (el) el.classList.add('invalid');
    });
    state.jobs.forEach(function (j, i) {
      var t = A.parseIntField(j.time, 1, 30, ''), v = A.parseIntField(j.value, 0, null, ''), c = document.querySelector('[data-ratio="' + i + '"]');
      if (c) c.textContent = (t.error || v.error) ? '-' : (v.value / t.value).toFixed(2);
    });
  }

  /* ---------- 직접 선택 ---------- */
  function renderLive() {
    var box = $('live'); box.textContent = ''; var res = check();
    if (!res.ok) { box.appendChild(h('span', { class: 'pending', text: '입력 오류를 먼저 고치면 계산됩니다.' })); return; }
    var ev = A.evaluateSelection(res.jobs, state.selected, res.W);
    box.appendChild(h('div', { class: 'stat' + (ev.valid ? '' : ' bad'), id: 'live-time' }, [h('small', { text: '총 소요 시간' }), h('b', { text: ev.time + '시간' })]));
    box.appendChild(h('div', { class: 'stat' + (ev.valid ? ' good' : ' bad'), id: 'live-value' }, [h('small', { text: '총점' }), h('b', { text: ev.value + '점' })]));
    box.appendChild(h('div', { class: 'stat' + (ev.valid ? '' : ' bad'), id: 'live-left' }, [h('small', { text: '남은 시간' }), h('b', { text: ev.remaining + '시간' })]));
    if (!ev.valid) box.appendChild(h('div', { class: 'alert', id: 'live-alert', text: '⚠ 가용 시간 ' + res.W + '시간을 ' + ev.over + '시간 초과했습니다. 이 선택은 실행할 수 없습니다(유효한 결과가 아님).' }));
  }

  /* ---------- 결과 비교 ---------- */
  function listLine(ev) { return ev.names.length ? ev.names.join(' + ') : '없음'; }
  function resCard(cls, title, ev, why, extra) {
    var c = h('div', { class: 'res ' + cls + (ev && ev.valid === false ? ' invalid' : ''), id: 'res-' + cls }, [h('h3', { text: title })]);
    if (!ev) { c.appendChild(h('p', { class: 'pending', text: why })); return c; }
    c.appendChild(h('div', { class: 'big', 'data-k': 'list', text: listLine(ev) }));
    c.appendChild(h('div', { 'data-k': 'sum', text: '총시간 ' + ev.time + '시간 · 총점 ' + ev.value + '점 · 남은 시간 ' + ev.remaining + '시간' }));
    if (ev.valid === false) c.appendChild(h('div', { class: 'alert', text: '⚠ ' + ev.over + '시간 초과 – 무효' }));
    c.appendChild(h('div', { class: 'why', text: why }));
    if (extra) c.appendChild(extra);
    return c;
  }
  function renderCompare() {
    var box = $('compare'); box.textContent = ''; var res = check();
    $('run-greedy').disabled = !res.ok;
    if (!res.ok) { box.appendChild(h('span', { class: 'pending', text: '입력 오류를 먼저 고쳐 주세요.' })); return; }
    var mine = A.evaluateSelection(res.jobs, state.selected, res.W);
    box.appendChild(resCard('mine', '내 선택', mine, state.selected.length ? '직접 체크한 작업입니다.' + (mine.valid ? '' : ' 가용 시간을 넘어 유효하지 않습니다.') : '아직 선택한 작업이 없습니다.'));
    var extra = null;
    if (state.greedy) {
      extra = h('ol', {}, state.greedy.log.map(function (l) { var j = res.jobs[l.index]; return h('li', { text: j.name + ' (비율 ' + l.ratio.toFixed(2) + ') – ' + l.reason }); }));
    }
    box.appendChild(resCard('greedy', '가치÷시간 기준 탐욕법', state.greedy, state.greedy ? '비율이 높은 순서로 보고, 남은 시간에 안 들어가면 건너뜁니다. 동률은 입력 순서.' : '‘탐욕법 실행’을 누르면 표시됩니다.', extra));
    var dpDone = state.dp && state.step >= state.dp.model.steps.length;
    box.appendChild(resCard('dp', 'DP 최적해', dpDone ? state.dp.result : null, dpDone ? '표 전체를 채운 뒤 역추적해 얻은 최적 조합입니다.' : 'DP 시각화를 끝까지 진행하면 표시됩니다. (정답을 미리 공개하지 않습니다)'));
  }

  /* ---------- DP 시각화 ---------- */
  function ensureDP() {
    var res = check(); if (!res.ok) return false;
    if (!state.dp) { var m = A.buildDP(res.jobs, res.W); state.dp = { model: m, jobs: res.jobs, W: res.W, result: A.backtrack(m, res.jobs) }; state.step = 0; }
    return true;
  }
  function stepNext() { if (!ensureDP()) return; if (state.step < state.dp.model.steps.length) state.step++; renderDP(); renderCompare(); }
  function stepAll() { if (!ensureDP()) return; state.step = state.dp.model.steps.length; renderDP(); renderCompare(); }
  function stepReset() { state.dp = null; state.step = 0; renderDP(); renderCompare(); }

  function renderDP() {
    var res = check(), tb = $('dp-table'), ex = $('dp-explain'), fin = $('dp-final'); tb.textContent = ''; ex.textContent = ''; fin.textContent = '';
    $('dp-next').disabled = $('dp-run').disabled = !res.ok;
    if (!res.ok) { ex.appendChild(h('p', { class: 'pending', text: '입력 오류를 먼저 고쳐 주세요.' })); $('dp-progress').textContent = ''; return; }
    var jobs = state.dp ? state.dp.jobs : res.jobs, W = state.dp ? state.dp.W : res.W, n = jobs.length;
    var total = n * (W + 1), done = state.dp ? state.step : 0, finished = state.dp && done >= total;
    $('dp-next').disabled = !!finished; $('dp-run').disabled = !!finished;
    $('dp-progress').textContent = done + ' / ' + total + ' 칸';
    var steps = state.dp ? state.dp.model.steps : [], cur = done > 0 ? steps[done - 1] : null;
    var cls = {}; function mark(rc, c) { if (rc) cls[rc[0] + ',' + rc[1]] = c; }
    if (finished) state.dp.result.path.forEach(function (p) { mark(p, 'path'); });
    else if (cur) { mark(cur.refSkip, 'ref1'); mark(cur.refTake, 'ref2'); mark([cur.i, cur.w], 'cur'); }
    // 표
    var head = h('tr', {}, [h('th', { text: 'i \\ w' })]); for (var w = 0; w <= W; w++) head.appendChild(h('th', { text: 'w=' + w }));
    tb.appendChild(h('thead', {}, [head])); var body = h('tbody');
    for (var i = 0; i <= n; i++) {
      var tr = h('tr', {}, [h('th', { class: 'rowh', text: i === 0 ? 'i=0 (작업 없음)' : 'i=' + i + ' ' + jobs[i - 1].name + ' (' + jobs[i - 1].time + 'h/' + jobs[i - 1].value + '점)' })]);
      for (w = 0; w <= W; w++) {
        var shown = i === 0 || (state.dp && ((i - 1) * (W + 1) + w) < done), c = cls[i + ',' + w] || '';
        var td = h('td', { class: (shown ? '' : 'empty ') + c, 'data-i': i, 'data-w': w, text: shown ? String(state.dp ? state.dp.model.table[i][w] : 0) : '·' });
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    tb.appendChild(body);
    // 설명
    if (!cur) { ex.appendChild(h('p', { text: '‘다음 단계’를 누르면 표를 한 칸씩 채웁니다. i = 앞에서부터 고려한 작업 수, w = 쓸 수 있는 시간입니다.' })); return; }
    var s = cur;
    ex.appendChild(h('p', { text: '현재 칸: i=' + s.i + ' (' + s.name + '까지 고려), w=' + s.w + ' (사용 가능 시간 ' + s.w + '시간)' }));
    ex.appendChild(h('p', { text: '작업 ' + s.name + ': ' + s.t + '시간 / ' + s.v + '점' }));
    ex.appendChild(h('p', { text: '빼면(실행 안 함): 이전 행 같은 시간 칸 = ' + s.skip + '점' }));
    if (!s.fits) ex.appendChild(h('p', { text: '넣으면: 시간 부족 – ' + s.t + '시간짜리 작업은 ' + s.w + '시간에 들어가지 않습니다. → 빼는 쪽 ' + s.skip + '점을 그대로 씁니다.' }));
    else {
      ex.appendChild(h('p', { text: '넣으면(실행): ' + s.v + '점 + 이전 행 w=' + (s.w - s.t) + ' 칸(' + (s.take - s.v) + '점) = ' + s.take + '점' }));
      ex.appendChild(h('p', { text: s.chosen ? '→ ' + s.take + ' > ' + s.skip + ' 이므로 작업 ' + s.name + '을(를) 넣는 쪽이 더 좋습니다. 이 칸 = ' + s.value + '점' : (s.take === s.skip ? '→ 점수가 같아서 현재 작업을 제외합니다. 이 칸 = ' + s.value + '점' : '→ 빼는 쪽 ' + s.skip + '점이 더 높아 제외합니다. 이 칸 = ' + s.value + '점') }));
    }
    if (finished) {
      var r = state.dp.result; fin.appendChild(h('div', { class: 'final', id: 'dp-backtrack' }, [
        h('h3', { text: '역추적 결과' }),
        h('p', { text: '맨 오른쪽 아래 칸(i=' + n + ', w=' + W + ')에서 시작해, 위 칸과 값이 다르면 그 작업을 선택하고 w에서 작업 시간을 뺍니다. 같으면 선택하지 않고 위로 올라갑니다.' }),
        h('p', { text: '경로: ' + r.path.map(function (p) { return '(' + p[0] + ',' + p[1] + ')'; }).join(' → ') }),
        h('p', { class: 'big', text: '최적 작업: ' + listLine(r) + ' · 총시간 ' + r.time + '시간 · 총점 ' + r.value + '점' })]));
    }
  }

  function renderAll() { var res = check(); renderErrors($('errors'), res); markInvalid(res); renderLive(); renderCompare(); renderDP(); }
  function renderErrors(ul, res) { ul.textContent = ''; res.errors.forEach(function (e) { ul.appendChild(h('li', { text: e.message })); }); }

  /* ---------- 프리셋 ---------- */
  function buildPresets() {
    var box = $('presets'); box.appendChild(h('b', { text: '빠른 테스트:' }));
    PRESETS.forEach(function (p) {
      box.appendChild(h('button', { class: 'btn', 'data-preset': p.cap, text: p.label, onclick: function () {
        state.jobs = DEFAULT_JOBS(); state.cap = p.cap; state.selected = []; $('cap').value = p.cap; resetCalc(); buildJobRows(); renderAll(); } }));
    });
  }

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
      g.appendChild(h('div', { class: 'res mine', id: 'op-sum' }, [h('h3', { text: '요약' }), h('div', { class: 'big', text: '사용 ' + p.usedTime + '시간 / 남은 ' + p.remaining + '시간' }), h('div', { text: '총점 ' + p.score + '점 (가용 ' + p.W + '시간)' })]));
    }
    box.appendChild(g);
  }

  /* ---------- 연결 ---------- */
  function setTab(t) {
    ['basic', 'op'].forEach(function (k) { var on = k === t; $('panel-' + k).hidden = !on; $('tab-' + k).classList.toggle('active', on); $('tab-' + k).setAttribute('aria-selected', on); });
  }
  document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); });
  $('cap').addEventListener('input', function () { state.cap = $('cap').value; onInputChanged(); });
  $('add-job').addEventListener('click', function () {
    if (state.jobs.length >= 10) return; state.jobs.push({ name: String.fromCharCode(65 + state.jobs.length), time: '1', value: '1' });
    resetCalc(); buildJobRows(); renderAll();
  });
  $('run-greedy').addEventListener('click', function () { var r = check(); if (!r.ok) return; state.greedy = A.greedy(r.jobs, r.W); renderCompare(); });
  $('dp-next').addEventListener('click', stepNext); $('dp-run').addEventListener('click', stepAll); $('dp-reset').addEventListener('click', stepReset);
  $('op-cap').addEventListener('input', function () { op.cap = $('op-cap').value; opChanged(); });
  $('op-run').addEventListener('click', function () { var r = opCheck(); if (!r.ok) return; op.result = A.operatorPlan(r.jobs, r.W); renderOpResult(); });
  $('op-demo-ok').addEventListener('click', function () { op = { cap: '8', jobs: OP_BASE(), result: null }; buildOp(); opChanged(); });
  $('op-demo-over').addEventListener('click', function () { op = { cap: '8', jobs: OP_BASE(), result: null }; op.jobs[2].status = 'required'; op.jobs[3].status = 'required'; buildOp(); opChanged(); });

  $('cap').value = state.cap; buildPresets(); buildJobRows(); renderAll(); buildOp(); opChanged();
  window.__optipack = { state: state, op: function () { return op; } };
})();
