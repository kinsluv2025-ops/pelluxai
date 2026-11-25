// Customer requests must never simulate registrar approval or release invented codes.
function handleTransferIn(event) {
  event.preventDefault();
  const code = document.getElementById('tin-epp');
  if (code) code.value = '';
  showToast('Inbound transfers are not active yet. GetDomain must connect a receiving registrar with transfer support. No domain was moved or charged.', 'info');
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