/* 입고 캘린더: ../data/restock.json 을 읽어 달력과 목록을 그린다.
   데이터는 스토어 허브의 「올리기」가 만든다. 형식:
   { updated, items: [{ product, url, option, eta: "YYYY-MM-DD" | null, memo, status: "waiting" | "renewal" | "discontinued" | "arrived" }] }
   renewal = 단종 예정([Bye]) 상품. 리뉴얼 후 돌아온다는 안내와 함께 따로 묶는다.
   discontinued = 진짜 단종((단종)) 상품·옵션. "아쉽지만 단종이에요"와 함께 회색으로 묶는다.
   launch = 신규 디자인 런칭(eta = 런칭일, options = 연결한 옵션 이름 목록·없을 수 있음). 달력엔 빈 별, 목록 위쪽(안내 다음) 「신규 런칭」. opened_on = 허브에서 「오픈 완료」 누른 날 → 「오픈 완료」 표시. 그날(안 눌렀으면 런칭일) 다음 날까지만 보인다. */
(function () {
  'use strict';
  var DOW_EN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var STAR = 'M0-9 1.6-3.9 6.4-6.4 3.9-1.6 9 0 3.9 1.6 6.4 6.4 1.6 3.9 0 9-1.6 3.9-6.4 6.4-3.9 1.6-9 0-3.9-1.6-6.4-6.4-1.6-3.9z';
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16L16 8"/><path d="M9.5 8H16v6.5"/></svg>';

  var $ = function (id) { return document.getElementById(id); };
  var LAUNCH_SHOW_DAYS = 1;
  var items = [], byDate = {}, launchByDate = {}, view = null, minMonth = null, maxMonth = null, selected = null, query = '';
  var TBD_SHOW = 5, tbdOpen = false;  // 「입고 일정 확인 중」은 위 5줄만, 「더보기」로 전부
  var TBD_NOTE = '제작 순서를 정리하는 중이에요.<br>날짜가 정해지면 곧 업데이트 하겠습니다 :-)';  // html (줄바꿈 <br>)
  var dayNotes = {};  // restock_closed.json 의 notes [{date, label}] — 그날 숫자 아래 한 줄(예: 순차 배송)
  var holidays = {};  // restock_closed.json 의 holidays {날짜: 이름} — 공휴일은 숫자 다홍
  var closed = [];  // ../data/restock_closed.json 의 배송 휴무 [{from, to, label}]. 달력에 회색 막대 + 그 아래 「배송 휴무」, 날짜 숫자는 다홍.
  var notice = '';  // ../data/restock_notice.json 의 안내 글(허브에서 켰을 때만). 목록 맨 위(신규 런칭보다 위)에 보인다.

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function monthKey(d) { return d.getFullYear() * 12 + d.getMonth(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dayLeft(s) {
    var n = Math.round((parse(s) - today()) / 86400000);
    if (n < 0) return { t: '준비 중', soon: true };
    if (n === 0) return { t: '오늘 오후', soon: true };
    if (n === 1) return { t: '내일', soon: true };
    return { t: n + '일 후', soon: n <= 2 };
  }

  function closedOn(key) {
    for (var i = 0; i < closed.length; i++) if (key >= closed[i].from && key <= closed[i].to) return closed[i];
    return null;
  }

  /* ---------- 달력 ---------- */
  function renderCal() {
    var y = view.getFullYear(), m = view.getMonth();
    $('cal-title').innerHTML = MONTH_EN[m] + '<small>' + y + '</small>';
    $('prev').disabled = monthKey(view) <= minMonth;
    $('next').disabled = monthKey(view) >= maxMonth;

    var html = DOW_EN.map(function (d) { return '<div class="dow">' + d + '</div>'; }).join('');
    var first = new Date(y, m, 1), last = new Date(y, m + 1, 0).getDate(), t = ymd(today());
    for (var i = 0; i < first.getDay(); i++) html += '<span class="day out"></span>';
    for (var d = 1; d <= last; d++) {
      var key = y + '-' + pad(m + 1) + '-' + pad(d), cls = ['day'], rs = byDate[key], ln = launchByDate[key], has = rs || ln;
      var date = new Date(y, m, d), off = closedOn(key), note = !off && dayNotes[key];
      if (note) cls.push('note');
      if (closed.some(function (c) { return c.cutoff_date === key || c.resume_date === key; })) cls.push('ship');  // 배송 마감일·순차 배송일: 숫자 다홍
      var hol = holidays[key];
      if (hol) cls.push('hol');
      if (date.getDay() === 0) cls.push('sun');
      if (off) {
        cls.push('off');
        var pk = ymd(new Date(y, m, d - 1)), nk = ymd(new Date(y, m, d + 1));
        var head = date.getDay() === 0 || d === 1 || closedOn(pk) !== off;   // 이 줄에서 막대가 시작
        var tail = date.getDay() === 6 || d === last || closedOn(nk) !== off; // 이 줄에서 막대가 끝
        if (head) cls.push('off-s');
        if (tail) cls.push('off-e');
        var bar = '';
        if (head) {  // 막대 첫 칸에 「배송 휴무」 — 막대 길이만큼 가운데
          var n = 1; while (n < 7 - date.getDay() && d + n <= last && closedOn(ymd(new Date(y, m, d + n))) === off) n++;
          if (n >= 2) bar = '<em class="off-t" style="width:' + (n * 100) + '%" aria-hidden="true">' + esc(off.label || '배송 휴무') + '</em>';
        }
      }
      if (key < t) cls.push('past');
      if (key === t) cls.push('today');
      if (has) cls.push('has');
      if (ln) cls.push('launch');
      if (key === selected) cls.push('sel');
      if (has) {
        var what = [rs ? '입고 ' + rs + '개' : '', ln ? '신규 런칭 ' + ln + '개' : '', hol || '', off ? (off.label || '배송 휴무') : '', note || ''].filter(Boolean).join(', ');
        html += '<button type="button" class="' + cls.join(' ') + '" data-date="' + key + '" aria-pressed="' + (key === selected) + '" aria-label="' + (m + 1) + '월 ' + d + '일 ' + what + '">' + d +
          (rs ? '<svg class="st" viewBox="-9 -9 18 18" aria-hidden="true"><path d="' + STAR + '"/></svg>' : '') +
          (ln ? '<svg class="lst" viewBox="-10 -10 20 20" aria-hidden="true"><path d="' + STAR + '"/></svg>' : '') + (off ? bar : '') + (note ? '<em class="off-t one" aria-hidden="true">' + esc(note) + '</em>' : '') + '</button>';
      } else {
        html += '<span class="' + cls.join(' ') + '"' + (off || note || hol ? ' aria-label="' + (m + 1) + '월 ' + d + '일 ' + esc([hol, off ? off.label || '배송 휴무' : note].filter(Boolean).join(', ')) + '"' : '') + '>' + d +
          (off ? bar : '') + (note ? '<em class="off-t one" aria-hidden="true">' + esc(note) + '</em>' : '') + '</span>';
      }
    }
    $('cal').innerHTML = html;
  }

  /* ---------- 목록 ---------- */
  // 품명에서 괄호 안 글자(호환 다이어리 등)는 뺀다. 숫자가 든 괄호(6pcs 등)는 남긴다
  function plainName(n) { return String(n || '').replace(/\s*\([^)0-9]*\)/g, '').replace(/\s+/g, ' ').trim(); }
  function groupProducts(list) {
    var order = [], map = {};
    list.forEach(function (it) {
      var k = it.product + '|' + (it.url || '');
      if (!map[k]) { map[k] = { product: plainName(it.product), url: it.url, rows: [] }; order.push(map[k]); }
      map[k].rows.push(it);
    });
    return order;
  }
  /* 옵션을 종이별로: 화이트 묶음 → 내추럴 묶음 → 종이 구분 없는 것. 묶음 안은 디자인 번호 순.
     entries: [{ opt: '02 먼슬리 가로형 · 내추럴', extra: '배지·메모 html' }] */
  var PAPER_ORDER = { '화이트': 0, '내추럴': 1 };
  function paperOf(opt) {
    var m = /^(.*) · (화이트|내추럴)$/.exec(opt || '');
    return m ? { d: m[1], p: m[2] } : { d: opt || '', p: '' };
  }
  // 보이는 순서(종이 → 디자인 번호)대로 줄 정렬 — 「확인 중」 위 몇 줄만 자를 때 씀
  function sortRows(list) {
    return list.map(function (r, i) { var x = paperOf(r.option); return { r: r, d: x.d, p: x.p, i: i }; }).sort(function (a, b) {
      var pa = a.p in PAPER_ORDER ? PAPER_ORDER[a.p] : 9, pb = b.p in PAPER_ORDER ? PAPER_ORDER[b.p] : 9;
      return pa - pb || a.d.localeCompare(b.d, 'ko', { numeric: true }) || a.i - b.i;
    }).map(function (x) { return x.r; });
  }
  function paperList(entries) {
    if (!entries.length) return '';
    var rows = entries.map(function (e, i) { var x = paperOf(e.opt); return { d: x.d, p: x.p, extra: e.extra || '', raw: e.opt, i: i }; });
    var anyPaper = rows.some(function (r) { return r.p; });
    if (!anyPaper) return '<ul>' + rows.map(function (r) { return '<li>' + (r.raw ? esc(r.raw) : '전체 옵션') + r.extra + '</li>'; }).join('') + '</ul>';
    rows.sort(function (a, b) {
      var pa = a.p in PAPER_ORDER ? PAPER_ORDER[a.p] : 9, pb = b.p in PAPER_ORDER ? PAPER_ORDER[b.p] : 9;
      return pa - pb || a.d.localeCompare(b.d, 'ko', { numeric: true }) || a.i - b.i;
    });
    var html = '', cur = null;
    rows.forEach(function (r) {
      if (r.p !== cur) {
        if (cur !== null) html += '</ul>';
        html += (r.p ? '<p class="paper">' + esc(r.p) + '</p>' : '<p class="paper">기타</p>') + '<ul>';
        cur = r.p;
      }
      html += '<li>' + (r.p ? esc(r.d) : (r.raw ? esc(r.raw) : '전체 옵션')) + r.extra + '</li>';
    });
    return html + '</ul>';
  }
  function prodHtml(p) {
    var name = esc(p.product);
    var head = p.url ? '<a class="p-name" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + name + ARROW + '</a>'
                     : '<span class="p-name">' + name + '</span>';
    var rows = paperList(p.rows.filter(function (r) { return r.option || r.memo; }).map(function (r) {
      return { opt: r.option, extra: r.memo ? '<span class="memo">' + esc(r.memo) + '</span>' : '' };
    }));
    return '<div class="prod">' + head + rows + '</div>';
  }
  /* 입고 완료: 날짜는 줄마다 반복하지 않고 날짜별 묶음 머리에 한 번만. 최근 날짜가 위 */
  function doneHtml(list) {
    var map = {}, keys = [];
    list.forEach(function (it) {
      var k = it.arrived_on || it.eta || '';
      if (!map[k]) { map[k] = []; keys.push(k); }
      map[k].push(it);
    });
    keys.sort().reverse();
    return keys.map(function (k) {
      var d = k ? parse(k) : null;
      return '<div class="group done landed"><div class="g-head"><span class="g-label">입고 완료</span>' +
        (d ? '<span class="g-date">' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + '</span><span class="g-dow">' + DOW_EN[d.getDay()] + '</span>'
           : '<span class="g-sub">landed</span>') +
        '</div>' + groupProducts(map[k]).map(prodHtml).join('') + '</div>';
    }).join('');
  }
  function launchHtml(it) {
    var d = parse(it.eta), n = Math.round((d - today()) / 86400000), md = pad(d.getMonth() + 1) + '.' + pad(d.getDate());
    var opened = !!it.opened_on;
    var when = opened ? '오픈 완료' : n > 1 ? md + ' 출시 · ' + n + '일 후' : n === 1 ? md + ' 출시 · 내일' : n === 0 ? '오늘 출시' : md + ' 출시';
    var name = esc(plainName(it.product));
    var head = it.url ? '<a class="p-name" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + name + ARROW + '</a>'
                      : '<span class="p-name">' + name + '</span>';
    // 신규 런칭은 종이를 함께 내므로: 종이는 품명 옆에 한 번, 옵션은 디자인마다 한 줄
    var papers = [], designs = [], other = [];
    (it.options || []).forEach(function (o) {
      var x = paperOf(o);
      if (!x.p) { other.push(o); return; }
      if (papers.indexOf(x.p) < 0) papers.push(x.p);
      if (designs.indexOf(x.d) < 0) designs.push(x.d);
    });
    papers.sort(function (a, b) { return (a in PAPER_ORDER ? PAPER_ORDER[a] : 9) - (b in PAPER_ORDER ? PAPER_ORDER[b] : 9); });
    designs.sort(function (a, b) { return a.localeCompare(b, 'ko', { numeric: true }); });
    var lis = designs.concat(other).map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('');
    var opts = lis ? '<ul>' + lis + '</ul>' : '';
    var paperTag = papers.length ? '<span class="papers">' + papers.map(esc).join(' · ') + '</span>' : '';
    return '<div class="prod launch">' + head + paperTag + '<span class="badge new' + (opened ? ' out' : '') + '">' + when + '</span>' +
      (it.memo ? '<span class="memo">' + esc(it.memo) + '</span>' : '') + opts + '</div>';
  }
  function renderList() {
    var q = query.trim().toLowerCase();
    var list = items.filter(function (it) {
      if (selected && it.eta !== selected) return false;
      if (q && (it.product + ' ' + (it.option || '') + ' ' + (it.memo || '') + ' ' + (it.options || []).join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var dated = {}, dates = [], tbd = [], renewal = [], gone = [], done = [], launch = [];
    list.forEach(function (it) {
      if (it.status === 'launch') launch.push(it);
      else if (it.status === 'arrived') done.push(it);
      else if (it.status === 'discontinued') gone.push(it);
      else if (it.status === 'renewal') renewal.push(it);
      else if (it.eta) { if (!dated[it.eta]) { dated[it.eta] = []; dates.push(it.eta); } dated[it.eta].push(it); }
      else tbd.push(it);
    });
    dates.sort();

    launch.sort(function (a, b) { return a.eta < b.eta ? -1 : a.eta > b.eta ? 1 : 0; });
    // 종류마다 연회색 박스 하나: 신규 / 재입고 / 리뉴얼 / 입고 완료 / 입고 확인 / 단종
    var box = function (h) { return h ? '<section class="box">' + h + '</section>' : ''; };
    var html = '';
    // 안내(허브에서 쓰고 켜고 끔): 목록 맨 위(신규 런칭보다 위). 검색·날짜 거르기 중엔 숨김
    if (notice && !q && !selected) html += '<section class="box n-box"><div class="group notice-box"><div class="g-head"><span class="g-label">안내</span><span class="g-sub">notice</span></div>' +
      '<p class="n-text">' + esc(notice).replace(/\n/g, '<br>') + '</p></div></section>';
    html += box(launch.length ? '<div class="group new"><div class="g-head"><span class="g-label">신규 런칭</span><span class="g-sub">new</span></div>' +
      launch.map(launchHtml).join('') + '</div>' : '');
    // 재입고(날짜별) 묶음 위에 제목 한 줄: 신규 런칭과 구분
    if (dates.length) html += box('<div class="sec-head"><span class="g-label">재입고 예정</span><span class="g-sub">restock</span></div>' + dates.map(function (k) {
      var d = parse(k), left = dayLeft(k);
      return '<div class="group"><div class="g-head"><span class="g-date">' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + '</span>' +
        '<span class="g-dow">' + DOW_EN[d.getDay()] + '</span><span class="g-left' + (left.soon ? ' soon' : '') + '">' + left.t + '</span></div>' +
        groupProducts(dated[k]).map(prodHtml).join('') + '</div>';
    }).join(''));
    if (renewal.length) html += box('<div class="group"><div class="g-head"><span class="g-label">리뉴얼 준비 중</span><span class="g-sub">coming back</span></div>' +
      '<p class="g-note">디자인 리뉴얼 후 새로운 모습으로 돌아올 거예요!</p>' + groupProducts(renewal).map(prodHtml).join('') + '</div>');
    if (done.length) html += box(doneHtml(done));
    // 입고 일정 확인 중 · 단종은 맨 아래
    // 입고 일정 확인 중: 위 TBD_SHOW줄만 보이고 「더보기」(검색·날짜 거르기 중엔 전부)
    if (tbd.length) {
      // 한 줄 = 옵션 한 줄(옵션이 없는 상품은 이름 한 줄)
      var tg = groupProducts(tbd).map(function (p) {
        return { product: p.product, url: p.url, rows: sortRows(p.rows.filter(function (r) { return r.option || r.memo; })) };
      });
      var lines = function (p) { return p.rows.length || 1; };
      var total = tg.reduce(function (n, p) { return n + lines(p); }, 0);
      var all = tbdOpen || q || selected || total <= TBD_SHOW, shown = tg;
      if (!all) {
        var left = TBD_SHOW;
        shown = [];
        tg.forEach(function (p) { if (left > 0) { shown.push({ product: p.product, url: p.url, rows: p.rows.slice(0, left) }); left -= lines(p); } });
      }
      html += box('<div class="group tbd"><div class="g-head"><span class="g-label">입고 일정 확인 중</span><span class="g-sub">soon</span>' +
        '<span class="g-count">' + total + '개</span></div><p class="g-note">' + TBD_NOTE + '</p>' + shown.map(prodHtml).join('') +
        (total > TBD_SHOW && !q && !selected
          ? (all ? '' : '<div class="more-dots" aria-hidden="true">⋮</div>') +
            '<button type="button" class="more-btn" data-tbd-more>' + (all ? '접기' : '더보기 · ' + (total - TBD_SHOW) + '개 더') + '</button>'
          : '') + '</div>');
    }
    if (gone.length) html += box('<div class="group done"><div class="g-head"><span class="g-label">단종</span><span class="g-sub">goodbye</span></div>' +
      '<p class="g-note">아쉽지만 단종이에요.</p>' + groupProducts(gone).map(prodHtml).join('') + '</div>');
    if (!html) html = '<p class="empty">' + (q || selected ? '찾는 상품이 없어요.' : '지금은 기다리는 입고가 없어요.') + '</p>';
    $('list').innerHTML = html;

    var note = $('filter-note');
    if (selected) {
      var s = parse(selected);
      $('filter-text').textContent = (s.getMonth() + 1) + '월 ' + s.getDate() + '일 일정만 보고 있어요';
      note.classList.add('show');
    } else note.classList.remove('show');
  }

  /* ---------- 시작 ---------- */
  /* 입고 완료는 입고 다음 날까지만 보인다. 허브에서 다시 올리지 않아도 사라지게 여기서도 거른다. */
  function stillShown(it) {
    if (it.status === 'launch') {
      if (!it.eta) return false;
      var end = parse(it.opened_on || it.eta); end.setDate(end.getDate() + LAUNCH_SHOW_DAYS);
      return today() <= end;
    }
    if (it.status !== 'arrived') return true;
    var on = it.arrived_on || it.eta;
    if (!on) return true;
    var until = parse(on); until.setDate(until.getDate() + 1);
    return today() <= until;
  }

  var started = false, loadFailed = false;
  function start(data) {
    started = true;
    items = ((data && data.items) || []).filter(stillShown);
    byDate = {}; launchByDate = {};
    var t = ymd(today()), months = [monthKey(today())], firstUpcoming = null;
    items.forEach(function (it) {
      if (!it.eta || it.status === 'arrived') return;
      if (it.status === 'launch') launchByDate[it.eta] = (launchByDate[it.eta] || 0) + 1;
      else byDate[it.eta] = (byDate[it.eta] || 0) + 1;
      var d = parse(it.eta); months.push(monthKey(d));
      if (it.eta >= t && (!firstUpcoming || it.eta < firstUpcoming)) firstUpcoming = it.eta;
    });
    minMonth = Math.min.apply(null, months);
    maxMonth = Math.max(Math.max.apply(null, months), monthKey(today()) + 1);
    var startAt = firstUpcoming ? parse(firstUpcoming) : today();
    view = new Date(startAt.getFullYear(), startAt.getMonth(), 1);

    if (data && data.updated) {
      var u = new Date(data.updated);
      if (!isNaN(u)) $('updated').textContent = 'updated ' + pad(u.getMonth() + 1) + '.' + pad(u.getDate()) + ' ' + pad(u.getHours()) + ':' + pad(u.getMinutes());
    }
    $('legend').hidden = false;  // 범례(꽉 찬 별 재입고 · 빈 별 신규 런칭)는 런칭이 없어도 늘 보인다(사용자 요청)
    renderCal(); renderList();
  }

  $('prev').addEventListener('click', function () { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); renderCal(); });
  $('next').addEventListener('click', function () { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); renderCal(); });
  $('cal').addEventListener('click', function (e) {
    var b = e.target.closest('.day.has'); if (!b) return;
    selected = selected === b.dataset.date ? null : b.dataset.date;
    renderCal(); renderList();
    if (selected) $('list-label').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('list').addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('[data-tbd-more]');
    if (!m) return;
    tbdOpen = !tbdOpen; renderList();
    if (!tbdOpen) { var g = document.querySelector('.group.tbd'); if (g) g.scrollIntoView({ block: 'nearest' }); }
  });
  $('filter-clear').addEventListener('click', function () { selected = null; renderCal(); renderList(); });
  /* 검색: 글자마다 목록이 짧아졌다 길어지면 페이지 길이가 바뀌어 화면이 위아래로 튄다.
     검색을 시작할 때 목록 높이를 잡아 두고(검색어를 지우면 풀림), 다시 그린 뒤에도 검색창이 같은 자리에 있게 맞춘다. */
  var qBox = $('q'), listBox = $('list');
  qBox.addEventListener('input', function (e) {
    var before = qBox.getBoundingClientRect().top;
    if (e.target.value && !listBox.style.minHeight) listBox.style.minHeight = listBox.offsetHeight + 'px';
    query = e.target.value; renderList();
    if (!query) listBox.style.minHeight = '';
    var moved = qBox.getBoundingClientRect().top - before;
    if (moved) window.scrollBy(0, moved);
  });

  var ver = Math.floor(Date.now() / 60000);
  fetch('../data/restock_closed.json?v=' + ver, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (c) {
      closed = ((c && c.closed) || []).filter(function (x) { return x && x.from && x.to; });
      dayNotes = {};
      holidays = (c && c.holidays) || {};
      ((c && c.notes) || []).forEach(function (x) { if (x && x.date && x.label) dayNotes[x.date] = String(x.label); });
      if (started) renderCal();
    })
    .catch(function () {});
  fetch('../data/restock_notice.json?v=' + ver, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (n) { if (n && n.shown && n.text) { notice = String(n.text); if (started && !loadFailed) renderList(); } })
    .catch(function () {});
  fetch('../data/restock.json?v=' + ver, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(start)
    .catch(function () {
      start({ items: [] }); loadFailed = true;
      $('list').innerHTML = '<p class="empty">입고 일정을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>';
    });
})();
