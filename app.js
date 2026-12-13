
const $ = id => document.getElementById(id);
let products = [];
let sellers = {};
let warehouseCells = [];
let occupied = new Set();
const pallet = mx => /^01\.0[12]\./.test(mx);
const pad = n => String(n).padStart(2,'0');
function addRow(body,values) {
  const row = body.insertRow();
  for (const value of values) row.insertCell().textContent = value;
  return row;
}
function showCell(mx) {
  $('detail-title').textContent = 'МХ ' + mx;
  const body = $('detail-body');
  body.replaceChildren();
  const items = products.filter(row => row[0] === mx);
  const barcodes = new Set(items.map(item => String(item[2] ?? '').trim()).filter(Boolean));
  const units = items.reduce((total,item) => total + item[4],0);
  $('detail-barcode-count').textContent = number.format(barcodes.size);
  $('detail-unit-count').textContent = number.format(units) + ' шт.';
  for (const item of items) addRow(body,item.slice(1));
  if (!items.length) addRow(body,['Ячейка свободна']).cells[0].colSpan=4;
  $('detail').showModal();
}
let visible=[];
function renderStock() {
  const term=$('search').value.trim().toLowerCase();
  const zone=$('zone').value;
  const seller = $('seller').value;
  visible=products.filter(row => (!zone || pallet(row[0]) === (zone==='pallet')) &&
    (!seller || (sellers[row[3]]?.[0] ?? '?') === seller) &&
    [...row.slice(0,4),sellers[row[3]]?.[1] ?? ''].some(value => String(value).toLowerCase().includes(term)));
  const body=$('stock-body');
  body.replaceChildren();
  for (const values of visible) {
    const [mx, title, barcode, article, quantity] = values;
    const row=addRow(body,[mx,title,barcode,quantity]);
    const secondCode = document.createElement('small');
    secondCode.className = 'subcode';
    secondCode.textContent = 'НМ ' + article;
    row.cells[2].className = 'stock-code code-text';
    row.cells[2].append(secondCode);
    const link=document.createElement('button');
    link.type='button';
    link.className='text-button code';
    link.textContent=values[0];
    link.onclick=()=>showCell(values[0]);
    row.cells[0].replaceChildren(link);
    row.cells[1].className='product';
    const store = document.createElement('small');
    store.className = 'subcode';
    store.textContent = sellers[article]?.[1] ?? 'Магазин не определён';
    row.cells[1].append(store);
    row.cells[3].className='amount';
  }
  $('row-count').textContent=visible.length ? 'Строк в отчёте: '+visible.length : 'Совпадений нет';
  $('export').disabled=!visible.length;
}
function cellButton(mx, label) {
  const button=document.createElement('button');
  button.type='button';
  button.textContent=label;
  const busy=occupied.has(mx);
  button.className=busy?'cell occupied':'cell';
  button.setAttribute('aria-label',mx+(busy?', занято':', свободно'));
  button.onclick=()=>showCell(mx);
  return button;
}
function renderMap() {
  const grid = $('map-grid');
  const search = $('cell-search').value.trim();
  const mode = $('map-zone').value;
  grid.replaceChildren();
  grid.className = mode === 'pallet' ? 'pallets' : 'grid';
  const racks = new Map();

  for (const cell of warehouseCells) {
    const {mx} = cell;
    if (pallet(mx) !== (mode === 'pallet')) continue;
    if (mode === 'pallet') {
      if (mx.includes(search)) grid.append(cellButton(mx, mx));
      continue;
    }
    const [rack, shelf] = mx.split('.');
    if (!racks.has(rack)) racks.set(rack, new Map());
    const shelves = racks.get(rack);
    if (!shelves.has(shelf)) shelves.set(shelf, []);
    shelves.get(shelf).push(cell);
  }

  for (const [rack, shelves] of racks) {
    const group = document.createElement('div');
    group.className = 'rack';
    const heading = document.createElement('h3');
    heading.textContent = 'Стеллаж ' + rack;
    group.append(heading);
    for (const [shelf, cells] of shelves) {
      const fiveCellRack = token?.site === 'ivanovo' && ['75','78','81','84','87'].includes(rack);
      const slotCount = fiveCellRack || cells.some(({mx}) => /\.0[45]$/.test(mx)) ? 5 : 3;
      const verified = new Set(cells.filter(({items}) => Array.isArray(items)).map(({mx}) => mx));
      const confirmed = Array.from({length:slotCount},(_,index) => rack+'.'+shelf+'.'+pad(index+1))
        .every(mx => verified.has(mx));
      const busy = cells.filter(({mx}) => occupied.has(mx));
      const expanded = !search && confirmed && cells.length === slotCount &&
        busy.length > 0 && busy.length < slotCount;
      const shown = expanded ? busy : cells.filter(({mx}) => mx.includes(search));
      if (!shown.length) continue;
      const row = document.createElement('div');
      row.className = 'cells rack-shelf';
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', 'Полка ' + shelf + (expanded ? ', занято МХ: ' + busy.length + ' из ' + slotCount : ''));
      const columns = expanded ? busy.length : slotCount;
      row.style.gridTemplateColumns = 'repeat(' + columns + ', minmax(0, 1fr))';
      if (columns === 5) row.classList.add('rack-shelf-dense');
      for (const {mx} of shown) {
        const slot = mx.split('.')[2];
        const button = cellButton(mx, shelf + '.' + slot);
        if (columns === 5) {
          const label = document.createElement('span');
          label.append(shelf + '.', document.createElement('wbr'), slot);
          button.replaceChildren(label);
        }
        if (!expanded && /^0?[1-5]$/.test(slot)) button.style.gridColumnStart = String(Number(slot));
        row.append(button);
      }
      group.append(row);
    }
    if (group.children.length > 1) grid.append(group);
  }

  if (!grid.children.length) grid.textContent = 'МХ не найдены';
}
$('search').oninput=renderStock;
$('zone').onchange=renderStock;
$('seller').onchange=renderStock;
$('cell-search').oninput=renderMap;
$('map-zone').onchange=renderMap;
$('export').onclick=()=>{
  const rows = visible.map(row => [...row,sellers[row[3]]?.[1] ?? '']);
  const data = [['МХ','Товар','БК','НМ','Штук','Магазин WB'],...rows].map(row => row.map(v => {
    const value = String(v);
    const safe = typeof v === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"','""') + '"';
  }).join(';')).join('\n');
  const url=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='pfc-ostatki.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const links=[...document.querySelectorAll('nav a')];
function route() {
  const active=links.find(link=>link.hash===location.hash)||links[0];
  for(const link of links) {
    if(link===active)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
    $(link.hash.slice(1)).hidden=link!==active;
  }
  $('page-title').textContent=active.lastElementChild.textContent;
}
window.addEventListener('hashchange',route);

const number = new Intl.NumberFormat('ru-RU');
const msk = new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'});
const dateTime = value => value ? msk.format(new Date(value)) : '—';
const statuses = {queued:'В очереди',running:'Идёт обход',complete:'Готово',partial:'Неполный обход',
  failed:'Ошибка обхода',interrupted:'Обход прерван'};
const legacyStorageKey = 'pfc-analitik-new-access-token';
const storageKey = 'pfc-analitik-session:' + SUPABASE_URL;
const refreshes = new WeakMap();
let token;
let progressTimer;
let stockTimer;
let progressPromise;
let refreshing;
let requesting = false;
let lastCompletion;

function readStoredSession() {
  try {
    const session = JSON.parse(localStorage.getItem(storageKey));
    if (session?.id && session.access && session.refresh && Number.isFinite(session.expiresAt)) return session;
  } catch {
    // The active tab can still use its in-memory session if storage is unavailable.
  }
}

function persistSession(session) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(session));
  } catch {
    note('Браузер ограничил сохранение входа. Сессия действует до закрытия страницы.');
  }
}

function applyAuthResponse(session, data) {
  const expiry = Number(data?.expires_at) * 1000 || Date.now() + Number(data?.expires_in) * 1000;
  if (!data?.access_token || !data.refresh_token || !Number.isFinite(expiry)) {
    throw Error('Supabase не вернул данные сессии.');
  }
  Object.assign(session, {access:data.access_token, refresh:data.refresh_token, expiresAt:expiry});
}

