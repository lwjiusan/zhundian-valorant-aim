(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = q => [...document.querySelectorAll(q)];
  const set = (id, value) => { $(id).textContent = value; };
  const fmt = n => n == null ? '—' : n.toLocaleString('zh-CN');
  const stamp = ts => new Date(ts + 28800000).toISOString().slice(0,19).replace('T',' ');
  const percent = (n,total) => total ? (100*n/total).toFixed(1)+'%' : '—';
  const add = (parent, tag, value, cls) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value != null) node.textContent = value;
    parent.append(node);
    return node;
  };
  const action = (path,headers={}) => fetch('/api/admin/' + path,{
    method:'POST', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(10000), headers
  });
  // Neither the private key nor a session identifier is persisted by this page.
  if ($('login')) {
    $('login').onsubmit = async event => {
      event.preventDefault();
      const button = $('login').querySelector('button');
      if (button.disabled) return;
      button.disabled = true;
      set('message','');
      try {
        const pending = action('login',{Authorization:'Bearer '+$('key').value.trim()});
        $('key').value = '';
        const response = await pending;
        const data = await response.json();
        if (response.ok && data.ok) return location.replace('/admin');
        set('message',data.error || '暂时无法登录。');
      } catch { set('message','无法连接管理服务，请稍后再试。'); }
      finally { $('key').value='';button.disabled=false; }
    };
    return;
  }
  const ranges = {today:'今日',yesterday:'昨日',7:'近 7 天',30:'近 30 天'};
  const phases = {coarse:'粗筛',fine:'细测',validation:'验证',other:'其他'};
  const looks = {combat:'持枪人物',classic:'经典红球'};
  const browser = {chrome:'Chrome',edge:'Edge',firefox:'Firefox',safari:'Safari',other:'其他'};
  const issues = {load:'人物靶加载失败',auth:'口令服务异常',lag:'画面卡顿',capture:'鼠标捕获失败',storage:'存档失败'};
  const failures = {
    load:{load_timeout:'加载超时',load_webgl:'无法启动 WebGL 2',load_module:'靶场脚本加载失败',
      load_image:'图片下载或解码失败',load_render:'场景初始化失败',load_unknown:'其他加载错误'},
    auth:{auth_timeout:'请求超时',auth_network:'网络连接失败',auth_http:'服务返回错误',auth_response:'响应内容异常'}
  };
  let period='today', current, month, kind, timer, inFlight, page, csv;
  const nav = all('nav a');
  function selectPage() {
    const active = nav.find(a=>a.hash===location.hash) || nav[0];
    page = active.hash.slice(1);
    nav.forEach(a=>a===active ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'));
    all('.page').forEach(el=>{el.hidden=el.id!==page;});
    $('period').hidden=page==='history';
    set('title',active.textContent);
    window.scrollTo(0,0);
    if (current) drawCharts();
  }
  function liveBars(target,labels) {
    const el=$(target);
    el.replaceChildren();
    const track=add(el,'div',null,'track'), keys=add(el,'div',null,'labels');
    for (const [key,name] of Object.entries(labels)) {
      const n=current.live[key];
      if (key==='other' && !n) continue;
      const piece=add(track,'span');
      piece.style.flex=String(n || 0);
      piece.hidden=!n;
      const label=add(keys,'span',name);
      add(label,'b',fmt(n));
    }
  }
  function pair(el,title,value,cls='') {
    const line=add(el,'div',null,'pair '+cls);
    add(line,'span',title);
    add(line,'b',value);
  }
  function bars(el,labels,counts,type='cool') {
    el.replaceChildren();
    const count=Object.values(counts).reduce((a,b)=>a+b,0);
    for (const [key, label] of Object.entries(labels)) {
      const n=counts[key]||0;
      const row=add(el,'div',null,'bar-row '+type);
      pair(row,label,hasData()?fmt(n)+(count?'  ·  '+percent(n,count):''):'—');
      const track=add(row,'div',null,'track');
      if(n) add(track,'span').style.width=(n/count*100)+'%';
    }
    if(!count) add(el,'div',hasData()?'所选时段暂无记录':'所选时段未采集数据','note');
  }
  const hasData = () => current.since!=null && stamp(current.since).slice(0,10)<=current.daily.at(-1).date;
  function affected(key) {
    const details=current.errorDetails;
    if (!details?.since || stamp(details.since).slice(0,10)>current.daily.at(-1).date) return null;
    const keys=key==='either'?['load','auth']:[key];
    const partial=keys.some(k=>details.covered[k]<current.errors[k]);
    const visits=details.affected[key];
    // Failures from before the upgrade lack visit-level data.
    if (partial && !visits) return null;
    return (partial?'至少 ':'')+fmt(visits);
  }
  function renderFailures() {
    const details=current.errorDetails;
    for (const [key,labels] of Object.entries(failures)) {
      const panel=$(key+'-errors'), n=current.errors[key];
      panel.replaceChildren();
      const summary=add(panel,'div',null,'failure-counts');
      for (const [number,label] of [[hasData()?fmt(n):'—','次异常'],[affected(key)??'—','受影响访次']]) {
        const item=add(summary,'span');
        add(item,'b',number);item.append(label);
      }
      if (!n) {
        add(panel,'div',hasData()?'所选时段暂无异常':'所选时段未采集数据','note');
        continue;
      }
      const reasons=details?.reasons||{};
      const counts=Object.fromEntries(Object.keys(labels).filter(k=>reasons[k]).map(k=>[k,reasons[k]]));
      const missing=n-Object.values(counts).reduce((a,b)=>a+b,0);
      if (missing>0) counts.unreported=missing;
      const names={...labels,unreported:'未记录原因（含旧版）'};
      const ordered=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]);
      bars(add(panel,'div'),Object.fromEntries(ordered.map(k=>[k,names[k]])),counts,'hot');
    }
    const visits=affected('either');
    set('detail-note', (visits==null?'':'以上两类异常合计影响 '+visits+' 访次。')+
      (details?.since?'受影响访次从 '+stamp(details.since).slice(0,16)+' 起按北京时间每天去重，跨日累加。':'尚无访次去重记录。')+
      '同一访次反复失败会增加异常次数。早期记录只保留次数。');
  }
  function metric(id,value,note,available=hasData()) {
    set(id,available ? value : '—');
    set(id+'-note',available ? note : '该时段暂无统计');
  }
  function render() {
    const {live,totals:t,breakdown:b,errors,errorsByBrowser,since,totalFinished,now}=current;
    const dropped=Object.values(b.drop).reduce((a,b)=>a+b,0);
    set('sync',stamp(now).slice(11)+' 已更新');
    $('sync').parentElement.classList.remove('off');
    set('since',since ? '开始统计于 '+stamp(since).slice(0,16) : '尚未收到测试站点的访问记录');
    set('online',fmt(live.online));set('playing',fmt(live.playing));
    liveBars('live-looks',looks);liveBars('live-stages',phases);
    metric('visits',fmt(t.visits),ranges[period]+' · 临时访次去重');
    metric('starts',fmt(t.starts),fmt(t.startedVisits)+' 个访次开测');
    metric('finished',fmt(t.finished),'含 '+fmt(t.unreliable)+' 场无可靠推荐');
    metric('rate',percent(t.completedStarts,t.starts),t.starts ? fmt(t.completedStarts)+' / '+fmt(t.starts)+' 场已完成' : '尚无人开测');
    metric('noStart',fmt(t.visits-t.startedVisits),'访问后未开始测试');
    metric('dropped',fmt(dropped),'超过 30 分钟无活动');
    metric('average',t.avgSeconds ? Math.floor(t.avgSeconds/60)+'分'+t.avgSeconds%60+'秒' : '—','不含休息时间');
    metric('all',fmt(totalFinished),'自统计开始至今',since!=null);
    $('preferences').replaceChildren();
    const rawLabels = obj=>Object.fromEntries(Object.keys(obj).map(k=>[k,k]));
    for(const [title,labels,values] of [
      ['测试模式',{deep:'24 分钟深入验证',tune:'20 分钟微调'},b.duration],
      ['靶场选择',looks,b.look],['鼠标 DPI',rawLabels(b.dpi),b.dpi],
      ['推荐灵敏度',rawLabels(b.sens),b.sens],['中断时所在阶段',phases,b.drop],['访次使用的浏览器',browser,b.browser]
    ]) {
      const panel=add($('preferences'),'article',null,'card');
      add(panel,'h2',title);bars(add(panel,'div'),labels,values);
    }
    $('alerts').replaceChildren();
    for(const [key,name] of [...Object.entries(issues),['unreliable','无可靠推荐']]) {
      const n=key==='unreliable'?t.unreliable:errors[key];
      const visits=n && Object.hasOwn(failures,key) ? affected(key) : null;
      const detail=visits==null?fmt(n):fmt(n)+' 次 · '+visits+' 访次';
      pair($('alerts'),name,hasData()?detail:'—',n?'hot':'');
    }
    renderFailures();
    bars($('issues'),issues,errors,'hot');
    bars($('agents'),browser,errorsByBrowser);
    bars($('quality'),{ok:'有可靠推荐',bad:'无可靠推荐'},{ok:t.finished-t.unreliable,bad:t.unreliable});
    if(!kind) kind=month.history ? 'worker' : 'tests';
    drawCharts();
  }

  function historyRows() {
    const start=month.since ? stamp(month.since).slice(0,10) : '';
    const past = new Map((month.history?.daily || []).map(row=>[row.date,row]));
    return month.daily.map(day=>{
      const test=start && day.date>=start ? day : {};
      return {date:day.date,visits:test.visits,starts:test.starts,finished:test.finished,...past.get(day.date)};
    });
  }
  function drawCharts() {
    const rows=historyRows();
    if(page==='history') {
      set('as-of',month.history?'快照截至 '+stamp(month.history.asOf).slice(0,16):'未导入快照');
      chart($('historic'),rows,true);
      $('daily').replaceChildren();
      csv=[['日期','服务请求','服务错误','访次','开测','完成']];
      for(const r of rows.reverse()) {
        const tr=add($('daily'),'tr');
        const data=[r.date,r.requests,r.errors,r.visits,r.starts,r.finished];
        for(const v of data) add(tr,'td',typeof v==='string'?v:fmt(v));
        csv.push(data);
      }
    } else if(page==='overview') {
      all('[data-kind]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.kind===kind)));
      chart($('chart'),rows,kind==='worker');
    }
  }
  $('export').onclick=()=>{
    const href=URL.createObjectURL(new Blob(['\uFEFF'+csv.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=href;link.download='准点-'+csv[1][0]+'-近30天.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(href),5000);
  };

  function chart(el,rows,worker) {
    el.replaceChildren();
    const lines=worker?[['requests','服务请求','#72e4c3']]:[['starts','开测','#72e4c3'],['finished','完成','#78bdf6']];
    const first=lines[0][0];
    const valid=rows.filter(r=>r[first]!=null);
    const total=valid.reduce((a,b)=>a+b[first],0);
    const top=add(el,'div',null,'chart-top');
    const summary=add(top,'span');
    add(summary,'b',valid.length?fmt(total):'—');
    add(summary,'small',worker?'次请求':'场开测');
    const legend=add(top,'div',null,'legend');
    for(const [,name] of lines) add(legend,'span',name);
    if (!valid.length) {
      add(el,'div',worker?'暂未导入 Cloudflare 历史快照。':'尚无测试记录。统计启用前的场次无法追溯。','notice');
      return;
    }
    const box=add(el,'div',null,'plot-area');
    const w=Math.floor(box.clientWidth), h=w<450?162:188;
    const svg=(root,tag,attrs,content)=>{
      const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,String(v));
      if(content!=null) node.textContent=content;
      root.append(node);return node;
    };
    const canvas=svg(box,'svg',{viewBox:'0 0 '+w+' '+h,preserveAspectRatio:'none',role:'img','aria-label':'近30天按日统计，左右键切换查看日期',tabindex:0});
    const highest=Math.max(1,...valid.flatMap(r=>lines.map(([key])=>r[key])));
    const unit=Math.pow(10,Math.max(0,Math.floor(Math.log10(highest))-1));
    const maximum=Math.ceil(highest/4/unit)*4*unit;
    const start=w<400?37:51, end=w-15, base=h-26;
    const x=i=>start+i*(end-start)/(rows.length-1);
    const y=n=>base-(base-10)*n/maximum;
    for(let i=0;i<=4;i++){
      const v=maximum*i/4;
      svg(canvas,'line',{x1:start,x2:end,y1:y(v),y2:y(v),stroke:'#2c3e49','stroke-dasharray':i?'3 4':'none'});
      svg(canvas,'text',{x:start-8,y:y(v)+4,'text-anchor':'end'},v>=10000||v>=1000&&w<400?(v/1000)+'k':fmt(v));
    }
    for(const i of w<460?[0,10,20,29]:[0,5,10,15,20,25,29]){
      svg(canvas,'text',{x:x(i),y:h-5,'text-anchor':'middle'},rows[i].date.slice(5).replace('-','/'));
    }
    const defined=rows.findIndex(row=>row[first]!=null);
    if(defined>0 && x(defined)-start>95) svg(canvas,'text',{x:(start+x(defined))/2,y:base/2+7,'text-anchor':'middle'},'暂无记录');
    for(const [key,,color] of lines) {
      const id=el.id+'-'+key;
      const grad=svg(svg(canvas,'defs',{}),'linearGradient',{id,x1:0,x2:0,y1:0,y2:1});
      svg(grad,'stop',{offset:0,'stop-color':color,'stop-opacity':.25});
      svg(grad,'stop',{offset:1,'stop-color':color,'stop-opacity':.01});
      let segment=[];
      function flush(){
        if(!segment.length)return;
        const path='M'+segment.map(([a,b])=>a+' '+b).join(' L');
        svg(canvas,'path',{d:path+' V'+base+' H'+segment[0][0]+' Z',fill:'url(#'+id+')'});
        svg(canvas,'path',{d:path,fill:'none',stroke:color,'stroke-width':2.4,'stroke-linejoin':'round'});
        segment=[];
      }
      rows.forEach((r,i)=>r[key]==null?flush():segment.push([x(i),y(r[key])]));
      flush();
      rows.forEach((r,i)=>{if(r[key]!=null)svg(canvas,'circle',{cx:x(i),cy:y(r[key]),r:i===rows.length-1?4:2.5,fill:color,stroke:'#13232c','stroke-width':1.2});});
    }
    const guide=svg(canvas,'line',{y1:2,y2:base,class:'guide'});
    const tip=add(box,'div',null,'tooltip');
    tip.hidden=true;
    let idx=rows.length-1;
    const show=number=>{
      idx=Math.min(rows.length-1,Math.max(0,number));
      guide.setAttribute('x1',x(idx));guide.setAttribute('x2',x(idx));
      const row=rows[idx];
      tip.textContent=row.date+'\n'+(row[first]==null?'暂无记录':lines.map(([key,name])=>name+'  '+fmt(row[key])).join('\n'));
      tip.hidden=false;
      tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,x(idx)+10))+'px';
    };
    canvas.onpointermove=e=>show(Math.round(((e.clientX-box.getBoundingClientRect().left)-start)/(end-start)*(rows.length-1)));
    canvas.onblur=canvas.onpointerleave=()=>{tip.hidden=true;};
    canvas.onfocus=()=>show(idx);
    canvas.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(idx+(e.key==='ArrowRight'?1:-1));}
    };
    add(el,'div',worker?
      '有记录 '+valid.length+' 天 · 截至 '+stamp(month.history.asOf).slice(5,16)+'。服务请求量不能换算成用户人数。':
      '统计起始日之前留空。每日完成量按实际完成日期计算。','note');
  }

  async function report(range,signal) {
    const r=await fetch('/api/admin/report?period='+range,{signal,cache:'no-store',redirect:'error'});
    if (r.status===401) {
      document.body.replaceChildren();
      location.replace('/admin');throw Error();
    }
    if(!r.ok)throw Error();
    return r.json();
  }
  function schedule(){
    clearTimeout(timer);
    if (!document.hidden) timer=setTimeout(refresh,10000);
  }
  async function refresh() {
    clearTimeout(timer);
    if(inFlight)inFlight.abort();
    const controller=inFlight=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    all('[data-period]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.period===period)));
    try{
      const selected=await report(period,controller.signal);
      if(controller!==inFlight)return;
      current=selected;month={...current,daily:current.series || current.daily};
      set('message','');
      render();
    } catch {
      if (controller===inFlight) {
        set('message','更新失败，当前数据可能已过时。请检查网络，后台将自动重试。');
        if($('sync'))$('sync').parentElement.classList.add('off');
      }
    } finally {
      clearTimeout(timeout);
      if(controller===inFlight){inFlight=null;schedule();}
    }
  }
  $('logout').onclick=async()=>{
    try {
      if (!(await action('logout')).ok)throw Error();
      document.body.replaceChildren();
      location.replace('/admin');
    } catch { set('message','退出未成功，请重试。'); }
  };
  all('[data-period]').forEach(btn=>btn.onclick=()=>{period=btn.dataset.period;refresh();});
  all('[data-kind]').forEach(btn=>btn.onclick=()=>{kind=btn.dataset.kind;if(month)drawCharts();});
  $('refresh').onclick=refresh;
  window.addEventListener('hashchange',selectPage);
  window.addEventListener('resize',()=>{if(month) drawCharts();});
  window.addEventListener('pagehide',()=>{document.body.hidden=true;});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else refresh();});
  selectPage();
  refresh();
})();
