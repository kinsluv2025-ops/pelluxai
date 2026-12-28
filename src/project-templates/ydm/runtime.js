/* Loaded last: replace obsolete demo handlers without changing settled records. */
(function () {
  const $ = id => document.getElementById(id);
  let busy = false;
  let owner = false;
  let adminStatus = 'signed-out';
  let generation = 0;
  let verificationEmail = '';
  const draftKey = () => 'ydm_drafts_' + (currentUser?.id || 'visitor');
  function readDrafts() {
    let value = null;
    try { value = localStorage.getItem(draftKey()); } catch {}
    if (!value) { try { value = JSON.parse(window.name || '{}')[draftKey()]; } catch {} }
    try { return JSON.parse(value || '{}'); } catch { return {}; }
  }
  function saveDrafts(values) {
    let saved = false;
    try { localStorage.setItem(draftKey(), JSON.stringify(values)); saved = true; } catch {}
    try { const data = JSON.parse(window.name || '{}'); data[draftKey()] = JSON.stringify(values); window.name = JSON.stringify(data); saved = true; } catch {}
    if (!saved) throw new Error('Could not save this draft. Keep this window open and try again.');
  }
  function message(text, error = false) {
    const box = $('auth-message');
    box.textContent = text;
    box.style.display = 'block';
    box.classList.toggle('error', error);
  }
  window.openModal = function (id) {
    const modal = $(id);
    if (!modal) { showToast('This service is not configured yet.', 'info'); return; }
    modal.style.display = 'flex'; modal.classList.add('open');
  };
  window.closeModal = function (id) { const modal = $(id); if (modal) { modal.classList.remove('open'); modal.style.display = 'none'; } };
  window.openAuthModal = function (mode) { openModal('login-modal'); switchAuthMode(mode); };
  window.showLoginModal = () => openAuthModal('signin');
  window.closeLoginModal = () => closeModal('login-modal');
  window.showAuthError = text => message(text, true);
  window.switchAuthMode = function (mode) {
    authMode = mode;
    for (const name of ['signin', 'signup', 'forgot', 'verify', 'reset']) if ($(name + '-view')) $(name + '-view').style.display = mode === name ? 'block' : 'none';
    $('auth-modal-title').textContent = ({ signin: 'Sign In', signup: 'Create Account', forgot: 'Reset password', verify: 'Verify email', reset: 'Choose a new password' })[mode] || 'Sign In';
    $('auth-message').style.display = 'none';
    $('tab-signin').classList.toggle('active', mode === 'signin');
    $('tab-signup').classList.toggle('active', mode === 'signup');
  };
  async function authenticate(fn, email) {
    if (busy) return;
    busy = true;
    document.querySelectorAll('#login-modal button[type=submit],#gd-su-btn').forEach(el => el.disabled = true);
    try {
      if (!window.PelluxAuth) throw new Error('Sign-in is temporarily unavailable. Reload and try again.');
      const result = await fn();
      if (YdmRules.authResult(result) === 'verify') {
        verificationEmail = result.email || email;
        openModal('login-modal'); switchAuthMode('verify');
        message('Enter the code sent to ' + verificationEmail + '.');
      } else if (YdmRules.authResult(result) === 'signed-in') {
        updateAuthUI(result); closeLoginModal(); switchView('profile');
      } else throw new Error('Sign-in did not complete. Please try again.');
    } catch (error) {
      message(error.message || 'Could not sign in.', true);
      const signupMessage = $('gd-su-msg'); signupMessage.hidden = false; signupMessage.textContent = error.message;
      showToast(error.message || 'Could not sign in.', 'error');
    } finally {
      busy = false;
      document.querySelectorAll('#login-modal button[type=submit],#gd-su-btn').forEach(el => el.disabled = false);
    }
  }
  window.handleAuthSubmit = event => { event.preventDefault(); const email = $('auth-email').value.trim(); return authenticate(() => PelluxAuth.signIn(email, $('auth-password').value), email); };
  window.handleSignupSubmit = event => { event.preventDefault(); const email = $('signup-email').value.trim(); return authenticate(() => PelluxAuth.signUp(email, $('signup-password').value, $('signup-name').value.trim()), email); };
  window.gdSignup = event => { event.preventDefault(); if (!$('gd-su-terms').checked) return; const email = $('gd-su-email').value.trim(); return authenticate(() => PelluxAuth.signUp(email, $('gd-su-pass').value, $('gd-su-name').value.trim()), email); };
  window.handleGoogleSignIn = () => authenticate(() => PelluxAuth.signInWithGoogle());
  window.showForgotPasswordView = () => switchAuthMode('forgot');
  window.backToSignIn = () => switchAuthMode('signin');
  window.handleForgotPassword = async function (event) {
    event.preventDefault(); if (busy) return; busy = true;
    const button = event.target.querySelector('button[type=submit]'); if (button) button.disabled = true;
    try {
      verificationEmail = $('forgot-email').value.trim();
      await PelluxAuth.requestPasswordReset(verificationEmail);
      switchAuthMode('reset'); message('If this account exists, check your email for the reset code.');
    } catch (error) { message(error.message || 'Could not request a reset.', true); }
    finally { busy = false; if (button) button.disabled = false; }
  };
  window.sendPasswordReset = function () { openAuthModal('forgot'); $('forgot-email').value = currentUser?.email || ''; };
  window.restoreGetDomainHeader = function (user) {
    const header = document.querySelector('.gd-top-inner');
    if (!header) return;
    header.querySelectorAll('.gd-pill-btn').forEach(el => el.hidden = Boolean(user));
    let account = $('ydm-home-account');
    if (!account) {
      account = document.createElement('button'); account.id = 'ydm-home-account'; account.className = 'gd-pill-btn'; account.textContent = 'My Account';
      account.addEventListener('click', () => switchView('profile')); header.appendChild(account);
    }
    account.hidden = !user;
    owner = false;
    adminStatus = user ? 'checking' : 'signed-out';
    document.querySelectorAll('[data-view=admin],#profile-admin-zone').forEach(el => el.hidden = true);
    const version = ++generation;
    if (user && window.PelluxAuth) return PelluxAuth.invoke('app-admin', { action: 'whoami' }).then(result => {
      if (version !== generation) return;
      owner = YdmRules.admin(result);
      adminStatus = owner ? 'admin' : 'denied';
      document.querySelectorAll('[data-view=admin]').forEach(el => el.hidden = !owner);
      $('profile-admin-zone').hidden = !owner;
      $('profile-admin-zone').style.display = owner ? 'block' : 'none';
    }).catch(() => { if (version === generation) adminStatus = 'error'; });
  };
  window.openYdmAdmin = function () {
    if (owner) { switchView('admin'); return; }
    if (!currentUser) { showLoginModal(); return; }
    const content = $('generic-modal-content'); content.replaceChildren();
    const title = document.createElement('h2'); title.textContent = 'Admin & Plans';
    const status = document.createElement('p');
    status.textContent = adminStatus === 'error' ? 'Could not check Admin access. Try again.' : adminStatus === 'checking' ? 'Checking your Admin access…' : 'Admin access requires an authorized account with a verified email. Sign in and enter your email verification code.';
    const retry = document.createElement('button'); retry.className = 'btn btn-outline'; retry.textContent = 'Retry access check';
    retry.addEventListener('click', async () => {
      retry.disabled = true; status.textContent = 'Checking your Admin access…';
      await restoreGetDomainHeader(currentUser);
      if (owner) { closeModal('generic-modal'); switchView('admin'); return; }
      openYdmAdmin();
    });
    const signin = document.createElement('button'); signin.className = 'btn btn-primary'; signin.textContent = 'Sign in / Verify email';
    signin.addEventListener('click', () => { closeModal('generic-modal'); showLoginModal(); $('auth-email').value = currentUser?.email || ''; });
    content.append(title, status, retry, signin); openModal('generic-modal');
  };
  const originalSwitch = window.switchView;
  const originalAuthUI = window.updateAuthUI;
  window.updateAuthUI = function (user) {
    originalAuthUI(user);
    if (user) {
      const draft = readDrafts();
      if (draft.zones) { dnsZones = draft.zones; renderDNSZoneSelector(); }
      if ($('view-profile').classList.contains('active')) void renderProfile();
    }
  };
  window.switchView = function (name) {
    if (!$('view-' + name)) name = 'home';
    if (name === 'admin' && !owner) { showToast('Sign in with the verified marketplace owner account to open Admin.', 'info'); if (!currentUser) showLoginModal(); return; }
    originalSwitch(name);
    document.body.classList.toggle('ydm-account-view', name !== 'home' && name !== 'signup');
    document.querySelectorAll('.nav-link').forEach(el => el.classList.toggle('active', el.dataset.view === name));
    try { history.replaceState(null, '', '#' + name); } catch {}
    document.querySelectorAll('.ydm-menu').forEach(el => el.open = false);
    if (name === 'marketplace') void loadMarketplace();
    if (name === 'admin') void PelluxAuth.invoke('app-admin', { action: 'get-payments' }).then(result => { $('ydm-stripe-public').value = result.settings?.stripePublishableKey || ''; }).catch(error => { $('payment-setup-status').style.display = 'block'; $('payment-setup-status').textContent = error.message; });
  };
  window.handleDomainSearch = function (event) {
    event.preventDefault();
    const input = event.target?.querySelector('input') || $('search-view-input');
    const domains = YdmRules.search(input.value);
    if (!domains.length) { showToast('Enter a domain name or a name using letters and numbers.', 'error'); return; }
    $('search-view-input').value = input.value; switchView('search'); showSearchSuggestions(false);
    $('search-query-display').textContent = 'Domain ideas for "' + input.value.trim() + '"';
    $('results-list').replaceChildren(); $('search-results-section').style.display = 'block';
    for (const domain of domains) {
      const card = document.createElement('article'); card.className = 'result-card';
      const title = document.createElement('strong'); title.textContent = domain;
      const status = document.createElement('p'); status.className = 'text-muted'; status.textContent = 'Availability not checked — registrar registration is not connected.';
      const button = document.createElement('button'); button.className = 'btn btn-outline'; button.textContent = 'View marketplace'; button.addEventListener('click', () => switchView('marketplace'));
      card.append(title, status, button); $('results-list').appendChild(card);
    }
  };
  window.selectSuggestion = el => { $('search-view-input').value = el.dataset.domain || el.textContent.trim().split(' ')[0]; handleDomainSearch({ preventDefault() {}, target: $('search-view-input').form }); };
  window.showSearchSuggestions = function (show) {
    const list = $('search-autocomplete'); list.replaceChildren(); list.style.display = show ? 'block' : 'none';
    if (!show) return;
    for (const domain of YdmRules.search($('search-view-input').value).slice(0, 3)) { const button = document.createElement('button'); button.className = 'btn btn-outline'; button.textContent = domain; button.dataset.domain = domain; button.addEventListener('click', () => selectSuggestion(button)); list.appendChild(button); }
  };
  window.clearSearchResults = function () { $('search-results-section').style.display = 'none'; $('search-view-input').value = ''; $('domain-search-input').value = ''; showSearchSuggestions(false); };
  window.processCheckout = () => showToast('Domain registration is unavailable until a live registrar and payment service are connected. No payment was taken.', 'info');
  window.editTldPrice = window.openAddTldModal = () => showToast('These are example TLD prices. Live registrar pricing is not connected; no checkout price was changed.', 'info');
  window.openCartModal = window.processCheckout;
  window.openNameserverModal = () => showToast('Change nameservers at your current registrar. YDM cannot update them until its registrar service is connected.', 'info');
  window.saveNameservers = window.openNameserverModal;
  window.togglePrivacy = window.toggleLock = window.toggleAutoRenew = () => { showToast('Registrar changes are unavailable. Your registrar settings have not changed.', 'info'); renderPortfolio(); };
  window.syncDNSWithProvider = () => showToast('DNS has not been published. Add these records at your current DNS provider; registrar sync is not connected.', 'info');
  window.toggleDNSSEC = () => showToast('DNSSEC must be configured at your current DNS provider. No signing settings were changed.', 'info');
  const addRecord = window.handleAddDNSRecord;
  window.handleAddDNSRecord = function (event) {
    event.preventDefault();
    if (!currentUser) { showLoginModal(); return; }
    const domain = $('dns-active-domain').value;
    if (!domain) { showToast('Choose a domain before adding a DNS draft.', 'error'); return; }
    addRecord(event);
    try { saveDrafts({ ...readDrafts(), zones: dnsZones }); showToast('DNS draft saved in this tab. It has not been published.', 'info'); }
    catch (error) { showToast(error.message, 'error'); }
  };
  window.exportBindZone = function () {
    const domain = $('dns-active-domain').value;
    if (!domain) { showToast('Choose a DNS draft first.', 'info'); return; }
    let text = '; YDM DNS draft — not published\n$ORIGIN ' + domain + '.\n';
    for (const row of dnsZones[domain] || []) text += row.name + ' ' + row.ttl + ' IN ' + row.type + ' ' + (row.priority == null ? '' : row.priority + ' ') + row.content + '\n';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a'); link.href = url; link.download = domain + '.zone'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  window.saveProfileSettings = function () {
    if (!currentUser) { showLoginModal(); return; }
    try {
      const data = { ...readDrafts(), name: $('profile-display-name').value.trim(), notify: $('profile-notify').checked };
      saveDrafts(data); $('profile-name').textContent = data.name || currentUser.displayName || currentUser.email;
      $('profile-settings-status').textContent = 'Saved in this browser tab. Email notification delivery is not configured here.';
      $('profile-settings-status').style.display = 'block';
    } catch (error) { showToast(error.message, 'error'); }
  };
  const renderAccount = window.renderProfile;
  window.renderProfile = async function () {
    await renderAccount();
    if (currentUser) { const draft = readDrafts(); if (draft.name) { $('profile-display-name').value = draft.name; $('profile-name').textContent = draft.name; } if (typeof draft.notify === 'boolean') $('profile-notify').checked = draft.notify; }
  };
  window.showApiCredentialsModal = () => { if (!owner) { showToast('Only the verified owner can manage registrar credentials.', 'info'); return; } switchView('admin'); $('gd-transfer-settings').scrollIntoView({ behavior: 'smooth' }); };
  window.saveApiCredentials = window.showApiCredentialsModal;
  window.savePaymentSetup = async function () {
    if (!owner) return;
    const status = $('payment-setup-status'); status.style.display = 'block';
    try {
      const saved = await PelluxAuth.invoke('app-admin', { action: 'get-payments' });
      await PelluxAuth.invoke('app-admin', { action: 'set-payments', settings: { ...saved.settings, stripePublishableKey: $('ydm-stripe-public').value.trim(), activeGateway: 'stripe' } });
      status.textContent = 'Public payment configuration saved. Registrar checkout is not active yet.';
    }
    catch (error) { status.textContent = error.message || 'Could not save payment settings.'; }
  };
  window.viewReceiptAndClose = () => closeModal('receipt-modal');
  window.gdLegal = function (name) {
    const content = $('generic-modal-content'); content.replaceChildren();
    const title = document.createElement('h2'); title.textContent = ({ terms: 'Terms', privacy: 'Privacy', support: 'Support' })[name] || 'Support';
    const text = document.createElement('p'); text.textContent = name === 'support' ? 'For help with your account or a transfer request, email support@nameydm.com.' : name === 'privacy' ? 'Account and transfer request details are used to provide your requested services. Contact support@nameydm.com for privacy questions.' : 'Domain transfer requests require review and do not move a domain or take payment. Sample domains are not for sale. Contact support@nameydm.com before purchasing a registrar service.';
    const link = document.createElement('a'); link.className = 'btn btn-outline'; link.href = 'mailto:support@nameydm.com'; link.textContent = 'Email support';
    const close = document.createElement('button'); close.className = 'btn btn-primary'; close.textContent = 'Close'; close.addEventListener('click', () => closeModal('generic-modal'));
    content.append(title, text, link, close); openModal('generic-modal');
  };
  window.renderWhoisData = async function (value) {
    const domain = YdmRules.domain(value);
    if (!domain) { showToast('Enter a valid domain, such as example.com.', 'error'); return; }
    $('whois-results-area').style.display = 'grid'; $('whois-summary-list').textContent = 'Checking public registration data…'; $('whois-raw-output').textContent = '';
    try {
      const response = await fetch('https://rdap.org/domain/' + encodeURIComponent(domain), { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(response.status === 404 ? 'No public registration record was found. This does not confirm availability.' : 'The public registry could not answer. Try again.');
      const data = await response.json(); $('whois-summary-list').replaceChildren();
      for (const [key, value] of Object.entries({ Domain: data.ldhName || domain, Status: (data.status || []).join(', '), Nameservers: (data.nameservers || []).map(ns => ns.ldhName).join(', ') })) { const row = document.createElement('p'); row.textContent = key + ': ' + (value || 'Not provided'); $('whois-summary-list').appendChild(row); }
      $('whois-raw-output').textContent = JSON.stringify(data, null, 2);
    } catch (error) { $('whois-summary-list').textContent = error.message || 'Could not load public registration data.'; }
  };
  window.copyRawWhois = async () => { try { await navigator.clipboard.writeText($('whois-raw-output').textContent); showToast('Registration data copied.', 'success'); } catch { showToast('Copy is unavailable in this browser. Select the registration text to copy it.', 'info'); } };
  async function loadMarketplace() {
    const status = $('gd-market-status'); status.textContent = 'Loading domains…'; $('gd-market-retry').hidden = true;
    try {
      const response = await fetch('https://pelluxai.app/api/public/domains/b982a485-6ccf-4e89-bc4b-81022e272ed4');
      if (!response.ok) throw new Error('Could not load the marketplace. Try again.');
      const data = await response.json();
      const query = $('gd-market-search').value.trim().toLowerCase();
      const rows = (data.listings || []).filter(row => row.name.toLowerCase().includes(query) && (!$('gd-market-tld').value || row.name.endsWith($('gd-market-tld').value)) && (!$('gd-market-category').value || row.category === $('gd-market-category').value));
      $('gd-market-list').replaceChildren(); status.textContent = rows.length ? rows.length + ' listings' : 'No matching domain listings.';
      for (const row of rows.slice(0, 40)) { const card = document.createElement('article'); card.className = 'result-card'; const title = document.createElement('strong'); title.textContent = row.name; const label = document.createElement('p'); label.textContent = row.is_demo ? 'Sample — not for sale' : row.status + ' · $' + (row.price_cents / 100).toFixed(2); card.append(title, label); $('gd-market-list').appendChild(card); }
      $('gd-market-page').textContent = rows.length > 40 ? 'First 40 matches — narrow your search' : '';
      $('gd-market-prev').disabled = true; $('gd-market-next').disabled = true;
    } catch (error) { status.textContent = error.message; $('gd-market-retry').hidden = false; }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const verification = document.createElement('div'); verification.id = 'verify-view'; verification.style.display = 'none';
    verification.innerHTML = '<form id="ydm-verify-form"><label for="ydm-code">Email verification code</label><input id="ydm-code" class="text-input" inputmode="numeric" autocomplete="one-time-code" required><button class="btn btn-primary btn-block" type="submit">Verify email</button><button id="ydm-resend" class="btn btn-outline btn-block" type="button">Resend code</button></form>';
    $('login-modal').querySelector('.modal-body').appendChild(verification);
    $('ydm-verify-form').addEventListener('submit', event => { event.preventDefault(); return authenticate(() => PelluxAuth.verifyEmail(verificationEmail, $('ydm-code').value), verificationEmail); });
    $('ydm-resend').addEventListener('click', async () => { const button = $('ydm-resend'); button.disabled = true; try { await PelluxAuth.resendCode(verificationEmail); message('A new code was requested. Check your inbox.'); } catch (error) { message(error.message, true); } finally { button.disabled = false; } });
    const reset = document.createElement('div'); reset.id = 'reset-view'; reset.style.display = 'none';
    reset.innerHTML = '<form id="ydm-reset-form"><label for="ydm-reset-code">Reset code</label><input id="ydm-reset-code" class="text-input" autocomplete="one-time-code" required><label for="ydm-reset-password">New password</label><input id="ydm-reset-password" class="text-input" type="password" minlength="8" autocomplete="new-password" required><button class="btn btn-primary btn-block" type="submit">Reset password</button></form>';
    $('login-modal').querySelector('.modal-body').appendChild(reset);
    $('ydm-reset-form').addEventListener('submit', event => { event.preventDefault(); return authenticate(() => PelluxAuth.resetPassword(verificationEmail, $('ydm-reset-code').value, $('ydm-reset-password').value), verificationEmail); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(el => closeModal(el.id)); });
    for (const header of [document.querySelector('.gd-top-inner'), document.querySelector('.header-container')]) {
      if (!header) continue;
      const menu = document.createElement('details'); menu.className = 'ydm-menu';
      const summary = document.createElement('summary'); summary.className = 'btn btn-outline'; summary.textContent = 'Menu'; menu.appendChild(summary);
      const access = document.createElement('button'); access.className = 'btn btn-outline'; access.textContent = 'Admin & Plans';
      access.addEventListener('click', openYdmAdmin); menu.appendChild(access);
      for (const [name, label] of [['home', 'Home'], ['search', 'Search domains'], ['marketplace', 'Marketplace'], ['portfolio', 'My Domains'], ['dns', 'DNS Manager'], ['transfers', 'Transfers'], ['whois', 'WHOIS'], ['profile', 'My Account']]) { const button = document.createElement('button'); button.className = 'btn btn-outline'; button.textContent = label; button.addEventListener('click', () => switchView(name)); menu.appendChild(button); }
      header.appendChild(menu);
    }
    for (const id of ['gd-market-search', 'gd-market-tld', 'gd-market-category']) $(id).addEventListener(id === 'gd-market-search' ? 'input' : 'change', loadMarketplace);
    $('gd-market-retry').addEventListener('click', loadMarketplace);
    $('dnssec-state').textContent = 'Not verified';
    document.querySelector('.admin-tld-card h3').textContent = 'Example TLD Pricing';
    $('api-provider-name').textContent = 'Registrar not connected';
    document.querySelector('.api-status-text').textContent = '• DNS drafts only';
    $('stripe-element-container').innerHTML = '<label for="ydm-stripe-public">Stripe publishable key</label><input id="ydm-stripe-public" class="text-input" type="text" placeholder="pk_…" autocomplete="off">';
    PelluxAuth.onChange(user => { if (user) { const draft = readDrafts(); if (draft.zones) { dnsZones = draft.zones; renderDNSZoneSelector(); } if ($('view-profile').classList.contains('active')) void renderProfile(); } else if ($('view-admin').classList.contains('active')) switchView('home'); });
    restoreGetDomainHeader(currentUser);
    const name = location.hash.slice(1); if (name && name !== 'admin') switchView(name);
  });
})();