async function post(path, body, access) {
  const headers = {apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'};
  if (access) headers.Authorization = 'Bearer ' + access;
  let response;
  try {
    response = await fetch(SUPABASE_URL + path,{
      method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
    });
  } catch {
    throw Error('Нет связи с Supabase. Данные обновятся после восстановления соединения.');
  }
  if (!response.ok) {
    const error = Error(response.status === 403 ? 'У аккаунта нет доступа к этим данным.' :
      'Supabase вернул ошибку HTTP ' + response.status + '.');
    error.status = response.status;
    error.code = (await response.json().catch(() => null))?.error_code;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

function accessFor(session, rejected) {
  const active = () => {
    if (token !== session) throw Error('Сессия изменена.');
  };
  active();
  const valid = () => session.access !== rejected && session.expiresAt > Date.now() + 60000;
  if (valid()) return Promise.resolve(session.access);
  if (refreshes.has(session)) return refreshes.get(session);

  const update = async () => {
    active();
    const stored = readStoredSession();
    if (stored?.id === session.id && stored.refresh !== session.refresh) Object.assign(session,stored);
    if (valid()) return session.access;
    let data;
    try {
      data = await post('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh});
    } catch (error) {
      if (token === session && ['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_not_found','user_banned'].includes(error.code)) {
        signOut('Сессия завершена. Войди снова.');
      }
      throw error;
    }
    active();
    applyAuthResponse(session,data);
    persistSession(session);
    return session.access;
  };
  const task = (navigator.locks
    ? navigator.locks.request(storageKey,update)
    : update()).finally(() => refreshes.delete(session));
  refreshes.set(session,task);
  return task;
}

async function request(path,body,session=token) {
  if (session?.site === 'oskol' && path.startsWith('/rest/v1/rpc/') && !['/rest/v1/rpc/pfc_account_site','/rest/v1/rpc/pfc_location_registry','/rest/v1/rpc/pfc_scan_activity','/rest/v1/rpc/pfc_upcoming_deliveries'].includes(path)) {
    path = path.replace('/rest/v1/rpc/', '/rest/v1/rpc/oskol_');
  }
  if (!session) return post(path,body);
  const access = await accessFor(session);
  try {
    return await post(path,body,access);
  } catch (error) {
    if (error.status !== 401 || token !== session) throw error;
    return post(path,body,await accessFor(session,access));
  }
}
const rpc = (name,session) => request('/rest/v1/rpc/'+name,{},session);
function note(text) { $('notice').textContent = text; }

function renderHistoryShops() {
  const filter = $('history-shop');
  const current = filter.value;
  const shops = new Map(Object.values(sellers));
  filter.replaceChildren(new Option('Выбери магазин',''),
    ...[...shops].sort((a,b)=>a[1].localeCompare(b[1],'ru'))
      .map(([id,name])=>new Option(name,id)));
  if (shops.has(current)) filter.value = current;
  $('history-export').disabled = !filter.value || historyBusy;
}

function renderSellers() {
  const filter = $('seller');
  const current = filter.value;
  const shops = new Map();
  let unlinked = 0;
  for (const row of products) {
    const entry = sellers[row[3]];
    if (entry) shops.set(...entry);
    else unlinked++;
  }
  filter.replaceChildren(new Option('Все магазины',''),
    ...[...shops].sort((a,b)=>a[1].localeCompare(b[1],'ru'))
      .map(([id,name])=>new Option(name,id)));
  if (unlinked) filter.add(new Option('Магазин не определён','?'));
  if (shops.has(current) || (current==='?' && unlinked)) filter.value=current;
  return unlinked;
}

const storageCapacity = 195000;
const storagePercent = new Intl.NumberFormat('ru-RU', {style:'percent', maximumFractionDigits:1});

function renderStorageCapacity(totalUnits) {
  const scale = $('storage-scale');
  const valid = Number.isFinite(totalUnits) && totalUnits >= 0;
  const capacity = token?.site === 'oskol' ? 500000 : storageCapacity;
  $('storage-limit').textContent = capacity ? number.format(capacity) + ' ШК' : '—';
  $('storage-used').textContent = valid ? number.format(totalUnits) + ' ШК' : '—';
  $('storage-percent').textContent = valid && capacity ? storagePercent.format(totalUnits / capacity) : '—';
  scale.hidden = !valid || !capacity;
  if (!valid || !capacity) return;
  const ratio = totalUnits / capacity;
  scale.style.setProperty('--position', Math.min(100, 100 * ratio / 1.2) + '%');
  scale.setAttribute('aria-label', 'Заполнено ' + storagePercent.format(ratio) + ' от вместимости');
}

let stockRanking = [];
let consumptionReport = null;

function drawRanking(id, entries) {
  const ranking = $(id);
  ranking.replaceChildren();
  for (const entry of entries.slice(0,5)) {
    const {name, quantity} = entry;
    const row = document.createElement('li');
    const title = document.createElement('span');
    const value = document.createElement('strong');
    const track = document.createElement('div');
    if (id === 'consumption-ranking' && entry.articles) title.append(expenseButton(entry));
    else title.textContent = name;
    value.textContent = number.format(quantity);
    track.className = 'ranking-track';
    track.style.setProperty('--share', (entries[0].quantity ? 100 * quantity / entries[0].quantity : 0) + '%');
    row.append(title, value, track);
    ranking.append(row);
  }
}

function showConsumption(report) {
  consumptionReport = report;
  const comparable = report?.intervals > 0;
  $('consumption-ranking-open').disabled = !(comparable && (report.stores.length || report.unlinked_detail));
  $('consumption-period').textContent = comparable
    ? shortDay(report.from) + '–' + shortDay(report.to) + ' МСК · сравнений: ' + report.intervals
    : '';
  const positive = comparable ? report.stores.filter(row => row.quantity > 0) : [];
  drawRanking('consumption-ranking',positive);
  $('consumption-note').textContent = !report ? 'Статистика расхода недоступна.'
    : !comparable ? 'Нужны полные обходы одной конфигурации за два разных дня.'
    : (positive.length ? '' : 'У известных магазинов расход не зафиксирован. ') +
       'Оценка заказов по снижению остатков. Без магазина: ' + number.format(report.unlinked) + ' шт.';
}

function openRanking(consumption) {
  const rows = consumption ? [...(consumptionReport?.stores || [])] : stockRanking;
  if (consumption && consumptionReport?.unlinked_detail) rows.push(consumptionReport.unlinked_detail);
  if (!rows?.length) return;
  $('ranking-title').textContent = consumption ? 'Все магазины по расходу' : 'Все магазины по остаткам';
  $('ranking-context').textContent = consumption
    ? $('consumption-period').textContent + '. ' + $('consumption-note').textContent
    : $('overview-unlinked').textContent;
  $('ranking-units').textContent = consumption ? 'Расход, шт.' : 'Остаток, шт.';
  const tbody = $('ranking-body');
  tbody.replaceChildren();
  rows.forEach((entry,index) => {
    const {name, quantity} = entry;
    const row = addRow(tbody,[consumption && entry.id == null ? '—' : index+1,name,number.format(quantity)]);
    if (consumption && entry.articles) row.cells[1].replaceChildren(expenseButton(entry));
  });
  $('ranking-dialog').showModal();
}
function expenseButton(entry, report = consumptionReport) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'expense-link';
  button.textContent = entry.name || 'Без привязки к магазину';
  button.onclick = () => openExpense(entry, report);
  return button;
}

function openExpense(entry, report) {
  const dailyCount = report.daily_count;
  const formatAverage = quantity => dailyCount
    ? new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2}).format(quantity / dailyCount)
    : '—';
  $('expense-title').textContent = entry.name || 'Без привязки к магазину';
  $('expense-summary').textContent = 'Всего ' + number.format(entry.quantity) +
    ' шт. · Среднее ' + (dailyCount ? formatAverage(entry.daily_quantity) + ' шт./сутки' : 'недоступно') +
    ' · Сопоставимых суток: ' + dailyCount;
  const days = $('expense-days');
  days.replaceChildren();
  for (const {day, previous_day} of report.comparisons) {
    addRow(days,[shortDay(previous_day) + ' → ' + shortDay(day),number.format(entry.days[day] ?? 0)]);
  }
  const articles = $('expense-articles');
  articles.replaceChildren();
  for (const {article, quantity, daily_quantity} of entry.articles) {
    addRow(articles,[article,number.format(quantity),formatAverage(daily_quantity)]);
  }
  $('expense-empty').hidden = entry.articles.length > 0;
  $('expense-dialog').showModal();
}

$('stock-ranking-open').onclick = () => openRanking(false);
$('consumption-ranking-open').onclick = () => openRanking(true);

function renderOverview(cells, totalUnits) {
  renderStorageCapacity(totalUnits);
  const size = cells.length;
  const share = Math.round(100 * occupied.size / size);
  $('overview-cells').textContent = number.format(size);
  $('overview-units').textContent = number.format(totalUnits);
  $('overview-free').textContent = number.format(size - occupied.size);
  $('overview-percent').textContent = number.format(share) + '%';
  $('overview-ring').style.setProperty('--occupancy', share + '%');

  const zones = $('overview-zones');
  zones.replaceChildren();
  for (const [label, isPallet] of [['Паллеты', true], ['Стеллажи', false]]) {
    const group = cells.filter(({mx}) => pallet(mx) === isPallet);
    if (!group.length) continue;
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = number.format(group.filter(({mx}) => occupied.has(mx)).length) +
      ' из ' + number.format(group.length) + ' МХ';
    row.append(term, value);
    zones.append(row);
  }

  const stores = new Map();
  let unlinked = 0;
  for (const [,,, article, quantity] of products) {
    const [id, name] = sellers[article] || [];
    if (!id) {
      unlinked += quantity;
      continue;
    }
    const previous = stores.get(id);
    stores.set(id, {name: name || id, quantity: (previous?.quantity || 0) + quantity});
  }
  $('overview-stores').textContent = number.format(stores.size);
  stockRanking = [...stores.values()].sort((a,b) => b.quantity - a.quantity || a.name.localeCompare(b.name,'ru'));
  drawRanking('overview-ranking',stockRanking);
  $('stock-ranking-open').disabled = !stockRanking.length;
  $('overview-unlinked').textContent = stores.size
    ? 'Без привязки к магазину: ' + number.format(unlinked) + ' шт.'
    : 'В этом срезе нет товаров с определённым магазином.';
}

function showStock(data) {
  if (!Array.isArray(data.cells) || !data.cells.length) throw Error('Полного среза склада пока нет.');
  const order = new Intl.Collator('ru',{numeric:true});
  warehouseCells = [...data.cells].sort((a,b)=>order.compare(a.mx,b.mx));
  occupied = new Set(warehouseCells.filter(cell=>cell.items.length).map(cell=>cell.mx));
  products = warehouseCells.flatMap(({mx,items})=>items.map(item=>
    [mx,item.name ?? '',item.barcode ?? '',item.article ?? '',Number(item.quantity)]));
  const size = warehouseCells.length;
  const share = 100*occupied.size/size;
  $('total-cells').textContent = number.format(size);
  $('total-busy').textContent = number.format(occupied.size);
  $('total-free').textContent = number.format(size-occupied.size);
  const totalUnits = products.reduce((sum,row)=>sum+row[4],0);
  $('total-units').textContent = number.format(totalUnits);
  renderOverview(warehouseCells, totalUnits);
  $('util').textContent = number.format(Math.round(share))+'%';
  $('meter').style.width = share+'%';
  $('util-label').textContent = number.format(occupied.size)+' занято из '+number.format(size)+' МХ';
  $('stamp').textContent = 'Срез '+dateTime(data.ended)+' МСК';
  renderSellers();
  renderStock();
  renderMap();
}

const todayMsk = () => moscowDay.format(new Date());
let selectedChanges;
let reportSequence = 0;
let visibleChanges = [];
const changesDate = $('changes-date');

function changeValues(row) {
  return [row.mx,row.name || '',row.barcode,row.article,sellers[row.article]?.[1] || '—',
    row.before,row.after,row.after-row.before];
}

function renderChanges() {
  const term = $('changes-search').value.trim().toLowerCase();
  const direction = $('changes-direction').value;
  const body = $('changes-body');
  body.replaceChildren();
  visibleChanges = (selectedChanges?.changes || []).map(changeValues).filter(row =>
    (direction !== 'up' || row[7]>0) && (direction !== 'down' || row[7]<0) &&
    row.slice(0,5).some(value => String(value).toLowerCase().includes(term)));
  for (const row of visibleChanges) addRow(body,[...row.slice(0,7),row[7]>0 ? '+'+row[7] : row[7]]);
  if (!visibleChanges.length) addRow(body,[selectedChanges?.comparable ? 'Совпадений нет' : 'Нет данных для сравнения']).cells[0].colSpan=8;
  $('changes-export').disabled = !visibleChanges.length;
}

async function refreshDailyChanges() {
  const session = token;
  if (!session) return;
  const today = todayMsk();
  changesDate.max = today;
  if (!changesDate.value) changesDate.value = today;
  const day = changesDate.value;
  const sequence = ++reportSequence;
  const get = target_day => request('/rest/v1/rpc/pfc_daily_changes',{target_day},session);
  const [picked] = await Promise.allSettled([get(day)]);
  if (token !== session || sequence !== reportSequence) return;
  selectedChanges = picked.status === 'fulfilled' ? picked.value : null;
  $('comparison').textContent = selectedChanges?.comparable
    ? dateTime(selectedChanges.before)+' → '+dateTime(selectedChanges.after)+' МСК'
    : !selectedChanges ? 'Отчёт недоступен'
      : selectedChanges.count < 2 ? 'Нужны два полных обхода за выбранный день'
      : 'Список МХ различается между обходами';
  renderChanges();
}

changesDate.onchange = () => {
  selectedChanges = null;
  renderChanges();
  $('comparison').textContent = 'Загружаем срезы…';
  refreshDailyChanges();
};
$('changes-search').oninput = renderChanges;
$('changes-direction').onchange = renderChanges;
$('changes-export').onclick = () => {
  const csv = [['МХ','Товар','БК','НМ','Магазин','Было','Стало','Разница'],...visibleChanges]
    .map(row => row.map(value => {
      const field = String(value);
      const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(field) ? "'"+field : field;
      return '"'+safe.replaceAll('"','""')+'"';
    }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pfc-changes-'+changesDate.value+'.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
};

function showHistory(data) {
  const tbody = $('runs-body');
  tbody.replaceChildren();
  for (const run of data.runs) {
    const duration = run.ended ? Math.round((new Date(run.ended)-new Date(run.started))/60000)+' мин' : '—';
    addRow(tbody,[dateTime(run.started),run.manual?'С сайта':'Серверный',statuses[run.status] || run.status,
      run.recorded+' / '+run.planned,run.errors,duration]);
  }
  if (!tbody.children.length) addRow(tbody,['Обходов пока нет']).cells[0].colSpan=6;
}


const shortDay = day => day.slice(8) + '.' + day.slice(5, 7);

const chartData = new WeakMap();
const chartResize = new ResizeObserver(entries => {
  for (const {target, contentRect} of entries) {
    const data = chartData.get(target);
    if (data && contentRect.width > 0) paintDailyChart(target, data.series, data.unit, contentRect.width);
  }
});

function drawDailyChart(container, series, unit) {
  chartData.set(container, {series, unit});
  chartResize.observe(container);
  paintDailyChart(container, series, unit, container.clientWidth);
}

function clearDailyChart(container) {
  chartResize.unobserve(container);
  chartData.delete(container);
  container.replaceChildren();
}

function paintDailyChart(container, series, unit, availableWidth) {
  container.replaceChildren();
  const points = series.map(({quantity}, index) => ({ index, quantity }))
    .filter(({quantity}) => quantity !== undefined);
  const previous = series.map(({previousQuantity}, index) => ({ index, quantity: previousQuantity }))
    .filter(({quantity}) => quantity !== undefined);
  if ((!points.length && !previous.length) || !availableWidth) return;

  const width = Math.floor(availableWidth);
  const height = width < 550 ? 270 : 360;
  const left = 52, right = width - 12, top = 32, bottom = height - 58;
  const slot = (right - left) / series.length;
  const x = index => left + slot * (index + 0.5);
  const rawStep = Math.max(1, ...[...points, ...previous].map(point => point.quantity)) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, rawStep)));
  const step = ([1, 2, 5, 10].find(factor => factor * magnitude >= rawStep) || 10) * magnitude;
  const max = step * 4;
  const y = value => bottom - value * (bottom - top) / max;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', unit + ' по дням');
  const node = (tag, attributes, label, parent = svg) => {
    const element = document.createElementNS(svg.namespaceURI, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (label !== undefined) element.textContent = label;
    parent.append(element);
    return element;
  };

  node('text', {x: 2, y: 16}, unit);
  for (let tick = 0; tick <= 4; tick++) {
    const value = tick * step;
    node('line', {x1: left, x2: right, y1: y(value), y2: y(value), class: 'chart-grid'});
    node('text', {x: left - 8, y: y(value) + 4, 'text-anchor': 'end'}, number.format(value));
  }
  node('path', {d: 'M ' + left + ' ' + top + ' V ' + bottom + ' H ' + right, class: 'chart-axis'});
  const barWidth = Math.min(88, slot * 0.66);
  previous.forEach(({index, quantity}) => {
    const barHeight = Math.max(2, bottom - y(quantity));
    node('rect', {x: x(index) - barWidth / 2, y: bottom - barHeight, width: barWidth, height: barHeight, rx: 2, class: 'chart-bar-previous'});
  });
  const currentWidth = previous.length ? barWidth * 0.60 : barWidth;
  points.forEach(({index, quantity}) => {
    const barHeight = Math.max(2, bottom - y(quantity));
    node('rect', {x: x(index) - currentWidth / 2, y: bottom - barHeight, width: currentWidth, height: barHeight, rx: 2, class: 'chart-bar'});
    if (!previous.length && series.length <= 7 && slot >= 37) {
      node('text', {x: x(index), y: bottom - barHeight - 8, 'text-anchor': 'middle', class: 'chart-value'}, number.format(quantity));
    }
  });
  const labelStep = Math.max(1, Math.ceil(37 / slot));
  series.forEach(({day}, index) => {
    if (index === series.length - 1 || (index % labelStep === 0 && series.length - 1 - index >= labelStep)) {
      node('text', {x: x(index), y: bottom + 19, 'text-anchor': 'middle'}, shortDay(day));
    }
  });
  node('text', {x: right, y: height - 7, 'text-anchor': 'end'}, 'Дата, МСК');

  if (points.length > 1) {
    const meanX = points.reduce((sum, point) => sum + point.index, 0) / points.length;
    const meanY = points.reduce((sum, point) => sum + point.quantity, 0) / points.length;
    const variance = points.reduce((sum, point) => sum + (point.index - meanX) ** 2, 0);
    const slope = points.reduce((sum, point) => sum + (point.index - meanX) * (point.quantity - meanY), 0) / variance;
    const first = points[0].index;
    const last = points.at(-1).index;
    const trendY = index => y(Math.min(max, Math.max(0, meanY + slope * (index - meanX))));
    node('line', {x1: x(first), y1: trendY(first), x2: x(last), y2: trendY(last), class: 'chart-trend'});
    if (container.id !== 'shipment-chart') {
      node('line', {x1: left, y1: height - 10, x2: left + 22, y2: height - 10, class: 'chart-trend'});
      node('text', {x: left + 28, y: height - 7}, 'Линейный тренд');
    }
  }
  if (container.id === 'shipment-chart' && points.length) {
    const average = points.reduce((sum, point) => sum + point.quantity, 0) / points.length;
    node('line', {x1:left,x2:right,y1:y(average),y2:y(average),class:'chart-average'});
  }
  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  tooltip.hidden = true;
  series.forEach(({day, quantity, previousDay, previousQuantity}, index) => {
    const describe = (date, value) => shortDay(date) + ' · ' + (value === undefined ? 'Нет данных' : number.format(value) + ' ' + unit.split(', ')[1]);
    const currentText = describe(day, quantity);
    const previousText = previousDay ? describe(previousDay, previousQuantity) : '';
    const description = previousDay ? 'Выбранный: ' + currentText + '. Предыдущий: ' + previousText : currentText;
    const hit = node('rect', {x: left + slot * index, y: top, width: slot, height: bottom - top, class: 'chart-hit', tabindex: 0, 'aria-label': description});
    const show = () => {
      tooltip.textContent = previousDay ? 'Выбранный: ' + currentText + '\nПредыдущий: ' + previousText : currentText;
      tooltip.hidden = false;
      const half = tooltip.offsetWidth / 2 + 4;
      tooltip.style.left = Math.max(half, Math.min(width - half, x(index))) + 'px';
    };
    const hide = () => { tooltip.hidden = true; };
    hit.addEventListener('pointerenter', show);
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('focus', show);
    hit.addEventListener('blur', hide);
    hit.addEventListener('click', show);
    hit.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  });
  container.append(svg, tooltip);
}

let shipmentRows = null;
const moscowDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
const shipmentAverage = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function renderShipments() {
  const chart = $('shipment-chart');
  const body = $('shipment-body');
  clearDailyChart(chart);
  body.replaceChildren();
  $('shipment-legend').hidden = !shipmentRows?.length;
  $('shipment-details').hidden = !shipmentRows?.length;
  const today = shipmentRows?.find(row => row.day === todayMsk());
  $('shipment-today').textContent = 'Сегодня · ' + (today ? number.format(today.quantity)+' шт.' : 'нет данных');
  $('shipment-average').hidden = true;
  $('shipment-trend-label').hidden = true;
  if (!shipmentRows?.length) {
    $('shipment-summary').textContent = token?.site === 'oskol'
      ? 'Нет подтверждённых данных об отгрузках. Оценка по остаткам доступна в «Магазины по расходу».'
      : shipmentRows ? 'За период данных нет' : 'История отгрузок недоступна';
    return;
  }
  const days = Number($('shipment-period').value);
  const end = Date.parse(moscowDay.format(new Date()) + 'T00:00:00Z');
  const quantities = new Map(shipmentRows.map(row => [row.day, row.quantity]));
  const series = Array.from({ length: days }, (_, index) => {
    const day = new Date(end - (days - index - 1) * 86400000).toISOString().slice(0, 10);
    const previousDay = new Date(end - (days * 2 - index - 1) * 86400000).toISOString().slice(0, 10);
    return { day, quantity: quantities.get(day), previousDay, previousQuantity: quantities.get(previousDay) };
  });
  const known = series.filter(row => row.quantity !== undefined);
  const total = known.reduce((sum, row) => sum + row.quantity, 0);
  $('shipment-average').hidden = !known.length;
  $('shipment-trend-label').hidden = known.length < 2;
  if (known.length) $('shipment-average').textContent = 'Линия среднего · ' + shipmentAverage.format(total / known.length) + ' шт./день';
  $('shipment-summary').textContent = known.length
    ? 'Всего ' + number.format(total) + ' шт. · Среднее ' + shipmentAverage.format(total / known.length) + ' шт./день · Данных за ' + known.length + ' из ' + days + ' дн.'
    : 'За период данных нет';
  const range = (first, last) => shortDay(first) + '–' + shortDay(last);
  $('shipment-current-range').textContent = range(series[0].day, series.at(-1).day);
  $('shipment-previous-range').textContent = range(series[0].previousDay, series.at(-1).previousDay);
  const formatQuantity = value => value === undefined ? 'Нет данных' : number.format(value);
  for (const {day, quantity, previousDay, previousQuantity} of series) {
    addRow(body, [shortDay(day), formatQuantity(quantity), shortDay(previousDay), formatQuantity(previousQuantity)]);
  }
  drawDailyChart(chart, series, 'Подготовлено, шт.');
}

$('shipment-period').addEventListener('change', renderShipments);

let movementRows = [];
let movementSelected;
let movementSequence = 0;
const movementChart = $('movement-chart');

const movementValue = (value, units = '') =>
  value == null ? 'Нет данных' : number.format(value) + (units ? ' ' + units : '');

const signedMovement = value => value == null ? 'Нет данных' : (value > 0 ? '+' : '') + number.format(value) + ' шт.';
const changedCoverage = row => row?.coverage_changed || row?.previous_planned != null && row?.planned != null && row.previous_planned !== row.planned;
const movementCoverage = row => changedCoverage(row)
  ? 'Охват МХ изменился: ' + number.format(row.previous_planned) + ' → ' + number.format(row.planned)
  : '';

function selectMovementDay(row) {
  movementSelected = row.day;
  $('movement-readout').hidden = false;
  $('movement-date').textContent = shortDay(row.day) + ' · МСК';
  $('movement-received').textContent = movementValue(row.received,'шт.');
  $('movement-stock').textContent = movementValue(row.stock,'шт.');
  $('movement-occupied').textContent = movementValue(row.occupied,'МХ');
  const flow = $('movement-estimated-flow');
  flow.hidden = token?.site !== 'oskol';
  flow.textContent = flow.hidden ? '' : row.estimated_in == null
    ? 'Для оценки движения нужны полные обходы с одинаковым набором МХ за два соседних дня.'
    : 'Оценка по БК: прирост ' + movementValue(row.estimated_in,'шт.') +
      ' · снижение ' + movementValue(row.estimated_out,'шт.');
  $('movement-estimate').textContent = row.coverage_changed
    ? 'Набор МХ изменился. Остатки этих обходов не сравниваются.'
    : row.stock_change == null
    ? 'Для разницы нужны полные срезы за выбранную дату и предыдущий календарный день.'
    : number.format(row.stock) + ' − ' + number.format(row.previous_stock) + ' = ' + signedMovement(row.stock_change) +
      (changedCoverage(row) ? ' · ' + movementCoverage(row) : '');
  $('movement-scan-time').textContent = row.last_start
    ? 'Обходы: ' + dateTime(row.previous_start) + ' → ' + dateTime(row.last_start)
    : 'В этот день нет полного обхода.';
  for (const mark of movementChart.querySelectorAll('[data-day]')) {
    mark.setAttribute('aria-pressed',String(mark.dataset.day === movementSelected));
  }
}

function paintMovement() {
  const width = Math.floor(movementChart.clientWidth);
  movementChart.replaceChildren();
  if (width < 200 || !movementRows.some(row => row.stock != null || row.received != null)) return;
  const height = width < 550 ? 265 : 355;
  const left = width < 550 ? 51 : 66;
  const right = width - 49, top = 29, bottom = height - 33;
  const slot = (right-left)/movementRows.length;
  const x = index => left + slot*(index+0.5);
  const maxAxis = values => {
    const raw = Math.max(1,...values)/4;
    const power = 10 ** Math.floor(Math.log10(Math.max(1,raw)));
    const steps = [1, 2, 2.5, 3, 4, 5, 6, 7.5, 10];
    return steps.map(n => Math.ceil(n * power)).find(step => step >= raw) * 4;
  };
  const maxUnits = maxAxis(movementRows.flatMap(row => [row.stock ?? 0,Math.abs(row.received ?? 0)]));
  const step = maxUnits / 4;
  const minUnits = step * Math.floor(Math.min(0,...movementRows.map(row => row.received ?? 0)) / step);
  const yUnits = value => bottom - (bottom-top)*(value-minUnits)/(maxUnits-minUnits);
  const maxCells = maxAxis(movementRows.map(row => row.occupied ?? 0));
  const y = (value,max) => bottom - (bottom-top)*value/max;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  svg.setAttribute('role','group');
  svg.setAttribute('aria-label','Движение и загрузка склада по дням');
  function mark(tag,attrs,label) {
    const el = document.createElementNS(ns,tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    if (label !== undefined) el.textContent = label;
    svg.append(el);
    return el;
  }
  for (let value=minUnits;value<=maxUnits;value+=step) {
    const level = yUnits(value);
    mark('line',{x1:left,x2:right,y1:level,y2:level,class:value===0 ? 'movement-zero' : 'movement-grid'});
    mark('text',{x:left-8,y:level+4,'text-anchor':'end'},number.format(value));
  }
  for (let i=0;i<=4;i++) {
    mark('text',{x:right+8,y:y(maxCells*i/4,maxCells)+4,class:'movement-mx-label'},number.format(maxCells*i/4));
  }
  mark('text',{x:left,y:15},'Штук');
  mark('text',{x:right,y:15,'text-anchor':'end',class:'movement-mx-label'},'МХ');
  const barWidth = Math.min(52,slot*.72);
  movementRows.forEach((row,i) => {
    if (row.received != null) {
      const barY = yUnits(row.received), zero = yUnits(0);
      mark('rect',{x:x(i)-barWidth/2,y:Math.min(barY,zero),width:barWidth,height:Math.abs(zero-barY),
        rx:2,class:row.received<0 ? 'movement-bar movement-negative' : 'movement-bar'});
      const label = number.format(row.received);
      if (slot >= label.length*8+10) {
        mark('text',{x:x(i),y:Math.max(top+12,Math.min(barY,zero)-7),
          'text-anchor':'middle',class:'movement-bar-label'},label);
      }
    }
    const labelStep = Math.max(1,Math.ceil(38/slot));
    if (i===movementRows.length-1 || (i%labelStep===0 && movementRows.length-1-i>=labelStep)) {
      mark('text',{x:x(i),y:bottom+21,'text-anchor':'middle'},shortDay(row.day));
    }
  });
  for (const [key,position] of [['stock',yUnits],['occupied',value => y(value,maxCells)]]) {
    let path = '', next = 'M';
    movementRows.forEach((row,i) => {
      if (row[key] == null) {next = 'M'; return;}
      path += next+x(i)+' '+position(row[key])+' ';
      next = 'L';
    });
    mark('path',{d:path,class:'movement-line movement-'+key});
    movementRows.forEach((row,i) => {
      if (row[key] != null) mark('circle',{cx:x(i),cy:position(row[key]),r:3,class:'movement-dot movement-'+key});
    });
  }
  movementRows.forEach((row,i) => {
    const hit = mark('rect',{x:left+slot*i,y:top,width:slot,height:bottom-top,
      class:'movement-hit',tabindex:0,role:'button','data-day':row.day,
      'aria-pressed':String(row.day===movementSelected),
      'aria-label':shortDay(row.day)+'. Принято от продавцов: '+movementValue(row.received,'шт.')+
        '. Остаток: '+movementValue(row.stock,'шт.')+'. Занято: '+movementValue(row.occupied,'МХ')});
    hit.addEventListener('pointerenter',event => { if (event.pointerType === 'mouse') selectMovementDay(row); });
    hit.addEventListener('click',() => selectMovementDay(row));
    hit.addEventListener('keydown',event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectMovementDay(row);
      }
    });
  });
  movementChart.append(svg);
}
new ResizeObserver(paintMovement).observe(movementChart);

