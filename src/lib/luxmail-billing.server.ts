import { cleanPaymentSettings } from './app-admin.server';
import { stripeRequest, stripeSecretKey, stripeWebhookSecret } from './stripe.server';
export const DEFAULT_MAIL_PLAN = { monthlyPlanName: 'LuxMail Lite', monthlyPrice: '0.99', monthlyCurrency: 'usd' };
export const DEFAULT_MAIL_BUTTON = { stripeBuyButtonId: 'buy_btn_1UhV9XFpgmZLKYJP18wLt3u1', stripeBuyButtonKey: 'pk_live_51U69PEFpgmZLKYJP7sWZECaZ9mtUyfSwDdI3sNjxO9zkEz28oIGLvah1fg14IzmOWYH9w1UD98vHLpe06i8DtPht0070PuDtVM' };
export const LUXMAIL_PROJECT = '33ff486c-f5db-46f1-af5f-ffee106d9497';
const key = (accountId: string, config_key: string) => ({ project_id: LUXMAIL_PROJECT, account_id: accountId, config_key });
async function read(db: any, accountId: string, configKey: string) {
  const { data, error } = await db.from('project_fn_config').select('config_value').match(key(accountId,configKey)).maybeSingle();
  if (error) throw new Error('Could not load billing.');
  try { return JSON.parse(data?.config_value || '{}'); } catch { return {}; }
}
async function write(db: any, accountId: string, data: unknown) {
  const { error } = await db.from('project_fn_config').upsert({ ...key(accountId,'luxmail_subscription'), config_value: JSON.stringify(data), updated_at: new Date().toISOString() }, { onConflict: 'project_id,account_id,config_key' });
  if (error) throw new Error('Could not save billing.');
}
export function monthlyAmount(settings: Record<string,string>) {
  const value = settings['monthlyPrice'] || '';
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value) || !['usd','eur','gbp','ngn'].includes((settings['monthlyCurrency'] || '').toLowerCase())) return null;
  const cents = Math.round(Number(value)*100);
  return cents > 0 ? cents : null;
}
export function stripePaymentUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return url.protocol === 'https:' && ['checkout.stripe.com','billing.stripe.com'].includes(url.hostname) && !url.username && !url.password ? value : null; } catch { return null; }
}
export async function billingStatus(db: any, userId: string) {
  const settings = { ...DEFAULT_MAIL_PLAN, ...DEFAULT_MAIL_BUTTON, ...cleanPaymentSettings(await read(db,LUXMAIL_PROJECT,'payment_settings')).settings };
  return { settings, accountId:userId, subscription: await read(db,userId,'luxmail_subscription'), ready: Boolean(await stripeSecretKey()) && Boolean(await stripeWebhookSecret()) && monthlyAmount(settings) !== null, webhookUrl: 'https://pelluxai.com/api/public/stripe-webhook', events: ['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed'] };
}
export async function checkoutMail(db: any, user: { id: string; email: string }) {
  const state = await billingStatus(db,user.id);
  const cents = monthlyAmount(state.settings);
  if (!state.ready || cents === null) return { error: 'Monthly payments are not configured yet.' };
  if (['active','trialing'].includes(state.subscription.status)) return { error: 'You already have a subscription.' };
  if (state.subscription.checkoutId && state.subscription.status === 'pending') {
    const prior = await stripeRequest<any>(`/checkout/sessions/${encodeURIComponent(state.subscription.checkoutId)}`,{}, { method: 'GET' });
    if (prior.status === 'open') { const url = stripePaymentUrl(prior.url); return url ? {url} : {error:'Stripe did not return a payment page.'}; }
    if (prior.status === 'complete') return { error: 'Your payment is being confirmed. Refresh billing shortly.' };
  }
  const meta = { project_id: LUXMAIL_PROJECT, account_id: user.id, purpose: 'luxmail_monthly' };
  const params: Record<string,string> = { mode: 'subscription', customer_email: user.email, client_reference_id: user.id, success_url: 'https://pelluxai.com/p/luxmail?billing=success', cancel_url: 'https://pelluxai.com/p/luxmail?billing=cancelled', 'line_items[0][price_data][currency]': state.settings['monthlyCurrency']?.toLowerCase() || 'usd', 'line_items[0][price_data][unit_amount]': String(cents), 'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': state.settings['monthlyPlanName'] || 'LuxMail Monthly', 'line_items[0][quantity]': '1' };
  for (const [k,v] of Object.entries(meta)) { params[`metadata[${k}]`] = v; params[`subscription_data[metadata][${k}]`] = v; }
  const session = await stripeRequest<any>('/checkout/sessions',params,{ idempotencyKey: `luxmail:${user.id}:${state.subscription.checkoutId || 'first'}:${cents}:${state.settings['monthlyCurrency']}` });
  const url = stripePaymentUrl(session.url);
  if (!url || typeof session.id !== 'string') return { error: 'Stripe did not return a payment page.' };
  await write(db,user.id,{ status:'pending', checkoutId: session.id, amount: cents, currency: state.settings['monthlyCurrency']?.toLowerCase() });
  return { url };
}
export async function billingPortal(db: any, userId: string) {
  const state = await read(db,userId,'luxmail_subscription');
  if (!state.customerId) return { error: 'No billing account is linked yet.' };
  const portal = await stripeRequest<any>('/billing_portal/sessions',{ customer: state.customerId, return_url: 'https://pelluxai.com/p/luxmail' });
  const url = stripePaymentUrl(portal.url); return url ? {url} : {error:'Stripe did not return a billing page.'};
}
export async function applyMailBillingEvent(db: any, type: string, obj: any) {
  if (type.startsWith('checkout.session.') && typeof obj.client_reference_id === 'string' && obj.client_reference_id.startsWith('luxmail_') && obj.metadata?.purpose !== 'luxmail_monthly') return linkButtonCheckout(db, obj.id);
  let subscriptionId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription?.id;
  if (type.startsWith('customer.subscription.')) subscriptionId = obj.id;
  if (!subscriptionId) subscriptionId = obj.parent?.subscription_details?.subscription;
  if (!subscriptionId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return false;
  if (obj.metadata?.purpose !== 'luxmail_monthly') {
    const { data: links, error } = await db.from('project_fn_config').select('account_id').eq('project_id',LUXMAIL_PROJECT).eq('config_key','luxmail_subscription').like('config_value',`%"subscriptionId":"${subscriptionId}"%`).limit(1);
    if (error) throw new Error('Billing lookup failed');
    if (!links?.length) return false;
  }
  const sub = await stripeRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`,{}, { method:'GET' });
  if (sub.metadata?.purpose !== 'luxmail_monthly' || sub.metadata?.project_id !== LUXMAIL_PROJECT) return false;
  const id = sub.metadata.account_id;
  const { data: acct } = await db.from('project_accounts').select('id').eq('project_id',LUXMAIL_PROJECT).eq('id',id).maybeSingle();
  if (!acct) return true;
  const saved = await read(db,id,'luxmail_subscription');
  if (type.startsWith('checkout.session.')) {
    if (saved.checkoutId !== obj.id || obj.mode !== 'subscription' || obj.payment_status !== 'paid' || obj.amount_total !== saved.amount || obj.currency !== saved.currency) return true;
  } else if (saved.subscriptionId !== subscriptionId) return true;
  await write(db,id,{ ...saved, status: sub.status, subscriptionId, customerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id, periodEnd: sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end, cancelAtPeriodEnd: sub.cancel_at_period_end === true });
  return true;
}

/** Buy-button checkouts carry no metadata, so they are re-read from Stripe and matched to the Admin price before linking. */
export async function linkButtonCheckout(db: any, sessionId: unknown) {
  if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const session = await stripeRequest<any>(`/checkout/sessions/${encodeURIComponent(sessionId)}`,{}, { method:'GET' });
  const ref = typeof session.client_reference_id === 'string' ? session.client_reference_id : '';
  const accountId = ref.startsWith('luxmail_') ? ref.slice(8) : '';
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) return false;
  const settings = { ...DEFAULT_MAIL_PLAN, ...DEFAULT_MAIL_BUTTON, ...cleanPaymentSettings(await read(db,LUXMAIL_PROJECT,'payment_settings')).settings };
  const cents = monthlyAmount(settings);
  const currency = (settings['monthlyCurrency'] || 'usd').toLowerCase();
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
  if (session.mode !== 'subscription' || session.payment_status !== 'paid' || cents === null || session.amount_total !== cents || session.currency !== currency || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId || '')) return true;
  const { data: acct } = await db.from('project_accounts').select('id').eq('project_id',LUXMAIL_PROJECT).eq('id',accountId).maybeSingle();
  if (!acct) return true;
  const sub = await stripeRequest<any>(`/subscriptions/${encodeURIComponent(subscriptionId)}`,{ 'metadata[project_id]': LUXMAIL_PROJECT, 'metadata[account_id]': accountId, 'metadata[purpose]': 'luxmail_monthly' });
  await write(db,accountId,{ status: sub.status, checkoutId: session.id, amount: cents, currency, subscriptionId, customerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id, periodEnd: sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end, cancelAtPeriodEnd: sub.cancel_at_period_end === true, source: 'buy_button' });
  return true;
}
