/* 采购项目排期看板 — 零依赖单页应用 */
'use strict';
/* ---------- utils ---------- */
const DAY = 86400000;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NAME_RE = /^\[(\d{4}\.\d{2})\]_[^_]+_[^_]+_/;
const shortName = n => String(n ?? '').replace(NAME_RE, '');
const nameMonth = n => { const m = String(n ?? '').match(NAME_RE); return m ? m[1] : ''; };
const uid = () => 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const iso = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const d = s => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); };
const addDays = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const TODAY = iso(today());
const WD = ['日', '一', '二', '三', '四', '五', '六'];
const fmtCN = s => { const t = d(s); return `${t.getMonth() + 1}/${t.getDate()} 周${WD[t.getDay()]}`; };

/* ---------- constants ---------- */
const LEVELS = ['30万以下', '一般', '重大', '特别重大'];
const METHODS = ['公开招标', '邀请招标', '单一来源', '合作采购', '商务洽谈', '询比价', '30万以下'];
const DEFAULT_TEMPLATE = [
  { id: 'n1', name: '公告评审及审批', days: 2 },
  { id: 'n2', name: '立项审批流程', days: 2 },
  { id: 'n3', name: '补充公告', days: 3, optional: true },
  { id: 'n4', name: '供应商报名及审核', elastic: true },
  { id: 'n5', name: '采购需求审批及流程', days: 3 },
  { id: 'n6', name: '保密协议、承诺函签署', days: 3 },
  { id: 'n7', name: 'esow发放', days: 1 },
  { id: 'n8', name: '技术交流', elastic: true },
  { id: 'n9', name: '供应商审厂', elastic: true },
  { id: 'n10', name: '供应商准入', days: 5 },
  { id: 'n11', name: '质量协议签署', elastic: true },
  { id: 'n12', name: '终审', days: 1 },
  { id: 'n13', name: '招标文件审批及发布', days: 1 },
  { id: 'n14', name: '供应商标前准备', elastic: true },
  { id: 'n15', name: '控制价（CE）/商务分析', elastic: true },
  { id: 'n16', name: '开标', days: 1, milestone: true },
  { id: 'n17', name: '定点会及定点流程审批', days: 3, milestone: true },
  { id: 'n18', name: '中标通知书发放', days: 1, milestone: true },
  { id: 'n19', name: '合同签署', days: 5 },
  { id: 'n20', name: 'EPS准入', days: 3 },
  { id: 'n21', name: '价格维护', days: 2 },
];
const DEFAULT_MATRIX = { n4: [3, 3, 5, 10], n8: [5, 7, 7, 10], n9: [5, 7, 7, 10], n11: [5, 7, 7, 10], n14: [7, 7, 10, 14], n15: [5, 7, 7, 10] };
const DEFAULT_EVENTS = ['n16', 'n17', 'n18', 'n9'];
const HOLIDAY_RANGES = [
  ['2026-01-01', '2026-01-03'], ['2026-02-15', '2026-02-23'], ['2026-04-04', '2026-04-06'],
  ['2026-05-01', '2026-05-05'], ['2026-06-19', '2026-06-21'], ['2026-09-25', '2026-09-27'], ['2026-10-01', '2026-10-07'],
  ['2027-01-01', '2027-01-03'], ['2027-02-05', '2027-02-13'], ['2027-04-03', '2027-04-05'],
  ['2027-05-01', '2027-05-05'], ['2027-06-09', '2027-06-09'], ['2027-09-15', '2027-09-15'], ['2027-10-01', '2027-10-07'],
];
const OVERRIDES = ['2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10',
  '2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09'];
const STATUS_TEXT = { done: '已完成', active: '进行中', pending: '未开始', overdue: '延期', skipped: '已跳过' };
const ZOOM_DW = { day: 30, week: 12, month: 5 };

function expandRanges(ranges) {
  const out = [];
  for (const [a, b] of ranges) { let t = d(a); const e = d(b); while (t <= e) { out.push(iso(t)); t = addDays(t, 1); } }
  return out;
}
function defaultSettings() {
  return {
    template: JSON.parse(JSON.stringify(DEFAULT_TEMPLATE)),
    matrix: JSON.parse(JSON.stringify(DEFAULT_MATRIX)),
    events: [...DEFAULT_EVENTS],
    holidays: expandRanges(HOLIDAY_RANGES),
    overrides: [...OVERRIDES],
  };
}

/* ---------- scheduling engine ---------- */
let S = null; // settings shortcut
function isWorkday(dt) {
  const k = iso(dt);
  if (S.overrides.includes(k)) return true;
  if (S.holidays.includes(k)) return false;
  const w = dt.getDay();
  return w !== 0 && w !== 6;
}
function firstWorkdayOnAfter(dt) { let t = dt; let guard = 0; while (!isWorkday(t) && guard++ < 400) t = addDays(t, 1); return t; }
function prevWorkdayOnBefore(dt) { let t = dt; let guard = 0; while (!isWorkday(t) && guard++ < 400) t = addDays(t, -1); return t; }
function nextWorkdayAfter(dt) { return firstWorkdayOnAfter(addDays(dt, 1)); }
function spanEnd(start, n) { let t = start; for (let i = 1; i < n; i++) t = nextWorkdayAfter(t); return t; }
function addWorkdays(dt, n) {
  let t = dt; const step = n >= 0 ? 1 : -1;
  for (let i = 0; i < Math.abs(n); i++) t = step > 0 ? nextWorkdayAfter(t) : prevWorkdayOnBefore(addDays(t, -1));
  return t;
}
function workdaysBetween(a, b) { // workdays in [a, b)
  let n = 0, t = a; const e = b; let guard = 0;
  if (a <= b) { while (t < e && guard++ < 2000) { if (isWorkday(t)) n++; t = addDays(t, 1); } return n; }
  while (t > e && guard++ < 2000) { t = addDays(t, -1); if (isWorkday(t)) n--; } return n;
}
function nodeDays(tpl, level) {
  if (tpl.elastic) { const m = S.matrix[tpl.id]; return m ? m[Math.max(0, LEVELS.indexOf(level))] : 7; }
  return Math.max(1, tpl.days || 1);
}
function buildStages(p, cursorOverride) {
  const stages = []; let cursor = cursorOverride ? d(cursorOverride) : d(p.start);
  S.template.forEach((tpl, i) => {
    if ((tpl.optional && !p.includeExtra) || (tpl.id === 'n20' && p.method === '公开招标')) { stages.push({ tplId: tpl.id, name: tpl.name, days: nodeDays(tpl, p.level), skipped: true, start: null, end: null, actualEnd: null, note: '', ms: !!tpl.milestone }); return; }
    const days = nodeDays(tpl, p.level);
    const s = firstWorkdayOnAfter(cursor), e = spanEnd(s, days);
    stages.push({ tplId: tpl.id, name: tpl.name, days, skipped: false, start: iso(s), end: iso(e), actualEnd: null, note: '', ms: !!tpl.milestone });
    cursor = addDays(e, 1);
  });
  return stages;
}
function stageStatus(st) {
  if (st.skipped) return 'skipped';
  if (st.actualEnd) return 'done';
  if (st.end < TODAY) return 'overdue';
  if (st.start <= TODAY) return 'active';
  return 'pending';
}
function projectStats(p) {
  const live = p.stages.filter(s => !s.skipped);
  const done = live.filter(s => s.actualEnd).length;
  const progress = live.length ? Math.round(done / live.length * 100) : 0;
  const cur = live.find(s => !s.actualEnd) || null;
  let status = 'pending';
  if (live.length && done === live.length) status = 'done';
  else if (live.some(s => stageStatus(s) === 'overdue')) status = 'overdue';
  else if (live.some(s => stageStatus(s) === 'active')) status = 'active';
  return { progress, cur, status, total: live.length, done };
}
function shiftPendingFrom(p, fromIso) {
  let cursor = d(fromIso);
  for (const st of p.stages) {
    if (st.skipped || st.actualEnd) continue;
    const s = firstWorkdayOnAfter(cursor), e = spanEnd(s, st.days);
    st.start = iso(s); st.end = iso(e); cursor = addDays(e, 1);
  }
}
function rebuildPending(p) {
  const old = p.stages;
  const fresh = buildStages(p, TODAY);
  p.stages = fresh.map(ns => {
    const o = old.find(x => x.tplId === ns.tplId);
    if (o && o.actualEnd) return { ...ns, actualEnd: o.actualEnd, note: o.note || '' };
    if (o && o.skipped) return { ...ns, skipped: true, start: null, end: null };
    return ns;
  });
}
function rebuildAll(p) {
  const old = p.stages;
  p.stages = buildStages(p).map(ns => {
    const o = old.find(x => x.tplId === ns.tplId);
    return o && o.actualEnd ? { ...ns, actualEnd: o.actualEnd, note: o.note || '' } : ns;
  });
}
function computeDayInfo(fromIso, toIso) {
  const map = {}; let t = d(fromIso); const e = d(toIso); let guard = 0;
  while (t <= e && guard++ < 1500) {
    const k = iso(t); const covers = [], evts = [];
    // 业务安排只计工作日：跨周末的节点不把周六日算作当天安排
    const work = isWorkday(t);
    for (const p of data.projects) for (const st of p.stages) {
      if (st.skipped || st.actualEnd || !st.start || !work) continue;
      if (st.start <= k && k <= st.end) { covers.push({ p, st }); if (S.events.includes(st.tplId)) evts.push({ p, st }); }
    }
    const trips = data.trips.filter(tr => tr.start <= k && k <= tr.end);
    const conflicts = [];
    for (const c of covers) if (c.st.tplId === 'n16') {
      const others = covers.filter(x => x.p.id !== c.p.id);
      if (others.length || trips.length) conflicts.push({ ...c, others, trips });
    }
    map[k] = { load: evts.length + trips.length, evts, trips, conflicts, covers };
    t = addDays(t, 1);
  }
  return map;
}