function renderClosedDayReceipts(rows) {
  // The RPC returns consecutive Moscow dates in ascending order, including today.
  const yesterday = rows.at(-2);
  const known = yesterday?.received != null;
  $('received-today').textContent = known ? number.format(yesterday.received) : '—';
  $('received-note').textContent = yesterday
    ? shortDay(yesterday.day) + ' МСК · ' + (known ? 'по транзакциям WB' : 'нет данных')
    : 'Нет данных за вчера';
}

async function refreshMovement() {
  const session = token;
  if (!session) return;
  const seq = ++movementSequence;
  const period_days = Number($('movement-period').value);
  const status = $('movement-status');
  status.textContent = 'Загружаем срезы…';
  let rows;
  try {
    rows = await request('/rest/v1/rpc/pfc_warehouse_movement',{period_days},session);
  } catch {
    if (session !== token || seq !== movementSequence) return;
    movementRows = [];
    paintMovement();
    $('movement-readout').hidden = true;
    $('movement-details').hidden = true;
    $('received-today').textContent = '—';
    $('received-note').textContent = 'Данные недоступны';
    status.textContent = 'Не удалось загрузить данные. Нажми «Обновить».';
    return;
  }
  if (session !== token || seq !== movementSequence) return;
  movementRows = rows;
  renderClosedDayReceipts(rows);
  const last = rows.findLast(row => row.stock != null || row.received != null);
  const selected = rows.find(row => row.day === movementSelected && (row.stock != null || row.received != null)) || last;
  $('movement-details').hidden = !last;
  $('movement-readout').hidden = !last;
  status.textContent = last ? '' : 'За выбранный период нет полных обходов.';
  const tbody = $('movement-body');
  tbody.replaceChildren();
  for (const row of rows) addRow(tbody,[shortDay(row.day),movementValue(row.received),signedMovement(row.stock_change),movementValue(row.stock),
    movementValue(row.occupied),dateTime(row.previous_start),dateTime(row.last_start),movementCoverage(row)||'—']);
  if (selected) selectMovementDay(selected);
  paintMovement();
}
$('movement-period').onchange = refreshMovement;

