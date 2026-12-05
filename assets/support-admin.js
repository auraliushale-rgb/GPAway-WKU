(async () => {
  const form = document.getElementById('admin-reply');
  const status = document.getElementById('admin-status');
  const selection = document.getElementById('admin-ticket');
  const details = document.getElementById('admin-ticket-details');
  const message = document.getElementById('admin-message');
  const button = form.querySelector('button[type=submit]');
  const approve = document.getElementById('admin-approve');
  try {
    const configResponse = await fetch('/api/cloud-config');
    const config = await configResponse.json();
    const project = new URL(config.url).hostname.split('.')[0];
    const session = JSON.parse(localStorage.getItem('sb-' + project + '-auth-token') || 'null');
    if (!session?.access_token) throw new Error('请先在 GPAway 登录管理员帐号，再返回此页。');
    const headers = { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' };

    async function call(options = {}) {
      const response = await fetch('/api/support-admin', { ...options, headers });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || '客服管理暂不可用。');
      return result;
    }
    const { tickets } = await call();
    if (!tickets.length) {
      status.textContent = '目前没有申请。';
      return;
    }

    const label = ticket => ticket.purpose === 'appeal' ? '申诉' : '数据导出';
    for (const ticket of tickets) selection.add(new Option(label(ticket) + ' · ' + ticket.email, ticket.id));
    const selected = new URLSearchParams(location.search).get('ticket');
    if (tickets.some(ticket => ticket.id === selected)) selection.value = selected;
    let pending;
    function showTicket() {
      const ticket = tickets.find(entry => entry.id === selection.value);
      approve.hidden = ticket.purpose !== 'appeal';
      details.textContent = [ticket.email, new Date(ticket.created_at).toLocaleString('zh-CN'),
        ticket.reason, ticket.details].filter(Boolean).join('\n\n');
    }
    showTicket();
    selection.addEventListener('change', showTicket);
    status.textContent = '';
    form.hidden = false;

    approve.addEventListener('click', async () => {
      const ticket = tickets.find(entry => entry.id === selection.value);
      if (!ticket || ticket.purpose !== 'appeal' || !window.confirm('确认解除此帐号的暂停：' + ticket.email + '？')) return;
      approve.disabled = button.disabled = selection.disabled = true;
      status.textContent = '正在核准申诉…';
      try {
        await call({ method: 'POST', body: JSON.stringify({ ticket: ticket.id, action: 'approve-appeal' }) });
        status.textContent = '已解除暂停。你可以通过回复表单通知用户。';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        approve.disabled = button.disabled = selection.disabled = false;
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = message.value.trim();
      if (!text || button.disabled) return;
      const ticket = selection.value;
      if (!pending || pending.ticket !== ticket || pending.message !== text) {
        pending = { ticket, message: text, sendId: crypto.randomUUID() };
      }
      approve.disabled = button.disabled = selection.disabled = message.disabled = true;
      status.textContent = '正在发送回复…';
      try {
        await call({ method: 'POST', body: JSON.stringify(pending) });
        status.textContent = 'Resend 已接受这封回复。';
        message.value = '';
        pending = undefined;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        approve.disabled = button.disabled = selection.disabled = message.disabled = false;
      }
    });
  } catch (error) {
    status.textContent = error.message;
  }
})();
