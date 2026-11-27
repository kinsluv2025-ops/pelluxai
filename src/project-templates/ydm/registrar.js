/* Registrar execution stays unavailable until a server-side integration exists. */
(function () {
  const unavailable = () => Promise.reject(new Error('Live registrar execution is not connected. No domain, payment or DNS settings were changed.'));
  window.RegistrarAPI = {
    currentProvider: null,
    setCredentials() { throw new Error('Save private registrar keys through the verified owner Admin panel.'); },
    loadCredentials() {},
    setProvider() { return false; },
    fetchTLDPrice: unavailable,
    searchDomain: unavailable,
    registerDomain: unavailable,
    initiateTransfer: unavailable,
    getWhois: unavailable,
    syncDNS: unavailable,
  };
})();