let deliveriesRequest = 0;
async function loadUpcoming(session) {
  const requestId = ++deliveriesRequest;
  try {
    const report = await rpc('pfc_upcoming_deliveries',session);
    if (session !== token || requestId !== deliveriesRequest) return;
    showUpcoming(report);
  } catch {
    if (session === token && requestId === deliveriesRequest) {
      $('delivery-status').textContent = 'Не удалось обновить список поставок.';
    }
  }
}

function showUpcoming(report) {
  const days = $('delivery-days');
  const details = $('delivery-details');
  const body = $('delivery-body');
  days.replaceChildren();
  body.replaceChildren();
  const today = todayMsk();
  const rows = (report?.deliveries || []).filter(row => row.day >= today);
  const history = report?.history || [];
  const historyBody = $('delivery-history-body');
  historyBody.replaceChildren();
  $('delivery-history').hidden = history.length === 0;
  for (const entry of history) {
    addRow(historyBody, [
      shortDay(entry.day),
      number.format(entry.delivery_count),
      entry.box_count == null ? '—' : number.format(entry.box_count),
      entry.last_seen_at ? dateTime(entry.last_seen_at) : '—'
    ]);
  }
  days.hidden = details.hidden = rows.length === 0;
  $('delivery-status').textContent = report?.collected_at
    ? 'Поставок: ' + number.format(rows.length) + ' · WB ' + dateTime(report.collected_at) + ' МСК'
    : 'Подтверждённого списка WB пока нет.';
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.day)) grouped.set(row.day,[]);
    grouped.get(row.day).push(row);
  }
  function showRows(list) {
    body.replaceChildren();
    for (const row of list) {
      addRow(body,[shortDay(row.day),row.id,row.packing,number.format(row.quantity),row.plate || '—']);
    }
  }
  showRows(rows);
  for (const [day,list] of grouped) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    const boxes = list.filter(row => /^короб/iu.test(row.packing)).reduce((count,row)=>count+row.quantity,0);
    button.textContent = shortDay(day) + ' · ' + number.format(list.length) + ' пост.' +
      (boxes ? ' · ' + number.format(boxes) + ' короб.' : '');
    button.onclick = () => {
      showRows(list);
      details.querySelector('summary').textContent = 'Поставки на ' + shortDay(day);
      details.open = true;
    };
    days.append(button);
  }
  const summary = details.querySelector('summary');
  summary.textContent = 'Все поставки';
  details.ontoggle = () => {
    if (!details.open) {
      showRows(rows);
      summary.textContent = 'Все поставки';
    }
  };
}

