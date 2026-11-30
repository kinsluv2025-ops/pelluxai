/* YDM Admin: owner-only registrar keys and read-only availability, booking and transfer checks. Server re-verifies the owner on every call. */
(function () {
  const providers = {
    namecheap: { label: 'Namecheap', fields: [['API_USER', 'Namecheap username'], ['API_KEY', 'Namecheap API key'], ['CLIENT_IP', 'Whitelisted IPv4 address'], ['PROXY', 'Static proxy (host:port:user:pass, optional)']] },
    godaddy: { label: 'GoDaddy', fields: [['API_KEY', 'API key'], ['API_SECRET', 'API secret']] },
    dynadot: { label: 'Dynadot', fields: [['API_KEY', 'API key']] },
    porkbun: { label: 'Porkbun', fields: [['API_KEY', 'API key'], ['SECRET_KEY', 'Secret API key']] }
  };
  const sandboxable = { namecheap: true, godaddy: true };
  let saved = {};
  let busy = false;
  let dirty = false;
  let refreshVersion = 0;
  const el = (tag, props = {}, kids = []) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };
  const call = body => window.PelluxAuth.domainMarketplace(body);
  function build() {
    const admin = document.getElementById('view-admin');
    if (!admin || document.getElementById('ydm-reg-tester')) return;
    const select = el('select', { id: 'ydm-reg-provider', className: 'select-input' }, Object.entries(providers).map(([v, p]) => el('option', { value: v, textContent: p.label })));
    const fields = el('div', { id: 'ydm-reg-fields' });
    const status = el('p', { id: 'ydm-reg-status', className: 'help-text' }); status.setAttribute('role', 'status');
    const save = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Save registrar keys' });
    const test = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Test connection' });
    const clear = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Remove saved keys' });
    const help = el('p', { className: 'help-text' });
    const form = el('form', { id: 'ydm-reg-form', className: 'ydm-reg-form' }, [el('label', { htmlFor: select.id, textContent: 'Registrar' }), select, help, fields, el('div', { className: 'ydm-reg-actions' }, [save, test, clear]), status]);
    const domain = el('input', { id: 'ydm-reg-domain', className: 'text-input', placeholder: 'example.com', autocomplete: 'off', maxLength: 253 });
    const kinds = [['availability', 'Check availability'], ['booking', 'Test booking quote'], ['transfer', 'Test transfer eligibility']];
    const checkButtons = kinds.map(([k, label]) => { const b = el('button', { type: 'button', className: 'btn btn-outline', textContent: label }); b.dataset.kind = k; return b; });
    const result = el('div', { id: 'ydm-reg-result', className: 'ydm-reg-result' }); result.setAttribute('role', 'status');
    const tester = el('div', { id: 'ydm-reg-tester', className: 'ydm-reg-tester' }, [el('h4', { textContent: 'Test domain services' }), el('label', { htmlFor: 'ydm-reg-domain', textContent: 'Domain to test' }), domain, el('div', { className: 'ydm-reg-actions' }, checkButtons), result,
      el('p', { className: 'help-text', textContent: 'These tests ask your registrar and the public registry. They never buy, charge or move a domain.' })]);
    const epp = el('input', { id: 'ydm-reg-epp', className: 'text-input', type: 'password', placeholder: 'Authorization (EPP) code', autocomplete: 'off', maxLength: 64 });
    const startBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Start real transfer' });
    const tresult = el('div', { className: 'ydm-reg-result' }); tresult.setAttribute('role', 'status');
    const live = el('div', { id: 'ydm-reg-live', className: 'ydm-reg-tester' }, [el('h4', { textContent: 'Start a real transfer' }),
      el('p', { className: 'help-text', textContent: 'Uses the domain above. Get the authorization (EPP) code from the current owner and make sure the domain is unlocked. This places a real, paid order with your registrar (Namecheap or Dynadot). The code is sent once and never saved.' }),
      el('label', { htmlFor: 'ydm-reg-epp', textContent: 'Authorization (EPP) code' }), epp, el('div', { className: 'ydm-reg-actions' }, [startBtn]), tresult]);
    tester.append(live);
    const years = el('select', { id: 'ydm-reg-years', className: 'text-input' }, [1, 2, 3, 5, 10].map(n => el('option', { value: String(n), textContent: n + (n === 1 ? ' year' : ' years') })));
    const cf = [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['phone', 'Phone (+1.5555551234)'], ['address1', 'Street address'], ['city', 'City'], ['state', 'State / region'], ['postalCode', 'Postal code'], ['country', 'Country code (US, GB, NG…)']];
    const contactInputs = cf.map(([k, label]) => { const i = el('input', { id: 'ydm-nc-' + k, className: 'text-input', autocomplete: 'off', maxLength: 120 }); i.dataset.key = k; return [el('label', { htmlFor: i.id, textContent: label }), i]; });
    const regBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Register domain' });
    const renewBtn = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Renew domain' });
    const oresult = el('div', { className: 'ydm-reg-result' }); oresult.setAttribute('role', 'status');
    const orders = el('div', { id: 'ydm-reg-orders', className: 'ydm-reg-tester' }, [el('h4', { textContent: 'Register or renew with Namecheap' }),
      el('p', { className: 'help-text', textContent: 'Uses the domain above and your saved Namecheap keys. These place real, paid orders charged to your Namecheap balance. Contact details are only sent to Namecheap and never saved here.' }),
      el('label', { htmlFor: 'ydm-reg-years', textContent: 'Years' }), years, ...contactInputs.flat(), el('div', { className: 'ydm-reg-actions' }, [regBtn, renewBtn]), oresult]);
    tester.append(orders);
    const show = r => { oresult.textContent = (r.ok ? '✓ ' : '✗ ') + r.message + (r.orderId ? ' Order ID: ' + r.orderId : '') + (r.charged ? ' Charged: $' + r.charged : ''); };
    regBtn.addEventListener('click', () => guard(async () => {
      if (select.value !== 'namecheap') { oresult.textContent = 'Choose Namecheap above and save its keys first.'; return; }
      const dn = domain.value.trim(); if (!dn) { oresult.textContent = 'Enter the domain to register.'; return; }
      const contact = {}; for (const [, i] of contactInputs) contact[i.dataset.key] = i.value.trim();
      if (Object.values(contact).some(v => !v)) { oresult.textContent = 'Fill in every contact field; Namecheap requires them.'; return; }
      if (!confirm('Register ' + dn + ' for ' + years.value + ' year(s)? Namecheap will charge your account.')) return;
      oresult.textContent = 'Checking availability and placing the order…';
      show(await call({ action: 'registrar_register', registrar: 'namecheap', domain: dn, years: Number(years.value), contact, confirm: true }));
    }));
    renewBtn.addEventListener('click', () => guard(async () => {
      if (select.value !== 'namecheap') { oresult.textContent = 'Choose Namecheap above and save its keys first.'; return; }
      const dn = domain.value.trim(); if (!dn) { oresult.textContent = 'Enter the domain to renew.'; return; }
      if (!confirm('Renew ' + dn + ' for ' + years.value + ' year(s)? Namecheap will charge your account.')) return;
      oresult.textContent = 'Placing the renewal…';
      show(await call({ action: 'registrar_renew', registrar: 'namecheap', domain: dn, years: Number(years.value), confirm: true }));
    }));
    startBtn.addEventListener('click', () => guard(async () => {
      if (!select.value) { tresult.textContent = 'Choose and save a registrar first.'; return; }
      const dn = domain.value.trim(), code = epp.value.trim();
      if (!dn || !code) { tresult.textContent = 'Enter the domain and its authorization (EPP) code.'; return; }
      if (!confirm('Start a real transfer of ' + dn + '? Your registrar will charge your account for it.')) return;
      tresult.textContent = 'Checking eligibility and sending the transfer…';
      const r = await call({ action: 'registrar_transfer', registrar: select.value, domain: dn, authCode: code, confirm: true });
      epp.value = '';
      tresult.textContent = (r.ok ? '✓ ' : '✗ ') + r.message + (r.orderId ? ' Order ID: ' + r.orderId : '') + (r.ok ? ' The current owner may need to approve an email from their registrar; transfers usually finish within 5–7 days.' : '');
    }));
    const section = el('section', { id: 'ydm-reg-card', className: 'ydm-reg-card' }, [el('h3', { textContent: 'Namecheap & registrar settings' }),
      el('p', { className: 'text-muted', textContent: 'Saved keys stay private on the server. After saving, they are never shown again — enter them again to change them.' }), form, tester]);
    admin.prepend(section);

    function renderFields() {
      const r = select.value; const have = saved[r] || {}; fields.replaceChildren();
      if (!providers[r]) { help.textContent = ''; status.textContent = 'Choose a registrar.'; return; }
      help.textContent = r === 'namecheap' ? 'Get your API key in Namecheap → Profile → Tools → API Access. Whitelist the IPv4 address used by your connection; if using a static proxy, whitelist its outgoing IP. Sandbox requires separate Namecheap sandbox credentials.' : '';
      for (const [key, label] of providers[r].fields) {
        const id = 'ydm-reg-' + key.toLowerCase();
        const input = el('input', { id, className: 'text-input', type: key === 'CLIENT_IP' || key === 'API_USER' ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxLength: 500, placeholder: have[key] === 'Saved' ? 'Saved — leave blank to keep' : (have[key] || '') });
        input.dataset.key = key; if (key === 'CLIENT_IP' || key === 'API_USER') input.value = key === 'CLIENT_IP' ? (have[key] || '') : '';
        fields.append(el('label', { htmlFor: id, textContent: label }), input);
      }
      if (sandboxable[r]) { const box = el('input', { id: 'ydm-reg-sandbox', type: 'checkbox', checked: have.SANDBOX === 'true' }); box.dataset.key = 'SANDBOX'; fields.append(el('label', { className: 'ydm-reg-check' }, [box, ' Use the registrar\'s test (sandbox) account'])); }
      save.textContent = Object.keys(have).length ? 'Update ' + providers[r].label + ' settings' : 'Save ' + providers[r].label + ' settings';
      status.textContent = Object.keys(have).length ? providers[r].label + ' keys are saved.' : 'No ' + providers[r].label + ' keys saved yet.';
    }
    async function refresh(force = false) {
      const version = ++refreshVersion;
      try {
        const response = await call({ action: 'registrar_status' });
        if (version !== refreshVersion) return;
        saved = response.registrars || {};
        if (!force && (dirty || form.contains(document.activeElement))) return;
        renderFields();
      } catch (e) { status.textContent = e.message || 'Could not load saved settings.'; }
    }
    async function guard(fn) { if (busy) return; busy = true; section.querySelectorAll('button,input,select').forEach(b => b.disabled = true); try { await fn(); } catch (e) { status.textContent = e.message || 'Request failed.'; } finally { busy = false; section.querySelectorAll('button,input,select').forEach(b => b.disabled = false); } }
    fields.addEventListener('input', () => { dirty = true; });
    fields.addEventListener('change', () => { dirty = true; });
    select.addEventListener('change', () => { dirty = false; renderFields(); });
    form.addEventListener('submit', ev => { ev.preventDefault(); guard(async () => {
      const values = {}; fields.querySelectorAll('[data-key]').forEach(i => { values[i.dataset.key] = i.type === 'checkbox' ? String(i.checked) : i.value.trim(); });
      await call({ action: 'registrar_save', registrar: select.value, fields: values }); dirty = false; await refresh(true); status.textContent = 'Saved. Use Test connection to confirm the keys work.';
    }); });
    test.addEventListener('click', () => guard(async () => { const r = await call({ action: 'registrar_test', registrar: select.value }); status.textContent = (r.ok ? '✓ ' : '✗ ') + r.message; }));
    clear.addEventListener('click', () => { if (!confirm('Remove the saved ' + providers[select.value].label + ' keys?')) return; guard(async () => { await call({ action: 'registrar_clear', registrar: select.value }); dirty = false; await refresh(true); status.textContent = 'Keys removed.'; }); });
    for (const b of checkButtons) b.addEventListener('click', () => guard(async () => {
      if (!select.value) { result.textContent = 'Choose and save a registrar first.'; return; }
      result.replaceChildren(el('p', { textContent: 'Checking…' }));
      const r = await call({ action: 'registrar_check', registrar: select.value, kind: b.dataset.kind, domain: domain.value });
      const lines = [];
      if (!r.ok) lines.push('✗ ' + r.message);
      else {
        const q = r.quote; const price = q && q.price != null ? ' · ' + q.price.toFixed(2) + ' ' + (q.currency || '') : '';
        if (r.kind === 'transfer') { lines.push((r.transfer.eligible ? '✓ ' : '✗ ') + r.transfer.domain + (r.transfer.eligible ? ' looks eligible to transfer in.' : ' cannot be transferred yet.')); r.transfer.reasons.forEach(x => lines.push('• ' + x)); lines.push('Final approval needs the authorization (EPP) code from the current owner.'); }
        else if (q) { lines.push((q.available ? '✓ ' : '✗ ') + q.domain + (q.available ? ' is available' : ' is already registered') + (q.premium ? ' (premium)' : '') + price); if (r.kind === 'booking') lines.push(q.available ? 'Booking quote only — no order was placed and nothing was charged.' : 'It cannot be booked. Try Test transfer eligibility if the owner wants to move it here.'); }
      }
      result.replaceChildren(...lines.map(t => el('p', { textContent: t })));
    }));
    const style = el('style', { textContent: '.ydm-reg-card{border:1px solid var(--border,#2a3340);border-radius:14px;padding:20px;margin-bottom:24px;display:grid;gap:14px}.ydm-reg-form,.ydm-reg-tester,#ydm-reg-fields{display:grid;gap:8px}.ydm-reg-actions{display:flex;flex-wrap:wrap;gap:8px}.ydm-reg-actions .btn{min-height:44px}.ydm-reg-check{display:flex;gap:8px;align-items:center}.ydm-reg-result p{margin:4px 0;overflow-wrap:anywhere}@media(max-width:600px){.ydm-reg-actions .btn{width:100%}}' });
    document.head.append(style);
    style.textContent += '#ydm-reg-card input{-webkit-user-select:text;user-select:text}';
    section.dataset.refresh = '1'; section.refresh = refresh;
    renderFields();
  }
  document.addEventListener('DOMContentLoaded', () => {
    build();
    const load = () => { const s = document.getElementById('ydm-reg-card'); if (s && s.refresh && document.getElementById('view-admin')?.classList.contains('active') && window.PelluxAuth?.getUser) s.refresh(); };
    new MutationObserver(load).observe(document.getElementById('view-admin') || document.body, { attributes: true, attributeFilter: ['class'] });
    load();
  });
})();
