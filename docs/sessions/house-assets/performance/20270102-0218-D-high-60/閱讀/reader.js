/* 不透過網路讀檔。每頁只解開自己的表格資料，並只建立當頁的列。 */
'use strict';
const element = (tag, text, attrs = {}) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
};
const display = {
  steady: '正式量測', warm: '預熱', load: '載入', post: '收尾',
  nominal: '正常', fair: '略高', serious: '嚴重', critical: '危急',
  True: '是', False: '否'
};
const count = (number) => number.toLocaleString('zh-TW');
function format(value, name, exact) {
  if (value === '' || value == null) return '—';
  if (Object.hasOwn(display, value)) return display[value];
  if (name === '熱狀態筆數') {
    return Object.entries(JSON.parse(value)).map(([key, n]) => (display[key] || key) + ' ' + n).join(' · ');
  }
  if (name === 'UTC') return value.substring(11, 23);
  if (exact || !Number.isFinite(Number(value))) return value;
  if (Number.isInteger(Number(value))) return count(Number(value));
  return Number(value).toFixed(/毫秒|間隔|秒$|ms/.test(name) ? 3 : 2);
}

async function unpack(node) {
  if (node.type === 'application/json') return JSON.parse(node.textContent);
  const compressed = Uint8Array.from(atob(node.textContent), c => c.charCodeAt(0));
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

function renderGrid(parent, spec, data) {
  const { titles, groups, filters = [], limit = 25, frames = false } = spec;
  let group = 0;
  let page = 0;
  let current = [];
  let rows = data;
  let block = 0;
  const tools = element('div', null, { class: 'tools' });
  const chips = element('div', null, { class: 'chips', role: 'group', 'aria-label': '欄位群組' });
  const exact = element('input', null, { type: 'checkbox' });
  const precision = element('label', '原始精度 ');
  precision.append(exact);
  tools.append(chips, precision);
  const controls = element('div', null, { class: 'links' });
  const search = element('input', null, { type: 'search', placeholder: '時間、序號或數值', 'aria-label': '搜尋資料' });
  const selections = [];
  const picker = element('select', null, { 'aria-label': '區段' });
  const raw = element('details');
  const source = element('pre');
  raw.append(element('summary', '展開本區段原始紀錄'), source);
  let setBlock;
  if (frames) {
    // 查詢結果可能在下一個區段才回傳，依原始幀號對齊。
    const gpu = new Map(data.flatMap(b => b.gpu.map(([id, , ms]) => [id, ms])));
    const memory = new Map(data.flatMap(b => b.mem.map(([id, used, size]) => [id, [used, size]])));
    data.forEach((b, i) => picker.add(new Option('第 ' + b.i + ' 段 · ' + i * 10 + '–' + (i + 1) * 10 + ' 秒', i)));
    const jump = element('input', null, { type: 'number', min: 0, max: spec.total - 1, step: 1, required: '', placeholder: '0', 'aria-label': '原始幀號' });
    const form = element('form', null, { class: 'chips' });
    form.append('前往幀號 ', jump, element('button', '前往', { type: 'submit' }));
    const prev = element('button', '上一段');
    const next = element('button', '下一段');
    const change = i => {
      block = i;
      picker.selectedIndex = i;
      prev.disabled = !i;
      next.disabled = i === data.length - 1;
      const item = data[i];
      let elapsed = item.firstTime;
      rows = item.dt.map((gap, offset) => {
        const id = item.first + offset;
        if (offset) elapsed += gap / 1000;
        const [used, size] = memory.get(id) || [];
        return [id, Number(elapsed.toFixed(3)), gap / 1000, gpu.get(id), used, size];
      });
      if (raw.open) source.textContent = JSON.stringify(item, null, 2);
      search.value = '';
      refresh();
    };
    setBlock = change;
    raw.ontoggle = () => { source.textContent = raw.open ? JSON.stringify(data[block], null, 2) : ''; };
    picker.onchange = () => change(picker.selectedIndex);
    prev.onclick = () => change(block - 1);
    next.onclick = () => change(block + 1);
    form.onsubmit = event => {
      event.preventDefault();
      const id = jump.valueAsNumber;
      const i = data.findIndex(b => id >= b.first && id < b.first + b.frames);
      if (i < 0) return;
      change(i);
      page = Math.floor((id - data[i].first) / limit);
      draw();
      const target = body.rows[(id - data[i].first) % limit];
      target.classList.add('hit');
      target.scrollIntoView({ block: 'center' });
    };
    controls.append(prev, picker, next, form);
  } else {
    for (const [col, title] of filters) {
      const select = element('select', null, { 'aria-label': title });
      select.add(new Option('全部' + title, ''));
      for (const value of new Set(rows.map(row => row[col]))) {
        select.add(new Option(display[value] || value, value));
      }
      select.onchange = refresh;
      selections.push([col, select]);
      controls.append(select);
    }
    controls.append(search);
  }

  const pager = element('div', null, { class: 'pager' });
  const counter = element('output', null, { 'aria-live': 'polite' });
  const back = element('button', '上一頁');
  const forward = element('button', '下一頁');
  const selector = element('select', null, { 'aria-label': '頁碼' });
  pager.append(counter, back, selector, forward);
  const wrap = element('div', null, { class: 'scroll', tabindex: 0 });
  const table = element('table', null, { 'aria-label': spec.name });
  const head = table.createTHead();
  const body = table.createTBody();
  wrap.append(table);
  parent.replaceChildren(tools, controls, pager, wrap);
  if (frames) parent.append(raw);

  function draw() {
    const start = page * limit;
    const columns = groups[group][1];
    head.replaceChildren();
    const top = head.insertRow();
    for (const col of columns) top.append(element('th', titles[col], { scope: 'col' }));
    body.replaceChildren();
    for (const row of current.slice(start, start + limit)) {
      const line = body.insertRow();
      for (const col of columns) {
        const cell = line.insertCell();
        const value = row[col];
        cell.textContent = format(value, titles[col], exact.checked);
        if (value != null) cell.title = String(value);
        if (['fair', 'serious', 'critical'].includes(value)) cell.className = 'warn';
      }
    }
    if (!current.length) {
      const td = body.insertRow().insertCell();
      td.colSpan = columns.length;
      td.textContent = '找不到相符資料，請更換篩選條件。';
    }
    const pages = Math.ceil(current.length / limit);
    selector.replaceChildren();
    for (let i = 0; i < pages; i++) selector.add(new Option((i + 1) + ' / ' + pages + ' 頁', i));
    selector.selectedIndex = pages ? page : -1;
    selector.disabled = pages <= 1;
    back.disabled = page <= 0;
    forward.disabled = page + 1 >= pages;
    counter.textContent = current.length ? (frames ? '幀號 ' + current[start][0] + '–' + current[Math.min(start + limit, current.length) - 1][0] + ' · 全程 ' + count(spec.total) + ' 幀' : count(start + 1) + '–' + count(Math.min(start + limit, current.length)) + ' ／ 共 ' + count(current.length) + ' 筆') : '0 筆';
    Array.from(chips.children).forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === group)));
    wrap.scrollTop = wrap.scrollLeft = 0;
  }
  function refresh() {
    page = 0;
    const term = search.value.trim().toLowerCase();
    current = rows.filter(row => selections.every(([col, el]) => !el.value || el.value === row[col])
      && (!term || row.some(v => String(v).toLowerCase().includes(term))));
    draw();
  }
  groups.forEach(([name], i) => {
    const btn = element('button', name);
    btn.onclick = () => { group = i; draw(); };
    chips.append(btn);
  });
  search.oninput = refresh;
  exact.onchange = draw;
  selector.onchange = () => { page = selector.selectedIndex; draw(); };
  back.onclick = () => { page--; draw(); };
  forward.onclick = () => { page++; draw(); };
  if (frames) setBlock(0);
  else refresh();
}

document.querySelectorAll('[data-grid]').forEach(async parent => {
  try {
    const node = parent.querySelector('script');
    const spec = JSON.parse(parent.dataset.grid);
    const data = await unpack(node);
    renderGrid(parent, spec, data);
    parent.dataset.ready = 'true';
  } catch (error) {
    parent.textContent = '表格無法載入。請以支援 gzip 解壓縮的新版瀏覽器開啟，或到「封存說明」取得原始資料。';
    console.error(error);
  }
});