async function refresh(reportError=true) {
  if (refreshing) return refreshing;
  const session = token;
  $('refresh').disabled = true;
  void loadUpcoming(session);
  refreshing = Promise.allSettled([rpc('read_pfc_stock',session),rpc('pfc_analitik_history',session),rpc('pfc_sellers',session),rpc('pfc_shipment_history',session),rpc('pfc_store_consumption',session)])
    .then(async ([stock,history,directory,shipments,consumption])=>{
      if (token !== session) return;
      if (stock.status === 'rejected') throw stock.reason;
      shipmentRows = shipments.status === 'fulfilled' ? shipments.value : null;
      renderShipments();
      showConsumption(consumption.status === 'fulfilled' ? consumption.value : null);
      if (directory.status === 'fulfilled') sellers = directory.value;
      renderHistoryShops();
      showStock(stock.value);
      $('seller-status').textContent = directory.status === 'fulfilled'
        ? 'Строк без привязки к магазину: '+number.format(products.filter(row => !sellers[row[3]]).length)
        : 'Справочник недоступен. Проверьте запуск sellers.sql.';
      if (history.status === 'fulfilled') showHistory(history.value);
      else {
        $('runs-body').replaceChildren();
        const message = 'История недоступна. Проверьте установку analytics.sql.';
        addRow($('runs-body'),[message]).cells[0].colSpan=6;
      }
      await Promise.all([refreshDailyChanges(),refreshMovement()]);
    }).catch(error=>{
      if (token === session) {
        if (reportError) note(error.message);
      }
    }).finally(()=>{refreshing=undefined;$('refresh').disabled=false;});
  return refreshing;
}

