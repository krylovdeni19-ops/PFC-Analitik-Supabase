
const $ = id => document.getElementById(id);
let products = [];
let sellers = {};
let warehouseCells = [];
let occupied = new Set();
const pallet = mx => mx.startsWith('01.01.');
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
  const grid=$('map-grid');
  const search=$('cell-search').value.trim();
  const mode=$('map-zone').value;
  grid.replaceChildren();
  grid.className=mode==='pallet'?'pallets':'grid';
  const racks = new Map();
  for (const {mx} of warehouseCells) {
    if (!mx.includes(search) || pallet(mx) !== (mode === 'pallet')) continue;
    if (mode === 'pallet') {grid.append(cellButton(mx,mx)); continue;}
    const [rack,shelf,cell] = mx.split('.');
    if (!racks.has(rack)) {
      const group = document.createElement('div');
      group.className = 'rack';
      const heading = document.createElement('h3');
      heading.textContent = 'Стеллаж ' + rack;
      const cells = document.createElement('div');
      cells.className = 'cells';
      group.append(heading,cells);
      grid.append(group);
      racks.set(rack,cells);
    }
    racks.get(rack).append(cellButton(mx,shelf+'.'+cell));
  }
  if(!grid.children.length) grid.textContent='МХ не найдены';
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
const storageKey = 'pfc-analitik-new-access-token';
let token;
let progressTimer;
let stockTimer;
let progressPromise;
let refreshing;
let requesting = false;
let lastJob;
let latestRun;

