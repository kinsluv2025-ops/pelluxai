// Transfer inquiries are saved without collecting authorization codes or moving domains.
let transferRequestBusy = false;
let transferRequestPage = 0;
async function loadGetDomainRequests() {
  const user = await window.PelluxAuth?.getUser();
  if (!user) { transferQueue = []; renderTransfersTable(); return; }
  const result = await window.PelluxAuth.domainMarketplace({ action: 'transfer_requests', page: transferRequestPage });
  transferQueue = result.requests.map(request => ({ id: request.id, domain: request.domain, direction: 'Inbound request', date: request.created_at.slice(0, 10), registrars: request.current_registrar + ' → GetDomain', stage: request.offer_percent + '% off transfer and first-year registration', status: request.status }));
  renderTransfersTable();
}
async function handleTransferIn(event) {
  event.preventDefault();
  if (transferRequestBusy) return;
  const status = document.getElementById('gd-transfer-request-status');
  const button = document.getElementById('transfer-in-btn');
  const domain = document.getElementById('tin-domain').value.trim().toLowerCase();
  const currentRegistrar = document.getElementById('tin-source').value.trim();
  if (!domain || !currentRegistrar) return;
  transferRequestBusy = true;
  button.disabled = true;
  status.textContent = 'Saving your request…';
  try {
    if (!(await window.PelluxAuth?.getUser())) throw new Error('Sign in to GetDomain before submitting your request.');
    const result = await window.PelluxAuth.domainMarketplace({ action: 'transfer_request', request: { domain, currentRegistrar } });
    status.textContent = (result.alreadyExists ? 'Your request is already saved. ' : 'Request saved for Admin review. ') + '20% off transfer and first-year registration. No domain moved or payment taken.';
    document.getElementById('transfer-in-form').reset();
    try { await loadGetDomainRequests(); } catch { /* Saved confirmation must survive a later history lookup failure. */ }
  } catch (error) { status.textContent = error.message || 'Could not save your request. Please retry.'; }
  finally { transferRequestBusy = false; button.disabled = false; }
}
function handleTransferOut(event) {
  event.preventDefault();
  showToast('Outbound transfers are not active yet. Contact support@getdomain.com for help; no authorization code has been issued.', 'info');
}
function handleTransferOutSelect() {
  const input = document.getElementById('tout-epp-key');
  if (input) input.value = 'Authorization unavailable — registrar transfer service not active';
  for (const id of ['tout-copy-epp', 'tout-lock-btn']) {
    const control = document.getElementById(id);
    if (control) control.disabled = true;
  }
  const indicator = document.getElementById('tout-lock-indicator');
  if (indicator) indicator.textContent = 'Registrar status not verified';
}
function toggleDomainLockOutbound() { handleTransferOutSelect(); }
function copyEPPCode() { showToast('No verified authorization code is available.', 'info'); }
document.addEventListener('DOMContentLoaded', () => {
  window.PelluxAuth?.onChange(user => { if (!user) { transferQueue = []; renderTransfersTable(); } });
  const previousSwitch = window.switchView;
  window.switchView = function (name) {
    previousSwitch(name);
    if (name === 'transfers') void loadGetDomainRequests().catch(() => { document.getElementById('gd-transfer-request-status').textContent = 'Could not load your saved requests. Open Transfers again to retry.'; });
  };
});