async function progress(initial = false) {
  if (!token || progressPromise || requesting) return progressPromise;
  const session = token;
  progressPromise = (async ()=>{
    try {
      const {current:run,finished} = await rpc('pfc_scan_activity',session);
      if (token !== session) return;
      const state = run?.state;
      $('start').disabled = requesting || state === 'queued' || state === 'running';
      $('scan-state').textContent = statuses[state] || 'Обходов пока нет';
      $('scan-state').closest('.scan').toggleAttribute('data-running',state==='running');
      const hasScope = run?.planned > 0;
      $('scan-stats').textContent = hasScope ? run.recorded+' из '+run.planned+' МХ · '+run.errors+' ошибок' : '';
      $('progress').hidden = state !== 'running' || !hasScope;
      if (state==='running' && hasScope) {
        $('progress').max=run.planned;
        $('progress').value=run.recorded;
      }
      const completion = finished ? [finished.id,finished.status,finished.ended].join('|') : null;
      const needsRefresh = completion && completion !== lastCompletion;
      lastCompletion = completion;
      if (needsRefresh && !initial) {
        if (refreshing) await refreshing;
        if (token === session) await refresh(false);
      }
    } catch (error) {
      if (token !== session) return;
      $('start').disabled = true;
      $('scan-state').textContent = 'Статус обхода недоступен';
    }
  })().finally(()=>{progressPromise=undefined;});
  return progressPromise;
}

const registryForm = $('registry-form');
let registryBusy = false;
function showRegistry(addresses) {
  $('registry-count').textContent = 'Активных МХ: ' + number.format(addresses.length);
  $('registry-list').textContent = addresses.join('\n');
}
async function loadRegistry(session) {
  try {
    const addresses = await request('/rest/v1/rpc/pfc_location_registry',{},session);
    if (token === session) showRegistry(addresses);
  } catch (error) {
    if (token === session) $('registry-message').textContent = error.message;
  }
}
registryForm.onsubmit = async event => {
  event.preventDefault();
  const session = token;
  if (!session || registryBusy) return;
  const parse = id => [...new Set($(id).value.trim().split(/[\s,;]+/).filter(Boolean))];
  const add_mx = parse('registry-add');
  const remove_mx = parse('registry-remove');
  const message = $('registry-message');
  if ((!add_mx.length && !remove_mx.length) ||
      [...add_mx,...remove_mx].some(mx => !/^\d{2,3}\.\d{2}\.\d{2,3}$/.test(mx)) ||
      add_mx.some(mx => remove_mx.includes(mx))) {
    message.textContent = 'Укажи уникальные адреса в формате 02.01.03. Один адрес нельзя добавить и убрать одновременно.';
    return;
  }
  registryBusy = true;
  const button = registryForm.querySelector('button');
  button.disabled = true;
  try {
    const addresses = await request('/rest/v1/rpc/pfc_location_registry',{add_mx,remove_mx},session);
    if (token !== session) return;
    showRegistry(addresses);
    registryForm.reset();
    message.textContent = 'Сохранено. Адреса будут учтены со следующего обхода.';
  } catch (error) {
    if (token === session) message.textContent = error.message;
  } finally {
    registryBusy = false;
    button.disabled = false;
  }
};

