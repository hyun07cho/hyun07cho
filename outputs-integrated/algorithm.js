/* OptiPack 알고리즘 모듈 (브라우저 <script> / Node require 겸용)
 * 주의: 이 파일은 원본 outputs/algorithm.js 를 읽지 못한 상태에서 새로 작성한 것이다.
 * 원본의 검증된 코드로 교체할 때는 같은 함수 이름/반환 형태를 유지하면 된다. (README 참고) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OptiPack = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LIMITS = { maxJobs: 10, minJobs: 1, maxCap: 30, minCap: 0, minTime: 1, maxTime: 30, minValue: 0 };

  // 정수만 허용. 빈칸·음수·소수·범위 초과는 오류 메시지를 돌려준다. (0시간을 1로 보정하지 않음)
  function parseIntField(raw, min, max, label) {
    var s = String(raw === undefined || raw === null ? '' : raw).trim();
    if (s === '') return { error: label + ': 빈칸입니다. 정수를 입력하세요.' };
    if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return { error: label + ': 숫자만 입력할 수 있습니다.' };
    if (s.indexOf('.') !== -1) return { error: label + ': 소수는 안 됩니다. 정수만 입력하세요.' };
    var n = Number(s);
    if (n < 0) return { error: label + ': 음수는 안 됩니다.' };
    if (n < min) return { error: label + ': ' + min + ' 이상이어야 합니다.' };
    if (max !== null && max !== undefined && n > max) return { error: label + ': ' + max + ' 이하여야 합니다.' };
    return { value: n };
  }

  // rawJobs: [{name,time,value,(status)}] (문자열 허용), rawCap: 문자열/숫자
  function validateInput(rawJobs, rawCap) {
    var errors = [], jobs = [], W = null;
    var c = parseIntField(rawCap, LIMITS.minCap, LIMITS.maxCap, '전체 가용 시간');
    if (c.error) errors.push({ scope: 'cap', field: 'cap', message: c.error }); else W = c.value;
    if (rawJobs.length < LIMITS.minJobs) errors.push({ scope: 'list', message: '작업은 최소 1개 필요합니다.' });
    if (rawJobs.length > LIMITS.maxJobs) errors.push({ scope: 'list', message: '작업은 최대 10개까지입니다.' });
    rawJobs.forEach(function (j, i) {
      var tag = '작업 ' + (i + 1);
      var name = String(j.name === undefined ? '' : j.name).trim();
      if (!name) errors.push({ scope: 'job', index: i, field: 'name', message: tag + ' 이름: 빈칸입니다.' });
      var t = parseIntField(j.time, LIMITS.minTime, LIMITS.maxTime, tag + ' 시간');
      var v = parseIntField(j.value, LIMITS.minValue, null, tag + ' 가치');
      if (t.error) errors.push({ scope: 'job', index: i, field: 'time', message: t.error });
      if (v.error) errors.push({ scope: 'job', index: i, field: 'value', message: v.error });
      var job = { name: name, desc: String(j.desc || '').trim(), time: t.value, value: v.value, index: i };
      if (j.status) job.status = j.status;
      jobs.push(job);
    });
    return { ok: errors.length === 0, errors: errors, jobs: jobs, W: W };
  }

  // 선택(인덱스 배열) 평가. 한도 초과는 valid:false 로 구분한다.
  function evaluateSelection(jobs, indices, W) {
    var sorted = indices.slice().sort(function (a, b) { return a - b; });
    var time = 0, value = 0;
    sorted.forEach(function (i) { time += jobs[i].time; value += jobs[i].value; });
    return { indices: sorted, names: sorted.map(function (i) { return jobs[i].name; }),
      time: time, value: value, remaining: W - time, valid: time <= W, over: Math.max(0, time - W) };
  }

  // 가치÷시간 비율이 높은 순, 동률은 입력 순서. 안 들어가면 건너뜀.
  function greedy(jobs, W) {
    var order = jobs.map(function (j, i) { return { i: i, ratio: j.value / j.time }; });
    order.sort(function (a, b) { return b.ratio - a.ratio || a.i - b.i; });
    var left = W, picked = [], log = [];
    order.forEach(function (o) {
      var j = jobs[o.i];
      if (j.time <= left) { left -= j.time; picked.push(o.i); log.push({ index: o.i, ratio: o.ratio, taken: true, leftAfter: left, reason: '남은 ' + (left + j.time) + '시간 안에 들어가서 선택' }); }
      else log.push({ index: o.i, ratio: o.ratio, taken: false, leftAfter: left, reason: '남은 ' + left + '시간보다 ' + j.time + '시간이 커서 건너뜀' });
    });
    var ev = evaluateSelection(jobs, picked, W);
    ev.log = log; return ev;
  }

  // 0/1 배낭 DP 표 + 칸별 단계 기록. table[i][w] = 앞 i개 작업, 시간 w로 얻는 최대 점수.
  // 점화식: 못 넣으면 skip, 넣을 수 있으면 max(skip, v + table[i-1][w-t]); 점수가 같으면 제외.
  function buildDP(jobs, W) {
    var n = jobs.length, table = [new Array(W + 1).fill(0)], steps = [];
    for (var i = 1; i <= n; i++) {
      var row = new Array(W + 1).fill(0), t = jobs[i - 1].time, v = jobs[i - 1].value;
      for (var w = 0; w <= W; w++) {
        var skip = table[i - 1][w], fits = t <= w, take = fits ? table[i - 1][w - t] + v : null;
        var chosen = fits && take > skip;
        row[w] = chosen ? take : skip;
        steps.push({ i: i, w: w, t: t, v: v, name: jobs[i - 1].name, skip: skip, take: take, fits: fits,
          chosen: chosen, value: row[w], refSkip: [i - 1, w], refTake: fits ? [i - 1, w - t] : null });
      }
      table.push(row);
    }
    return { table: table, steps: steps, n: n, W: W };
  }

  // 표를 (n,W)에서 거꾸로 따라간다. 위 칸과 값이 다르면 그 작업을 선택했다는 뜻.
  function backtrack(model, jobs) {
    var table = model.table, i = model.n, w = model.W, picked = [], path = [[i, w]];
    while (i > 0) {
      if (table[i][w] !== table[i - 1][w]) { picked.push(i - 1); w -= jobs[i - 1].time; }
      i--; path.push([i, w]);
    }
    picked.reverse();
    var ev = evaluateSelection(jobs, picked, model.W);
    ev.path = path; ev.value = table[model.n][model.W]; return ev;
  }

  function solveDP(jobs, W) { var m = buildDP(jobs, W); var b = backtrack(m, jobs); b.model = m; return b; }

  // 검증용 완전탐색 (n ≤ 20)
  function bruteForce(jobs, W) {
    var n = jobs.length, best = null, all = [];
    for (var mask = 0; mask < (1 << n); mask++) {
      var idx = [];
      for (var b = 0; b < n; b++) if (mask & (1 << b)) idx.push(b);
      var ev = evaluateSelection(jobs, idx, W);
      all.push(ev);
      if (ev.valid && (best === null || ev.value > best.value)) best = ev;
    }
    return { best: best, all: all };
  }

  // 운영자 모드: 필수 먼저 확보 → 남은 시간에서 자유 작업을 같은 DP 엔진으로 최적화. 보류는 제외.
  function operatorPlan(jobs, W) {
    var req = [], free = [], hold = [];
    jobs.forEach(function (j) { (j.status === 'required' ? req : j.status === 'hold' ? hold : free).push(j); });
    var reqTime = req.reduce(function (s, j) { return s + j.time; }, 0);
    var reqValue = req.reduce(function (s, j) { return s + j.value; }, 0);
    if (reqTime > W) {
      return { feasible: false, W: W, reqTime: reqTime, over: reqTime - W, required: req,
        cause: '필수 작업 ' + req.map(function (j) { return j.name + '(' + j.time + 'h)'; }).join(' + ') + ' = ' + reqTime + '시간으로 가용 ' + W + '시간을 ' + (reqTime - W) + '시간 초과합니다.' };
    }
    var rest = W - reqTime, dp = solveDP(free, rest);
    var chosen = dp.indices.map(function (k) { return free[k]; });
    var run = req.concat(chosen), usedTime = reqTime + dp.time, score = reqValue + dp.value, left = W - usedTime;
    var deferred = [];
    free.forEach(function (j, k) {
      if (dp.indices.indexOf(k) !== -1) return;
      deferred.push({ job: j, reason: j.time > left ? '남은 ' + left + '시간보다 ' + j.time + '시간이 커서 다음 시간대로 미룸' : '남은 시간에 들어가지만 더 높은 점수 조합(DP 최적)이 있어 미룸' });
    });
    hold.forEach(function (j) { deferred.push({ job: j, reason: '운영자가 보류로 지정함' }); });
    return { feasible: true, W: W, reqTime: reqTime, restTime: rest, required: req, chosen: chosen, run: run,
      deferred: deferred, usedTime: usedTime, remaining: left, score: score, dp: dp };
  }

  return { LIMITS: LIMITS, parseIntField: parseIntField, validateInput: validateInput, evaluateSelection: evaluateSelection,
    greedy: greedy, buildDP: buildDP, backtrack: backtrack, solveDP: solveDP, bruteForce: bruteForce, operatorPlan: operatorPlan };
});