async function request(path,body,session=token) {
  const headers = {apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'};
  if (session) headers.Authorization = 'Bearer ' + session;
  const response = await fetch(SUPABASE_URL + path,{
    method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) {
    const error = Error(response.status === 401 ? 'Войдите снова.' :
      response.status === 403 ? 'У аккаунта нет доступа к этому отчёту.' : 'Supabase вернул ошибку HTTP ' + response.status + '.');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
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

function showStock(data) {
  if (!Array.isArray(data.cells) || !data.cells.length) throw Error('Полного среза склада пока нет.');
  latestRun = data.status;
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
  $('total-units').textContent = number.format(products.reduce((sum,row)=>sum+row[4],0));
  $('util').textContent = number.format(Math.round(share))+'%';
  $('meter').style.width = share+'%';
  $('util-label').textContent = number.format(occupied.size)+' занято из '+number.format(size)+' МХ';
  $('stamp').textContent = 'Срез '+dateTime(data.ended)+' МСК';
  renderSellers();
  renderStock();
  renderMap();
}

function showHistory(data) {
  const [before,after] = data.comparison || [];
  $('comparison').textContent = after ? dateTime(before)+' → '+dateTime(after)+' МСК' : 'Нужны два полных обхода';
  const changes = $('changes-body');
  changes.replaceChildren();
  for (const row of data.changes) {
    const diff = row.after - row.before;
    addRow(changes,[row.mx,row.name+' · '+row.barcode,row.before,row.after,(diff>0?'+':'')+diff]);
  }
  if (!changes.children.length) addRow(changes,[after?'Изменений нет':'Пока недостаточно данных']).cells[0].colSpan=5;
  $('bars').replaceChildren(); $('dates').replaceChildren();
  const max = Math.max(1,...data.trend.map(day=>day.occupied));
  for (const {day,occupied} of data.trend) {
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.height = 100*occupied/max+'%';
    bar.title = day+' · '+occupied+' занятых МХ';
    bar.setAttribute('aria-label',bar.title);
    $('bars').append(bar);
    const label = document.createElement('span');
    label.textContent = day.slice(8)+'.'+day.slice(5,7);
    $('dates').append(label);
  }
  $('chart-note').textContent = data.trend.length ? 'Показано дней с полным обходом: '+data.trend.length : 'Пока нет полных обходов.';
  const tbody = $('runs-body');
  tbody.replaceChildren();
  for (const run of data.runs) {
    const duration = run.ended ? Math.round((new Date(run.ended)-new Date(run.started))/60000)+' мин' : '—';
    addRow(tbody,[dateTime(run.started),run.manual?'С сайта':'Серверный',statuses[run.status] || run.status,
      run.recorded+' / '+run.planned,run.errors,duration]);
  }
  if (!tbody.children.length) addRow(tbody,['Обходов пока нет']).cells[0].colSpan=6;
}


let shipmentRows = null;
const moscowDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
const shipmentAverage = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function renderShipments() {
  const chart = $('shipment-chart');
  const body = $('shipment-body');
  chart.replaceChildren();
  body.replaceChildren();
  $('shipment-details').hidden = !shipmentRows?.length;
  if (!shipmentRows?.length) {
    $('shipment-summary').textContent = shipmentRows ? 'За период данных нет' : 'История отгрузок недоступна';
    return;
  }
  const days = Number($('shipment-period').value);
  const end = Date.parse(moscowDay.format(new Date()) + 'T00:00:00Z');
  const quantities = new Map(shipmentRows.map(row => [row.day, row.quantity]));
  const series = Array.from({ length: days }, (_, index) => {
    const day = new Date(end - (days - index - 1) * 86400000).toISOString().slice(0, 10);
    return { day, quantity: quantities.get(day) };
  });
  const known = series.filter(row => row.quantity !== undefined);
  const total = known.reduce((sum, row) => sum + row.quantity, 0);
  const maximum = Math.max(1, ...known.map(row => row.quantity));
  $('shipment-summary').textContent = known.length
    ? 'Всего ' + number.format(total) + ' шт. · Среднее ' + shipmentAverage.format(total / known.length) + ' шт./день · Данных за ' + known.length + ' из ' + days + ' дн.'
    : 'За период данных нет';
  series.forEach(({ day, quantity }, index) => {
    const date = day.slice(8) + '.' + day.slice(5, 7);
    const value = quantity === undefined ? 'Нет данных' : number.format(quantity);
    addRow(body, [date, value]);
    const column = document.createElement('div');
    column.title = date + ' · ' + value;
    const track = document.createElement('div');
    const bar = document.createElement('span');
    if (quantity !== undefined) bar.style.height = 'max(2px, ' + (quantity / maximum * 100) + '%)';
    track.append(bar);
    const label = document.createElement('small');
    if (days === 7 || index % 5 === 0 || index === days - 1) label.textContent = date;
    column.append(track, label);
    chart.append(column);
  });
}
$('shipment-period').addEventListener('change', renderShipments);

async function refresh(reportError=true) {
  if (refreshing) return refreshing;
  const session = token;
  $('refresh').disabled = true;
  refreshing = Promise.allSettled([rpc('read_pfc_stock',session),rpc('pfc_analitik_history',session),rpc('pfc_sellers',session),rpc('pfc_shipment_history',session)])
    .then(([stock,history,directory,shipments])=>{
      if (token !== session) return;
      if (stock.status === 'rejected') throw stock.reason;
      shipmentRows = shipments.status === 'fulfilled' ? shipments.value : null;
      renderShipments();
      if (directory.status === 'fulfilled') sellers = directory.value;
      renderHistoryShops();
      showStock(stock.value);
      $('seller-status').textContent = directory.status === 'fulfilled'
        ? 'Строк без привязки к магазину: '+number.format(products.filter(row => !sellers[row[3]]).length)
        : 'Справочник недоступен. Проверьте запуск sellers.sql.';
      if (history.status === 'fulfilled') showHistory(history.value);
      else {
        for (const id of ['changes-body','runs-body','bars','dates']) $(id).replaceChildren();
        const message = 'История недоступна. Проверьте установку analytics.sql.';
        $('comparison').textContent = message;
        $('chart-note').textContent = message;
        addRow($('runs-body'),[message]).cells[0].colSpan=6;
      }
    }).catch(error=>{
      if (token === session) {
        if (error.status === 401) signOut('Сессия истекла. Войдите снова.');
        else if (reportError) note(error.message);
      }
    }).finally(()=>{refreshing=undefined;$('refresh').disabled=false;});
  return refreshing;
}

async function progress() {
  if (!token || progressPromise || requesting) return progressPromise;
  const session = token;
  progressPromise = (async ()=>{
    try {
      const job = await rpc('pfc_scan_progress',session);
      if (token !== session) return;
      const active = job?.state==='queued' || job?.state==='running';
      const run = active || job?.state==='failed' ? job : latestRun || job;
      const state = run?.state;
      $('start').disabled = active || requesting || state === 'running';
      $('scan-state').textContent = statuses[state] || 'Обходов пока нет';
      $('scan-state').closest('.scan').toggleAttribute('data-running',state==='running');
      $('scan-stats').textContent = run && state!=='queued' ? run.recorded+' из '+run.planned+' МХ · '+run.errors+' ошибок' : '';
      $('progress').hidden = state !== 'running';
      if (state==='running') {
        $('progress').max=run.planned;
        $('progress').value=run.recorded;
      }
      const finished = lastJob && job && (lastJob.id!==job.id || lastJob.state!==job.state) &&
        ['complete','failed'].includes(job.state);
      lastJob = job;
      if (finished) await refresh();
    } catch (error) {
      if (token !== session) return;
      $('start').disabled = true;
      if (error.status===401) signOut('Сессия истекла. Войдите снова.');
      else $('scan-state').textContent = 'Статус обхода недоступен';
    }
  })().finally(()=>{progressPromise=undefined;});
  return progressPromise;
}

async function connect(accessToken) {
  if (!accessToken) throw Error('Supabase не выдал сессию.');
  token = accessToken;
  sessionStorage.setItem(storageKey,token);
  $('workspace').hidden = false;
  $('top-actions').hidden = false;
  $('login').hidden = true;
  $('meta').textContent = 'Склад · Supabase';
  note('');
  await refresh();
  if (token !== accessToken) return;
  await progress();
  if (token === accessToken) {
    progressTimer = setInterval(progress,10000);
    stockTimer = setInterval(async () => {
      if (document.hidden) return;
      await refresh(false);
      await progress();
    },90000);
  }
}
function signOut(message='') {
  shipmentRows = null;
  renderShipments();
  token=undefined; latestRun=undefined; lastJob=undefined; sellers={};
  sessionStorage.removeItem(storageKey);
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
    await connect(data.access_token);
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
$('logout').onclick = ()=>signOut();
$('schedule').textContent = SCAN_SCHEDULE_MSK+' МСК';
route();
const stored = sessionStorage.getItem(storageKey);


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
if (stored) connect(stored).catch(error=>signOut(error.message));

