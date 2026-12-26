// Pull aggregate counts only, never credentials or individual requests.
// Keep the result private, outside dist/ and Git. Only the owner API can return it.
const {CLOUDFLARE_ACCOUNT_ID: accountTag, CLOUDFLARE_API_TOKEN: token} = process.env;
if (!accountTag || !token) throw Error('缺少 Cloudflare 只读统计权限。');
const now = Date.now(), day = 86400000, offset = 8 * 3600000;
const start = (Math.floor((now + offset) / day) - 29) * day - offset;
const iso = ms => new Date(ms).toISOString().slice(0,19)+'Z';
const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
  headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: `query($accountTag:String!, $from:Time!, $to:Time!) {
      viewer { accounts(filter:{accountTag:$accountTag}) {
        workersInvocationsAdaptive(limit:800, filter:{datetime_geq:$from, datetime_lt:$to, scriptName:"zhundian-valorant-aim"}) {
          dimensions { datetimeHour }
          sum { requests errors }
        }
      } }
    }`,
    variables: { accountTag, from:iso(start), to:iso(now) }
  })
});
const result = await response.json();
const rows = result.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
if (!response.ok || result.errors?.length || !Array.isArray(rows)) throw Error('无法读取准点 Worker 统计，请检查 Cloudflare 的 Analytics 读取权限。');
const byDay = new Map();
for (const {dimensions, sum} of rows) {
  const date = iso(Date.parse(dimensions.datetimeHour) + offset).slice(0,10);
  const d = byDay.get(date) ?? {date, requests:0, errors:0};
  d.requests += sum.requests;
  d.errors += sum.errors;
  byDay.set(date, d);
}
const daily = [...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date));
console.log(JSON.stringify({asOf:now, daily}));
