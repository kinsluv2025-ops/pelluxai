// Injected into the saved GetDomain app, never into its approved Home markup.
(function () {
  const providers = {
    namecheap: { label: 'Namecheap', fields: ['API_USER', 'API_KEY', 'CLIENT_IP', 'SANDBOX'] },
    godaddy: { label: 'GoDaddy', fields: ['API_KEY', 'API_SECRET', 'SANDBOX'] },
    dynadot: { label: 'Dynadot', fields: ['API_KEY'] },
    porkbun: { label: 'Porkbun', fields: ['API_KEY', 'SECRET_KEY'] }
  };
  let saved = {};
  let loading = false;
  let busy = false;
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
    </form>`;
  const admin = document.getElementById('view-admin');
  if (!admin) return;
  admin.insertBefore(section, admin.querySelector('.admin-columns'));
  const form = document.getElementById('gd-transfer-config');
  const status = document.getElementById('gd-transfer-admin-status');
  const select = document.getElementById('gd-receiving-registrar');
  const fields = document.getElementById('gd-registrar-fields');
  const test = document.getElementById('gd-test-registrar');
  const clear = document.getElementById('gd-clear-registrar');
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
  async function load() {
    if (loading || busy) return;
    loading = true;
    form.hidden = true;
    status.textContent = 'Checking owner access…';
    try {
      const result = await window.PelluxAuth?.invoke('app-admin', { action: 'whoami' });
      if (!result?.isAdmin) throw new Error('Only the marketplace owner can manage transfer settings.');
      const [config, keys] = await Promise.all([call({ action: 'transfer_settings' }), call({ action: 'registrar_status' })]);
      saved = keys.registrars || {};
      select.value = config.settings.receivingRegistrar || '';
      renderFields();
      form.hidden = false;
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
  window.PelluxAuth?.onChange(() => { saved = {}; fields.replaceChildren(); form.hidden = true; if (admin.classList.contains('active')) void load(); });
})();