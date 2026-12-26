const drawings = {
  aim:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chart:'<path d="M3 3v18h18M8 16V9m5 7V4m5 12v-5"/>',
  pulse:'<path d="M2 12h4l4-9 4 18 4-9h4"/>',
  archive:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-9 7h2m2 0h2m2 0h2m-10 3h2m2 0h2"/>',
  exit:'<path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  refresh:'<path d="M3 12a9 9 0 0 1 16-6l2 3M21 3v6h-6m6 3a9 9 0 0 1-16 6l-2-3m0 6v-6h6"/>',
  eye:'<path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/>',
  users:'<circle cx="9" cy="7" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4q6 3 0 7m2 4q4 1 4 6"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  pie:'<path d="M10 3a9 9 0 1 0 11 11H10ZM14 3v7h7a9 9 0 0 0-7-7Z"/>'
};
function icon(key) {
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+drawings[key]+'</svg>';
}
const brand = '<div class="brand">'+icon('aim')+'<b>准点</b><span>数据中心</span></div>';
const menu = [['overview','grid','实时概览'],['analysis','chart','测试分析'],['health','pulse','异常监控'],['history','archive','历史流量']];
const login = `<main class="login">
  ${brand}
  <div class="lock">${icon('lock')}</div>
  <h1>管理员登录</h1>
  <p>仅限站点所有者访问</p>
  <form id="login">
    <label for="key">管理密钥</label>
    <input id="key" type="password" required placeholder="请输入专属管理密钥" autocomplete="current-password" spellcheck="false" maxlength="256">
    <button class="primary" type="submit">进入数据中心 ${icon('arrow')}</button>
    <p id="message" role="alert"></p>
  </form>
  <small>粉丝群的四位测试口令无法登录后台</small>
</main>`;

function metric(id,label,style) {
  return `<article class="card metric"><h3>${label} ${icon(style)}</h3><b id="${id}">—</b><small id="${id}-note"></small></article>`;
}
const dashboard = `
<aside>
 ${brand}
 <nav aria-label="栏目">${menu.map(([id,shape,text])=>`<a href="#${id}">${icon(shape)}${text}</a>`).join('')}</nav>
 <div class="identity"><span>${icon('lock')} 仅管理员可见</span><button id="logout">${icon('exit')} 退出登录</button></div>
</aside>
<main class="dashboard">
 <header>
  <div><h1 id="title">实时概览</h1><div class="sync" role="status"><i></i><span id="sync">正在读取</span></div></div>
  <div class="tools">
   <div class="choice" id="period" aria-label="统计时段"><button data-period="today">今日</button><button data-period="yesterday">昨日</button><button data-period="7">近 7 天</button><button data-period="30">近 30 天</button></div>
   <button id="refresh" title="刷新数据" aria-label="刷新数据">${icon('refresh')}</button>
  </div>
 </header>
 <p id="message" role="alert"></p>
 <section id="overview" class="page">
  <section class="live card">
   <div><h3><i></i> 当前在线</h3><strong id="online">—</strong> <span>访次</span></div>
   <div><h3>正在测试</h3><strong id="playing">—</strong> <span>场</span></div>
   <div class="live-bars"><h3>靶场分布</h3><div id="live-looks"></div></div>
   <div class="live-bars"><h3>测试阶段</h3><div id="live-stages"></div></div>
  </section>
  <div class="kpis">
   ${metric('visits','访问次数','users')}${metric('starts','开始测试','aim')}${metric('finished','完成测试','check')}${metric('rate','开测完成率','pie')}
  </div>
  <div class="grid wide">
   <article class="card plot">
    <div class="head"><h2>近 30 天趋势</h2><div id="kind" class="choice"><button data-kind="tests">测试场次</button><button data-kind="worker">服务请求</button></div></div>
    <div id="chart" class="chart"></div>
   </article>
   <article class="card"><div class="head"><h2>异常记录</h2><a href="#health">查看明细 ${icon('arrow')}</a></div><div id="alerts"></div></article>
  </div>
  <div class="note">在线按最近 2 分钟有活动的临时访次估算。开测完成率按所选时间内开始且已完成的场次计算，包含跨日完成。</div>
 </section>
 <section id="analysis" class="page" hidden>
  <div class="kpis">${metric('noStart','未开测访次','users')}${metric('dropped','中断估计','pulse')}${metric('average','平均有效时长','archive')}${metric('all','累计完成','check')}</div>
  <div class="grid" id="preferences"></div>
  <div class="note">中断为超过 30 分钟无活动且尚未完成的测试，续测后会更新。平均有效时长按已完成测试计算，扣除休息时间。</div>
 </section>
 <section id="health" class="page" hidden>
   <div class="grid failures">
    <article class="card"><h2>人物靶加载失败</h2><div id="load-errors"></div></article>
    <article class="card"><h2>口令服务异常</h2><div id="auth-errors"></div></article>
   </div>
   <div class="note" id="detail-note"></div>
   <div class="grid detail"><article class="card"><h2>全部异常次数</h2><div id="issues"></div></article><article class="card"><h2>全部异常的浏览器分布</h2><div id="agents"></div></article></div>
   <article class="card detail"><h2>报告质量</h2><div id="quality"></div></article>
   <div class="note">统计的是页面能成功上报的异常次数。同一次测试可能发生多次异常，离线或页面未加载时可能漏报。</div>
 </section>
 <section id="history" class="page" hidden>
  <article class="card plot"><div class="head"><h2>Cloudflare 服务请求</h2><span id="as-of"></span></div><div id="historic" class="chart"></div></article>
  <article class="card detail"><div class="head"><h2>近 30 天明细</h2><button id="export">导出 CSV</button></div>
   <div class="table-wrap"><table><thead><tr><th>日期</th><th>服务请求</th><th>服务错误</th><th>访次</th><th>开测</th><th>完成</th></tr></thead><tbody id="daily"></tbody></table></div>
   <div class="note">服务请求来自 Cloudflare 历史快照，包含口令验证等调用。访次与测试数据从启用统计时起记录。缺少记录的日期显示「—」。</div>
  </article>
 </section>
 <footer><span id="since"></span><span>北京时间 · 每 10 秒刷新</span></footer>
</main>`;

export function adminPage(owner, preview) {
  const markup = `<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>准点 · 数据中心</title>
    <link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/console.css?v=2">
    <script src="/console.js?v=2" defer></script></head>
    <body class="${owner?'owner':'gate'}">${preview ? '<div class="preview">本地预览 · 测试数据仅来自本机，服务请求来自正式站历史快照</div>' : ''}
    ${owner ? dashboard : login}</body></html>`;
  return new Response(markup, {headers:{
    'Content-Type':'text/html;charset=UTF-8','Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'X-Robots-Tag':'noindex, nofollow'
  }});
}
