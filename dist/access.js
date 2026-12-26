(() => {
  const dialog = document.getElementById('passcode-dialog');
  const form = document.getElementById('passcode-form');
  const field = document.getElementById('passcode-input');
  const status = document.getElementById('passcode-error');
  const submit = document.getElementById('passcode-submit');
  const cancel = document.getElementById('passcode-cancel');
  const start = document.getElementById('prepare-start');
  const delays = [450, 1100];
  const messages = {
    auth_timeout: '口令服务连接超时，请检查网络后重试。',
    auth_network: '无法连接口令服务，请检查网络后重试。',
    auth_http: '口令服务暂时繁忙，请稍后重试。',
    auth_response: '未收到完整的验证结果，请稍后重试。'
  };

  function failure(result) {
    if (result.reason) {
      try { window.ZhundianStats?.error('auth', result.reason); } catch {}
      return Error(messages[result.reason]);
    }
    if (result.status === 429) {
      const seconds = Number(result.retryAfter);
      return Error(seconds > 0 ? '尝试次数过多，请约 ' + Math.ceil(seconds / 60) + ' 分钟后重试。' : '尝试次数过多，请稍后重试。');
    }
    return Error(result.data?.error || '暂时无法验证，请稍后重试。');
  }

  async function post(action, body, signal) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    const timeout = setTimeout(stop, 10000);
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const response = await fetch('/api/access/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store', mode: 'same-origin', redirect: 'error',
        signal: controller.signal
      });
      const { status } = response;
      const retryAfter = response.headers.get('Retry-After');
      if (status === 408 || status >= 500) {
        const retry = [408, 500, 502, 503, 504, 520, 521, 522, 523, 524].includes(status) && !retryAfter;
        return { reason: 'auth_http', retry };
      }
      const data = await response.json().catch(() => null);
      // A denial, even one without JSON, must never become a retried submission.
      if (!response.ok) return { status, data, retryAfter };
      if (controller.signal.aborted) return { reason: 'auth_timeout', retry: true };
      const valid = action === 'verify' ? Number.isFinite(data?.expiresAt)
        : data?.id && data.config && Array.isArray(data.plan) && data.plan.length;
      return valid ? { ok: true, data } : { reason: 'auth_response', retry: true };
    } catch {
      return { reason: controller.signal.aborted ? 'auth_timeout' : 'auth_network', retry: true };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', stop);
    }
  }

  // The session endpoint checks the grant cookie without consuming a code attempt.
  async function getSession(config, current, notify, signal) {
    for (let i = 0; current(); i++) {
      const result = await post('session', config, signal);
      if (!current()) return null;
      if (!result.retry || i === delays.length) return result;
      notify('正在重新连接口令服务（' + (i + 1) + '/' + delays.length + '）…');
      await new Promise(resolve => setTimeout(resolve, delays[i]));
    }
    return null;
  }

  function askForCode(config, isCurrent) {
    field.value = '';
    status.textContent = '';
    submit.disabled = false;

    return new Promise(resolve => {
      let busy = false, verified = false;
      const controller = new AbortController();
      const current = () => !controller.signal.aborted && dialog.open && isCurrent();
      const notify = text => { status.textContent = text; };
      function finish(session) {
        if (controller.signal.aborted) return;
        controller.abort();
        field.value = '';
        field.readOnly = false;
        form.onsubmit = field.oninput = cancel.onclick = dialog.oncancel = dialog.onclose = null;
        if (dialog.open) dialog.close();
        resolve(session);
      }
      field.oninput = () => { verified = false; notify(''); };
      form.onsubmit = async event => {
        event.preventDefault();
        if (!current() || busy || !form.reportValidity()) return;
        busy = submit.disabled = field.readOnly = true;
        try {
          let verification;
          if (!verified) {
            notify('正在验证口令…');
            verification = await post('verify', { code: field.value }, controller.signal);
            if (!current()) return;
            if (!verification.ok && !verification.retry) throw failure(verification);
            verified = !!verification.ok;
          }
          // Never replay a code on a lost response. A cookie may have arrived
          // even if the body failed. Check that grant once before asking again.
          notify(verified ? '正在进入靶场…' : '正在确认验证结果…');
          const session = await getSession(config, current, notify, controller.signal);
          if (!session) return;
          if (session.ok) return finish(session.data);
          if (session.status === 401) {
            verified = false;
            if (verification?.reason) throw failure(verification);
            throw Error('验证未生效，请确认已允许本站使用 Cookie，并核对本期口令。');
          }
          throw failure(session);
        } catch (error) {
          if (current()) {
            notify(error.message);
            field.focus();
            field.select();
          }
        } finally {
          if (!current()) finish(null);
          else busy = submit.disabled = field.readOnly = false;
        }
      };
      cancel.onclick = () => finish(null);
      dialog.oncancel = event => { event.preventDefault(); finish(null); };
      dialog.onclose = () => { if (!dialog.open) finish(null); };
      dialog.showModal();
    });
  }

  window.ZhundianAccess = {
    async start(config, onSession, onError, isCurrent = () => true) {
      const caption = start.textContent;
      try {
        const result = await getSession(config, isCurrent, text => { start.textContent = text; });
        if (!result || !isCurrent()) return;
        start.textContent = caption;
        if (!result.ok && result.status !== 401) throw failure(result);
        const session = result.ok ? result.data : await askForCode(config, isCurrent);
        if (session && isCurrent()) onSession(session);
      } catch (error) {
        if (isCurrent()) onError(error);
      }
    }
  };
})();
