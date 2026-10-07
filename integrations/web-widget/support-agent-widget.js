const widgetStyles = `
  :host { display: block; color: #14243a; font: 14px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  .card { min-height: 530px; overflow: hidden; border: 1px solid #dfe7f0; border-radius: 19px; background: #fff; box-shadow: 0 24px 70px #1733531b, 0 3px 8px #1733530b; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 12px; padding: 18px 20px; border-bottom: 1px solid #edf1f6; }
  .mark { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: white; background: linear-gradient(145deg,#5478e9,#3155c8); font-weight: 800; font-size: 17px; }
  .title { font-weight: 720; letter-spacing: -.015em; }
  .status { display: flex; align-items: center; gap: 6px; color: #718197; font-size: 11px; }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: #1aad7c; }
  .messages { flex: 1; min-height: 350px; max-height: 460px; overflow: auto; display: flex; flex-direction: column; gap: 13px; padding: 20px; }
  .message { max-width: 89%; white-space: pre-wrap; overflow-wrap: anywhere; padding: 11px 13px; border-radius: 13px; }
  .assistant { align-self: flex-start; background: #f0f4fa; color: #263b54; border-bottom-left-radius: 4px; }
  .user { align-self: flex-end; background: #315fd1; color: #fff; border-bottom-right-radius: 4px; }
  .welcome { color: #718197; font-size: 13px; }
  .sources { display: flex; flex-direction: column; gap: 5px; margin-top: 9px; font-size: 12px; }
  .sources a { color: #315fd1; text-decoration: none; }
  .sources a:hover { text-decoration: underline; }
  .handoff { margin-top: 8px; color: #8c5a00; font-size: 12px; }
  form { display: flex; align-items: flex-end; gap: 9px; padding: 14px; border-top: 1px solid #edf1f6; }
  textarea { flex: 1; min-height: 42px; max-height: 120px; resize: vertical; padding: 11px 12px; border: 1px solid #dce4ef; border-radius: 12px; outline: none; color: #1d3047; font: inherit; }
  textarea:focus { border-color: #7291ec; box-shadow: 0 0 0 3px #315fd11b; }
  button { width: 42px; height: 42px; border: 0; border-radius: 12px; color: white; background: #315fd1; cursor: pointer; font-size: 17px; }
  button:disabled { cursor: wait; opacity: .55; }
  .hint { padding: 0 16px 12px; color: #8a98a9; font-size: 10px; text-align: center; }
  .error { color: #a33a40; }
`;

class CustomerSupportAgentWidget extends HTMLElement {
  #conversationId = globalThis.crypto?.randomUUID?.() || `conversation-${Date.now()}`;
  #busy = false;

  connectedCallback() {
    if (this.shadowRoot) return;
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>${widgetStyles}</style>
      <section class="card" aria-label="Customer support assistant">
        <header><div class="mark" aria-hidden="true">A</div><div><div class="title">Customer Support</div><div class="status"><span class="dot"></span>Knowledge-guided assistant</div></div></header>
        <div class="messages" role="log" aria-live="polite"><div class="message assistant">Hi — ask a question about the support information configured for this service.</div><div class="welcome">Avoid sharing passwords, API keys, or one-time codes.</div></div>
        <form><textarea rows="1" aria-label="Your question" placeholder="How can I help?" required></textarea><button type="submit" aria-label="Send question">↑</button></form>
        <div class="hint">Answers are based on configured knowledge. Sensitive or account-specific issues may need a human.</div>
      </section>`;
    this.shadowRoot.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = this.shadowRoot.querySelector('textarea');
      const message = input.value.trim();
      if (!message || this.#busy) return;
      input.value = '';
      this.#send(message);
    });
  }

  async #send(message) {
    this.#appendMessage('user', message);
    const pending = this.#appendMessage('assistant', 'Thinking…');
    this.#busy = true;
    this.shadowRoot.querySelector('button').disabled = true;
    try {
      const config = globalThis.CustomerSupportAgentConfig || {};
      const authHeaders = typeof config.getAuthHeaders === 'function'
        ? await config.getAuthHeaders()
        : {};
      const apiBase = String(this.getAttribute('api-base') || config.apiBase || '').replace(/\/$/u, '');
      const response = await fetch(`${apiBase}/v1/assistant/query`, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          caller: 'customer-support-web-widget',
          request_id: globalThis.crypto?.randomUUID?.() || `request-${Date.now()}`,
          conversation: { conversation_id: this.#conversationId },
          message,
          page_context: {
            url: globalThis.location?.pathname || '',
            title: globalThis.document?.title || '',
            product_area: this.getAttribute('product-area') || ''
          }
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const reply = String(body.reply || body.answer?.reply || 'No answer was returned.');
      pending.textContent = reply;
      if (body.needs_handoff || body.answer?.needs_handoff) {
        const handoff = document.createElement('div');
        handoff.className = 'handoff';
        handoff.textContent = 'This may need help from a support representative.';
        pending.append(handoff);
      }
      this.#appendSources(pending, body.sources || body.answer?.sources || []);
    } catch (error) {
      pending.classList.add('error');
      pending.textContent = error instanceof Error ? error.message : 'Unable to reach support right now.';
    } finally {
      this.#busy = false;
      this.shadowRoot.querySelector('button').disabled = false;
      this.shadowRoot.querySelector('textarea').focus();
    }
  }

  #appendMessage(role, text) {
    const container = this.shadowRoot.querySelector('.messages');
    const item = document.createElement('div');
    item.className = `message ${role}`;
    item.textContent = text;
    container.append(item);
    container.scrollTop = container.scrollHeight;
    return item;
  }

  #appendSources(message, sources) {
    if (!Array.isArray(sources) || sources.length === 0) return;
    const list = document.createElement('div');
    list.className = 'sources';
    for (const source of sources.slice(0, 5)) {
      let url;
      try { url = new URL(source.url); } catch { continue; }
      if (url.protocol !== 'https:') continue;
      const link = document.createElement('a');
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = String(source.title || source.label || 'Source');
      list.append(link);
    }
    if (list.childElementCount) message.append(list);
  }
}

if (!customElements.get('customer-support-agent')) {
  customElements.define('customer-support-agent', CustomerSupportAgentWidget);
}
