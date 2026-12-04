/* YDM Admin: nameydm.com email records. Owner-only server action reads fresh public DNS; nothing here publishes records or enables sending. */
(function () {
  const el = (tag, props = {}, kids = []) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };
  const label = { verified: '✓ Found', missing: '✗ Missing', unavailable: '… Could not check', 'not-configured': '— Not set up yet' };
  function build() {
    const admin = document.getElementById('view-admin');
    if (!admin || document.getElementById('ydm-email-records')) return;
    const input = el('input', { id: 'ydm-email-domain', className: 'text-input', value: 'nameydm.com', autocomplete: 'off', maxLength: 253 });
    const btn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Check email records' });
    const out = el('div', { className: 'ydm-reg-result' }); out.setAttribute('role', 'status');
    const card = el('section', { id: 'ydm-email-records', className: 'ydm-reg-card' }, [
      el('h3', { textContent: 'Email records' }),
      el('p', { className: 'text-muted', textContent: 'Checks the live email records for your domain. Add missing records where you bought the domain; changes can take up to a few hours to show.' }),
      el('label', { htmlFor: 'ydm-email-domain', textContent: 'Domain' }), input, el('div', { className: 'ydm-reg-actions' }, [btn]), out]);
    admin.prepend(card);
    const copy = v => el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Copy', onclick: () => navigator.clipboard?.writeText(v) });
    btn.addEventListener('click', async () => {
      btn.disabled = true; out.replaceChildren(el('p', { textContent: 'Checking…' }));
      try {
        const r = await window.PelluxAuth.domainMarketplace({ action: 'email_records', domain: input.value.trim() });
        if (r.error) { out.replaceChildren(el('p', { textContent: '✗ ' + r.error })); return; }
        const rows = [el('p', { textContent: 'Mail (MX): ' + (label[r.summary.mx] || r.summary.mx) + ' · SPF: ' + (label[r.summary.spf] || r.summary.spf) + ' · DKIM: ' + (label[r.summary.dkim] || r.summary.dkim) })];
        for (const rec of r.records) {
          const value = rec.value || '(none found)';
          rows.push(el('div', { className: 'ydm-email-row' }, [el('strong', { textContent: rec.type + ' · ' + rec.host + (rec.priority != null ? ' · priority ' + rec.priority : '') + ' — ' + (label[rec.status] || rec.status) }), el('code', { textContent: value }), rec.value ? copy(rec.value) : '']));
        }
        if (r.providerStatus === 'not-connected') rows.push(el('p', { className: 'help-text', textContent: 'This domain is not connected to the email service yet, so its sending (DKIM) record is not available. The email service plan must allow one more domain before nameydm.com can send mail.' }));
        rows.push(el('p', { className: 'help-text', textContent: 'Checked ' + new Date(r.checkedAt).toLocaleString() }));
        out.replaceChildren(...rows);
      } catch (e) { out.replaceChildren(el('p', { textContent: '✗ ' + (e.message || 'Check failed.') })); }
      finally { btn.disabled = false; }
    });
    document.head.append(el('style', { textContent: '.ydm-email-row{display:grid;gap:6px;padding:10px 0;border-top:1px solid var(--border,#2a3340)}.ydm-email-row code{overflow-wrap:anywhere;white-space:pre-wrap}.ydm-email-row .btn{justify-self:start;min-height:44px}' }));
  }
  document.addEventListener('DOMContentLoaded', build);
})();
