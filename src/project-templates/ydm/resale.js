/* YDM: buy a new domain here (paid through the owner's Stripe, registered by the owner's chosen registrar after payment) and owner price settings. The server re-checks availability, price and payment; this page only asks. */
(function () {
  const el = (tag, props = {}, kids = []) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };
  const call = body => window.PelluxAuth.domainMarketplace(body);
  const money = c => '$' + (c / 100).toFixed(2);
  const field = (id, label, extra = {}) => { const i = el('input', { id, className: 'text-input', autocomplete: 'off', ...extra }); return [el('label', { htmlFor: id, textContent: label }), i]; };
  function buyer() {
    const view = document.getElementById('view-search');
    if (!view || document.getElementById('ydm-resale')) return;
    const domain = el('input', { id: 'ydm-resale-domain', className: 'text-input', placeholder: 'e.g. mybrand.com', autocomplete: 'off', maxLength: 253 });
    const check = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Check price' });
    const status = el('p', { className: 'text-muted' }); status.setAttribute('role', 'status');
    const names = [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email', { type: 'email' }], ['phone', 'Phone (like +1.5555551234)'], ['address1', 'Street address'], ['city', 'City'], ['state', 'State or region'], ['postalCode', 'Postal code'], ['country', 'Country code (like US, NG, GB)', { maxLength: 2 }]];
    const inputs = {}; const grid = el('div', { style: 'display:grid;gap:6px' });
    for (const [k, l, x] of names) { const [lab, inp] = field('ydm-resale-' + k, l, x || {}); inputs[k] = inp; grid.append(lab, inp); }
    const agree = el('input', { type: 'checkbox', id: 'ydm-resale-agree' });
    const pay = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Pay and register' });
    const form = el('div', { hidden: true, style: 'display:grid;gap:8px;margin-top:12px' }, [el('p', { textContent: 'The domain is registered in the name below. Use your real details; registries require them.' }), grid, el('label', { htmlFor: agree.id, style: 'display:flex;gap:8px;align-items:center' }, [agree, el('span', { textContent: 'I agree this is a one-year registration in my name and the price shown.' })]), pay]);
    const orders = el('div', { style: 'display:grid;gap:6px;margin-top:12px' });
    const card = el('section', { id: 'ydm-resale', className: 'ydm-reg-card', style: 'margin:24px 0' }, [el('h3', { textContent: 'Buy a new domain here' }), el('p', { className: 'text-muted', textContent: 'Type a name to see if it is free and what it costs. Sign in first.' }), el('label', { htmlFor: domain.id, textContent: 'Domain name' }), domain, el('div', { className: 'ydm-reg-actions' }, [check]), status, form, orders]);
    const other = document.getElementById('ydm-buy-publish'); other ? view.insertBefore(card, other) : view.append(card);
    let quoted = null;
    async function quote() {
      form.hidden = true; quoted = null; check.disabled = true; status.textContent = 'Checking…';
      try { const q = await call({ action: 'resale_quote', domain: domain.value });
        if (!q.ok) status.textContent = q.message; else if (!q.available) status.textContent = q.domain + ': ' + (q.reason || 'not available.');
        else { quoted = q.domain; status.textContent = q.domain + ' is available — ' + money(q.priceCents) + ' for 1 year.'; form.hidden = false; }
      } catch (e) { status.textContent = e.message; } finally { check.disabled = false; }
    }
    async function buy() {
      if (!quoted) return; if (!agree.checked) { status.textContent = 'Tick the agreement box first.'; return; }
      const contact = {}; for (const k in inputs) contact[k] = inputs[k].value.trim();
      pay.disabled = true; status.textContent = 'Opening secure payment…';
      try { const r = await call({ action: 'resale_checkout', domain: quoted, contact, agree: true });
        if (!/^https:\/\/checkout\.stripe\.com\//.test(r.url || '')) throw new Error('The payment page did not open.'); window.location.assign(r.url);
      } catch (e) { status.textContent = e.message; pay.disabled = false; }
    }
    const labels = { pending: 'Waiting for payment', registering: 'Registering…', registered: 'Registered', refunded: 'Refunded', needs_attention: 'Being checked by the site owner', expired: 'Expired' };
    async function loadOrders() {
      try { const r = await call({ action: 'resale_orders' }); orders.replaceChildren(...(r.orders || []).map(o => el('div', { textContent: o.domain + ' — ' + money(o.priceCents) + ' — ' + (labels[o.status] || o.status) })));
        if (r.orders?.length) orders.prepend(el('strong', { textContent: 'Your domain orders' }));
      } catch { /* signed out */ }
    }
    check.onclick = quote; pay.onclick = buy; domain.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); quote(); } };
    if (/domain_checkout=success/.test(location.search)) status.textContent = 'Payment received. Your domain is being registered; the status below updates in a minute.';
    loadOrders();
  }
  function admin() {
    const view = document.getElementById('view-admin');
    if (!view || document.getElementById('ydm-resale-admin')) return;
    const on = el('input', { type: 'checkbox', id: 'ydm-resale-on' });
    const [l1, fixed] = field('ydm-resale-fixed', 'Your profit per domain (USD)', { type: 'number', min: '0', step: '0.01' });
    const [l2, pct] = field('ydm-resale-pct', 'Extra profit (%)', { type: 'number', min: '0', step: '1' });
    const [l3, max] = field('ydm-resale-max', 'Highest price to sell (USD)', { type: 'number', min: '1', step: '1' });
    const prov = el('select', { id: 'ydm-resale-provider', className: 'select-input' }, [['porkbun', 'Porkbun only'], ['namecheap', 'Namecheap only'], ['porkbun_then_namecheap', 'Porkbun first, Namecheap as backup']].map(([v, t]) => el('option', { value: v, textContent: t })));
    const lp = el('label', { htmlFor: prov.id, textContent: 'Register domains with' });
    const save = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Save selling settings' });
    const status = el('p', { className: 'help-text' }); status.setAttribute('role', 'status');
    const [lt, tdom] = field('ydm-resale-test-domain', 'Test a domain (nothing is bought)', { placeholder: 'e.g. mybrand.com', maxLength: 253 });
    const tbtn = el('button', { type: 'button', className: 'btn', textContent: 'Run safe test' });
    const tout = el('div', { style: 'display:grid;gap:4px' }); tout.setAttribute('role', 'status');
    tbtn.onclick = async () => { tbtn.disabled = true; tout.textContent = 'Testing…';
      try { const r = await call({ action: 'resale_test', domain: tdom.value, provider: prov.value });
        const lines = ['Test only — no domain was bought and no payment was made.', ...r.steps.map((x, i) => (i + 1) + '. ' + x.message),
          r.winner ? 'Result: a customer could buy ' + r.domain + '.' : 'Result: no registrar could sell ' + r.domain + ' right now.',
          r.sellingOn ? '' : 'Note: “Let customers buy domains here” is off.', r.paymentsReady ? '' : 'Note: Stripe keys are not set up, so checkout would not open.'].filter(Boolean);
        tout.replaceChildren(...lines.map(t => el('div', { textContent: t })));
      } catch (e) { tout.textContent = e.message; } finally { tbtn.disabled = false; } };
    const list = el('div', { style: 'display:grid;gap:6px' });
    const card = el('section', { id: 'ydm-resale-admin', className: 'ydm-reg-card', style: 'margin:16px 0' }, [el('h3', { textContent: 'Sell new domains' }),
      el('p', { className: 'help-text', textContent: 'Customers pay you through Stripe (the key in Pellux AI Admin → Payments). After payment, the registrar you pick below registers the name and takes its cost from your balance there. Keep that balance topped up. Porkbun registers names with the contact details saved in your Porkbun account; Namecheap uses the customer’s details. If registration clearly fails, the customer is refunded automatically.' }),
      el('label', { htmlFor: on.id, style: 'display:flex;gap:8px;align-items:center' }, [on, el('span', { textContent: 'Let customers buy domains here' })]), lp, prov, l1, fixed, l2, pct, l3, max, el('div', { className: 'ydm-reg-actions' }, [save]), status, el('h4', { textContent: 'Safe test' }), lt, tdom, el('div', { className: 'ydm-reg-actions' }, [tbtn]), tout, el('h4', { textContent: 'Orders' }), list]);
    view.prepend(card);
    const load = async () => { try { const r = await call({ action: 'resale_settings' }); const s = r.settings; on.checked = s.enabled; fixed.value = (s.markupCents / 100).toFixed(2); pct.value = s.markupPercent; max.value = Math.round(s.maxPriceCents / 100); prov.value = s.provider || 'namecheap';
      const o = await call({ action: 'resale_orders_admin' }); list.replaceChildren(...(o.orders || []).map(x => el('div', { textContent: x.domain + ' — ' + money(x.priceCents) + ' (cost $' + Number(x.costUsd || 0).toFixed(2) + ') — ' + (x.registrar ? x.registrar + ' — ' : '') + x.status + (x.message ? ' — ' + x.message : '') })));
      if (!o.orders?.length) list.textContent = 'No orders yet.'; } catch (e) { status.textContent = e.message; } };
    save.onclick = async () => { save.disabled = true; try { await call({ action: 'resale_settings_save', settings: { enabled: on.checked, markupCents: Math.round(Number(fixed.value || 0) * 100), markupPercent: Number(pct.value || 0), maxPriceCents: Math.max(100, Math.round(Number(max.value || 100) * 100)), provider: prov.value } }); status.textContent = 'Saved.'; } catch (e) { status.textContent = e.message; } finally { save.disabled = false; } };
    let loaded = false; const obs = () => { if (!loaded && view.offsetParent !== null) { loaded = true; load(); } }; setInterval(obs, 1500); obs();
  }
  const start = () => { buyer(); admin(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
