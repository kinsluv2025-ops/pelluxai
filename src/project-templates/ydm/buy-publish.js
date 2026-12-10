/* YDM Search: buy-a-domain options and publishing steps. The public registry check is a hint only; purchases happen at the chosen registrar, never here. */
(function () {
  const el = (tag, props = {}, kids = []) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };
  const clean = v => String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  const valid = d => /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d);
  const registrars = [
    ['Namecheap', d => 'https://www.namecheap.com/domains/registration/results/?domain=' + encodeURIComponent(d)],
    ['GoDaddy', d => 'https://www.godaddy.com/domainsearch/find?domainToCheck=' + encodeURIComponent(d)],
    ['Porkbun', d => 'https://porkbun.com/checkout/search?q=' + encodeURIComponent(d)],
    ['Cloudflare', () => 'https://dash.cloudflare.com/?to=/:account/domains/register'],
  ];
  const copy = v => { const b = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Copy' }); b.onclick = () => navigator.clipboard?.writeText(v).then(() => { b.textContent = 'Copied'; setTimeout(() => b.textContent = 'Copy', 1500); }); return b; };
  function build() {
    const view = document.getElementById('view-search');
    if (!view || document.getElementById('ydm-buy-publish')) return;
    const input = el('input', { id: 'ydm-buy-domain', className: 'text-input', placeholder: 'e.g. mybrand.com', autocomplete: 'off', maxLength: 253 });
    const btn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Show purchase options' });
    const status = el('p', { className: 'text-muted' }); status.setAttribute('role', 'status');
    const options = el('div', { className: 'ydm-reg-actions', style: 'flex-wrap:wrap;gap:8px' });
    const rows = [['A', '@', '104.21.88.86'], ['A', '@', '172.67.174.83'], ['A', 'www', '104.21.88.86'], ['A', 'www', '172.67.174.83'], ['TXT', '_pelluxai', 'pellux_verify=<your project ID>'], ['TXT', '_pelluxai.www', 'pellux_verify=<your project ID>']];
    const table = el('div', { style: 'display:grid;gap:6px' }, rows.map(([t, h, v]) => el('div', { style: 'display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:8px;align-items:center' }, [el('strong', { textContent: t }), el('code', { textContent: h + ' → ' + v, style: 'overflow-wrap:anywhere' }), copy(v)])));
    const steps = el('ol', { style: 'padding-left:20px;display:grid;gap:6px' }, [
      'Buy the domain at the registrar you picked above.',
      'In Pellux AI, open your project → Settings → Custom domain, type the domain and press Save. Copy your project ID from the records shown there.',
      'At your registrar, open the domain’s DNS settings and add the four records below. Remove any old A or CNAME record for @ and www first.',
      'Back in project settings, press Check DNS. It can take from a few minutes up to 48 hours.',
      'Publish your project. Once DNS is verified, your site opens on the new domain with a secure https address.',
    ].map(t => el('li', { textContent: t })));
    const card = el('section', { id: 'ydm-buy-publish', className: 'ydm-reg-card', style: 'margin:24px 0' }, [
      el('h3', { textContent: 'Buy a domain' }),
      el('p', { className: 'text-muted', textContent: 'Check a name, then buy it at a registrar. Prices are shown and charged by the registrar.' }),
      el('label', { htmlFor: 'ydm-buy-domain', textContent: 'Domain name' }), input, el('div', { className: 'ydm-reg-actions' }, [btn]), status, options,
      el('h3', { textContent: 'How to publish your domain', style: 'margin-top:20px' }), steps, table]);
    view.append(card);
    async function run() {
      const d = clean(input.value); options.replaceChildren();
      if (!valid(d)) { status.textContent = 'Enter a full domain name, such as mybrand.com.'; return; }
      btn.disabled = true; status.textContent = 'Checking the public registry…';
      let note;
      try {
        const r = await fetch('https://rdap.org/domain/' + encodeURIComponent(d), { signal: AbortSignal.timeout(12000) });
        note = r.ok ? d + ' is already registered. You can only buy it if the owner sells it.' : r.status === 404 ? d + ' looks available. Confirm the price at a registrar below.' : 'The registry could not answer; check at a registrar below.';
      } catch { note = 'The registry could not answer; check at a registrar below.'; }
      status.textContent = note; btn.disabled = false;
      for (const [name, url] of registrars) options.append(el('a', { className: 'btn btn-outline', href: url(d), target: '_blank', rel: 'noopener noreferrer', textContent: 'Buy on ' + name }));
    }
    btn.onclick = run; input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); run(); } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