/* ---------- seed ---------- */
function seed() {
  S = defaultSettings();
  const cumWorkdays = (level, k, method) => {
    let cum = 0, n = 0;
    for (const tpl of S.template) {
      if (tpl.optional) continue;
      if (tpl.id === 'n20' && method === '公开招标') continue;
      if (n >= k) break;
      cum += nodeDays(tpl, level); n++;
    }
    return cum;
  };
  const curDays = (level, k, method) => {
    let n = 0;
    for (const tpl of S.template) {
      if (tpl.optional) continue;
      if (tpl.id === 'n20' && method === '公开招标') continue;
      if (n === k) return nodeDays(tpl, level);
      n++;
    }
    return 1;
  };
  // [名称, 方式, 等级, 已完成节点数, 固定开始日(可选), 对接人] —— 进度为估算，界面可校准
  const rows = [
    ['雷达汽车光储充一体化产品样件（沙特）采购项目', '30万以下', '30万以下', 20, null, '毕公明'],
    ['吉利汽车2025年底护板第二批集采采购项目', '公开招标', '一般', 19, null, '沈斌超'],
    ['大疆无人机市充器', '30万以下', '30万以下', 20, null, '呼延洪'],
    ['雷达汽车光伏系统全套采购项目', '询比价', '一般', 20, null, '刘衡'],
    ['雷达汽车植保无人机平台第二代', '公开招标', '一般', 19, null, '刘衡'],
    ['极氪8X拓乐车载行李架', '合作采购', '一般', 20, null, '沈斌超'],
    ['雷达车载警示灯', '30万以下', '30万以下', 20, null, '张沙沙'],
    ['雷达水箱', '公开招标', '一般', 19, null, '刘衡'],
    ['夜间照明灯', '30万以下', '30万以下', 20, null, '卢杰'],
    ['大疆无人机市充器', '30万以下', '30万以下', 20, null, '呼延洪'],
    ['吉利汽车2026年第一批底护板集采', '公开招标', '一般', 19, null, '沈斌超'],
    ['PSP380转接线', '30万以下', '30万以下', 20, null, '于希洋'],
    ['物联网关', '30万以下', '30万以下', 20, null, '卢杰'],
    ['植保无人机铝平台', '30万以下', '30万以下', 20, null, '刘衡'],
    ['领克07GT拓乐行李架横杆和侧边帐篷', '合作采购', '一般', 20, null, '周鹏'],
    ['巡检无人机机库总成样件', '30万以下', '30万以下', 20, null, '毕公明'],
    ['PSD21智能双路适配器样件', '30万以下', '30万以下', 20, null, '毕公明'],
    ['车载OBC（充电机）样件采购', '30万以下', '30万以下', 20, null, '毕公明'],
    ['雷达巡检无人机机库总成样件', '30万以下', '30万以下', 20, null, '刘衡'],
    ['银河充电宝', '公开招标', '一般', 19, null, '高雅楠'],
    ['吉利银河等待礼充电宝', '合作采购', '一般', 20, null, '鲁加明'],
    ['领克挡泥板', '公开招标', '一般', 19, null, '高雅楠'],
    ['领克、吉利门槛装饰条集采', '公开招标', '一般', 19, null, '高雅楠'],
    ['吉利、领克行车记录仪', '公开招标', '重大', 19, null, '胡雪媛'],
    ['吉利车用对讲机', '单一来源', '一般', 20, null, '陈杰'],
    ['K011尾门门槛装饰条', '30万以下', '30万以下', 20, null, '高雅楠'],
    ['领克07GT拓乐车载行李架', '合作采购', '一般', 20, null, '沈斌超'],
    ['吉利D柱梅花标', '30万以下', '30万以下', 20, null, '聂君'],
    ['K011项目底盘护板设变', '合作采购', '一般', 20, null, '高雅楠'],
    ['吉利K011车台', '单一来源', '一般', 20, null, '陈杰'],
    ['小桌板&香氛套件RP样件', '公开招标', '一般', 19, null, '李一夫'],
    ['深圳佳诺充电桩', '合作采购', '一般', 20, null, '张沙沙'],
    ['领克900喷绘地板', '公开招标', '重大', 18, null, '江莹莹'],
    ['C02货箱高盖', '公开招标', '一般', 18, null, '张沙沙'],
    ['巡检无人机机库', '公开招标', '一般', 18, null, '刘衡'],
    ['吉利汽车2026年第二批底护板集采', '公开招标', '重大', 18, null, '鲁加明'],
    ['车载移动补胎无油空压机', '合作采购', '一般', 17, null, '刘衡'],
    ['磁化放油螺栓', '公开招标', '一般', 17, null, '鲁加明'],
    ['雷达汽车光伏系统全套采购项目', '合作采购', '一般', 15, null, '刘衡'],
    ['雷达智能双路适配器采购项目', '合作采购', '一般', 14, null, '刘衡'],
    ['雷达PSP380 40KW&V2V二代新品测试费', '单一来源', '一般', 14, null, '张沙沙'],
    ['雷达PSP380&V2V直流充电器二代', '单一来源', '一般', 14, null, '张沙沙'],
    ['2026年吉利汽车四合一集成式流媒体后视镜项目', '单一来源', '一般', 14, null, '胡雪媛'],
    ['雷达后斗横杆', '公开招标', '一般', 2, null, '张沙沙'],
    ['P166项目悬浮轮毂', '公开招标', '一般', 2, null, '聂军'],
    ['AI随行车采购项目', '公开招标', '一般', 2, null, '李一夫'],
    ['吉利智能手表钥匙', '公开招标', '一般', 2, null, '朱业浩'],
    ['吉利蓝牙HUB', '公开招标', '一般', 2, null, '陈钟悠扬'],
    ['2026年吉利全系4K行车记录仪项目', '公开招标', '一般', 2, null, '胡雪媛'],
    ['雷达卷帘盖横杆产品', '单一来源', '一般', 6, null, '张沙沙'],
    ['吉利P162底护板', '公开招标', '一般', 6, null, '高雅楠'],
    ['吉利汽车公司2026年通用3K行车记录仪设变项目', '合作采购', '一般', 6, null, '沈浩峰'],
    ['2026年极氪&领克汽车流媒体后视镜项目', '公开招标', '一般', 7, null, '胡雪媛'],
  ];
  const projects = rows.map(([name, method, level, k, fixedStart, contact]) => {
    const start = fixedStart || iso(addWorkdays(today(), -(cumWorkdays(level, k, method) + Math.floor(curDays(level, k, method) / 2))));
    const p = { id: uid(), name, method, level, start, includeExtra: false, contact: contact || '', initiated: k > 0, notes: '', createdAt: TODAY };
    p.stages = buildStages(p);
    let n = 0;
    for (const st of p.stages) { if (st.skipped) continue; if (n < k) { st.actualEnd = st.end; n++; } else break; }
    return p;
  });
  return {
    projects,
    trips: [{ id: uid(), start: '2026-12-15', end: '2026-12-16', label: '审厂·供应商现场', projectId: (projects.find(p => p.name === '领克、吉利门槛装饰条集采') || projects[0]).id }],
    settings: defaultSettings(),
  };
}

