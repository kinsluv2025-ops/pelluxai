/* Browser-safe rules shared by YDM's saved page and repair tests. */
globalThis.YdmRules = {
  domain(value) {
    const name = String(value || '').trim().toLowerCase().replace(/^(https?:\/\/)?www\./, '').replace(/^https?:\/\//, '');
    return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name) ? name : null;
  },
  search(value) {
    const query = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    if (!query || !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(query)) return [];
    if (query.includes('.')) return this.domain(query) ? [query] : [];
    return ['.com', '.io', '.ai', '.net', '.org', '.dev'].map(tld => query + tld);
  },
  admin(result) { return result?.isAdmin === true; },
  authResult(result) { return result?.verificationRequired ? 'verify' : result?.id ? 'signed-in' : 'invalid'; },
};