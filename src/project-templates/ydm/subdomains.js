/* YDM: yearly subdomain plans (name.<your domain>). Payment goes through the owner's Stripe; the server decides plan limits and activation. */
(function () {
  const el = (tag, props = {}, kids = []) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };
  const call = body => window.PelluxAuth.domainMarketplace(body);
  const money = c => '$' + (c / 100).toFixed(2);
  const lim = l => l == null ? 'Unlimited' : String(l);
  const day = d => d ? new Date(d).toLocaleDateString() : '—';
  function buyer() {
    const view = document.getElementById('view-search');
    if (!view || document.getElementById('ydm-subdomains')) return;
    const status = el('p', { className: 'text-muted' }); status.setAttribute('role', 'status');
    const plansBox = el('div', { style: 'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))' });
    const mine = el('div', { style: 'display:grid;gap:8px;margin-top:12px' });
    const card = el('section', { id: 'ydm-subdomains', className: 'ydm-reg-card', style: 'margin:24px 0' }, [el('h3', { textContent: 'Get your own subdomain' }), el('p', { className: 'text-muted', textContent: 'Pick a yearly plan, then choose names like yourname.nameydm.com. Sign in first.' }), plansBox, status, mine]);
    const anchor = document.getElementById('ydm-resale') || document.getElementById('ydm-buy-publish'); anchor ? view.insertBefore(card, anchor) : view.append(card);
    function render(st) {
      card.querySelector('p').textContent = 'Pick a yearly plan, then choose names like yourname.' + st.baseDomain + '.';
      if (!st.enabled) { plansBox.replaceChildren(el('p', { textContent: 'Subdomain plans are coming soon.' })); mine.replaceChildren(); return; }
      const active = st.plan && st.plan.status === 'active';
      plansBox.replaceChildren(...st.plans.map(p => { const b = el('button', { type: 'button', className: 'btn btn-primary', textContent: active && st.plan.planId === p.id ? 'Your plan' : 'Choose ' + p.name, disabled: !!active && !st.plan.cancelAtPeriodEnd });
        b.onclick = async () => { b.disabled = true; status.textContent = 'Opening secure payment…'; try { const r = await call({ action: 'sub_checkout', planId: p.id }); if (!/^https:\/\/checkout\.stripe\.com\//.test(r.url || '')) throw new Error('The payment page did not open.'); location.assign(r.url); } catch (e) { status.textContent = e.message; b.disabled = false; } };
        return el('div', { className: 'ydm-reg-card', style: 'display:grid;gap:6px;padding:12px' }, [el('strong', { textContent: p.name }), el('span', { textContent: lim(p.limit) + ' subdomain' + (p.limit === 1 ? '' : 's') }), el('span', { style: 'font-size:1.3em;font-weight:700', textContent: money(p.priceCents) + ' / year' }), b]); }));
      if (!active) { mine.replaceChildren(st.plan ? el('p', { textContent: 'Your plan is ' + st.plan.status + '. Choose a plan to add subdomains.' }) : el('span')); return; }
      const input = el('input', { id: 'ydm-sub-name', className: 'text-input', placeholder: 'yourname', maxLength: 63, autocomplete: 'off' });
      const add = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Add subdomain', disabled: st.remaining <= 0 });
      add.onclick = () => act({ action: 'sub_claim', label: input.value }, 'Added.');
      const cancel = el('button', { type: 'button', className: 'btn btn-outline', textContent: st.plan.cancelAtPeriodEnd ? 'Renewal stopped' : 'Stop yearly renewal', disabled: st.plan.cancelAtPeriodEnd });
      cancel.onclick = () => { if (confirm('Stop renewing? Your subdomains keep working until ' + day(st.plan.periodEnd) + '.')) act({ action: 'sub_cancel' }, 'Renewal stopped.'); };
      mine.replaceChildren(
        el('p', { textContent: 'Plan: ' + (st.plans.find(p => p.id === st.plan.planId)?.name || st.plan.planId) + ' · paid until ' + day(st.plan.periodEnd) + ' · ' + (st.remaining >= 500 ? 'unlimited' : st.remaining + ' left') }),
        el('label', { htmlFor: input.id, textContent: 'New subdomain' }),
        el('div', { style: 'display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center' }, [input, el('span', { textContent: '.' + st.baseDomain })]),
        el('div', { className: 'ydm-reg-actions' }, [add, cancel]),
        el('strong', { textContent: 'Your subdomains' }),
        ...(st.subdomains.length ? st.subdomains.map(s => { const r = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Remove' }); r.setAttribute('aria-label', 'Remove ' + s.host); r.onclick = () => { if (confirm('Remove ' + s.host + '?')) act({ action: 'sub_release', label: s.label }, 'Removed.'); }; return el('div', { style: 'display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center' }, [el('code', { textContent: s.host, style: 'overflow-wrap:anywhere' }), r]); }) : [el('span', { className: 'text-muted', textContent: 'None yet.' })]));
    }
    async function act(body, done) { status.textContent = 'Working…'; try { render(await call(body)); status.textContent = done; } catch (e) { status.textContent = e.message; } }
    async function load() { try { render(await call({ action: 'sub_state' })); if (/subdomain_checkout=success/.test(location.search)) status.textContent = 'Payment received. Your plan turns on within a minute — refresh if it has not yet.'; } catch (e) { plansBox.replaceChildren(el('p', { className: 'text-muted', textContent: 'Sign in to see subdomain plans.' })); } }
    load(); let tries = 0; const t = setInterval(() => { if (++tries > 20 || plansBox.querySelector('button')) return clearInterval(t); load(); }, 3000);
  }
  function admin() {
    const view = document.getElementById('view-admin');
    if (!view || document.getElementById('ydm-sub-admin')) return;
    const f = (id, label, extra = {}) => { const i = el('input', { id, className: 'text-input', autocomplete: 'off', ...extra }); return [el('label', { htmlFor: id, textContent: label }), i]; };
    const on = el('input', { type: 'checkbox', id: 'ydm-sub-on' });
    const [lb, base] = f('ydm-sub-base', 'Main domain for subdomains');
    const rows = ['starter', 'plus', 'unlimited'].map(id => { const [ln, name] = f('ydm-sub-' + id + '-name', 'Plan name'); const [ll, limit] = f('ydm-sub-' + id + '-limit', 'Subdomains (empty = unlimited)', { type: 'number', min: '1', step: '1' }); const [lp, price] = f('ydm-sub-' + id + '-price', 'Price per year (USD)', { type: 'number', min: '0.5', step: '0.01' });
      return { id, name, limit, price, box: el('fieldset', { style: 'display:grid;gap:4px;border:1px solid rgba(127,127,127,.3);padding:10px;border-radius:8px' }, [el('legend', { textContent: id[0].toUpperCase() + id.slice(1) + ' plan' }), ln, name, ll, limit, lp, price]) }; });
    const save = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Save subdomain plans' });
    const status = el('p', { className: 'help-text' }); status.setAttribute('role', 'status');
    const users = el('div', { style: 'display:grid;gap:8px' });
    const search = el('input', { id: 'ydm-users-search', className: 'text-input', placeholder: 'Search by email', type: 'search' });
    const card = el('section', { id: 'ydm-sub-admin', className: 'ydm-reg-card', style: 'margin:16px 0' }, [el('h3', { textContent: 'Subdomain plans' }),
      el('p', { className: 'help-text', textContent: 'Customers pay yearly through Stripe (keys in Pellux AI Admin → Payments). Plans turn on only after Stripe confirms payment. For subdomains to open a site, add a wildcard DNS record * → 104.21.88.86 and 172.67.174.83 on your main domain.' }),
      el('label', { htmlFor: on.id, style: 'display:flex;gap:8px;align-items:center' }, [on, el('span', { textContent: 'Sell subdomain plans' })]), lb, base,
      el('div', { style: 'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))' }, rows.map(r => r.box)),
      el('div', { className: 'ydm-reg-actions' }, [save]), status]);
    const ucard = el('section', { id: 'ydm-users-admin', className: 'ydm-reg-card', style: 'margin:16px 0' }, [el('h3', { textContent: 'Users' }), el('label', { htmlFor: search.id, textContent: 'Find a user' }), search, users]);
    view.prepend(ucard); view.prepend(card);
    let data = null;
    function drawUsers() {
      if (!data) return; const q = search.value.trim().toLowerCase();
      const list = data.users.filter(u => !q || String(u.email || '').toLowerCase().includes(q));
      users.replaceChildren(el('p', { className: 'help-text', textContent: data.users.length + ' users · ' + data.users.filter(u => u.plan?.status === 'active').length + ' with an active plan' }), ...list.slice(0, 200).map(u => {
        const kids = [el('strong', { textContent: u.email || u.name || u.id, style: 'overflow-wrap:anywhere' }), el('span', { className: 'help-text', textContent: (u.verified ? 'Verified' : 'Not verified') + ' · joined ' + day(u.createdAt) + ' · last sign-in ' + day(u.lastSignIn) }),
          el('span', { textContent: u.plan ? 'Plan: ' + u.plan.planId + ' (' + u.plan.status + ', ' + money(u.plan.priceCents) + '/yr, until ' + day(u.plan.periodEnd) + (u.plan.cancelAtPeriodEnd ? ', not renewing' : '') + ')' : 'No plan' })];
        for (const s of u.subdomains) { const r = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Remove' }); r.setAttribute('aria-label', 'Remove ' + s + '.' + data.baseDomain); r.onclick = () => { if (confirm('Remove ' + s + '.' + data.baseDomain + '?')) adm({ action: 'sub_release_admin', label: s }); };
          kids.push(el('div', { style: 'display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center' }, [el('code', { textContent: s + '.' + data.baseDomain, style: 'overflow-wrap:anywhere' }), r])); }
        if (u.plan?.status === 'active' && !u.plan.cancelAtPeriodEnd) { const c = el('button', { type: 'button', className: 'btn btn-outline', textContent: 'Stop renewal' }); c.onclick = () => { if (confirm('Stop renewing this user’s plan?')) adm({ action: 'sub_cancel_admin', accountId: u.id }); }; kids.push(el('div', { className: 'ydm-reg-actions' }, [c])); }
        return el('div', { className: 'ydm-reg-card', style: 'display:grid;gap:4px;padding:10px' }, kids); }));
    }
    async function adm(body) { status.textContent = 'Working…'; try { data = await call(body); drawUsers(); status.textContent = 'Done.'; } catch (e) { status.textContent = e.message; } }
    search.oninput = drawUsers;
    async function load() { try { const s = (await call({ action: 'sub_settings' })).settings; on.checked = s.enabled; base.value = s.baseDomain;
      for (const r of rows) { const p = s.plans.find(x => x.id === r.id); r.name.value = p.name; r.limit.value = p.limit ?? ''; r.price.value = (p.priceCents / 100).toFixed(2); }
      data = await call({ action: 'sub_users_admin' }); drawUsers(); } catch (e) { status.textContent = e.message; } }
    save.onclick = async () => { save.disabled = true; try {
      const plans = rows.map(r => ({ id: r.id, name: r.name.value.trim() || r.id, limit: r.limit.value === '' ? null : Math.max(1, Math.round(Number(r.limit.value))), priceCents: Math.max(50, Math.round(Number(r.price.value || 0) * 100)) }));
      await call({ action: 'sub_settings_save', settings: { enabled: on.checked, baseDomain: base.value.trim(), plans } }); status.textContent = 'Saved.'; } catch (e) { status.textContent = e.message; } finally { save.disabled = false; } };
    let loaded = false; const obs = () => { if (!loaded && view.offsetParent !== null) { loaded = true; load(); } }; setInterval(obs, 1500); obs();
  }
  const start = () => { buyer(); admin(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
