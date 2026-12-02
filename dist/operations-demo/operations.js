'use strict';

const Operations = (() => {
  const $ = id => document.getElementById(id);
  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const BASE_COUNT = FlowLayout.injection.length;
  const CANDIDATE_COUNT = 3;
  const costs = { perMachine: 30000000, overtimeHour: 100000, annualRuns: 100 };
  const date = value => new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23'
  }).format(value);
  const stamp = value => FlowModel.stamp(value);
  const usable = result => result.orders.every(order => order.onTime);
  const onTime = result => result.orders.filter(order => order.onTime).length + '/' + result.orders.length + '건';
  const duration = hours => {
    const minutes = Math.round(hours * 60);
    const abs = Math.abs(minutes);
    return (abs >= 60 ? Math.floor(abs / 60) + '시간 ' : '') + (abs % 60) + '분';
  };
  const sequenceText = rows => rows.map(order => order.id.replace('order-', '')).join(' → ');
  const weekAll = (start = 0, minutes = 1440) =>
    Array.from({ length: 7 }, () => ({ start, minutes }));
  const defaults = () => ({
    week: weekAll(), down: [], added: [],
    from: '2026-06-01T14:00', until: '2026-06-01T18:00', newFrom: '2026-06-01T06:00'
  });
  let scenario = 'sequence', settings = defaults(), draft, selected, get, apply, scene;
  let equipmentDrag;
  const saved = new Map();
  const frame = () => new Promise(resolve => setTimeout(resolve, 0));

  // Scenario machines use logical positions beside the reference layout.
  const ip = FlowLayout.injection;
  for (let offset = 0; offset < CANDIDATE_COUNT; offset++) {
    ip.push({ number: BASE_COUNT + 1 + offset, x: 443, y: 75 + 65 * offset });
  }
  const machineSpec = (s, index) => {
    const spec = { index };
    if (index >= BASE_COUNT) spec.availableFrom = stamp(s.newFrom);
    if (s.down.includes(index)) {
      spec.downFrom = stamp(s.from);
      spec.downUntil = stamp(s.until);
    }
    return spec;
  };
  function config(s = settings) {
    return {
      week: s.week,
      baseInjectionMachines: BASE_COUNT,
      injectionMachines: BASE_COUNT,
      machines: [...Array.from({ length: BASE_COUNT }, (_, i) => i), ...s.added]
        .map(index => machineSpec(s, index))
    };
  }

  function summary() {
    const hours = settings.week.reduce((sum, shift) => sum + shift.minutes / 60, 0);
    const available = BASE_COUNT + settings.added.length;
    $('conditions-summary').textContent = '사출 ' + available + '대'
      + (settings.down.length ? ' · 정지 ' + settings.down.length + '대 설정' : '')
      + ' · 주 ' + hours.toLocaleString('ko-KR') + '시간';
    renderEquipmentDock();
  }

  function buttons(labels, cells) {
    const table = document.createElement('table');
    table.className = 'ops-result-table';
    const header = table.createTHead().insertRow();
    labels.forEach(label => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      header.append(th);
    });
    const body = table.createTBody();
    cells.forEach(row => {
      const tr = body.insertRow();
      row.forEach(value => {
        const td = tr.insertCell();
        if (value instanceof Node) td.append(value);
        else td.textContent = value;
      });
    });
    const scroll = document.createElement('div');
    scroll.className = 'ops-table-scroll';
    scroll.append(table);
    $('scenario-result').replaceChildren(scroll);
  }
  function applyButton(action, label = '적용') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = action;
    return btn;
  }
  function resultNote(message) {
    const p = document.createElement('p');
    p.className = 'ops-note';
    p.textContent = message;
    $('scenario-result').append(p);
  }
  function assumptions(message) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '시연 비용 가정';
    const body = document.createElement('p');
    body.className = 'ops-note';
    body.textContent = message;
    details.append(summary, body);
    $('scenario-result').append(details);
  }
  function clearResults() {
    $('scenario-result').replaceChildren();
    $('scenario-status').textContent = '';
  }
  function setResult(message) {
    $('scenario-status').textContent = message;
  }
  function simulate(rows, base, s = settings) {
    return FlowModel.simulate(rows, { ...base, ...config(s) });
  }
  function check(s) {
    if (!s.week.some(day => day.minutes > 0)) throw Error('일주일에 근무 시간이 한 번 이상 있어야 합니다.');
    if (s.down.length && stamp(s.until) <= stamp(s.from)) throw Error('복구 시각은 정지 시작보다 늦어야 합니다.');
    if (s.added.length) stamp(s.newFrom);
  }
  function commit(s, rows = get().rows, overrides = {}) {
    check(s);
    simulate(rows, { ...get().config, ...overrides }, s);
    settings = s;
    apply(rows, overrides);
    summary();
  }
  function show(s, rows = get().rows, overrides = {}) {
    try {
      commit(s, rows, overrides);
      $('finish').click();
      setResult('변경안을 적용했습니다.');
    } catch (error) {
      setResult(error.message);
    }
  }

  const machineLabel = index => 'IP ' + String(index + 1).padStart(2, '0');
  function canDragMachine(index) {
    return !running && (index < BASE_COUNT ? scenario === 'availability' : scenario === 'investment');
  }
  function renderEquipmentDock() {
    if (!scene) return;
    const dock = $('scene-equipment');
    const availability = scenario === 'availability';
    dock.hidden = scenario === 'sequence';
    dock.closest('.stage').classList.toggle('scene-editing', !dock.hidden);
    dock.querySelector('[data-scene-drop="down"]').hidden = !availability;
    dock.querySelector('[data-scene-drop="candidate"]').hidden = availability;
    const pending = Array.from({length:CANDIDATE_COUNT}, (_,i) => BASE_COUNT + i)
      .filter(index => !settings.added.includes(index));
    for (const [id, indices, empty] of [
      ['scene-down', settings.down, '프레스를 여기로 끌어 정지'],
      ['scene-candidates', pending, '증설 프레스를 여기로 끌어 되돌리기']
    ]) {
      const list = $(id);
      list.replaceChildren();
      if (!indices.length) list.textContent = empty;
      for (const index of indices) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'scene-machine';
        chip.textContent = machineLabel(index);
        chip.setAttribute('aria-label', machineLabel(index) + (index < BASE_COUNT ? ' 복귀' : ' 추가'));
        chip.addEventListener('pointerdown', event => startEquipmentDrag(event, index, true));
        chip.addEventListener('click', event => {
          if (event.detail === 0 && canDragMachine(index)) changeSceneMachine(index, false);
        });
        list.append(chip);
      }
    }
    scene.draw();
  }
  function changeSceneMachine(index, toDock) {
    const next = structuredClone(settings);
    if (index < BASE_COUNT) {
      next.down = next.down.filter(id => id !== index);
      if (toDock) next.down.push(index);
      next.down.sort((a,b) => a-b);
    } else {
      next.added = next.added.filter(id => id !== index);
      if (!toDock) next.added.push(index);
      next.added.sort((a,b) => a-b);
    }
    try {
      commit(next);
      clearResults();
      const action = index < BASE_COUNT ? (toDock ? '정지 설정' : '정상 가동') : (toDock ? '도입 후보로 이동' : '증설 반영');
      const slot = index < BASE_COUNT && toDock ? ' · ' + date(stamp(next.from)) + ' ~ ' + date(stamp(next.until))
        : index >= BASE_COUNT && !toDock ? ' · 가동 ' + date(stamp(next.newFrom)) : '';
      setResult(machineLabel(index) + ' ' + action + slot);
    } catch (error) {
      setResult(error.message);
    }
  }
  function startEquipmentDrag(event, index, fromDock = false) {
    if (equipmentDrag || !event.isPrimary || event.button !== 0 || !canDragMachine(index)) return false;
    if (!fromDock && settings.down.includes(index)) return false;
    const source = event.currentTarget;
    equipmentDrag = { index, fromDock, source, pointer:event.pointerId, x:event.clientX, y:event.clientY, moved:false };
    source.setPointerCapture(event.pointerId);
    event.preventDefault();
    return true;
  }
  function dropTarget(event, drag) {
    const target = document.elementFromPoint(event.clientX,event.clientY);
    if (drag.fromDock) return target === scene.canvas ? scene.canvas : null;
    return target?.closest('[data-scene-drop="' + (drag.index < BASE_COUNT ? 'down' : 'candidate') + '"]');
  }
  function trackEquipmentDrag(event) {
    const drag = equipmentDrag;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 5) return;
    drag.moved = true;
    const ghost = $('equipment-drag-ghost');
    ghost.textContent = machineLabel(drag.index);
    ghost.style.left = event.clientX + 'px';
    ghost.style.top = event.clientY + 'px';
    ghost.hidden = false;
    const target = dropTarget(event,drag);
    document.querySelector('.equipment-drop-ready')?.classList.remove('equipment-drop-ready');
    target?.classList.add('equipment-drop-ready');
  }
  function finishEquipmentDrag(event) {
    const drag = equipmentDrag;
    if (!drag || drag.pointer !== event.pointerId) return;
    const target = event.type === 'pointerup' && drag.moved ? dropTarget(event,drag) : null;
    equipmentDrag = null;
    $('equipment-drag-ghost').hidden = true;
    document.querySelector('.equipment-drop-ready')?.classList.remove('equipment-drop-ready');
    if (target) changeSceneMachine(drag.index, !drag.fromDock);
  }

  function clockLabel(minutes) {
    return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  }
  function calendarRows(week) {
    const root = $('weekday-rows');
    root.replaceChildren();
    for (const day of DAY_ORDER) {
      const row = document.createElement('div');
      row.className = 'weekday-row';
      row.innerHTML = '<strong>' + DAY_NAMES[day] + '</strong>'
        + '<label>시작<input type="time" required></label>'
        + '<label>근무시간 (h)<input type="number" min="0" max="24" step="0.25" required></label>'
        + '<span class="shift-end"></span>';
      const [start, hours] = row.querySelectorAll('input');
      start.value = clockLabel(week[day].start);
      hours.value = week[day].minutes / 60;
      row.dataset.day = day;
      const updateEnd = () => {
        const [hour, minute] = start.value.split(':').map(Number);
        const end = hour * 60 + minute + Number(hours.value) * 60;
        row.querySelector('.shift-end').textContent = !start.value || !hours.validity.valid ? ''
          : Number(hours.value) === 0 ? '휴무'
          : (end >= 1440 ? '다음 날 ' : '') + clockLabel(end % 1440) + ' 종료';
      };
      row.addEventListener('input', updateEnd);
      updateEnd();
      root.append(row);
    }
  }
  function readWeek() {
    const week = [];
    for (const row of $('weekday-rows').children) {
      const [start, duration] = row.querySelectorAll('input');
      const [h, m] = start.value.split(':').map(Number);
      week[Number(row.dataset.day)] = { start: h * 60 + m, minutes: +duration.value * 60 };
    }
    return week;
  }

  function moveMachine(index, zone) {
    if (index === undefined || (index < BASE_COUNT && zone === 'candidate')
      || (index >= BASE_COUNT && zone === 'down')) return;
    draft.down = draft.down.filter(id => id !== index);
    draft.added = draft.added.filter(id => id !== index);
    if (zone === 'down') draft.down.push(index);
    if (zone === 'active' && index >= BASE_COUNT) draft.added.push(index);
    draft.added.sort((a, b) => a - b);
    machineCards();
  }
  function machineCards() {
    const zones = new Map();
    for (const zone of $('machine-board').querySelectorAll('fieldset')) {
      zones.set(zone.dataset.zone, zone.querySelector('.machine-cards'));
      zone.querySelector('.machine-cards').replaceChildren();
    }
    for (let index = 0; index < BASE_COUNT + CANDIDATE_COUNT; index++) {
      const zone = draft.down.includes(index) ? 'down'
        : index < BASE_COUNT || draft.added.includes(index) ? 'active' : 'candidate';
      const card = document.createElement('button');
      card.type = 'button';
      card.draggable = true;
      card.className = 'machine-card';
      card.textContent = 'IP ' + String(index + 1).padStart(2, '0');
      card.setAttribute('aria-pressed', selected === index);
      card.onclick = () => { selected = index; updateSelected(); };
      card.dataset.index = index;
      card.ondragstart = event => {
        event.dataTransfer.setData('application/x-flow-machine', String(index));
        event.dataTransfer.effectAllowed = 'move';
      };
      zones.get(zone).append(card);
    }
    updateSelected();
  }
  function updateSelected() {
    $('selected-machine').textContent = selected === undefined ? '설비를 클릭하거나 끌어 이동'
      : 'IP ' + String(selected + 1).padStart(2, '0') + ' 선택';
    for (const card of $('machine-board').querySelectorAll('.machine-card')) {
      card.setAttribute('aria-pressed', Number(card.dataset.index) === selected);
    }
    for (const button of $('machine-buttons').querySelectorAll('[data-move]')) {
      const zone = button.dataset.move;
      button.disabled = selected === undefined || (selected >= BASE_COUNT && zone === 'down')
        || (selected < BASE_COUNT && zone === 'candidate');
    }
  }
  function openDialog(type) {
    $('operations-error').textContent = '';
    const calendar = type === 'week';
    $('operations-title').textContent = calendar ? '요일별 근무표' : '설비 배치';
    $('operations-copy').textContent = calendar ? '요일마다 근무 시작과 시간을 설정하세요. 0시간은 휴무입니다.'
      : '설비 카드를 이동하세요. 정지 시간은 정비·고장 설비에, 가동 시작은 신규 설비에 적용됩니다.';
    $('calendar-form').hidden = !calendar;
    $('equipment-editor').hidden = calendar;
    if (calendar) calendarRows(settings.week);
    else {
      draft = structuredClone(settings);
      selected = undefined;
      $('down-from').value = draft.from;
      $('down-until').value = draft.until;
      $('new-from').value = draft.newFrom;
      machineCards();
    }
    $('operations-dialog').showModal();
  }
  function submitDialog(s) {
    try {
      commit(s);
      clearResults();
      $('operations-dialog').close();
      $('finish').click();
    } catch (error) {
      $('operations-error').textContent = error.message;
    }
  }

  function* permutations(rows, prefix = []) {
    if (!rows.length) yield prefix;
    else for (let i = 0; i < rows.length; i++) {
      yield* permutations(rows.filter((_, j) => i !== j), [...prefix, rows[i]]);
    }
  }

  async function searchOrders() {
    const { rows, config: base } = get();
    const first = rows.find(row => row.id === $('priority-order').value);
    const current = simulate(rows, base);
    const candidates = [];
    let count = 0;
    for (const tail of permutations(rows.filter(row => row !== first))) {
      const result = simulate([first, ...tail], base);
      if (usable(result) && result.end < current.end - 1) candidates.push(result);
      if (++count % 12 === 0) {
        setResult(count + '개 순서 비교 중');
        await frame();
      }
    }
    candidates.sort((a, b) => a.end - b.end);
    setResult(candidates.length ? '현재 계획보다 빠른 납기 준수안 · 최대 3개' : '현재 계획보다 빠른 납기 준수안이 없습니다.');
    if (candidates.length) buttons(['순서', '완료', '단축', ''], candidates.slice(0, 3).map(result => [
      sequenceText(result.plan), date(result.end), duration((current.end - result.end) / FlowModel.H),
      applyButton(() => show(settings, result.plan))
    ]));
  }
  function minimumPack() {
    const { rows, config: base } = get();
    const at = rate => simulate(rows, { ...base, packRate: rate });
    let low = 1, high = 50000;
    if (!usable(at(high))) {
      setResult('현재 순서에서는 출하 처리량만 늘려 모든 납기를 지킬 수 없습니다.');
      return;
    }
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (usable(at(middle))) high = middle;
      else low = middle + 1;
    }
    const rates = [...new Set([Math.max(1, low - 1), low])];
    buttons(['출하 처리량', '납기 준수', ''], rates.map(rate => [
      rate.toLocaleString('ko-KR') + '족/h', onTime(at(rate)),
      applyButton(() => show(settings, rows, { packRate: rate }))
    ]));
    setResult('이 순서의 최소 검사·출하 처리량은 ' + low.toLocaleString('ko-KR') + '족/h입니다.');
  }
  async function minimumMachines() {
    const { rows, config: base } = get();
    const chosen = structuredClone(settings);
    chosen.added = [];
    chosen.down = [];
    if (stamp(chosen.until) <= stamp(chosen.from)) throw Error('정지·복구 시각을 먼저 설정하세요.');
    let lastFailure;
    for (let count = 0; count <= BASE_COUNT; count++) {
      const s = { ...chosen, down: Array.from({ length: BASE_COUNT - count }, (_, i) => count + i) };
      const result = simulate(rows, base, s);
      const item = { count, s, result };
      if (usable(result)) {
        setResult('이 시간대에 기존 프레스 최소 ' + count + '대 가동');
        buttons(['정지 구간 가동', '납기 준수', ''], [lastFailure, item].filter(Boolean).map(entry => [
          entry.count + '대', onTime(entry.result), applyButton(() => show(entry.s, rows))
        ]));
        resultNote(date(stamp(chosen.from)) + ' ~ ' + date(stamp(chosen.until)) + ' · 번호가 큰 설비부터 정지');
        return;
      }
      lastFailure = item;
      if (count % 4 === 0) await frame();
    }
    setResult('현재 순서와 근무표에서는 40대를 가동해도 모든 납기를 지킬 수 없습니다.');
  }
  async function minimumShift() {
    const { rows, config: base } = get();
    const day = Number($('shorten-day').value);
    const chosen = { ...settings, down: [], added: [] };
    const baseline = simulate(rows, base, chosen);
    if (!usable(baseline)) {
      setResult('정상 설비와 현재 근무표에서 먼저 모든 납기를 지킬 주문 순서를 적용하세요.');
      return;
    }
    const original = chosen.week[day].minutes;
    let lastFailure;
    for (let minutes = 0; minutes <= original; minutes += 15) {
      const week = structuredClone(chosen.week);
      week[day].minutes = minutes;
      if (!week.some(shift => shift.minutes)) continue;
      const s = { ...chosen, week };
      const result = simulate(rows, base, s);
      const item = { s, result, minutes };
      if (usable(result)) {
        setResult(DAY_NAMES[day] + '요일 근무를 최대 ' + duration((original - minutes) / 60) + ' 단축');
        buttons(['근무시간', '납기 준수', ''], [lastFailure, item].filter(Boolean).map(entry => [
          duration(entry.minutes / 60), onTime(entry.result), applyButton(() => show(entry.s, rows))
        ]));
        resultNote('15분 단위 · 기존 40대 정상 가동 · 같은 투입 순서');
        return;
      }
      lastFailure = item;
      if (minutes % 120 === 0) await frame();
    }
  }
  function compareInvestment() {
    const { rows, config: base } = get();
    const chosen = { ...settings, down: [], added: [] };
    const baseline = simulate(rows, base, chosen);
    const modelOvertime = result => FlowCalendar.laborHours(result.workWindows, result.start, result.end).overtime;
    const initialOvertime = modelOvertime(baseline);
    const values = [];
    for (let added = 0; added <= CANDIDATE_COUNT; added++) {
      const s = { ...chosen, added: Array.from({ length: added }, (_, i) => BASE_COUNT + i) };
      const result = added ? simulate(rows, base, s) : baseline;
      const savedHours = (baseline.end - result.end) / FlowModel.H;
      const overtimeSaved = Math.max(0, initialOvertime - modelOvertime(result));
      const annual = overtimeSaved * costs.overtimeHour * costs.annualRuns;
      const payback = added === 0 ? '—' : annual > 0 ? (added * costs.perMachine / annual).toFixed(1) + '년' : '회수 불가';
      values.push([added ? '+' + added + '대' : '기존 40대', date(result.end),
        added ? duration(savedHours) + (savedHours < 0 ? ' 늦음' : '') : '—',
        onTime(result), payback, applyButton(() => show(s, rows))]);
    }
    buttons(['설비', '완료', '단축', '납기', '회수 기간', ''], values);
    setResult('동일 주문·순서·근무표에서 0–3대 증설 비교');
    assumptions('대당 3,000만원 · 팀 잔업 1시간당 10만원 · 연 100회. 06:00–22:00 외 시간은 전체 작업 완료까지 근무하는 것으로 가정하며, 회수 기간은 잔업비 절감만 반영합니다.');
    resultNote('신규 가동 ' + date(stamp(chosen.newFrom)) + ' · 기존 설비는 정상 가동');
  }

  let running = false;
  async function run(action) {
    if (running) return;
    running = true;
    const controls = [...document.querySelectorAll('.ops-controls button, .ops-controls select')];
    controls.forEach(element => { element.disabled = true; });
    clearResults();
    setResult('계산 중…');
    try {
      await frame();
      await action();
    } catch (error) {
      setResult(error.message);
    } finally {
      running = false;
      controls.forEach(element => { element.disabled = false; });
    }
  }

  function init(api) {
    ({ get, apply, scene } = api);
    scene.equipment = {
      start: startEquipmentDrag,
      canDrag: index => !settings.down.includes(index) && canDragMachine(index),
      showBay: () => scenario === 'investment'
    };
    window.addEventListener('pointermove', trackEquipmentDrag);
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      window.addEventListener(event,finishEquipmentDrag);
    }
    const fmtSelect = (select, options) => {
      for (const [value, label] of options) select.add(new Option(label, value));
    };
    fmtSelect($('priority-order'), get().rows.map(row => [row.id, '주문 ' + row.id.replace('order-', '')]));
    $('priority-order').value = 'order-5';
    fmtSelect($('shorten-day'), DAY_ORDER.map(day => [String(day), DAY_NAMES[day] + '요일']));
    $('shorten-day').value = '1';
    $('scenario-tabs').onclick = event => {
      const target = event.target.closest('[data-scenario]')?.dataset.scenario;
      if (!target || target === scenario || running) return;
      const { rows, config: current } = get();
      saved.set(scenario, { settings, rows, waitHours: current.waitHours, packRate: current.packRate });
      scenario = target;
      const previous = saved.get(target);
      settings = previous?.settings || defaults();
      for (const btn of $('scenario-tabs').children) btn.setAttribute('aria-pressed', btn.dataset.scenario === target);
      for (const name of ['sequence', 'availability', 'investment']) $(name + '-controls').hidden = name !== target;
      clearResults();
      apply(previous?.rows || get().initial, { waitHours: previous?.waitHours ?? 1, packRate: previous?.packRate ?? 1500 });
      summary();
    };
    $('promote-order').onclick = () => {
      const { rows } = get();
      const first = rows.find(row => row.id === $('priority-order').value);
      clearResults();
      show(settings, [first, ...rows.filter(row => row !== first)]);
    };
    $('search-orders').onclick = () => run(searchOrders);
    $('find-pack').onclick = () => run(minimumPack);
    $('min-machines').onclick = () => run(minimumMachines);
    $('min-shift').onclick = () => run(minimumShift);
    $('apply-reference').onclick = () => {
      const { initial } = get();
      clearResults();
      show(defaults(), [2, 3, 5, 6, 4, 1].map(i => initial[i - 1]), { waitHours: 1, packRate: 1500 });
      setResult('검증 기준안 · 설비 40대 정상 · 24시간 가동');
    };
    $('compare-investment').onclick = () => run(compareInvestment);
    $('edit-shifts').onclick = () => openDialog('week');
    $('edit-machines').onclick = $('investment-machines').onclick = () => openDialog('equipment');
    $('close-operations').onclick = () => $('operations-dialog').close();
    $('continuous-week').onclick = () => calendarRows(weekAll());
    $('day-shift').onclick = () => calendarRows(weekAll(360, 960));
    $('calendar-form').onsubmit = event => {
      event.preventDefault();
      submitDialog({ ...settings, week: readWeek() });
    };
    for (const zone of $('machine-board').querySelectorAll('fieldset')) {
      zone.ondragover = event => {
        if (!event.dataTransfer.types.includes('application/x-flow-machine')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      };
      zone.ondrop = event => {
        event.preventDefault();
        const data = event.dataTransfer.getData('application/x-flow-machine');
        const index = Number(data);
        if (data === '' || !Number.isInteger(index) || index < 0 || index >= BASE_COUNT + CANDIDATE_COUNT) return;
        selected = index;
        moveMachine(index, zone.dataset.zone);
      };
    }
    for (const button of $('machine-buttons').querySelectorAll('[data-move]')) {
      button.onclick = () => moveMachine(selected, button.dataset.move);
    }
    $('apply-machines').onclick = () => {
      draft.from = $('down-from').value;
      draft.until = $('down-until').value;
      draft.newFrom = $('new-from').value;
      submitDialog(draft);
    };
    summary();
  }
  function reset() {
    settings = defaults();
    clearResults();
    apply(get().initial, { waitHours: 1, packRate: 1500 });
    summary();
  }
  return { init, config, reset, clearResults };
})();
