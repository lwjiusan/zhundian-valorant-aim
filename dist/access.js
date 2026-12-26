(() => {
  const dialog = document.getElementById('passcode-dialog');
  const form = document.getElementById('passcode-form');
  const field = document.getElementById('passcode-input');
  const status = document.getElementById('passcode-error');
  const submit = document.getElementById('passcode-submit');
  const cancel = document.getElementById('passcode-cancel');

  async function post(action, body) {
    let response;
    try {
      response = await fetch('/api/access/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      window.ZhundianStats?.error('auth');
      throw Error('无法连接口令验证服务，请稍后重试。');
    }
    const data = await response.json().catch(() => null);
    if (response.status >= 500 || !data) window.ZhundianStats?.error('auth');
    if (!data) throw Error('口令验证服务暂不可用，请稍后重试。');
    return { response, data };
  }

  async function askForCode(config) {
    field.value = '';
    status.textContent = '';
    submit.disabled = false;
    cancel.disabled = false;

    return new Promise(resolve => {
      let busy = false;
      form.onsubmit = async event => {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        busy = true;
        status.textContent = '';
        submit.disabled = true;
        cancel.disabled = true;
        try {
          const verification = await post('verify', { code: field.value });
          if (!verification.response.ok) {
            const seconds = Number(verification.response.headers.get('Retry-After'));
            if (verification.response.status === 429 && seconds > 0) {
              throw Error('尝试次数过多，请约 ' + Math.ceil(seconds / 60) + ' 分钟后重试。');
            }
            throw Error(verification.data.error);
          }
          const session = await post('session', config);
          if (!session.response.ok) throw Error(session.data.error);
          resolve(session.data);
          dialog.close();
        } catch (error) {
          status.textContent = error.message;
          field.focus();
          field.select();
        } finally {
          busy = false;
          submit.disabled = false;
          cancel.disabled = false;
        }
      };
      cancel.onclick = () => dialog.close();
      dialog.oncancel = event => {
        if (busy) event.preventDefault();
      };
      dialog.onclose = () => {
        field.value = '';
        resolve(null);
      };
      dialog.showModal();
    });
  }

  window.ZhundianAccess = {
    start(config, onSession, onError, isCurrent = () => true) {
      return (async () => {
        const { response, data } = await post('session', config);
        if (!isCurrent()) return null;
        if (response.ok) return data;
        if (response.status === 401) return askForCode(config);
        throw Error(data.error);
      })().then(session => {
        if (session && isCurrent()) onSession(session);
      }).catch(onError);
    }
  };
})();
