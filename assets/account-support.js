(() => {
  const purpose = new URLSearchParams(location.search).get('action');
  const descriptions = new Map([
    ['appeal', ['提交申诉', '请验证帐号邮箱并填写申诉原因。团队成员会审核您的帐号和活动，并通过邮件通知您审核结果。']],
    ['export', ['申请导出数据', '请验证帐号邮箱后提交申请。团队会通过该邮箱联系您处理数据导出。']],
    ['delete', ['删除帐号', '验证帐号邮箱后，您可以永久删除帐号及其云端学业数据。']]
  ]);
  const page = descriptions.get(purpose);
  if (!page) return;
  const byId = id => document.getElementById('support-' + id);
  const form = byId('form');
  const email = byId('email');
  const code = byId('code');
  const send = byId('send');
  const submit = byId('submit');
  const status = byId('status');
  const reason = byId('reason');
  const confirm = byId('confirm');
  byId('title').textContent = submit.textContent = page[0];
  byId('description').textContent = page[1];
  byId('fields').hidden = purpose !== 'appeal';
  byId('extra').hidden = purpose === 'delete';
  byId('confirm-label').hidden = purpose !== 'delete';
  reason.required = purpose === 'appeal';
  confirm.required = purpose === 'delete';
  form.hidden = false;

  async function request(step, fields) {
    const response = await fetch('./api/suspended-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step, purpose, email: email.value, ...fields })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || '服务暂不可用，请稍后重试。');
  }

  send.addEventListener('click', async () => {
    if (!email.reportValidity()) return;
    send.disabled = true;
    email.readOnly = true;
    status.textContent = '';
    try {
      await request('code');
      byId('verification').hidden = false;
      code.disabled = false;
      code.value = '';
      code.focus();
      status.textContent = '如该邮箱可办理此事项，您会收到验证码。验证码 5 分钟内有效。';
      const until = Date.now() + 60000;
      const update = () => {
        const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        send.textContent = remaining ? remaining + ' 秒后可重发' : '重新发送验证码';
        send.disabled = remaining > 0;
        if (remaining) setTimeout(update, 250);
      };
      update();
    } catch (error) {
      status.textContent = error.message;
      email.readOnly = false;
      send.disabled = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (code.disabled || submit.disabled) return;
    submit.disabled = true;
    status.textContent = '';
    try {
      await request('submit', {
        code: code.value.trim().toUpperCase(), reason: reason.value,
        details: byId('details').value, confirmed: confirm.checked
      });
      form.reset();
      form.hidden = true;
      status.textContent = purpose === 'delete' ? '您的帐号已删除。' : '申请已提交。请留意后续邮件。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
})();