/* ---------- state & persistence ---------- */
let data = null;
let ui = { zoom: 'day', method: [], contact: [], status: [], sort: 'start', search: '', views: [], view: 'default' };
let mode = 'local', owner = true, cloudVersion = 0, lastSaved = '';
const undoStack = [];
const selection = new Set();
const LS_DATA = 'pgk.board.v1', LS_UI = 'pgk.ui.v1';
const API = '/functions/v1/app/api';
const GH_PAT = 'pgk.gh.pat';
const GH_GPAT = 'pgk.gh.gpat', GH_ROLE = 'pgk.gh.role', GH_DK = 'pgk.gh.dk', LS_CM = 'pgk.comments.v1';
let guest = false, ghAuth = null, threads = [], threadsRL = false;
let gh = null;
const b64enc = s => { const b = new TextEncoder().encode(s); let out = ''; for (let i = 0; i < b.length; i += 8192) out += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(out); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
function ghRepoFromHost() {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  if (!m) return null;
  const seg = location.pathname.split('/').filter(Boolean)[0];
  return { owner: m[1], repo: seg || m[1] + '.github.io' };
}
const emptyBoard = () => ({ projects: [], trips: [], settings: seed().settings });
const ghHeaders = pat => ({ Authorization: 'Bearer ' + pat, Accept: 'application/vnd.github+json' });
async function ghContents(pat) {
  return fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/contents/data.json` + (gh.branch ? `?ref=${encodeURIComponent(gh.branch)}` : ''), { headers: ghHeaders(pat) });
}
async function ghOwnerInit(pat) {
  const info = await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}`, { headers: ghHeaders(pat) });
  gh.branch = gh.branch || info.default_branch;
  try {
    const file = await ghContents(pat);
    gh.sha = file.sha;
    data = await parseBoardPayload(JSON.parse(b64dec(file.content)), pat);
  } catch (e) {
    if (e.status !== 404) throw e;
    gh.sha = ''; data = emptyBoard();
  }
  cloudVersion = 1;
}
async function parseBoardPayload(obj, pat) {
  if (obj && obj.v === 1 && obj.ct) return openEnvelope(obj, await ensureDataKey(pat));
  if (obj && obj.projects) return obj;
  throw new Error('bad-payload');
}
async function ensureDataKey(pat) {
  const dk = sessionStorage.getItem(GH_DK);
  if (dk) return importDataKey(dk);
  if (pat && ghAuth && ghAuth.wraps && ghAuth.wraps.recovery) {
    const w = ghAuth.wraps.recovery;
    const kek = await kdfKey(pat, b64u8(w.salt), ghAuth.iter);
    const raw = await decRaw(w, kek);
    sessionStorage.setItem(GH_DK, u8b64(raw));
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  throw new Error('no-data-key');
}
function clearSession() {
  for (const k of [GH_PAT, GH_GPAT, GH_ROLE, GH_DK]) sessionStorage.removeItem(k);
  owner = false; guest = false;
}

function normFilter(v) { return Array.isArray(v) ? v : (!v || v === 'all') ? [] : [v]; }
function normalizeUI() { ui.method = normFilter(ui.method); ui.contact = normFilter(ui.contact); ui.status = normFilter(ui.status); }
function loadUI() { try { const u = JSON.parse(localStorage.getItem(LS_UI)); if (u) ui = { ...ui, ...u }; } catch (e) {} normalizeUI(); }
function saveUI() { try { localStorage.setItem(LS_UI, JSON.stringify(ui)); } catch (e) {} }
async function fetchJSON(url, opt) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 3500);
  try {
    const res = await fetch(url, { ...opt, signal: ctl.signal, credentials: 'same-origin' });
    if (!res.ok) { const err = new Error('http ' + res.status); err.status = res.status; throw err; }
    return await res.json();
  } finally { clearTimeout(timer); }
}
async function initAdapter() {
  if (location.protocol === 'file:') { mode = 'local'; owner = true; return; }
  const cfg = await fetchJSON('gh.json').catch(() => null);
  const hostRepo = ghRepoFromHost();
  const ghCfg = cfg && cfg.owner && cfg.repo ? cfg : hostRepo;
  if (ghCfg) {
    mode = 'gh';
    gh = { owner: ghCfg.owner, repo: ghCfg.repo, api: String(ghCfg.apiOrigin || 'https://api.github.com').replace(/\/+$/, ''), branch: ghCfg.branch || '', sha: '' };
    ghAuth = await fetchJSON('auth.json?t=' + Date.now()).catch(() => null);
    const pat = sessionStorage.getItem(GH_PAT);
    const gpat = sessionStorage.getItem(GH_GPAT);
    owner = false; guest = false;
    if (pat) {
      try { await ghOwnerInit(pat); owner = true; }
      catch (e) {
        if (e.status === 401) { sessionStorage.removeItem(GH_PAT); sessionStorage.removeItem(GH_ROLE); }
        else if (e.message === 'no-data-key' || e.message === 'bad-payload' || e.name === 'OperationError') { clearSession(); }
        owner = false;
      }
    } else if (gpat && sessionStorage.getItem(GH_DK)) {
      try {
        await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues?per_page=1`, { headers: ghHeaders(gpat) });
        data = await parseBoardPayload(await fetchJSON('data.json?t=' + Date.now()), null);
        guest = true;
      } catch (e) {
        if (e.status === 401) { sessionStorage.removeItem(GH_GPAT); sessionStorage.removeItem(GH_ROLE); }
        else if (e.message === 'no-data-key' || e.message === 'bad-payload' || e.name === 'OperationError') { clearSession(); }
        guest = false;
      }
    }
    if (!data) data = emptyBoard();
    return;
  }
  try {
    const me = await fetchJSON(API + '/me');
    owner = !!me.owner;
    const st = await fetchJSON(API + '/state');
    mode = 'cloud';
    if (st && st.data && st.data.projects) { data = st.data; cloudVersion = st.version || 0; }
    else { data = seed(); if (owner) await pushCloud(true); }
  } catch (e) { mode = 'local'; owner = true; }
}
let saveTimer = null;
function save() {
  lastSaved = new Date().toTimeString().slice(0, 8);
  if (mode === 'local') { try { localStorage.setItem(LS_DATA, JSON.stringify(data)); } catch (e) {} renderFoot(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => (mode === 'gh' ? pushGH(false) : pushCloud(false)), 500);
}
async function pushGH(initial) {
  const pat = sessionStorage.getItem(GH_PAT);
  if (!pat) { owner = false; applyReadonly(); renderAll(); return; }
  try {
    const payload = await envelopeFrom(data, await ensureDataKey(pat));
    const body = { message: 'board update ' + new Date().toISOString(), content: b64enc(JSON.stringify(payload)) };
    if (gh.branch) body.branch = gh.branch;
    if (gh.sha) body.sha = gh.sha;
    const res = await fetch(`${gh.api}/repos/${gh.owner}/${gh.repo}/contents/data.json`, { method: 'PUT', headers: { ...ghHeaders(pat), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) { const err = new Error('http ' + res.status); err.status = res.status; throw err; }
    const j = await res.json();
    gh.sha = j.content && j.content.sha; renderFoot();
  } catch (e) {
    if (e.status === 409 || e.status === 422) {
      try { const file = await ghContents(pat); gh.sha = file.sha; data = await parseBoardPayload(JSON.parse(b64dec(file.content)), pat); renderAll(); toast('共享数据已被更新，已刷新到最新版本', 'err'); } catch (e2) {}
    } else if (e.status === 401) { sessionStorage.removeItem(GH_PAT); owner = false; applyReadonly(); renderAll(); toast('令牌已失效，已切换只读视图', 'err'); }
    else if (e.status === 403) toast('令牌无该仓库写入权限，改动暂存于本次会话', 'err');
    else if (!initial) toast('GitHub 保存失败，改动暂存于本次会话', 'err');
  }
}
async function pushCloud(initial) {
  try {
    const res = await fetchJSON(API + '/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, version: cloudVersion }) });
    cloudVersion = res.version; renderFoot();
  } catch (e) {
    if (e.status === 409) {
      try { const st = await fetchJSON(API + '/state'); data = st.data; cloudVersion = st.version; renderAll(); toast('云端数据已被更新，已刷新到最新版本', 'err'); } catch (e2) {}
    } else if (e.status === 401 || e.status === 403) { owner = false; applyReadonly(); renderAll(); toast('当前身份无编辑权限，已切换只读视图', 'err'); }
    else if (!initial) toast('云端保存失败，改动暂存于本次会话', 'err');
  }
}
/* ---------- password credentials (auth.json ciphertext) ---------- */
const u8b64 = u8 => { let out = ''; for (let i = 0; i < u8.length; i += 8192) out += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(out); };
const b64u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function kdfKey(pwd, salt, iter) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encToken(pat, pwd, iter) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await kdfKey(pwd, salt, iter);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pat)));
  return { salt: u8b64(salt), iv: u8b64(iv), ct: u8b64(ct) };
}
async function decToken(blob, pwd, iter) {
  const key = await kdfKey(pwd, b64u8(blob.salt), iter);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u8(blob.iv) }, key, b64u8(blob.ct)));
}
async function encTokenWithKey(pat, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pat)));
  return { iv: u8b64(iv), ct: u8b64(ct) };
}
async function encRaw(u8, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, u8));
  return { iv: u8b64(iv), ct: u8b64(ct) };
}
async function decRaw(blob, key) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u8(blob.iv) }, key, b64u8(blob.ct)));
}
const importDataKey = b64 => crypto.subtle.importKey('raw', b64u8(b64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
async function envelopeFrom(obj, key) {
  const e = await encRaw(new TextEncoder().encode(JSON.stringify(obj)), key);
  return { v: 1, iv: e.iv, ct: e.ct };
}
async function openEnvelope(env, key) {
  return JSON.parse(new TextDecoder().decode(await decRaw(env, key)));
}
const pwdStrong = s => s.length >= 12 && /[a-zA-Z]/.test(s) && /\d/.test(s);
async function putAuthFile(auth, pat) {
  let sha;
  try { sha = (await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/contents/auth.json`, { headers: ghHeaders(pat) })).sha; } catch (e) { if (e.status !== 404) throw e; }
  const body = { message: 'auth setup ' + new Date().toISOString(), content: b64enc(JSON.stringify(auth)) };
  if (gh.branch) body.branch = gh.branch;
  if (sha) body.sha = sha;
  const res = await fetch(`${gh.api}/repos/${gh.owner}/${gh.repo}/contents/auth.json`, { method: 'PUT', headers: { ...ghHeaders(pat), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) { const err = new Error('http ' + res.status); err.status = res.status; throw err; }
}
/* ---------- comments (GitHub Issues threads / local storage) ---------- */
const CM_MARK = '<!--pgk-->';
function localComments() { try { return JSON.parse(localStorage.getItem(LS_CM)) || {}; } catch (e) { return {}; } }
function saveLocalComments(o) { try { localStorage.setItem(LS_CM, JSON.stringify(o)); } catch (e) {} }
function threadFor(pid) { return threads.find(t => t.pid === pid); }
async function loadThreads() {
  if (mode === 'gh') {
    threadsRL = false;
    const pat = cmToken();
    if (!pat) { threads = []; return; }
    try {
      const K = await ensureDataKey(owner ? pat : null);
      const list = await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues?labels=pgk-comment&state=open&per_page=100`, { headers: ghHeaders(pat) });
      const map = {};
      for (const it of list) {
        const i = (it.body || '').indexOf(CM_MARK); if (i < 0) continue;
        let pid;
        try {
          const j = JSON.parse((it.body || '').slice(i + CM_MARK.length));
          pid = j.e ? (await openEnvelope(j.e, K)).pid : j.pid;
        } catch (e) { continue; }
        if (!pid) continue;
        if (!map[pid] || it.number < map[pid].number) map[pid] = { number: it.number, count: it.comments || 0 };
      }
      threads = Object.keys(map).map(pid => ({ pid, number: map[pid].number, count: map[pid].count }));
    } catch (e) { threads = []; if (e.status === 403 || e.status === 429) { threadsRL = true; toast('留言列表加载受限，请稍后点「刷新数据」重试', 'err'); } }
  } else if (mode === 'local') {
    const all = localComments();
    threads = Object.keys(all).map(pid => ({ pid, number: 0, count: all[pid].length }));
  } else threads = [];
}
async function fetchComments(pid) {
  if (mode === 'local') return (localComments()[pid] || []).slice().sort((a, b) => a.t.localeCompare(b.t));
  const t = threadFor(pid); if (!t) return threadsRL ? null : [];
  const pat = cmToken(); if (!pat) return [];
  try {
    const K = await ensureDataKey(owner ? pat : null);
    const list = await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues/${t.number}/comments?per_page=100`, { headers: ghHeaders(pat) });
    const out = [];
    for (const c of list) {
      const i = (c.body || '').indexOf(CM_MARK); if (i < 0) continue;
      try {
        const j = JSON.parse((c.body || '').slice(i + CM_MARK.length));
        const p = j.e ? await openEnvelope(j.e, K) : j;
        out.push({ id: c.id, n: p.n || '匿名', t: p.t || c.created_at, m: p.m || '' });
      } catch (e) {}
    }
    return out.sort((a, b) => a.t.localeCompare(b.t));
  } catch (e) { return (e.status === 403 || e.status === 429) ? null : []; }
}
function cmToken() { return owner ? sessionStorage.getItem(GH_PAT) : guest ? sessionStorage.getItem(GH_GPAT) : null; }
async function postComment(pid, name, text) {
  if (mode === 'local') {
    const all = localComments(); (all[pid] = all[pid] || []).push({ id: uid(), n: name, t: new Date().toISOString(), m: text });
    saveLocalComments(all); save(); await loadThreads(); return;
  }
  const pat = cmToken(); if (!pat) throw new Error('no-token');
  const K = await ensureDataKey(owner ? pat : null);
  let t = threadFor(pid);
  if (!t) {
    const j = await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues`, { method: 'POST', headers: { ...ghHeaders(pat), 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '[留言] 项目线程', body: CM_MARK + JSON.stringify({ e: await envelopeFrom({ pid }, K) }), labels: ['pgk-comment'] }) });
    t = { pid, number: j.number, count: 0 }; threads.push(t);
  }
  await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues/${t.number}/comments`, { method: 'POST', headers: { ...ghHeaders(pat), 'Content-Type': 'application/json' }, body: JSON.stringify({ body: CM_MARK + JSON.stringify({ e: await envelopeFrom({ n: name, t: new Date().toISOString(), m: text }, K) }) }) });
  await loadThreads();
}
async function deleteComment(pid, id) {
  if (mode === 'local') {
    const all = localComments(); all[pid] = (all[pid] || []).filter(c => c.id !== id); saveLocalComments(all); save(); await loadThreads(); return;
  }
  const pat = sessionStorage.getItem(GH_PAT); if (!pat) throw new Error('no-token');
  const res = await fetch(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues/comments/${id}`, { method: 'DELETE', headers: ghHeaders(pat) });
  if (!res.ok && res.status !== 404) { const err = new Error('http ' + res.status); err.status = res.status; throw err; }
  await loadThreads();
}
const cmTime = t => { const x = new Date(t); return isNaN(x) ? '' : `${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
function renderCommentList(pid, list) {
  const box = $('#cmList'); if (!box) return;
  const cnt = $('#cmCount'); if (cnt) cnt.textContent = String(list ? list.length : 0);
  if (!list) { box.innerHTML = '<p class="hint">留言加载受限（GitHub 匿名限流），请稍后点「刷新数据」重试。</p>'; return; }
  box.innerHTML = list.length ? list.map(c => `<div class="cm-item"><div class="cm-head"><span class="cm-name">${esc(c.n)}</span><span class="cm-time">${cmTime(c.t)}</span>${owner ? `<button class="cm-del" data-act="cm-del" data-id="${c.id}">删除</button>` : ''}</div><div class="cm-body">${esc(c.m)}</div></div>`).join('') : '<p class="hint">暂无留言。</p>';
}
async function refreshComments(pid) { renderCommentList(pid, await fetchComments(pid)); }
function pushUndo() { undoStack.push(JSON.stringify(data)); if (undoStack.length > 25) undoStack.shift(); }
function undo() {
  const snap = undoStack.pop();
  if (!snap) { toast('没有可撤销的操作'); return; }
  data = JSON.parse(snap); S = data.settings; save(); renderAll(); refreshDrawer(); toast('已撤销上一步操作');
}
function refreshDrawer() {
  if (drawer.hidden || !drawerCtx) return;
  const c = drawerCtx;
  if (c.type === 'arrangements') { openArrangements(); return; }
  if (c.type === 'settings') { openSettings(); return; }
  const p = data.projects.find(x => x.id === c.pid);
  if (!p || (c.type === 'stage' && !p.stages[c.si])) { closeDrawer(); return; }
  if (c.type === 'project') openProjectDrawer(c.pid);
  else if (c.type === 'stage') openStageDrawer(c.pid, c.si);
}
function guard() { if (!owner) { toast('只读视图：仅采购负责人可编辑', 'err'); return false; } return true; }

/* ---------- filtering ---------- */
function visibleProjects() {
  let list = data.projects.filter(p => {
    if (ui.method.length && !ui.method.includes(p.method)) return false;
    if (ui.contact.length && !ui.contact.includes(p.contact || '')) return false;
    const st = projectStats(p).status;
    if (ui.status.length && !ui.status.includes(st)) return false;
    if (ui.search) {
      const q = ui.search.toLowerCase();
      const hit = p.name.toLowerCase().includes(q) || p.method.includes(q) || (p.contact || '').toLowerCase().includes(q) || p.stages.some(s => s.name.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });
  const by = {
    start: (a, b) => a.start.localeCompare(b.start),
    startDesc: (a, b) => b.start.localeCompare(a.start),
    progress: (a, b) => projectStats(b).progress - projectStats(a).progress,
    name: (a, b) => shortName(a.name).localeCompare(shortName(b.name), 'zh'),
  }[ui.sort] || ((a, b) => a.start.localeCompare(b.start));
  return list.sort(by);
}

/* ---------- render ---------- */
const ganttScroll = $('#ganttScroll'), ganttInner = $('#ganttInner');
let leftW = 300, dw = 30, rangeStart = null, rangeDays = 0, dayInfo = {};
function calcLeftW() { leftW = window.matchMedia('(max-width:900px)').matches ? 172 : 300; document.documentElement.style.setProperty('--left-w', leftW + 'px'); }
function dataBounds() {
  let min = TODAY, max = TODAY;
  for (const p of data.projects) for (const st of p.stages) { if (!st.start) continue; if (st.start < min) min = st.start; if (st.end > max) max = st.end; }
  for (const t of data.trips) { if (t.start < min) min = t.start; if (t.end > max) max = t.end; }
  const a = d(min), b = d(max);
  const rs = new Date(a.getFullYear(), a.getMonth(), 1);
  const re = new Date(b.getFullYear(), b.getMonth() + 1, 0);
  return [iso(addDays(rs, -0)), iso(addDays(re, 21))];
}
function renderAll() {
  S = data.settings;
  calcLeftW(); dw = ZOOM_DW[ui.zoom];
  buildFilterControls(); renderBoard();
}
function renderBoard() { renderStats(); renderGantt(); renderToolbarState(); renderBulk(); renderFoot(); renderEmpty(); }
function renderStats() {
  const stats = data.projects.map(p => projectStats(p));
  const open = stats.filter(s => s.status !== 'done').length;
  const over = stats.filter(s => s.status === 'overdue').length;
  const done = stats.filter(s => s.status === 'done').length;
  let soon = 0; const e = iso(addDays(today(), 6));
  for (const p of data.projects) for (const st of p.stages) if (!st.skipped && !st.actualEnd && st.start >= TODAY && st.start <= e) soon++;
  $('#stats').innerHTML = `
    <button class="stat info" data-stat="all" title="点击查看全部"><b>${open}</b><span>在办项目</span></button>
    <button class="stat warn" data-stat="overdue" title="点击筛选延期"><b>${over}</b><span>延期预警</span></button>
    <button class="stat" data-stat="soon" title="未来7天启动的节点"><b>${soon}</b><span>近7天启动节点</span></button>
    <button class="stat ok" data-stat="done" title="点击筛选已完成"><b>${done}</b><span>已完成</span></button>`;
}
const FILTER_DEFS = [
  { key: 'method', el: '#methodFilter', placeholder: '采购方式', options: () => METHODS.map(m => ({ v: m, label: m })) },
  { key: 'contact', el: '#contactFilter', placeholder: '对接人', options: () => [...new Set(data.projects.map(p => p.contact || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh')).map(c => ({ v: c, label: c })) },
  { key: 'status', el: '#statusFilter', placeholder: '全部状态', options: () => [['active', '进行中'], ['overdue', '延期'], ['pending', '未开始'], ['done', '已完成']].map(([v, label]) => ({ v, label })) },
];
function buildFilterControls() {
  for (const f of FILTER_DEFS) {
    const el = $(f.el); if (!el) continue;
    el.innerHTML = `
      <button class="ms-toggle" type="button" aria-haspopup="listbox" aria-expanded="false">
        <span class="ms-sum">${esc(f.placeholder)}</span>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="ms-panel" hidden role="listbox" aria-multiselectable="true" aria-label="${esc(f.placeholder)}">
        <label class="ms-opt ms-all"><input type="checkbox" data-ms-all="${f.key}"> 全部</label>
        ${f.options().map(o => `<label class="ms-opt"><input type="checkbox" data-ms-key="${f.key}" value="${esc(o.v)}"> ${esc(o.label)}</label>`).join('')}
      </div>`;
  }
  syncFilterControls();
}
function syncFilterControls() {
  for (const f of FILTER_DEFS) {
    const el = $(f.el); if (!el) continue;
    const sel = ui[f.key] || [];
    const opts = f.options();
    const labelOf = v => (opts.find(o => o.v === v) || {}).label || v;
    const sum = el.querySelector('.ms-sum');
    if (sum) {
      if (!sel.length) { sum.textContent = f.placeholder; sum.title = ''; }
      else { const names = sel.map(labelOf); sum.textContent = names[0] + (sel.length > 1 ? ` +${sel.length - 1}` : ''); sum.title = names.join('、'); }
    }
    const all = el.querySelector('[data-ms-all]'); if (all) all.checked = sel.length === 0;
    el.querySelectorAll('[data-ms-key]').forEach(cb => { cb.checked = sel.includes(cb.value); });
  }
}
function closeAllMs() {
  document.querySelectorAll('.ms').forEach(el => {
    const p = el.querySelector('.ms-panel'); if (p) p.hidden = true;
    const t = el.querySelector('.ms-toggle'); if (t) t.setAttribute('aria-expanded', 'false');
  });
}
function renderToolbarState() {
  $('#sortSelect').value = ui.sort; $('#searchInput').value = ui.search;
  syncFilterControls();
  document.querySelectorAll('#zoomSeg button').forEach(b => b.classList.toggle('on', b.dataset.zoom === ui.zoom));
  const vs = $('#viewSelect');
  vs.innerHTML = `<option value="default">默认视图</option>` + ui.views.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join('');
  vs.value = ui.view;
  const cf = Object.values(dayInfo).reduce((n, x) => n + x.conflicts.length, 0);
  const badge = $('#btnConflicts .dot');
  if (badge) { badge.hidden = cf === 0; badge.textContent = cf; }
}
function renderEmpty() {
  const has = data.projects.length > 0;
  $('#emptyState').hidden = has;
  ganttScroll.style.display = has ? '' : 'none';
  $('.legend').style.display = has ? '' : 'none';
}
function renderFoot() {
  const nodes = data.projects.reduce((n, p) => n + p.stages.filter(s => !s.skipped).length, 0);
  $('#footInfo').textContent = `${data.projects.length} 个项目 · ${nodes} 个节点 · ${mode === 'cloud' ? '云端同步 v' + cloudVersion : mode === 'gh' ? 'GitHub 共享' + (gh.sha ? ' ' + gh.sha.slice(0, 7) : '') : '本地存储'}${lastSaved ? ' · 保存于 ' + lastSaved : ''}`;
}
function renderBulk() {
  const bar = $('#bulkbar');
  bar.hidden = selection.size === 0 || !owner;
  $('#bulkCount').textContent = `已选 ${selection.size} 个项目`;
}
function renderGantt() {
  const sl = ganttScroll.scrollLeft, st = ganttScroll.scrollTop;
  const list = visibleProjects();
  const [b0, b1] = dataBounds();
  rangeStart = b0; rangeDays = Math.round((d(b1) - d(b0)) / DAY) + 1;
  dayInfo = computeDayInfo(b0, b1);
  const W = rangeDays * dw;
  const idx = s => Math.round((d(s) - d(rangeStart)) / DAY);
  /* header */
  let months = '', days = '', cols = '';
  let t = d(rangeStart); let mStart = 0;
  for (let i = 0; i < rangeDays; i++) {
    const k = iso(t); const info = dayInfo[k] || { load: 0, conflicts: [], trips: [] };
    const wk = t.getDay() === 0 || t.getDay() === 6;
    const hol = S.holidays.includes(k), ow = S.overrides.includes(k);
    const isToday = k === TODAY;
    const mLabel = `${t.getFullYear()}年${t.getMonth() + 1}月`;
    if (i === 0 || t.getDate() === 1) { if (i > 0) months += `<div class="g-month" style="width:${(i - mStart) * dw}px">${mLabelPrev}</div>`; mStart = i; var mLabelPrev = mLabel; }
    const showNum = ui.zoom === 'day' || (ui.zoom === 'week' && t.getDay() === 1) || (ui.zoom === 'month' && t.getDate() === 1);
    const loadCls = info.load >= 3 ? 'l3' : info.load >= 2 ? 'l2' : '';
    days += `<div class="g-day ${wk && !ow ? 'wk' : ''} ${hol ? 'hol' : ''} ${ow ? 'ow' : ''} ${isToday ? 'today' : ''}" style="width:${dw}px" data-day="${k}">
      ${showNum ? t.getDate() : ''}
      ${info.conflicts.length ? '<span class="cf">⚠</span>' : ''}
      ${info.load >= 2 ? `<span class="load ${loadCls}">${info.load}</span>` : ''}
      ${info.trips.length ? '<span class="tp">✈</span>' : ''}
    </div>`;
    cols += `<div class="g-col ${wk && !ow ? 'wk' : ''} ${hol ? 'hol' : ''} ${isToday ? 'today' : ''} ${t.getDate() === 1 ? 'month-start' : ''}" style="width:${dw}px"></div>`;
    t = addDays(t, 1);
  }
  months += `<div class="g-month" style="width:${(rangeDays - mStart) * dw}px">${mLabelPrev}</div>`;
  /* trips lane */
  const trips = data.trips.map(tr => {
    const l = idx(tr.start) * dw, w = (idx(tr.end) - idx(tr.start) + 1) * dw - 3;
    return `<div class="trip-band" style="left:${l}px;width:${Math.max(w, 14)}px" data-trip="${tr.id}" title="${esc(tr.label)} ${tr.start}~${tr.end}">✈ ${esc(tr.label)}</div>`;
  }).join('');
  /* rows */
  let rows = '';
  list.forEach((p, ri) => {
    const ps = projectStats(p);
    const bars = p.stages.map((st, si) => {
      if (st.skipped || !st.start) return '';
      const status = stageStatus(st);
      const l = idx(st.start) * dw + 1, w = (idx(st.end) - idx(st.start) + 1) * dw - 3;
      const conflict = st.tplId === 'n16' && (dayInfo[st.start] || {}).conflicts?.some(c => c.p.id === p.id);
      const label = ui.zoom === 'day' && w >= 76 ? `<span class="lbl">${esc(st.name)}</span>` : '';
      return `<div class="bar st-${status} ${conflict ? 'conflict' : ''}" data-pid="${p.id}" data-si="${si}" style="left:${l}px;width:${Math.max(w, 8)}px;--i:${ri}">
        ${label}${st.ms ? '<span class="ms"></span>' : ''}${owner ? '<span class="hd l"></span><span class="hd r"></span>' : ''}</div>`;
    }).join('');
    const cur = ps.cur;
    const cmc = (threadFor(p.id) || {}).count || 0;
    rows += `<div class="g-row ${selection.has(p.id) ? 'sel' : ''}" style="--i:${ri}" data-pid="${p.id}">
      <div class="g-left">
        <span class="sel-box owner-only"><input type="checkbox" data-sel="${p.id}" ${selection.has(p.id) ? 'checked' : ''} aria-label="选择项目"></span>
        <div class="p-main">
          <button class="p-name" data-open-p="${p.id}" title="${esc(p.name)}">${nameMonth(p.name) ? `<span class="p-ym">${esc(nameMonth(p.name).slice(2))}</span>` : ''}${esc(shortName(p.name))}</button>
          <div class="p-meta">
            <span class="badge m">${esc(p.method)}</span><span class="badge l-${esc(p.level)}">${esc(p.level)}</span>
            ${!p.initiated ? '<span class="badge warn-init">⚠ 未立项</span>' : ''}
            <span class="p-prog"><i style="width:${ps.progress}%"></i></span><span class="p-pct">${ps.progress}%</span>
          </div>
          <div class="p-cur">${cmc ? `<span class="p-cm">留言 ${cmc}</span>` : ''}${p.contact ? `<span class="p-contact">对接·${esc(p.contact)}</span>${cur ? ' · ' : ''}` : ''}${cur ? `<span class="st-dot ${stageStatus(cur)}"></span>当前：${esc(cur.name)} · ${STATUS_TEXT[stageStatus(cur)]}` : (p.contact ? '' : '全部节点已完成')}</div>
        </div>
      </div>
      <div class="g-track" style="width:${W}px">${bars}</div>
    </div>`;
  });
  if (!list.length && data.projects.length) rows = `<div class="no-match">没有匹配的项目。<br><button class="ghost-btn" data-act="clear-filter">清除筛选条件</button></div>`;
  const todayIdx = idx(TODAY);
  ganttInner.innerHTML = `
    <div class="g-headwrap">
      <div class="g-head">
        <div class="g-corner">项目 ／ 日期轴</div>
        <div class="g-time" style="width:${W}px"><div class="g-months">${months}</div><div class="g-days">${days}</div></div>
      </div>
      <div class="g-trips">
        <div class="g-trips-left">✈ 出差安排</div>
        <div class="g-trips-lane" style="width:${W}px">${trips}</div>
      </div>
    </div>
    <div class="g-body">
      <div class="g-grid" style="left:${leftW}px;width:${W}px">${cols}
        ${todayIdx >= 0 && todayIdx < rangeDays ? `<div class="today-line" style="left:${todayIdx * dw + dw / 2}px"></div>` : ''}
      </div>
      ${rows}
    </div>`;
  ganttInner.style.width = (leftW + W) + 'px';
  ganttScroll.scrollLeft = sl; ganttScroll.scrollTop = st;
}
function scrollToDay(k, center) {
  const i = Math.round((d(k) - d(rangeStart)) / DAY);
  const track = Math.max(0, ganttScroll.clientWidth - leftW);
  ganttScroll.scrollLeft = Math.max(0, i * dw + dw / 2 - (center ? track / 2 : 24));
}
function leftDay() {
  const i = Math.round((ganttScroll.scrollLeft + 24 - dw / 2) / dw);
  return iso(addDays(d(rangeStart), Math.max(0, Math.min(rangeDays - 1, i))));
}
function applyReadonly() {
  document.body.classList.toggle('readonly', !owner);
  const badge = $('#modeBadge');
  if (mode === 'local') { badge.textContent = '本地预览 · 数据保存在此浏览器'; badge.className = 'brand-sub'; }
  else if (mode === 'gh' && owner) { badge.textContent = 'GitHub 共享 · 你是编辑者'; badge.className = 'brand-sub cloud'; }
  else if (mode === 'gh' && guest) { badge.textContent = 'GitHub 共享 · 访客（可留言）'; badge.className = 'brand-sub cloud'; }
  else if (owner) { badge.textContent = '云端同步 · 你是编辑者'; badge.className = 'brand-sub cloud'; }
  else { badge.textContent = '只读视图 · 数据由采购负责人维护'; badge.className = 'brand-sub readonly'; }
  $('#btnGhLogin').hidden = !(mode === 'gh' && !owner && !guest);
  $('#btnGhLogout').hidden = !(mode === 'gh' && (owner || guest));
  $('#btnGhRefresh').hidden = mode !== 'gh';
}
function showGate() {
  $('#app').hidden = true; $('#gate').hidden = false;
  const ready = !!(ghAuth && ghAuth.wraps);
  $('#gateSetup').hidden = ready;
  $('#gatePwd').disabled = !ready;
  $('#gateLogin').disabled = !ready;
}
function hideGate() { $('#gate').hidden = true; $('#app').hidden = false; }

/* ---------- tooltip ---------- */
const tooltip = $('#tooltip');
function showTip(html, x, y) {
  tooltip.innerHTML = html; tooltip.hidden = false;
  const r = tooltip.getBoundingClientRect();
  let lx = x + 14, ly = y + 16;
  if (lx + r.width > innerWidth - 8) lx = x - r.width - 12;
  if (ly + r.height > innerHeight - 8) ly = y - r.height - 12;
  tooltip.style.left = Math.max(6, lx) + 'px'; tooltip.style.top = Math.max(6, ly) + 'px';
}
function hideTip() { tooltip.hidden = true; }
function barTip(p, st) {
  const status = stageStatus(st);
  const cf = st.tplId === 'n16' ? (dayInfo[st.start] || {}).conflicts?.find(c => c.p.id === p.id) : null;
  return `<b>${esc(shortName(p.name))}</b><br>${esc(st.name)} · ${STATUS_TEXT[status]}<br>
    <span class="tt-dim">计划 ${fmtCN(st.start)} ~ ${fmtCN(st.end)}（${st.days} 工作日）</span>
    ${st.actualEnd ? `<br><span class="tt-dim">实际完成 ${fmtCN(st.actualEnd)}</span>` : ''}
    ${st.note ? `<br><span class="tt-dim">备注：${esc(st.note)}</span>` : ''}
    ${cf ? `<br><span class="tt-warn">⚠ 开标日冲突：${cf.others.map(o => esc(shortName(o.p.name)) + '『' + esc(o.st.name) + '』').concat(cf.trips.map(tr => '出差 ' + esc(tr.label))).join('、')}</span>` : ''}`;
}
function dayTip(k) {
  const info = dayInfo[k]; if (!info) return '';
  const t = d(k); const hol = S.holidays.includes(k), ow = S.overrides.includes(k);
  let h = `<b>${fmtCN(k)}</b>${hol ? ' · 法定节假日' : ow ? ' · 调休上班' : (t.getDay() === 0 || t.getDay() === 6) ? ' · 周末' : ''}`;
  if (info.load >= 2) h += `<br><span class="${info.load >= 3 ? 'tt-warn' : 'tt-orange'}">当日业务安排 ${info.load} 项${info.load >= 3 ? '，当天安排较多，请合理安排工作' : ''}</span>`;
  if (info.evts.length) h += `<br><span class="tt-dim">安排：</span>` + info.evts.map(e => `${esc(shortName(e.p.name))}·${esc(e.st.name)}`).join('<br>');
  if (info.trips.length) h += `<br><span class="tt-dim">出差：</span>` + info.trips.map(tr => esc(tr.label)).join('、');
  if (info.conflicts.length) h += `<br><span class="tt-warn">⚠ 开标日冲突 ${info.conflicts.length} 项（点击查看处理）</span>`;
  if (!info.evts.length && !info.trips.length && !info.conflicts.length) h += `<br><span class="tt-dim">无关键安排</span>`;
  return h;
}

/* ---------- toast ---------- */
function toast(msg, kind, undoable) {
  const el = document.createElement('div');
  el.className = 'toast' + (kind === 'err' ? ' err' : '');
  el.innerHTML = `<span>${esc(msg)}</span>` + (undoable ? '<button data-undo>撤销</button>' : '');
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 6000);
}
$('#toasts').addEventListener('click', e => { if (e.target.closest('[data-undo]')) { undo(); e.target.closest('.toast').remove(); } });

/* ---------- drawer ---------- */
const drawer = $('#drawer'), drawerBody = $('#drawerBody');
let drawerCtx = null;
function openDrawer(title, html, ctx) {
  drawerCtx = ctx || null;
  $('#drawerTitle').textContent = title;
  drawerBody.innerHTML = html;
  drawer.hidden = false; $('#scrim').hidden = false;
}
function closeDrawer() { drawer.hidden = true; if ($('#modalWrap').hidden) $('#scrim').hidden = true; drawerCtx = null; }
function openStageDrawer(pid, si) {
  const p = data.projects.find(x => x.id === pid); if (!p) return;
  const st = p.stages[si]; const status = stageStatus(st);
  openDrawer(`${st.name}`, `
    <div><span class="status-chip ${status}"><span class="st-dot ${status}"></span>${STATUS_TEXT[status]}</span>
      <span class="hint" style="margin-left:8px">${esc(shortName(p.name))}</span></div>
    ${st.skipped ? '<p class="hint">该节点已跳过，不参与排期与进度。</p>' : `
    <div class="frow">
      <div class="field"><label>计划开始</label><input type="date" id="stStart" value="${st.start}" ${owner ? '' : 'disabled'}></div>
      <div class="field"><label>计划结束</label><input type="date" id="stEnd" value="${st.end}" ${owner ? '' : 'disabled'}></div>
    </div>
    <div class="field"><label>实际完成日期（标记完成用）</label><input type="date" id="stActual" value="${st.actualEnd || TODAY}" ${owner ? '' : 'disabled'}></div>`}
    <div class="field"><label>备注</label><textarea id="stNote" ${owner ? '' : 'disabled'}>${esc(st.note || '')}</textarea></div>
    <div class="btnrow owner-only">
      ${st.skipped ? '<button class="btn teal" data-act="unskip">恢复节点</button>' : `
        ${st.actualEnd ? '<button class="btn" data-act="uncomplete">撤销完成</button>' : '<button class="btn teal" data-act="complete">标记完成</button>'}
        <button class="btn gold" data-act="save-dates">保存日期/备注</button>
        <button class="btn" data-act="skip">跳过节点</button>`}
    </div>
    <p class="hint">提示：也可以直接在甘特图上拖拽色带移动改期、拖两端拉伸工期；移动时后续未完成节点自动联动顺延。</p>`,
    { type: 'stage', pid, si });
}
function openProjectDrawer(pid) {
  const p = data.projects.find(x => x.id === pid); if (!p) return;
  const ps = projectStats(p);
  openDrawer(shortName(p.name), `
    <div><span class="status-chip ${ps.status}"><span class="st-dot ${ps.status}"></span>${STATUS_TEXT[ps.status]}</span>
      <span class="hint" style="margin-left:8px">进度 ${ps.progress}%（${ps.done}/${ps.total} 节点）</span></div>
    ${!p.initiated ? '<div class="notice-warn">⚠ 项目未立项 · 当前仅可挂公告；后续节点开始前请先完成立项审批。</div>' : ''}
    <div class="field"><label>项目名称</label><input type="text" id="pName" value="${esc(p.name)}" ${owner ? '' : 'disabled'}></div>
    <div class="field"><label>业务对接人</label><input type="text" id="pContact" value="${esc(p.contact || '')}" placeholder="如：张三" ${owner ? '' : 'disabled'}></div>
    <div class="frow">
      <div class="field"><label>采购方式</label><select id="pMethod" ${owner ? '' : 'disabled'}>${METHODS.map(m => `<option ${m === p.method ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      <div class="field"><label>项目级别（决定弹性节点天数）</label><select id="pLevel" ${owner ? '' : 'disabled'}>${LEVELS.map(l => `<option ${l === p.level ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <div class="frow">
      <div class="field"><label>项目开始日期</label><input type="date" id="pStart" value="${p.start}" ${owner ? '' : 'disabled'}></div>
      <div class="field"><label>是否立项</label><select id="pInitiated" ${owner ? '' : 'disabled'}><option value="1" ${p.initiated ? 'selected' : ''}>是</option><option value="0" ${!p.initiated ? 'selected' : ''}>否</option></select></div>
    </div>
    <div class="btnrow owner-only">
      <button class="btn gold" data-act="p-save">保存修改</button>
      <button class="btn" data-act="p-shift">一键顺延（未完成从今天重排）</button>
      <button class="btn" data-act="p-rebuild">按模板重排未完成</button>
      <button class="btn red" data-act="p-delete">删除项目</button>
    </div>
    <div class="section-t">节点清单（点击查看/标记）</div>
    <div class="stage-list">${p.stages.map((st, i) => {
      const s = stageStatus(st);
      const pendingInit = !p.initiated && !st.skipped && !st.actualEnd && !['n1', 'n2', 'n3'].includes(st.tplId);
      return `<div class="stage-item" data-open-s="${i}"><span class="idx">${i + 1}</span><span class="st-dot ${s}"></span>
        <span class="nm">${esc(st.name)}${st.ms ? ' ◆' : ''}${pendingInit ? '<span class="pending-init">待立项</span>' : ''}</span>
        <span class="dt">${st.skipped ? '跳过' : st.start ? st.start.slice(5) + '~' + st.end.slice(5) : ''}</span></div>`;
    }).join('')}</div>
    <div class="section-t">留言（<span id="cmCount">0</span>）</div>
    <div class="cm-list" id="cmList"><p class="hint">加载中…</p></div>
    ${(owner || guest || mode === 'local') ? `<div class="cm-form">
      <div class="field"><label>你的姓名</label><input type="text" id="cmName" placeholder="如：王工" value="${esc(sessionStorage.getItem('pgk.cm.name') || '')}"></div>
      <div class="field"><label>留言</label><textarea id="cmText" placeholder="给这个项目留备注或留言…"></textarea></div>
      <div class="btnrow"><button class="btn gold" data-act="cm-post">发表留言</button></div>
    </div>` : '<p class="hint">登录访客或管理员后可留言。</p>'}`,
    { type: 'project', pid });
  refreshComments(pid);
}
function openAuthSetup() {
  if (mode !== 'gh') { toast('密码设置仅在 GitHub 共享模式可用', 'err'); return; }
  openModal('密码与令牌设置', `
    <p class="hint">项目数据与留言均加密存储（AES-GCM），令牌另用密码加密（PBKDF2 60 万次）存仓库 auth.json；密码本身不存任何地方。访客须登录才能查看看板。请设≥12 位含字母和数字的强密码。重跑设置＝改密码／换令牌；忘记密码时管理员可先用高级令牌登录再重跑。</p>
    <div class="field"><label>管理员令牌（Contents＋Issues 读写）</label><input type="password" id="asAdminPat" autocomplete="off" placeholder="github_pat_…"></div>
    <div class="field"><label>访客令牌（仅 Issues 读写）</label><input type="password" id="asGuestPat" autocomplete="off" placeholder="github_pat_…"></div>
    <div class="field"><label>管理员密码</label><input type="password" id="asAdminPwd" autocomplete="new-password" placeholder="≥12 位，含字母和数字"></div>
    <div class="field"><label>访客密码</label><input type="password" id="asGuestPwd" autocomplete="new-password" placeholder="≥12 位，含字母和数字"></div>`,
    `<button class="btn" data-act="m-cancel">取消</button><button class="btn gold" data-act="auth-save">加密并发布</button>`, { type: 'auth-setup' });
}
function openSettings() {
  const tpl = S.template;
  openDrawer('节点模板与节假日设置', `
    <p class="hint">统一流程模板：所有项目共用。弹性节点天数按项目级别矩阵取值；其余节点天数固定。可选节点（如补充公告）默认不排入，可在节点详情里「取消跳过」启用。</p>
    <div class="btnrow owner-only"><button class="btn" data-act="auth-setup-open">密码与令牌设置</button></div>
    <div class="section-t">流程节点（顺序即排期顺序）</div>
    <div class="stage-list" id="tplList">${tpl.map((t, i) => `
      <div class="tpl-row" data-ti="${i}">
        <span class="idx" style="color:var(--ink-mute);font-size:.68rem">${i + 1}</span>
        <input type="text" data-f="name" value="${esc(t.name)}">
        <input type="number" min="1" max="60" data-f="days" value="${t.elastic ? '' : t.days}" ${t.elastic ? 'disabled title="按等级矩阵取值"' : ''}>
        <label><input type="checkbox" data-f="optional" ${t.optional ? 'checked' : ''}>可选</label>
        <label><input type="checkbox" data-f="milestone" ${t.milestone ? 'checked' : ''}>关键</label>
        <span style="display:flex;gap:3px">
          <button class="btn mini" data-act="tpl-up" title="上移">↑</button>
          <button class="btn mini" data-act="tpl-down" title="下移">↓</button>
          <button class="btn mini red" data-act="tpl-del" title="删除">×</button>
        </span>
      </div>`).join('')}</div>
    <div class="btnrow"><button class="btn small" data-act="tpl-add">＋ 添加节点</button></div>
    <div class="section-t">等级 × 弹性节点天数矩阵（工作日）</div>
    <table class="matrix"><tr><th>弹性节点</th>${LEVELS.map(l => `<th>${l}</th>`).join('')}</tr>
      ${tpl.filter(t => t.elastic).map(t => `<tr><td>${esc(t.name)}</td>${LEVELS.map((l, li) =>
        `<td><input type="number" min="1" max="60" data-mx="${t.id}" data-li="${li}" value="${(S.matrix[t.id] || [7, 7, 7, 7])[li]}"></td>`).join('')}</tr>`).join('')}
    </table>
    <div class="section-t">计入"当日业务安排"的事件节点</div>
    <div class="chips">${tpl.map(t => `<label class="chip ${S.events.includes(t.id) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-ev="${t.id}" ${S.events.includes(t.id) ? 'checked' : ''} style="margin-right:4px">${esc(t.name)}</label>`).join('')}</div>
    <div class="section-t">节假日（休息，跳过排期）</div>
    <div class="field"><textarea id="setHol" style="min-height:90px">${S.holidays.join('\n')}</textarea></div>
    <div class="section-t">调休补班日（周末但上班）</div>
    <div class="field"><textarea id="setOw" style="min-height:60px">${S.overrides.join('\n')}</textarea></div>
    <p class="hint">已预置 2026 / 2027 年国务院官方放假与调休安排；每行一个日期（YYYY-MM-DD）。</p>
    <label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="setResched" checked>保存后按新模板/等级重排所有项目未完成节点</label>
    <div class="btnrow">
      <button class="btn gold" data-act="set-save">保存设置</button>
      <button class="btn" data-act="set-reset">恢复默认模板与节假日</button>
    </div>`, { type: 'settings' });
}
function openArrangements(focusDay) {
  const [b0, b1] = dataBounds();
  const info = computeDayInfo(b0, b1);
  const conflicts = [], loads = [];
  for (const k of Object.keys(info).sort()) {
    for (const c of info[k].conflicts) conflicts.push({ k, ...c });
    if (info[k].load >= 2) loads.push({ k, ...info[k] });
  }
  openDrawer('安排与冲突', `
    <div class="section-t">开标日冲突（${conflicts.length}）<button class="btn small owner-only" data-act="trip-new">＋ 标记出差</button></div>
    ${conflicts.length ? conflicts.map(c => `
      <div class="conflict-item">
        <span class="ci-t">⚠ ${fmtCN(c.k)} · ${esc(shortName(c.p.name))}『开标』</span>
        <span class="ci-d">同日冲突：${c.others.map(o => esc(shortName(o.p.name)) + '『' + esc(o.st.name) + '』').concat(c.trips.map(tr => '出差 ' + esc(tr.label))).join('；')}</span>
        <span class="ci-actions owner-only">
          <button class="btn small" data-act="cf-shift" data-pid="${c.p.id}" data-si="${c.p.stages.indexOf(c.st)}" data-n="1">开标顺延1天</button>
          <button class="btn small" data-act="cf-shift" data-pid="${c.p.id}" data-si="${c.p.stages.indexOf(c.st)}" data-n="3">顺延3天</button>
          <input type="number" min="1" max="60" value="5" data-cf-custom="${c.p.id}:${c.p.stages.indexOf(c.st)}">
          <button class="btn small" data-act="cf-shift-custom" data-pid="${c.p.id}" data-si="${c.p.stages.indexOf(c.st)}">自定义</button>
          <button class="btn small" data-act="jump" data-day="${c.k}">跳转</button>
        </span>
      </div>`).join('') : '<p class="hint">当前没有开标日冲突。</p>'}
    <div class="section-t">高负荷日（≥2 橙 / ≥3 红）</div>
    ${loads.length ? loads.map(l => `
      <div class="load-item ${l.load >= 3 ? 'l3' : ''}">
        <span class="ci-t">${fmtCN(l.k)} · ${l.load} 项安排${l.load >= 3 ? ' · 当天安排较多，请合理安排工作' : ''}</span>
        <span class="ci-d">${l.evts.map(e => esc(shortName(e.p.name)) + '·' + esc(e.st.name)).concat(l.trips.map(tr => '出差 ' + esc(tr.label))).join('；')}</span>
        <span class="ci-actions"><button class="btn small" data-act="jump" data-day="${l.k}">跳转</button></span>
      </div>`).join('') : '<p class="hint">当前没有高负荷日。</p>'}
    <div class="section-t">出差标记（${data.trips.length}）</div>
    ${data.trips.length ? data.trips.map(tr => `
      <div class="trip-item">
        <span class="ci-t" style="color:var(--teal-deep)">✈ ${esc(tr.label)}</span>
        <span class="ci-d">${fmtCN(tr.start)} ~ ${fmtCN(tr.end)}${tr.projectId ? ' · 关联 ' + esc(shortName((data.projects.find(p => p.id === tr.projectId) || {}).name || '')) : ''}</span>
        <span class="ci-actions owner-only">
          <button class="btn small" data-act="trip-edit" data-id="${tr.id}">编辑</button>
          <button class="btn small red" data-act="trip-del" data-id="${tr.id}">删除</button>
        </span>
      </div>`).join('') : '<p class="hint">暂无出差标记。审厂、驻厂等外出可在此标记，同事只读视图同样可见。</p>'}
    <div class="btnrow owner-only"><button class="btn gold" data-act="trip-new">＋ 标记出差</button></div>`,
    { type: 'arrangements' });
  if (focusDay) { const el = drawerBody.querySelector(`[data-day="${focusDay}"]`); if (el) el.scrollIntoView({ block: 'center' }); }
}

/* ---------- modal ---------- */
function syncTplFromDOM() {
  drawerBody.querySelectorAll('.tpl-row').forEach(row => {
    const i = +row.dataset.ti; const t = S.template[i]; if (!t) return;
    t.name = row.querySelector('[data-f="name"]').value.trim() || t.name;
    if (!t.elastic) t.days = Math.max(1, +row.querySelector('[data-f="days"]').value || t.days);
    t.optional = row.querySelector('[data-f="optional"]').checked;
    t.milestone = row.querySelector('[data-f="milestone"]').checked;
  });
}
const modalWrap = $('#modalWrap'), modalBody = $('#modalBody'), modalFoot = $('#modalFoot');
let modalCtx = null;
function openModal(title, body, foot, ctx) {
  modalCtx = ctx || null;
  $('#modalTitle').textContent = title;
  modalBody.innerHTML = body; modalFoot.innerHTML = foot;
  modalWrap.hidden = false; $('#scrim').hidden = false;
  const f = modalBody.querySelector('input,select'); if (f) f.focus();
}
function closeModal() { modalWrap.hidden = true; if (drawer.hidden) $('#scrim').hidden = true; modalCtx = null; }
function showConfirm(title, html, okLabel, cb) {
  openModal(title, html, `<button class="btn" data-act="m-cancel">取消</button><button class="btn red" data-act="m-ok">${esc(okLabel)}</button>`, { type: 'confirm', cb });
}
function openNewProject() {
  if (!guard()) return;
  openModal('新建项目 · 自动排期', `
    <div class="field"><label>项目名称</label><input type="text" id="npName" placeholder="如：[2026.12]_公开招标_重大_××采购项目"></div>
    <div class="field"><label>业务对接人</label><input type="text" id="npContact" placeholder="如：张三"></div>
    <div class="frow">
      <div class="field"><label>采购方式</label><select id="npMethod">${METHODS.map(m => `<option>${m}</option>`).join('')}</select></div>
      <div class="field"><label>项目级别</label><select id="npLevel">${LEVELS.map(l => `<option ${l === '一般' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <div class="frow">
      <div class="field"><label>开始日期</label><input type="date" id="npStart" value="${TODAY}"></div>
      <div class="field"><label>是否立项</label><select id="npInitiated"><option value="1" selected>是</option><option value="0">否</option></select></div>
    </div>
    <div class="section-t">自动排期预览（仅工作日，跳过周末与节假日）</div>
    <div class="preview-table" id="npPreview"></div>`,
    `<button class="btn" data-act="m-cancel">取消</button><button class="btn gold" data-act="np-create">创建项目</button>`,
    { type: 'new' });
  refreshNewPreview();
}
function refreshNewPreview() {
  const p = {
    name: $('#npName').value || '新项目', method: $('#npMethod').value, level: $('#npLevel').value,
    start: $('#npStart').value || TODAY, includeExtra: false,
  };
  const stages = buildStages(p);
  $('#npPreview').innerHTML = `<table><tr><th>#</th><th>节点</th><th>工作日</th><th>开始</th><th>结束</th></tr>` +
    stages.map((s, i) => s.skipped ? `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td colspan="3" style="color:var(--ink-mute)">可选·未排入</td></tr>` :
      `<tr><td>${i + 1}</td><td class="${s.ms ? 'ms' : ''}">${esc(s.name)}${s.ms ? ' ◆' : ''}</td><td>${s.days}</td><td>${fmtCN(s.start)}</td><td>${fmtCN(s.end)}</td></tr>`).join('') + '</table>';
}
function openTripModal(trip) {
  if (!guard()) return;
  openModal(trip ? '编辑出差标记' : '标记出差', `
    <div class="frow">
      <div class="field"><label>开始日期</label><input type="date" id="trStart" value="${trip ? trip.start : TODAY}"></div>
      <div class="field"><label>结束日期</label><input type="date" id="trEnd" value="${trip ? trip.end : TODAY}"></div>
    </div>
    <div class="field"><label>标签（同事可见）</label><input type="text" id="trLabel" value="${trip ? esc(trip.label) : ''}" placeholder="如：审厂·××供应商"></div>
    <div class="field"><label>关联项目（可选）</label><select id="trProject"><option value="">不关联</option>${data.projects.map(p => `<option value="${p.id}" ${trip && trip.projectId === p.id ? 'selected' : ''}>${esc(shortName(p.name))}</option>`).join('')}</select></div>
    <p class="hint">出差区间会计入当日业务安排负荷；与开标日重叠时触发冲突警示。</p>`,
    `${trip ? '<button class="btn red" data-act="tr-del">删除</button>' : ''}<button class="btn" data-act="m-cancel">取消</button><button class="btn gold" data-act="tr-save">${trip ? '保存' : '标记'}</button>`,
    { type: 'trip', id: trip ? trip.id : null });
}
function openSaveView() {
  openModal('保存当前视图', `<div class="field"><label>视图名称</label><input type="text" id="svName" placeholder="如：延期项目·周粒度"></div>
    <p class="hint">保存当前缩放、筛选、搜索与排序组合，便于切换。</p>`,
    `<button class="btn" data-act="m-cancel">取消</button><button class="btn gold" data-act="sv-save">保存视图</button>`, { type: 'saveview' });
}

/* ---------- mutations ---------- */
function commit(msg, undoable) { save(); renderAll(); if (msg) toast(msg, null, undoable); }
function shiftProjectFromStage(pid, si, n) {
  const p = data.projects.find(x => x.id === pid); if (!p) return;
  pushUndo();
  for (let i = si; i < p.stages.length; i++) {
    const st = p.stages[i];
    if (st.skipped || st.actualEnd || !st.start) continue;
    st.start = iso(addWorkdays(d(st.start), n)); st.end = iso(addWorkdays(d(st.end), n));
  }
  commit(`已顺延 ${n} 个工作日（含后续未完成节点）`, true);
}
function deleteProjects(ids) {
  pushUndo();
  data.projects = data.projects.filter(p => !ids.includes(p.id));
  data.trips = data.trips.map(t => ids.includes(t.projectId) ? { ...t, projectId: null } : t);
  ids.forEach(id => selection.delete(id));
  commit(`已删除 ${ids.length} 个项目`, true);
}

/* ---------- drag ---------- */
let drag = null, suppressClick = false;
ganttInner.addEventListener('pointerdown', e => {
  const bar = e.target.closest('.bar'); if (!bar || !owner) return;
  const p = data.projects.find(x => x.id === bar.dataset.pid); if (!p) return;
  const si = +bar.dataset.si; const st = p.stages[si];
  const mode = e.target.classList.contains('hd') ? (e.target.classList.contains('l') ? 'l' : 'r') : 'move';
  drag = { pid: p.id, si, mode, x0: e.clientX, os: st.start, oe: st.end, days: st.days, moved: false, bar, dd: 0 };
  e.preventDefault();
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x0;
  if (Math.abs(dx) > 4) drag.moved = true;
  if (!drag.moved) return;
  drag.bar.classList.add('dragging');
  drag.dd = Math.round(dx / dw);
  if (drag.mode === 'move') drag.bar.style.transform = `translateX(${drag.dd * dw}px)`;
  else if (drag.mode === 'r') drag.bar.style.width = Math.max(8, (Math.round((d(drag.oe) - d(drag.os)) / DAY) + 1 + drag.dd) * dw - 3) + 'px';
  else { drag.bar.style.transform = `translateX(${drag.dd * dw}px)`; drag.bar.style.width = Math.max(8, (Math.round((d(drag.oe) - d(drag.os)) / DAY) + 1 - drag.dd) * dw - 3) + 'px'; }
  const ns = drag.mode === 'r' ? drag.os : iso(addDays(d(drag.os), drag.dd));
  const ne = drag.mode === 'l' ? drag.oe : iso(addDays(d(drag.oe), drag.dd));
  showTip(`<b>改期预览</b><br>${fmtCN(ns)} ~ ${fmtCN(ne)}<br><span class="tt-dim">松开保存 · 后续未完成节点联动</span>`, e.clientX, e.clientY);
});
document.addEventListener('pointerup', e => {
  if (!drag) return;
  const g = drag; drag = null; hideTip();
  g.bar.classList.remove('dragging'); g.bar.style.transform = ''; g.bar.style.width = '';
  if (!g.moved) return; // click handled separately
  suppressClick = true;
  const p = data.projects.find(x => x.id === g.pid); if (!p) return;
  const st = p.stages[g.si];
  pushUndo();
  if (g.mode === 'move') {
    const ns = firstWorkdayOnAfter(addDays(d(g.os), g.dd));
    const delta = workdaysBetween(d(g.os), ns);
    st.start = iso(ns); st.end = iso(spanEnd(ns, st.days));
    for (let i = g.si + 1; i < p.stages.length; i++) {
      const s2 = p.stages[i];
      if (s2.skipped || s2.actualEnd || !s2.start) continue;
      s2.start = iso(addWorkdays(d(s2.start), delta)); s2.end = iso(addWorkdays(d(s2.end), delta));
    }
  } else if (g.mode === 'r') {
    let ne = prevWorkdayOnBefore(addDays(d(g.oe), g.dd));
    if (ne < d(st.start)) ne = d(st.start);
    st.end = iso(ne); st.days = Math.max(1, workdaysBetween(d(st.start), addDays(ne, 1)));
  } else {
    let ns = firstWorkdayOnAfter(addDays(d(g.os), g.dd));
    if (ns > d(st.end)) ns = d(st.end);
    st.start = iso(ns); st.days = Math.max(1, workdaysBetween(ns, addDays(d(st.end), 1)));
  }
  commit('已改期', true);
});

/* ---------- gantt events ---------- */
ganttInner.addEventListener('click', e => {
  if (suppressClick) { suppressClick = false; return; }
  const sel = e.target.closest('[data-sel]');
  if (sel) { sel.checked ? selection.add(sel.dataset.sel) : selection.delete(sel.dataset.sel); renderBulk(); e.target.closest('.g-row').classList.toggle('sel', sel.checked); return; }
  const op = e.target.closest('[data-open-p]');
  if (op) { openProjectDrawer(op.dataset.openP); return; }
  const trip = e.target.closest('[data-trip]');
  if (trip) { const tr = data.trips.find(x => x.id === trip.dataset.trip); if (owner && tr) openTripModal(tr); else openArrangements(); return; }
  const day = e.target.closest('[data-day]');
  if (day) { openArrangements(day.dataset.day); return; }
  const bar = e.target.closest('.bar');
  if (bar) { openStageDrawer(bar.dataset.pid, +bar.dataset.si); return; }
  if (e.target.closest('[data-act="clear-filter"]')) { ui.method = []; ui.contact = []; ui.status = []; ui.search = ''; saveUI(); renderAll(); }
});
ganttInner.addEventListener('pointerover', e => {
  if (drag) return;
  const bar = e.target.closest('.bar');
  if (bar) { const p = data.projects.find(x => x.id === bar.dataset.pid); if (p) showTip(barTip(p, p.stages[+bar.dataset.si]), e.clientX, e.clientY); return; }
  const day = e.target.closest('[data-day]');
  if (day) { showTip(dayTip(day.dataset.day), e.clientX, e.clientY); return; }
  const trip = e.target.closest('[data-trip]');
  if (trip) { const tr = data.trips.find(x => x.id === trip.dataset.trip); if (tr) showTip(`<b>✈ ${esc(tr.label)}</b><br><span class="tt-dim">${fmtCN(tr.start)} ~ ${fmtCN(tr.end)}</span>`, e.clientX, e.clientY); }
});
ganttInner.addEventListener('pointerout', e => { if (!e.relatedTarget || !e.relatedTarget.closest?.('.bar,.g-day,[data-trip]')) hideTip(); });
ganttScroll.addEventListener('scroll', hideTip);

/* ---------- drawer events ---------- */
drawerBody.addEventListener('change', e => {
  const ev = e.target.closest('[data-ev]');
  if (ev) ev.closest('.chip').classList.toggle('on', ev.checked);
});
drawerBody.addEventListener('click', async e => {
  const os = e.target.closest('[data-open-s]');
  if (os && drawerCtx?.type === 'project') { openStageDrawer(drawerCtx.pid, +os.dataset.openS); return; }
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'jump') { closeDrawer(); scrollToDay(btn.dataset.day, true); return; }
  if (act === 'cm-post') {
    const cctx = drawerCtx;
    const name = ($('#cmName')?.value || '').trim(), text = ($('#cmText')?.value || '').trim();
    if (!name) { toast('请填写你的姓名', 'err'); return; }
    if (!text) { toast('请填写留言内容', 'err'); return; }
    if (!(owner || guest || mode === 'local')) { toast('只读视图：登录访客或管理员后可留言', 'err'); return; }
    btn.disabled = true;
    try {
      sessionStorage.setItem('pgk.cm.name', name);
      await postComment(cctx.pid, name, text);
      if ($('#cmText')) $('#cmText').value = '';
      await refreshComments(cctx.pid); renderAll(); toast('留言已发表');
    } catch (err) {
      toast(err.status === 403 ? '当前身份无留言权限' : err.status === 401 ? '身份已失效，请重新登录' : '留言失败，请稍后重试', 'err');
    }
    btn.disabled = false;
    return;
  }
  if (act === 'cm-del') {
    if (!owner) { toast('仅管理员可删除留言', 'err'); return; }
    try { await deleteComment(drawerCtx.pid, btn.dataset.id); await refreshComments(drawerCtx.pid); renderAll(); toast('留言已删除'); }
    catch (err) { toast('删除失败，请稍后重试', 'err'); }
    return;
  }
  if (act === 'auth-setup-open') { openAuthSetup(); return; }
  if (!guard()) return;
  const ctx = drawerCtx;
  if (act === 'complete' || act === 'uncomplete' || act === 'save-dates' || act === 'skip' || act === 'unskip') {
    const p = data.projects.find(x => x.id === ctx.pid); const st = p.stages[ctx.si];
    pushUndo();
    if (act === 'complete') { st.actualEnd = $('#stActual').value || TODAY; st.note = $('#stNote').value; }
    if (act === 'uncomplete') st.actualEnd = null;
    if (act === 'save-dates') {
      const a = $('#stStart').value, b = $('#stEnd').value;
      if (!a || !b || a > b) { toast('日期无效：开始需不晚于结束', 'err'); undoStack.pop(); return; }
      st.start = a; st.end = b; st.days = Math.max(1, workdaysBetween(d(a), addDays(d(b), 1))); st.note = $('#stNote').value;
    }
    if (act === 'skip') { st.skipped = true; }
    if (act === 'unskip') { st.skipped = false; const s = firstWorkdayOnAfter(today()); st.start = iso(s); st.end = iso(spanEnd(s, st.days)); }
    if (act === 'save-dates' || act === 'complete') { save(); renderAll(); openStageDrawer(ctx.pid, ctx.si); toast(act === 'complete' ? '节点已标记完成' : '已保存'); return; }
    commit(act === 'skip' ? '节点已跳过' : act === 'unskip' ? '节点已恢复' : '已撤销完成', true);
    openStageDrawer(ctx.pid, ctx.si); return;
  }
  if (act === 'p-save') {
    const p = data.projects.find(x => x.id === ctx.pid);
    const name = $('#pName').value.trim(), level = $('#pLevel').value, start = $('#pStart').value, method = $('#pMethod').value, contact = $('#pContact').value.trim(), initiated = $('#pInitiated').value === '1';
    if (!name || !start) { toast('名称与开始日期不能为空', 'err'); return; }
    pushUndo();
    const structural = level !== p.level || start !== p.start;
    p.name = name; p.method = method; p.level = level; p.start = start; p.contact = contact; p.initiated = initiated;
    if (structural) rebuildAll(p);
    commit('项目已保存' + (structural ? '，排期已按新条件重算' : ''), true);
    openProjectDrawer(ctx.pid); return;
  }
  if (act === 'p-shift' || act === 'p-rebuild') {
    const p = data.projects.find(x => x.id === ctx.pid);
    pushUndo();
    if (act === 'p-shift') shiftPendingFrom(p, TODAY); else rebuildPending(p);
    commit(act === 'p-shift' ? '未完成节点已从今天顺延' : '已按模板重排未完成节点', true);
    openProjectDrawer(ctx.pid); return;
  }
  if (act === 'p-delete') {
    const p = data.projects.find(x => x.id === ctx.pid);
    showConfirm('删除项目', `<p>确认删除「${esc(shortName(p.name))}」？其全部节点排期将移除，可撤销。</p>`, '删除', () => { closeDrawer(); deleteProjects([p.id]); });
    return;
  }
  if (act === 'cf-shift' || act === 'cf-shift-custom') {
    let n = +btn.dataset.n;
    if (act === 'cf-shift-custom') {
      const inp = drawerBody.querySelector(`[data-cf-custom="${btn.dataset.pid}:${btn.dataset.si}"]`);
      n = Math.max(1, Math.min(60, +inp.value || 1));
    }
    shiftProjectFromStage(btn.dataset.pid, +btn.dataset.si, n);
    openArrangements(); return;
  }
  if (act === 'trip-new') { openTripModal(null); return; }
  if (act === 'trip-edit') { openTripModal(data.trips.find(t => t.id === btn.dataset.id)); return; }
  if (act === 'trip-del') {
    pushUndo(); data.trips = data.trips.filter(t => t.id !== btn.dataset.id);
    commit('出差标记已删除', true); openArrangements(); return;
  }
  if (act === 'tpl-up' || act === 'tpl-down' || act === 'tpl-del' || act === 'tpl-add') {
    syncTplFromDOM();
    const row = btn.closest('.tpl-row'); const i = row ? +row.dataset.ti : -1;
    const tpl = S.template;
    if (act === 'tpl-add') tpl.push({ id: 'n' + uid(), name: '新节点', days: 1 });
    if (act === 'tpl-del') tpl.splice(i, 1);
    if (act === 'tpl-up' && i > 0) [tpl[i - 1], tpl[i]] = [tpl[i], tpl[i - 1]];
    if (act === 'tpl-down' && i < tpl.length - 1) [tpl[i + 1], tpl[i]] = [tpl[i], tpl[i + 1]];
    openSettings(); return;
  }
  if (act === 'set-save') {
    const tpl = [];
    drawerBody.querySelectorAll('.tpl-row').forEach(row => {
      const i = +row.dataset.ti; const old = S.template[i];
      const name = row.querySelector('[data-f="name"]').value.trim() || old.name;
      tpl.push({ ...old, name, days: Math.max(1, +row.querySelector('[data-f="days"]').value || old.days || 1), optional: row.querySelector('[data-f="optional"]').checked, milestone: row.querySelector('[data-f="milestone"]').checked });
    });
    const matrix = { ...S.matrix };
    drawerBody.querySelectorAll('[data-mx]').forEach(inp => {
      const id = inp.dataset.mx, li = +inp.dataset.li;
      matrix[id] = matrix[id] || [7, 7, 7, 7]; matrix[id][li] = Math.max(1, +inp.value || 1);
    });
    const events = [...drawerBody.querySelectorAll('[data-ev]')].filter(c => c.checked).map(c => c.dataset.ev);
    const parseDates = txt => [...new Set(txt.split(/\s+/).map(s => s.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)))].sort();
    pushUndo();
    S.template = tpl; S.matrix = matrix; S.events = events;
    S.holidays = parseDates($('#setHol').value); S.overrides = parseDates($('#setOw').value);
    if ($('#setResched').checked) data.projects.forEach(p => rebuildPending(p));
    else data.projects.forEach(p => p.stages.forEach(st => { const t = tpl.find(x => x.id === st.tplId); if (t && !st.actualEnd) { st.name = t.name; st.ms = !!t.milestone; if (!t.elastic) st.days = t.days; } }));
    commit('设置已保存' + ($('#setResched').checked ? '，未完成节点已重排' : ''), true);
    openSettings(); return;
  }
  if (act === 'set-reset') {
    showConfirm('恢复默认', '<p>恢复默认 18 节点模板、等级矩阵与 2026/2027 节假日表？当前自定义将丢失（可撤销）。</p>', '恢复', () => {
      pushUndo(); data.settings = defaultSettings(); S = data.settings;
      data.projects.forEach(p => rebuildPending(p));
      commit('已恢复默认设置', true); openSettings();
    });
    return;
  }
});

/* ---------- modal events ---------- */
modalBody.addEventListener('input', e => { if (modalCtx?.type === 'new') refreshNewPreview(); });
async function patLogin(btn) {
  const pat = $('#ghPat').value.trim();
  if (!pat) { toast('请粘贴令牌', 'err'); return; }
  sessionStorage.setItem(GH_PAT, pat); sessionStorage.setItem(GH_ROLE, 'owner'); sessionStorage.removeItem(GH_GPAT);
  try {
    await ghOwnerInit(pat); owner = true; guest = false; closeModal(); hideGate(); applyReadonly(); renderAll(); loadThreads().then(renderAll);
    toast(ghAuth && ghAuth.wraps ? '已登录，编辑将同步到 GitHub' : '已登录。数据尚未加密：请点「设置 → 密码与令牌设置」完成向导');
  } catch (err) {
    sessionStorage.removeItem(GH_PAT); sessionStorage.removeItem(GH_ROLE); sessionStorage.removeItem(GH_DK);
    toast(err.status === 401 || err.status === 404 ? '令牌无效或无该仓库权限' : '登录失败，请稍后重试', 'err');
  }
}
async function passwordLogin(pwd) {
  const iter = ghAuth.iter;
  try {
    const pat = await decToken(ghAuth.admin, pwd, iter);
    const w = ghAuth.wraps.admin;
    const raw = await decRaw(w, await kdfKey(pwd, b64u8(w.salt), iter));
    sessionStorage.setItem(GH_DK, u8b64(raw));
    sessionStorage.setItem(GH_PAT, pat); sessionStorage.setItem(GH_ROLE, 'owner'); sessionStorage.removeItem(GH_GPAT);
    await ghOwnerInit(pat); owner = true; guest = false;
    return 'owner';
  } catch (e1) {
    const gpat = await decToken(ghAuth.guest, pwd, iter);
    const w = ghAuth.wraps.guest;
    const raw = await decRaw(w, await kdfKey(pwd, b64u8(w.salt), iter));
    sessionStorage.setItem(GH_DK, u8b64(raw));
    await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues?per_page=1`, { headers: ghHeaders(gpat) });
    data = await parseBoardPayload(await fetchJSON('data.json?t=' + Date.now()), null);
    sessionStorage.setItem(GH_GPAT, gpat); sessionStorage.setItem(GH_ROLE, 'guest'); sessionStorage.removeItem(GH_PAT);
    guest = true; owner = false;
    return 'guest';
  }
}
modalBody.addEventListener('click', e => { const b = e.target.closest('[data-act="gh-login"]'); if (b) patLogin(b); });
modalFoot.addEventListener('click', async e => {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'm-cancel') { closeModal(); return; }
  if (act === 'm-ok') { const cb = modalCtx?.cb; closeModal(); if (cb) cb(); return; }
  if (act === 'pwd-login') {
    const pwd = $('#lgPwd').value;
    if (!pwd) { toast('请输入密码', 'err'); return; }
    if (!ghAuth || !ghAuth.wraps) { toast('密码登录尚未就绪：请点「密码设置」完成向导', 'err'); return; }
    btn.disabled = true; btn.textContent = '验证中…';
    try {
      const role = await passwordLogin(pwd);
      closeModal(); hideGate(); applyReadonly(); renderAll(); loadThreads().then(renderAll);
      toast(role === 'owner' ? '已以管理员登录，编辑将同步到 GitHub' : '已以访客登录，可在项目下留言');
    } catch (e) {
      clearSession();
      btn.disabled = false; btn.textContent = '登录';
      toast('密码错误，或凭据已过期（管理员可用「密码设置」重置）', 'err');
    }
    return;
  }
  if (act === 'auth-save') {
    const ap = $('#asAdminPat').value.trim(), gp = $('#asGuestPat').value.trim();
    const aw = $('#asAdminPwd').value, gw = $('#asGuestPwd').value;
    if (!ap || !gp) { toast('请粘贴管理员与访客两个令牌', 'err'); return; }
    if (!pwdStrong(aw) || !pwdStrong(gw)) { toast('两个密码都需≥12位且含字母和数字', 'err'); return; }
    btn.disabled = true; btn.textContent = '加密并发布中…';
    try {
      await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}`, { headers: ghHeaders(ap) });
      await fetchJSON(`${gh.api}/repos/${gh.owner}/${gh.repo}/issues?per_page=1`, { headers: ghHeaders(gp) });
      const iter = 600000;
      const existingDk = sessionStorage.getItem(GH_DK);
      const Kraw = existingDk ? b64u8(existingDk) : crypto.getRandomValues(new Uint8Array(32));
      const K = await crypto.subtle.importKey('raw', Kraw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      const mkWrap = async secret => { const salt = crypto.getRandomValues(new Uint8Array(16)); return { salt: u8b64(salt), ...await encRaw(Kraw, await kdfKey(secret, salt, iter)) }; };
      const mkCred = async (pat, pwd) => { const salt = crypto.getRandomValues(new Uint8Array(16)); return { salt: u8b64(salt), ...await encTokenWithKey(pat, await kdfKey(pwd, salt, iter)) }; };
      const auth = { v: 2, iter, admin: await mkCred(ap, aw), guest: await mkCred(gp, gw), wraps: { admin: await mkWrap(aw), guest: await mkWrap(gw), recovery: await mkWrap(ap) } };
      sessionStorage.setItem(GH_DK, u8b64(Kraw));
      if (!existingDk || !ghAuth || ghAuth.v !== 2) {
        const body = { message: 'encrypt board data ' + new Date().toISOString(), content: b64enc(JSON.stringify(await envelopeFrom(data, K))) };
        if (gh.branch) body.branch = gh.branch;
        if (gh.sha) body.sha = gh.sha;
        const res = await fetch(`${gh.api}/repos/${gh.owner}/${gh.repo}/contents/data.json`, { method: 'PUT', headers: { ...ghHeaders(ap), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) { const err = new Error('http ' + res.status); err.status = res.status; throw err; }
        const j = await res.json(); gh.sha = j.content && j.content.sha;
      }
      await putAuthFile(auth, ap);
      ghAuth = auth;
      sessionStorage.setItem(GH_PAT, ap); sessionStorage.setItem(GH_ROLE, 'owner'); sessionStorage.removeItem(GH_GPAT);
      await ghOwnerInit(ap); owner = true; guest = false;
      closeModal(); hideGate(); applyReadonly(); renderAll(); loadThreads().then(renderAll); toast('密码设置已发布：数据与留言已加密，已以管理员登录');
    } catch (e) {
      toast(e.status === 409 || e.status === 422 ? '数据已被他人更新：请点「刷新数据」后重跑向导' : (e.status === 401 || e.status === 403 || e.status === 404 ? '令牌无效或权限不足（管理员需 Contents＋Issues，访客需 Issues）' : '设置失败，请稍后重试'), 'err');
      btn.disabled = false; btn.textContent = '加密并发布';
    }
    return;
  }
  if (act === 'auth-setup-open') { openAuthSetup(); return; }
  if (act === 'gh-login') { await patLogin(btn); return; }
  if (act === 'np-create') {
    const name = $('#npName').value.trim(); const start = $('#npStart').value;
    if (!name) { toast('请填写项目名称', 'err'); return; }
    if (!start) { toast('请选择开始日期', 'err'); return; }
    const p = { id: uid(), name, method: $('#npMethod').value, level: $('#npLevel').value, start, includeExtra: false, contact: $('#npContact').value.trim(), initiated: $('#npInitiated').value === '1', notes: '', createdAt: TODAY };
    p.stages = buildStages(p);
    data.projects.push(p);
    closeModal(); commit(`项目「${name}」已创建并自动排期`);
    scrollToDay(p.start, false);
    return;
  }
  if (act === 'tr-save') {
    const a = $('#trStart').value, b = $('#trEnd').value, label = $('#trLabel').value.trim();
    if (!a || !b || a > b) { toast('出差日期无效', 'err'); return; }
    if (!label) { toast('请填写出差标签', 'err'); return; }
    pushUndo();
    if (modalCtx.id) { const tr = data.trips.find(t => t.id === modalCtx.id); Object.assign(tr, { start: a, end: b, label, projectId: $('#trProject').value || null }); }
    else data.trips.push({ id: uid(), start: a, end: b, label, projectId: $('#trProject').value || null });
    closeModal(); commit('出差标记已保存', true);
    if (!drawer.hidden) openArrangements();
    return;
  }
  if (act === 'tr-del') {
    if (!guard()) return;
    const id = modalCtx.id; pushUndo(); data.trips = data.trips.filter(t => t.id !== id);
    closeModal(); commit('出差标记已删除', true);
    if (!drawer.hidden) openArrangements();
    return;
  }
  if (act === 'sv-save') {
    const name = $('#svName').value.trim(); if (!name) { toast('请填写视图名称', 'err'); return; }
    ui.views.push({ name, ui: { zoom: ui.zoom, method: ui.method, contact: ui.contact, status: ui.status, sort: ui.sort, search: ui.search } });
    ui.view = String(ui.views.length - 1);
    saveUI(); closeModal(); renderToolbarState(); toast('视图已保存');
    return;
  }
});
$('#modalClose').addEventListener('click', closeModal);
$('#drawerClose').addEventListener('click', closeDrawer);
$('#scrim').addEventListener('click', () => { if (!modalWrap.hidden) closeModal(); else closeDrawer(); });

/* ---------- toolbar events ---------- */
$('#btnNew').addEventListener('click', openNewProject);
$('#emptyNew').addEventListener('click', openNewProject);
$('#emptySeed').addEventListener('click', () => { data = seed(); S = data.settings; save(); renderAll(); toast('示例数据已载入'); });
$('#btnSettings').addEventListener('click', () => { if (guard()) openSettings(); });
$('#btnConflicts').addEventListener('click', () => openArrangements());
function openGhLoginModal() {
  openModal('登录', `
  <p class="hint">输入管理员密码可编辑排期；输入访客密码可查看看板并留言。密码只在本浏览器内用于解密凭据，不上传、不保存。</p>
  <div class="field"><label>密码</label><input type="password" id="lgPwd" autocomplete="off" placeholder="管理员或访客密码"></div>
  ${ghAuth && ghAuth.wraps ? '' : '<p class="hint">密码登录尚未就绪：管理员请点下方「密码设置」按向导完成。</p>'}
  <details class="adv-login"><summary>令牌登录（高级）</summary>
    <div class="field"><label>令牌</label><input type="password" id="ghPat" autocomplete="off" placeholder="github_pat_…"></div>
    <div class="btnrow"><button class="btn" data-act="gh-login">用令牌登录并同步</button></div>
  </details>`,
  `<button class="btn" data-act="m-cancel">取消</button><button class="btn" data-act="auth-setup-open">密码设置</button><button class="btn gold" data-act="pwd-login">登录</button>`, { type: 'gh-login' });
}
$('#btnGhLogin').addEventListener('click', () => openGhLoginModal());
$('#gateAdv').addEventListener('click', () => openGhLoginModal());
$('#gateLogin').addEventListener('click', async () => {
  const err = $('#gateErr'); err.hidden = true;
  if (!ghAuth || !ghAuth.wraps) { err.textContent = '密码登录尚未就绪：管理员请点下方「令牌登录 / 初始设置」。'; err.hidden = false; return; }
  const pwd = $('#gatePwd').value;
  if (!pwd) { err.textContent = '请输入密码。'; err.hidden = false; return; }
  const btn = $('#gateLogin'); btn.disabled = true; btn.textContent = '验证中…';
  try {
    const role = await passwordLogin(pwd);
    $('#gatePwd').value = ''; hideGate(); applyReadonly(); renderAll(); loadThreads().then(renderAll);
    toast(role === 'owner' ? '已以管理员登录，编辑将同步到 GitHub' : '已以访客登录，可在项目下留言');
    setTimeout(() => scrollToDay(TODAY, true), 120);
  } catch (e) {
    clearSession();
    err.textContent = '密码错误，或凭据已过期（管理员可用「令牌登录 / 初始设置」重置）。'; err.hidden = false;
  } finally { btn.disabled = false; btn.textContent = '登录'; }
});
$('#gatePwd').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#gateLogin').click(); } });
$('#btnGhLogout').addEventListener('click', () => { clearSession(); data = emptyBoard(); S = data.settings; threads = []; selection.clear(); undoStack.length = 0; closeDrawer(); closeModal(); renderAll(); showGate(); toast('已退出登录'); });
$('#btnGhRefresh').addEventListener('click', async () => {
  const pat = sessionStorage.getItem(GH_PAT);
  try {
    if (pat && owner) { const f = await ghContents(pat); gh.sha = f.sha; data = await parseBoardPayload(JSON.parse(b64dec(f.content)), pat); }
    else { data = await parseBoardPayload(await fetchJSON('data.json?t=' + Date.now()), null); }
    data.settings = { ...defaultSettings(), ...data.settings }; data.trips = data.trips || []; S = data.settings;
    await loadThreads();
    renderAll(); toast('已刷新到最新发布数据');
  } catch (e) { toast('刷新失败，请稍后重试', 'err'); }
});
$('#btnTrip').addEventListener('click', () => openTripModal(null));
$('#btnToday').addEventListener('click', () => scrollToDay(TODAY, false));
$('#zoomSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.zoom === ui.zoom) return; const anchor = leftDay(); ui.zoom = b.dataset.zoom; saveUI(); renderAll(); scrollToDay(anchor, false); });
for (const f of FILTER_DEFS) {
  const el = $(f.el);
  el.addEventListener('click', e => {
    const tog = e.target.closest('.ms-toggle'); if (!tog) return;
    const panel = el.querySelector('.ms-panel'); const willOpen = panel.hidden;
    closeAllMs(); panel.hidden = !willOpen; tog.setAttribute('aria-expanded', String(willOpen));
  });
  el.addEventListener('change', e => {
    const cb = e.target;
    if (cb.matches('[data-ms-all]')) ui[f.key] = [];
    else if (cb.matches('[data-ms-key]')) { const v = cb.value; ui[f.key] = cb.checked ? [...ui[f.key], v] : ui[f.key].filter(x => x !== v); }
    else return;
    ui.view = 'default'; saveUI(); renderBoard();
  });
}
document.addEventListener('click', e => { if (!e.target.closest('.ms')) closeAllMs(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAllMs(); });
$('#sortSelect').addEventListener('change', e => { ui.sort = e.target.value; saveUI(); renderAll(); });
$('#searchInput').addEventListener('input', e => { ui.search = e.target.value; ui.view = 'default'; saveUI(); renderAll(); });
$('#viewSelect').addEventListener('change', e => {
  ui.view = e.target.value;
  if (ui.view !== 'default') { const v = ui.views[+ui.view]; if (v) { Object.assign(ui, v.ui); normalizeUI(); } }
  saveUI(); renderAll();
});
$('#btnSaveView').addEventListener('click', openSaveView);
$('#stats').addEventListener('click', e => {
  const s = e.target.closest('[data-stat]'); if (!s) return;
  const k = s.dataset.stat;
  if (k === 'soon') { scrollToDay(TODAY, true); return; }
  ui.status = k === 'all' ? [] : [k]; ui.view = 'default'; saveUI(); renderAll();
});
$('#bulkClear').addEventListener('click', () => { selection.clear(); renderAll(); });
$('#bulkDelete').addEventListener('click', () => {
  if (!guard()) return;
  showConfirm('批量删除', `<p>确认删除已选 ${selection.size} 个项目？可撤销。</p>`, '删除', () => deleteProjects([...selection]));
});
$('#bulkShift').addEventListener('click', () => {
  if (!guard()) return;
  pushUndo();
  data.projects.filter(p => selection.has(p.id)).forEach(p => shiftPendingFrom(p, TODAY));
  commit(`已顺延 ${selection.size} 个项目的未完成节点`, true);
});
$('#btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `排期看板备份-${TODAY}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('已导出 JSON 备份');
});
$('#btnImport').addEventListener('click', () => { if (guard()) $('#importFile').click(); });
$('#importFile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      if (!Array.isArray(obj.projects) || !obj.settings) throw new Error('bad');
      showConfirm('导入数据', `<p>导入将替换当前 ${data.projects.length} 个项目为文件中的 ${obj.projects.length} 个项目（可撤销）。继续？</p>`, '导入', () => {
        pushUndo();
        data = { projects: obj.projects, trips: obj.trips || [], settings: { ...defaultSettings(), ...obj.settings } };
        data.projects.forEach(p => { p.contact = p.contact || ''; p.initiated = p.initiated !== false; });
        S = data.settings; selection.clear();
        commit('导入完成', true);
      });
    } catch (err) { toast('文件格式无效：需为本看板导出的 JSON', 'err'); }
  };
  reader.readAsText(f);
  e.target.value = '';
});

/* ---------- keyboard / resize ---------- */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!modalWrap.hidden) closeModal(); else if (!drawer.hidden) closeDrawer(); }
  if (e.key === '/' && !$('#app').hidden && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $('#searchInput').focus(); }
});
let rzTimer = null;
window.addEventListener('resize', () => { clearTimeout(rzTimer); rzTimer = setTimeout(() => { calcLeftW(); renderAll(); }, 160); });

/* ---------- init ---------- */
(async function init() {
  loadUI();
  document.body.classList.add('boot');
  await initAdapter();
  if (mode === 'gh' && !owner && !guest) {
    data = emptyBoard(); S = data.settings;
    applyReadonly(); showGate();
    setTimeout(() => document.body.classList.remove('boot'), 300);
    return;
  }
  if (!data) {
    try { const raw = localStorage.getItem(LS_DATA); if (raw) data = JSON.parse(raw); } catch (e) {}
    if (!data || !data.projects) data = seed();
  }
  data.settings = { ...defaultSettings(), ...data.settings };
  data.trips = data.trips || [];
  data.projects.forEach(p => { p.contact = p.contact || ''; p.initiated = p.initiated !== false; });
  S = data.settings;
  hideGate(); applyReadonly();
  await loadThreads();
  renderAll();
  setTimeout(() => document.body.classList.remove('boot'), 1000);
  setTimeout(() => scrollToDay(TODAY, true), 120);
})();