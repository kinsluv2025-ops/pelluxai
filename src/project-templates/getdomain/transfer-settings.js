// Injected into the saved GetDomain app, never into its approved Home markup.
(function () {
  const providers = {
    namecheap: { label: 'Namecheap', fields: ['API_USER', 'API_KEY', 'CLIENT_IP', 'SANDBOX', 'PROXY'] },
    godaddy: { label: 'GoDaddy', fields: ['API_KEY', 'API_SECRET', 'SANDBOX'] },
    dynadot: { label: 'Dynadot', fields: ['API_KEY'] },
    porkbun: { label: 'Porkbun', fields: ['API_KEY', 'SECRET_KEY'] }
  };
  let saved = {};
  let loading = false;
  let busy = false;
  let inboxPage = 0;
  let authVersion = 0;
  const section = document.createElement('section');
  section.id = 'gd-transfer-settings';
  section.className = 'mt-lg';
  section.innerHTML = `<h3>Plans &amp; Transfer Settings</h3>
    <p class="text-muted">Receiving registrar and private API credentials</p>
    <p id="gd-transfer-admin-status" role="status">Sign in with the marketplace owner account to manage transfers.</p>
    <form id="gd-transfer-config" hidden>
      <div class="form-group"><label for="gd-receiving-registrar">GetDomain receiving service</label>
        <select id="gd-receiving-registrar" class="select-input"><option value="">Not configured</option><option value="namecheap">Namecheap</option><option value="godaddy">GoDaddy</option><option value="dynadot">Dynadot</option><option value="porkbun">Porkbun</option></select>
      </div>
      <p class="help-text">Customers can request transfers from any registrar that supports their domain extension. GetDomain needs a receiving registrar or reseller account. Eligibility, transfer locks, extension support and fees apply.</p>
      <div id="gd-registrar-fields"></div>
      <button type="submit" class="btn btn-primary">Save receiving service</button>
      <button type="button" id="gd-test-registrar" class="btn btn-outline">Test saved connection</button>
      <button type="button" id="gd-clear-registrar" class="btn btn-outline">Remove saved keys</button>
      <p class="help-text">A successful key test checks account access only. Automated inbound transfers and outbound authorization are not active yet. No domain is moved or charged here.</p>
    </form>
    <section id="gd-transfer-inbox" hidden><div class="table-header-flex"><h3>Transfer requests</h3><button type="button" class="btn btn-outline btn-xs" id="gd-inbox-refresh">Refresh requests</button></div><p id="gd-inbox-status" role="status"></p><div id="gd-inbox-rows"></div><div id="gd-inbox-pages" hidden><button id="gd-inbox-prev" type="button" class="btn btn-outline" aria-label="Previous request page">←</button><span id="gd-inbox-page"></span><button id="gd-inbox-next" type="button" class="btn btn-outline" aria-label="Next request page">→</button></div></section>`;
  const admin = document.getElementById('view-admin');
  if (!admin) return;
  admin.insertBefore(section, admin.querySelector('.admin-columns'));
  const form = document.getElementById('gd-transfer-config');
  const status = document.getElementById('gd-transfer-admin-status');
  const select = document.getElementById('gd-receiving-registrar');
  const fields = document.getElementById('gd-registrar-fields');
  const test = document.getElementById('gd-test-registrar');
  const clear = document.getElementById('gd-clear-registrar');
  const inbox = document.getElementById('gd-transfer-inbox');
  const inboxStatus = document.getElementById('gd-inbox-status');
  const inboxRows = document.getElementById('gd-inbox-rows');
  const call = body => {
    if (!window.PelluxAuth?.domainMarketplace) return Promise.reject(new Error('Refresh the page to load marketplace services.'));
    return window.PelluxAuth.domainMarketplace(body);
  };
  function renderFields() {
    fields.replaceChildren();
    const provider = providers[select.value];
    test.disabled = !provider;
    clear.disabled = !provider;
    if (!provider) return;
    provider.fields.forEach(name => {
      const group = document.createElement('div');
      group.className = 'form-group';
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.id = 'gd-reg-' + name;
      label.htmlFor = input.id;
      label.textContent = name.replaceAll('_', ' ');
      input.type = name === 'SANDBOX' ? 'checkbox' : 'password';
      input.autocomplete = 'off';
      input.maxLength = 500;
      if (name !== 'SANDBOX') input.className = 'text-input';
      if (name === 'SANDBOX') input.checked = saved[select.value]?.[name] === 'true';
      else input.placeholder = saved[select.value]?.[name] ? 'Saved — leave blank to keep' : 'Enter ' + label.textContent;
      group.append(label, input);
      fields.appendChild(group);
    });
  }
  select.addEventListener('change', renderFields);
  async function loadInbox() {
    const version = authVersion;
    inboxStatus.textContent = 'Loading requests…';
    try {
      const data = await call({ action: 'transfer_requests_admin', page: inboxPage });
      if (version !== authVersion) return;
      inboxRows.replaceChildren();
      inboxStatus.textContent = data.total + ' saved requests · 20% off transfer and first-year registration';
      data.requests.forEach(request => {
        const row = document.createElement('article');
        row.className = 'form-group';
        const domain = document.createElement('h4');
        domain.textContent = request.domain;
        const details = document.createElement('p');
        details.className = 'text-muted';
        details.textContent = request.current_registrar + ' → GetDomain · ' + (request.contact_email || request.account_id) + ' · ' + request.created_at.slice(0, 10);
        const label = document.createElement('label');
        label.textContent = 'Review status';
        const control = document.createElement('select');
        control.className = 'select-input';
        control.setAttribute('aria-label', 'Review status for ' + request.domain);
        ['New', 'Under review', 'Contacted', 'Closed'].forEach(value => { const option = document.createElement('option'); option.value = value; option.textContent = value; control.appendChild(option); });
        control.value = request.status;
        control.disabled = request.status === 'Closed';
        control.addEventListener('change', () => {
          if (control.value === 'Closed' && !confirm('Close this request? Closed requests cannot be changed.')) { control.value = request.status; return; }
          control.disabled = true;
          void call({ action: 'transfer_request_review', requestId: request.id, status: control.value }).then(loadInbox).catch(error => { inboxStatus.textContent = error.message; control.value = request.status; control.disabled = request.status === 'Closed'; });
        });
        row.append(domain, details, label, control);
        inboxRows.appendChild(row);
      });
      document.getElementById('gd-inbox-pages').hidden = data.total <= 50;
      document.getElementById('gd-inbox-page').textContent = ' Page ' + (inboxPage + 1) + ' ';
      document.getElementById('gd-inbox-prev').disabled = inboxPage === 0;
      document.getElementById('gd-inbox-next').disabled = (inboxPage + 1) * 50 >= data.total;
    } catch (error) { inboxStatus.textContent = error.message || 'Could not load requests.'; }
  }
  document.getElementById('gd-inbox-refresh').onclick = loadInbox;
  document.getElementById('gd-inbox-prev').onclick = () => { inboxPage = Math.max(0, inboxPage - 1); void loadInbox(); };
  document.getElementById('gd-inbox-next').onclick = () => { inboxPage++; void loadInbox(); };
  async function load() {
    if (loading || busy) return;
    loading = true;
    form.hidden = true;
    inbox.hidden = true;
    const version = authVersion;
    status.textContent = 'Checking owner access…';
    try {
      const result = await window.PelluxAuth?.invoke('app-admin', { action: 'whoami' });
      if (!result?.isAdmin) throw new Error('Only the marketplace owner can manage transfer settings.');
      const [config, keys] = await Promise.all([call({ action: 'transfer_settings' }), call({ action: 'registrar_status' })]);
      if (version !== authVersion) return;
      saved = keys.registrars || {};
      select.value = config.settings.receivingRegistrar || '';
      renderFields();
      form.hidden = false;
      inbox.hidden = false;
      void loadInbox();
      status.textContent = 'Setup only — automated transfers are not active.';
    } catch (e) { status.textContent = e.message || 'Could not load transfer settings.'; }
    finally { loading = false; }
  }
  async function perform(fn) {
    if (busy) return;
    busy = true;
    form.querySelectorAll('button, input, select').forEach(el => { el.disabled = true; });
    try { await fn(); }
    catch (e) { status.textContent = e.message || 'Could not update settings.'; }
    finally {
      busy = false;
      form.querySelectorAll('button, input, select').forEach(el => { el.disabled = false; });
      test.disabled = !select.value;
      clear.disabled = !select.value;
    }
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    void perform(async () => {
      const registrar = select.value;
      const values = {};
      providers[registrar]?.fields.forEach(name => {
        const input = document.getElementById('gd-reg-' + name);
        if (name === 'SANDBOX') values[name] = String(input.checked);
        else if (input.value.trim()) values[name] = input.value.trim();
      });
      if (Object.keys(values).length) await call({ action: 'registrar_save', registrar, fields: values });
      await call({ action: 'transfer_settings_save', settings: { receivingRegistrar: registrar || null } });
      const keys = await call({ action: 'registrar_status' });
      saved = keys.registrars || {};
      renderFields();
      status.textContent = 'Receiving settings saved. Automated transfers remain inactive.';
    });
  });
  test.addEventListener('click', () => void perform(async () => {
    const result = await call({ action: 'registrar_test', registrar: select.value });
    status.textContent = result.message + (result.ok ? ' — account access verified; domain transfers remain inactive.' : '');
  }));
  clear.addEventListener('click', () => {
    if (!confirm('Remove saved keys for this receiving registrar?')) return;
    void perform(async () => {
      await call({ action: 'registrar_clear', registrar: select.value });
      saved[select.value] = {};
      renderFields();
      status.textContent = 'Saved keys removed. No domains were changed.';
    });
  });
  const previousSwitch = window.switchView;
  window.switchView = function (name) { previousSwitch(name); if (name === 'admin') void load(); };
  window.PelluxAuth?.onChange(() => { authVersion++; saved = {}; fields.replaceChildren(); inboxRows.replaceChildren(); form.hidden = true; inbox.hidden = true; if (admin.classList.contains('active')) void load(); });
})();