async function connect(session) {
  token = session;
  let site;
  try {
    site = await rpc('pfc_account_site',session);
    if (!['ivanovo','oskol'].includes(site)) throw Error('Аккаунту не назначен склад.');
  } catch (error) {
    if (token === session) signOut(error.message);
    return;
  }
  if (token !== session) return;
  session.site = site;
  void loadRegistry(session);
  $('schedule').textContent = (site === 'oskol' ? '08:30 и 20:30' : SCAN_SCHEDULE_MSK) + ' МСК';
  $('workspace').hidden = false;
  $('top-actions').hidden = false;
  $('login').hidden = true;
  $('meta').textContent = site === 'oskol' ? 'ПФЦ Старый Оскол' : 'ПФЦ Иваново';
  note('');
  await progress(true);
  if (token !== session) return;
  await refresh();
  if (token === session) {
    progressTimer = setInterval(() => { if (!document.hidden) progress(); },10000);
    stockTimer = setInterval(async () => {
      if (document.hidden) return;
      await refresh(false);
      await progress();
    },90000);
  }
}
let sellerCheck;
$('seller-check-form').onsubmit = async event => {
  event.preventDefault();
  const session = token;
  const check = Symbol();
  sellerCheck = check;
  const status = $('seller-check-status');
  const output = $('seller-check-result');
  const button = $('seller-check-submit');
  output.hidden = true;
  output.replaceChildren();
  status.textContent = 'Проверяем карточку WB…';
  button.disabled = true;
  const active = () => token === session && sellerCheck === check;
  try {
    const nm = $('seller-check-article').value.trim();
    const id = await request('/rest/v1/rpc/pfc_request_seller', {nm}, session);
    const deadline = Date.now() + 100000;
    while (active() && Date.now() < deadline) {
      const job = await request('/rest/v1/rpc/pfc_read_seller', {job:id}, session);
      if (!active()) return;
      if (!job || job.state === 'failed') throw Error('WB не вернул реквизиты. Проверьте НМ и повторите.');
      if (job.state === 'complete') {
        for (const [label, value] of Object.entries({
          'Магазин':job.result.name, 'ID продавца':job.result.id, 'Юр. наименование':job.result.legalName,
          'Адрес':job.result.address, 'ИНН':job.result.inn, 'КПП':job.result.kpp,
          'ОГРН / ОГРНИП':job.result.ogrn, 'Номер регистрации':job.result.registrationNumber,
          'Email':job.result.email, 'Страница магазина':job.result.sellerUrl
        })) {
          const term = document.createElement('dt');
          const detail = document.createElement('dd');
          term.textContent = label;
          detail.textContent = value || (job.result.legalPending ? 'Ожидает проверки' : 'Не указано на WB');
          output.append(term, detail);
        }
        output.hidden = false;
        status.textContent = job.result.legalPending ? 'Магазин найден. Реквизиты пока недоступны.' : '';
        void refresh(false);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    if (active()) status.textContent = 'Проверка заняла больше времени. Нажмите кнопку повторно.';
  } catch (error) {
    if (active()) status.textContent = error.message;
  } finally {
    if (sellerCheck === check) button.disabled = false;
  }
};

function parseWbShopId(value) {
  const clean = value.trim();
  if (/^[1-9]\d{0,15}$/.test(clean)) return clean;
  try {
    const url = new URL(clean);
    if (['https://wildberries.ru','https://www.wildberries.ru'].includes(url.origin)) {
      return url.pathname.match(/^\/seller\/([1-9]\d{0,15})\/?$/)?.[1];
    }
  } catch {
    // Invalid input is reported next to the form.
  }
}

$('seller-link-details').addEventListener('toggle', () => {
  if ($('seller-link-details').open && !$('seller-link-article').value) {
    $('seller-link-article').value = $('seller-check-article').value;
  }
});
$('seller-link-form').onsubmit = async event => {
  event.preventDefault();
  const session = token;
  if (!session) return;
  const form = event.currentTarget;
  const button = form.querySelector('button');
  const status = $('seller-link-status');
  const shop_id = parseWbShopId($('seller-link-id').value);
  const shop_name = $('seller-link-name').value.trim();
  const nm = $('seller-link-article').value.trim();
  if (!shop_id || !shop_name) {
    status.textContent = 'Укажи ID или ссылку на магазин WB и его название.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Сохраняем привязку…';
  try {
    const saved = await request('/rest/v1/rpc/pfc_link_seller',{nm,shop_id,shop_name},session);
    if (token !== session) return;
    if (!saved) {
      status.textContent = 'Этот НМ уже привязан к другому магазину.';
      return;
    }
    status.textContent = 'Привязка сохранена.';
    await refresh();
  } catch (error) {
    if (token === session) status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

function signOut(message='', forget=true) {
  deliveriesRequest++;
  showUpcoming(null);
  movementSequence++;
  movementRows = [];
  movementSelected = undefined;
  movementChart.replaceChildren();
  $('movement-body').replaceChildren();
  $('movement-status').textContent = '';
  $('movement-readout').hidden = true;
  $('movement-details').hidden = true;
  $('seller-link-form').reset();
  $('seller-link-status').textContent = '';
  $('seller-link-details').open = false;
  reportSequence++;
  selectedChanges = null;
  renderChanges();
  $('received-today').textContent = '—';
  $('received-note').textContent = '';
  $('expense-dialog').close();
  $('expense-title').textContent = '';
  $('expense-summary').textContent = '';
  $('expense-days').replaceChildren();
  $('expense-articles').replaceChildren();
  registryForm.reset();
  for (const id of ['registry-count','registry-list','registry-message']) $(id).textContent = '';
  $('ranking-dialog').close();
  $('ranking-body').replaceChildren();
  stockRanking = [];
  drawRanking('overview-ranking',stockRanking);
  $('stock-ranking-open').disabled = true;
  showConsumption(null);
  renderStorageCapacity(undefined);
  sellerCheck = null;
  $('seller-check-form').reset();
  $('seller-check-submit').disabled = false;
  $('seller-check-status').textContent = '';
  $('seller-check-result').replaceChildren();
  $('seller-check-result').hidden = true;
  shipmentRows = null;
  renderShipments();
  token=undefined; lastCompletion=undefined; sellers={};
  if (forget) {
    try { localStorage.removeItem(storageKey); } catch {}
  }
  clearInterval(progressTimer);
  clearInterval(stockTimer);
  $('workspace').hidden=true;
  $('top-actions').hidden=true;
  $('login').hidden=false;
  $('meta').textContent='Вход для сотрудников';
  if ($('detail').open) $('detail').close();
  note(message);
}
$('login').onsubmit = async event=>{
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  const password = $('password');
  button.disabled=true;
  try {
    if (!SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')) throw Error('Добавьте Publishable key в config.js.');
    const data=await request('/auth/v1/token?grant_type=password',{email:$('email').value.trim(),password:password.value},null);
    const session = {id:crypto.randomUUID()};
    applyAuthResponse(session,data);
    const connected = connect(session);
    persistSession(session);
    await connected;
  } catch (error) {
    note(error.status===400 || error.status===401 ? 'Проверьте email и пароль Supabase Auth.' : error.message);
  } finally {password.value='';button.disabled=false;}
};
$('start').onclick = async ()=>{
  if (!token || requesting) return;
  requesting=true;
  $('start').disabled=true;
  try {
    await rpc('request_pfc_scan');
    $('scan-state').textContent='В очереди';
  } catch (error) {note(error.message);}
  finally {requesting=false;}
  await progressPromise;
  await progress();
};
$('refresh').onclick = async ()=>{note('');await refresh();await progress();};
$('logout').onclick = () => {
  const access = token?.access;
  signOut();
  if (access) post('/auth/v1/logout?scope=local',{},access).catch(() => {});
};
$('schedule').textContent = SCAN_SCHEDULE_MSK+' МСК';
route();
try { sessionStorage.removeItem(legacyStorageKey); } catch {}
const stored = readStoredSession();

async function resumeSession() {
  if (!token || document.hidden) return;
  await refresh();
  await progress();
}
document.addEventListener('visibilitychange',resumeSession);
window.addEventListener('pageshow', event => { if (event.persisted) resumeSession(); });
window.addEventListener('online',resumeSession);
window.addEventListener('storage', event => {
  if (event.key !== storageKey || !token) return;
  const session = readStoredSession();
  if (session?.id === token.id) Object.assign(token,session);
  else signOut('Сессия изменена в другой вкладке.',false);
});


let historyBusy = false;
function storeHistoryRows(report, period, store) {
  if (!report.end) return {rows:[],compared:0};
  const dayMs = 86400000;
  const end = Date.parse(report.end);
  const dates = Array.from({length:period+1},(_,i)=>
    new Date(end-(period-i)*dayMs).toISOString().slice(0,10));
  const measured = new Set(report.days);
  const products = new Map();
  for (const item of report.items) {
    const key = JSON.stringify([item.barcode,item.article]);
    const entry = products.get(key) || {item, daily:new Map()};
    entry.item = item;
    entry.daily.set(item.day,Number(item.quantity));
    products.set(key,entry);
  }
  const intervals = dates.slice(1).map((day,i)=>measured.has(day)&&measured.has(dates[i]));
  const compared = intervals.filter(Boolean).length;
  const header = ['Магазин','БК','НМ','Товар','Было','Стало','Разница','Снижение, шт.','Прирост, шт.',
    'Сопоставлено суток','Суток со снижением','Частота снижения, %','Среднее снижение, шт./сутки',...dates];
  const rows = [...products.values()].map(({item,daily})=>{
    const qty = dates.map(day=>measured.has(day) ? daily.get(day) ?? 0 : null);
    let loss=0,gain=0,falls=0;
    for(let i=0;i<intervals.length;i++) {
      if(!intervals[i]) continue;
      const diff = qty[i+1]-qty[i];
      if(diff<0) {loss-=diff;falls++;}
      else gain+=diff;
    }
    const start=qty[0],finish=qty.at(-1);
    return [store,item.barcode,item.article,item.name,start,finish,
      start===null || finish===null ? null : finish-start,compared?loss:null,compared?gain:null,
      compared,compared?falls:null,compared?Math.round(1000*falls/compared)/10:null,
      compared?Math.round(100*loss/compared)/100:null,...qty];
  });
  return {rows:[header,...rows],compared};
}

$('history-shop').onchange = () => {
  $('history-export').disabled = historyBusy || !$('history-shop').value;
  $('history-message').textContent = '';
};
$('history-export').onclick = async () => {
  const session = token;
  const shop = $('history-shop').value;
  if (!session || !shop || historyBusy) return;
  const name = $('history-shop').selectedOptions[0].textContent;
  const period = Number($('history-days').value);
  historyBusy = true;
  $('history-export').disabled = true;
  $('history-message').textContent = 'Готовим отчёт…';
  try {
    const report = await request('/rest/v1/rpc/pfc_store_history',{shop,days:period},session);
    if (session !== token) return;
    const {rows,compared} = storeHistoryRows(report,period,name);
    if (rows.length<2) { $('history-message').textContent = 'За этот период позиций магазина нет.'; return; }
    const csv = rows.map(row=>row.map(field=>{
      const value = typeof field==='number' ? String(field).replace('.',',') : String(field ?? '');
      const safe = typeof field==='string' && /^[\s]*[=+@-]/.test(value) ? "'"+value : value;
      return '"'+safe.replaceAll('"','""')+'"';
    }).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href=url;
    link.download='pfc-magazin-'+shop+'-'+period+'d.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('history-message').textContent = 'Позиций: '+(rows.length-1)+' · сопоставлено суток: '+compared+' из '+period;
  } catch (error) {
    if (token===session) $('history-message').textContent=error.message;
  } finally {
    historyBusy=false;
    $('history-export').disabled=!$('history-shop').value;
  }
};
if (stored) connect(stored).catch(error=>note(error.message));



const dashboardMethods = {
  movement: [
    ['Приёмка от продавцов', 'Столбцы показывают подтверждённое количество штук по транзакциям WB «Приемка Товара от Продавца» за закрытую дату МСК. Сборка, стикеровка, раскладка и подготовка к отгрузке сюда не входят.'],
    ['Остаток и занятые МХ', 'Линии показывают общий остаток и занятые адреса по последнему полному обходу, начатому в эту дату. Левая шкала в штуках, правая — в МХ.'],
    ['Изменение остатка', 'В деталях даты показан остаток по последнему полному обходу за дату минус остаток по последнему полному обходу предыдущего календарного дня. При изменении охвата МХ рядом появляется отметка.'],
    ['Оценка по БК', 'Для Старого Оскола сравниваем остаток каждого БК по всему складу между полными срезами соседних дней с одинаковым набором МХ. Приросты и снижения суммируются отдельно. Перемещения внутри склада взаимно погашаются. Списание, корректировки и приход с расходом между обходами могут менять оценку.'],
    ['Пропуски', 'Столбец остаётся пустым, пока транзакции дня не подтверждены. Явный ноль в деталях означает, что подтверждённая сводка не содержит приёмки этого ПФЦ.']
  ],
  shipments: [
    ['Что показывает', 'Количество штук по операциям WB «Подготовка к отгрузке» для этого ПФЦ. Данные записываются в журнал отгрузок Supabase по московской дате. Штатный сбор выполняется в начале вечернего обхода в 23:00 МСК. Возможна ручная корректировка итогов.'],
    ['Как устроено сравнение', 'Текущий период — 7 или 30 календарных дней, включая сегодня. Предыдущий — столько же дней непосредственно перед ним. Бирюзовые столбцы — текущий период, синие — предыдущий. Сопоставляются первый день с первым, второй со вторым и так далее. Подсказка столбца показывает обе фактические даты.'],
    ['Формула', 'Всего — сумма известных значений текущего периода. Среднее — эта сумма, делённая на число дней с данными. Пример: 1 960 штук за 6 дней дают 326,7 шт./день. Пустая дата остаётся без столбца. Явно записанный ноль учитывается как день с данными.'],
    ['Как читать тренд', 'Пунктир — линейная регрессия по известным значениям текущего периода. Она показывает направление изменения, без прогноза на будущие даты. Горизонтальная линия показывает среднее за дни с данными в выбранном периоде. Показатель «Сегодня» берётся из записи за текущую дату по МСК. Открой «Данные по дням» для точных чисел.'],
    ['Ограничение', 'Операции после вечернего сбора могут отсутствовать в сумме. Для сверки закрытого дня используй фильтр по дате в журнале транзакций WB.']
  ],
  load: [
    ['Что считаем', 'Долю занятых мест хранения в последнем полном срезе. МХ занят, если в его списке есть хотя бы одна товарная позиция.'],
    ['Формула', 'Занятые МХ ÷ все МХ в срезе × 100%, с округлением до целого процента. Пример: 299 из 935 — около 32%. Строки «Паллеты» и «Стеллажи» показывают занятые и проверенные МХ каждой зоны.'],
    ['Зачем нужен показатель', 'По нему видно, где остаются свободные адреса. Одна единица товара и полная ячейка одинаково занимают одно МХ. Объём товара этот показатель не измеряет.']
  ],
  capacity: [
    ['Что показывает', 'Заполнение склада по количеству товарных единиц. Числитель — сумма штук по всем товарным строкам последнего полного обхода. Вместимость задаётся для каждого склада отдельно.'],
    ['Формула', 'Количество единиц ÷ вместимость склада × 100%. Если вместимость ещё не задана, отображается только количество единиц. Повторяющийся штрихкод учитывается по количеству единиц во всех его МХ.'],
    ['Как читать шкалу', 'Зелёный участок — до 70% (136 500 ШК), жёлтый — от 70% до 100%, красный — от полной вместимости. При высоком заполнении маркер может упереться в край шкалы, а число над ней продолжит показывать фактический процент.'],
    ['Зачем нужен показатель', 'Помогает оценить запас вместимости по штукам. Значение обновляется с полным обходом и может отличаться от текущего баланса WB из-за времени среза.']
  ],
  trend: [
    ['Что показывает', 'Количество занятых МХ по последнему полному срезу каждой из последних доступных дат по МСК. На графике до семи дат с данными. Даты без полного среза пропускаются.'],
    ['Как считается', 'Для каждой даты считаются МХ с непустым списком товаров. Пунктир показывает линейный тренд по отображённым точкам. Точки расположены через одинаковый шаг, даже если между датами есть пропуски.'],
    ['Как использовать', 'Рост означает, что товар занял больше адресов. Расширение списка МХ тоже может изменить число, поэтому при сравнении до и после добавления стеллажей учитывай изменение охвата.']
  ],
  stockRank: [
    ['Что сравниваем', 'Магазины по количеству единиц товара в последнем полном срезе. Для каждой позиции сопоставляем НМ с ID магазина в справочнике. Затем суммируем штуки по всем ячейкам и НМ магазина.'],
    ['Как читать карточку', 'Карточка показывает пять крупнейших магазинов. Длина полосы — доля от количества у лидера, а не процент от всего склада. Кнопка «Все магазины» открывает полный рейтинг.'],
    ['Товары без магазина', 'Если НМ ещё не привязан к магазину, его количество вынесено отдельной строкой. Оно входит в остатки склада, но не распределяется по магазинам.'],
    ['Зачем нужен рейтинг', 'Быстро показывает, чей товар составляет основную часть запасов. Количество штук не показывает объём хранения или долю продаж.']
  ],
  consumption: [
    ['Что показывает рейтинг', 'Оценка заказов по снижению остатков. Рейтинг помогает сравнить расход товаров разных магазинов по данным обходов. Фактический суточный итог WB по складу показан отдельно в графике «Подготовлено к отгрузке».'],
    ['Период и источник', 'Берём последний полный срез каждого доступного дня за период до 7 суток, включая срез на обеих границах. Используются обходы той же конфигурации МХ, что и последний полный обход. Нужны данные как минимум за два разных дня.'],
    ['Формула', 'Сначала суммируем остаток каждого НМ по складу. Для каждой пары соседних доступных срезов берём максимум из нуля и разницы «было − стало». Затем складываем снижения по НМ каждого магазина и по всем сравнениям.'],
    ['Пример', 'Остаток изменился 20 → 14 → 18 → 10. Расход по оценке: 6 + 0 + 8 = 14 шт. Пополнение на 4 не вычитается из расхода. Перекладка внутри склада не меняет суммарный остаток НМ.'],
    ['Как читать рейтинг', 'Карточка показывает пять магазинов с наибольшим расходом. «Все магазины» открывает список, включая магазины с нулевым снижением за сравниваемые срезы. Расход по НМ без привязки показан отдельно. По клику на магазин видны итоги по датам и по НМ. Среднее учитывает только пары соседних календарных дней, включая нулевой расход. Через пропуск даты сравниваются ближайшие доступные срезы, и расход за такой интервал входит в общий итог.'],
    ['Ограничение', 'Снижение остатков может включать списания и другие корректировки. Поставки между обходами могут скрыть часть отгрузок. Например, если приняли 10 шт. и отгрузили 6 шт. одного НМ, остаток вырастет на 4 шт., а оценка расхода за этот интервал составит 0 шт.']
  ],
  checked: [['Как считается', 'Количество уникальных адресов МХ в последнем полном срезе, который принял Supabase. Включает занятые и пустые адреса.'], ['Как использовать', 'Сверяй число с текущим реестром. Во время нового обхода сводка ещё показывает предыдущий полный срез. Прогресс текущего запуска отображается отдельно.']],
  busy: [['Как считается', 'Число адресов с хотя бы одной товарной позицией в последнем полном срезе. Один МХ считается один раз независимо от того, сколько в нём товаров.']],
  free: [['Формула', 'Все проверенные МХ минус занятые МХ. Адрес считается свободным, когда в полном срезе у него пустой список товаров.'], ['Зачем нужен показатель', 'Показывает количество свободных системных адресов. Физически соседнее место может быть перекрыто габаритным товаром.']],
  units: [['Формула', 'Сумма поля количества по всем товарам во всех МХ последнего полного среза. Например, 3 единицы в одной ячейке и 5 в другой дают 8 штук, даже если БК одинаковый.'], ['Зачем нужен показатель', 'Показывает объём запаса в штуках. Для оценки вместимости эта же сумма используется в карточке «Хранение на ПФЦ».']],
  stores: [['Как считается', 'Число уникальных ID магазинов в текущих остатках. Магазин учитывается, если хотя бы один НМ его товара сопоставлен со справочником и присутствует в полном срезе. НМ без найденного магазина показатель не увеличивают.']],
  stock: [['Что в таблице', 'Товарные строки последнего полного среза: МХ, название, БК, НМ, количество и магазин, если НМ сопоставлен со справочником.'], ['Как использовать', 'Поиск и фильтры сужают список. Нажатие на адрес открывает содержимое ячейки. CSV выгружает текущую выборку с учётом фильтров.']],
  storeReport: [['Что выгружается', 'CSV по выбранному магазину и периоду 1, 3 или 7 суток. Строки разделяются по паре БК и НМ. Остатки суммируются по всем МХ из последнего полного среза каждого доступного дня.'], ['Как считается', 'Сравниваются только соседние календарные даты, у которых есть срез с обеих сторон. Если товар отсутствует в полном срезе, его остаток равен нулю. Пропущенный срез даёт пустое значение.'], ['Столбцы расхода', 'Снижение и прирост складываются отдельно. Частота снижения — доля сопоставленных суток, когда остаток упал. Среднее снижение — суммарное снижение, делённое на число сопоставленных суток.']],
  seller: [['Как работает', 'Введите НМ товара. Запрос отправляется серверному обработчику, который пытается найти продавца в WB и показать доступные реквизиты.'], ['Что может повлиять', 'Если WB ограничивает доступ или не публикует часть реквизитов, эти данные могут быть недоступны. «Магазин не определён» в остатках означает, что связи с НМ пока нет в справочнике.']],
  schedule: [['Что показывает', 'Настроенные часы запуска автоматических обходов по МСК. Историю фактических запусков и результат смотри в «Журнале обходов».'], ['Ручной запуск', 'Кнопка «Запустить обход» отправляет отдельный запрос на сервер. Расписание отображается из настроек сайта.']],
  map: [['Откуда данные', 'Адреса и их состояние взяты из последнего полного среза. Зелёная карточка означает, что в МХ есть товар. Серые карточки — пустые адреса.'], ['Адаптивные полки', 'Когда проверены все МХ на полке, занятые карточки делят ширину поровну. На стеллажах с пятью ячейками полка рассчитана на пять позиций. Поиск по адресу показывает реальные позиции. Нажатие открывает товары конкретного МХ.'], ['Ограничение', 'Ширина карточки описывает визуальную группировку, а не габариты товара или фактическую занятость соседней ячейки.']],
  received: [['Источник', 'Сумма штук по транзакциям WB «Приемка Товара от Продавца» для этого ПФЦ за вчерашний календарный день по МСК.'], ['Как читать', 'Дата указана под числом. До подтверждения транзакций дня показывается прочерк. Записанный ноль означает, что подтверждённый итог приёмки равен нулю. Изменение общего остатка видно в деталях графика движения.']],
  changes: [['Что сравниваем', 'Первый и последний полные обходы, начатые в выбранный календарный день по МСК. Сравнение доступно при одинаковом списке МХ.'], ['Формула', 'Разница по МХ, БК и НМ = «Стало» − «Было». Перекладка может дать две строки с противоположными знаками.'], ['Как использовать', 'Выбери дату, отфильтруй прирост или снижение, найди нужный товар или магазин и при необходимости выгрузи текущую выборку в CSV.']],
  runs: [['Что показывает', 'Последние запуски с датой МСК, источником, статусом, количеством записанных МХ, числом ошибок и длительностью. Длительность вычисляется от старта до завершения и округляется до минут.'], ['Как читать результат', 'Первая цифра — сколько адресов записано в результат запуска, вторая — сколько запланировано. Ошибочные адреса тоже входят в первую цифру. Для успешного полного обхода проверяй статус, совпадение количества и ноль ошибок.']]
};

const methodDialog = $('method-dialog');
for (const label of document.querySelectorAll('[data-help]')) {
  const title = label.textContent.trim();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'method-button';
  button.textContent = '?';
  button.setAttribute('aria-label', 'Как рассчитывается: ' + title);
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => {
    $('method-title').textContent = title;
    const body = $('method-body');
    body.replaceChildren();
    for (const [heading, description] of dashboardMethods[label.dataset.help]) {
      const section = document.createElement('section');
      const h3 = document.createElement('h3');
      const text = document.createElement('p');
      h3.textContent = heading;
      text.textContent = description;
      section.append(h3,text);
      body.append(section);
    }
    methodDialog.scrollTop = 0;
    methodDialog.showModal();
  };
  if (label.tagName === 'H2') {
    const group = document.createElement('div');
    group.className = 'method-heading';
    label.replaceWith(group);
    group.append(label,button);
  } else {
    label.append(' ',button);
  }
}
