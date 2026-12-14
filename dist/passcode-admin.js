const element = id => document.getElementById(id);
const key = element('admin-key');
const result = element('admin-result');
const status = element('admin-status');
const submit = element('admin-submit');

element('admin-form').onsubmit = async event => {
  event.preventDefault();
  result.hidden = true;
  submit.disabled = true;
  status.textContent = '正在获取口令…';
  try {
    const response = await fetch('/api/access/admin', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key.value.trim() },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    for (const name of ['current', 'next']) {
      element(name + '-code').textContent = data[name].code;
      element(name + '-validity').textContent = data[name].validity;
      element(name + '-message').value = data[name].message;
    }
    key.value = '';
    status.textContent = '';
    result.hidden = false;
  } catch (error) {
    status.textContent = error.message || '暂时无法读取口令，请稍后重试。';
  } finally {
    submit.disabled = false;
  }
};

for (const name of ['current', 'next']) {
  element('copy-' + name).onclick = async () => {
    const message = element(name + '-message');
    try {
      await navigator.clipboard.writeText(message.value);
      status.textContent = '群消息已复制。';
    } catch {
      message.focus();
      message.select();
      status.textContent = '请手动复制选中的群消息。';
    }
  };
}
