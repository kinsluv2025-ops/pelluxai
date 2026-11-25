// All GetDomain auth entry points use the same visible, closable popup.
let getDomainAuthBusy = false;
function openAuthModal(mode = 'signin') {
  authMode = mode;
  const signup = mode === 'signup';
  const verification = document.getElementById('gd-account-verification');
  if (verification) verification.remove();
  document.getElementById('auth-title').textContent = signup ? 'Create your GetDomain Account' : 'Sign in to GetDomain';
  document.getElementById('auth-submit-btn').textContent = signup ? 'Create Account' : 'Sign In';
  document.getElementById('auth-toggle-text').textContent = signup ? 'Already have an account?' : "Don't have an account?";
  document.getElementById('auth-toggle-btn').textContent = signup ? 'Sign in' : 'Sign up';
  for (const id of ['auth-name-group', 'auth-terms-group', 'auth-confirm-password-group']) document.getElementById(id).style.display = signup ? 'block' : 'none';
  const confirmation = document.getElementById('auth-confirm-password');
  confirmation.disabled = !signup;
  confirmation.required = signup;
  document.getElementById('auth-password').minLength = signup ? 8 : 1;
  document.getElementById('auth-error-msg').style.display = 'none';
  openModal('auth-modal');
}
async function handleAuthSubmit(event) {
  event.preventDefault();
  if (getDomainAuthBusy) return;
  const submit = document.getElementById('auth-submit-btn');
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value.trim();
  if (!window.PelluxAuth) { showAuthError('Authentication service is currently unavailable.'); return; }
  if (authMode === 'signup' && !document.getElementById('auth-terms').checked) { showAuthError('Please accept the Terms and Privacy Policy.'); return; }
  if (authMode === 'signup' && password !== document.getElementById('auth-confirm-password').value) { showAuthError('Passwords do not match.'); return; }
  getDomainAuthBusy = true;
  submit.disabled = true;
  try {
    const result = authMode === 'signup' ? await window.PelluxAuth.signUp(email, password, name || undefined) : await window.PelluxAuth.signIn(email, password);
    if (result?.verificationRequired) { showGetDomainVerification(result); return; }
    if (!result?.id) throw new Error('Could not finish sign-in. Please retry.');
    closeModal('auth-modal');
    showToast('Signed in successfully!', 'success');
  } catch (error) { showAuthError(error.message || 'Could not sign in.'); }
  finally { getDomainAuthBusy = false; submit.disabled = false; }
}
async function gdSignup(event) {
  event.preventDefault();
  const message = document.getElementById('gd-su-msg');
  const button = document.getElementById('gd-su-btn');
  if (button.disabled) return;
  message.hidden = true;
  if (!document.getElementById('gd-su-terms').checked) { message.textContent = 'Please accept the Terms and Privacy Policy.'; message.hidden = false; return; }
  button.disabled = true;
  try {
    if (!window.PelluxAuth) throw new Error('Authentication service is currently unavailable.');
    const result = await window.PelluxAuth.signUp(document.getElementById('gd-su-email').value.trim(), document.getElementById('gd-su-pass').value, document.getElementById('gd-su-name').value.trim() || undefined);
    if (result?.verificationRequired) { showGetDomainVerification(result); return; }
    if (!result?.id) throw new Error('Could not finish account creation.');
    showToast('Account created successfully!', 'success');
    switchView('portfolio');
  } catch (error) { message.textContent = error.message || 'Could not create an account.'; message.hidden = false; }
  finally { button.disabled = false; }
}
function openModal(id) {
  const element = document.getElementById(id);
  if (!element) return;
  element.style.removeProperty('display');
  element.classList.add('open');
  element.setAttribute('aria-hidden', 'false');
}
function closeModal(id) {
  const element = document.getElementById(id);
  if (!element) return;
  element.classList.remove('open');
  element.setAttribute('aria-hidden', 'true');
}
function showGetDomainVerification(result) {
  openAuthModal('signin');
  const body = document.querySelector('#auth-modal .modal-body');
  const previous = document.getElementById('gd-account-verification');
  if (previous) previous.remove();
  const form = document.createElement('form');
  form.id = 'gd-account-verification';
  const label = document.createElement('label');
  const code = document.createElement('input');
  code.id = 'gd-verification-code';
  label.htmlFor = code.id;
  label.textContent = 'Verification code';
  code.className = 'text-input';
  code.inputMode = 'numeric';
  code.autocomplete = 'one-time-code';
  code.pattern = '[0-9]{6}';
  code.maxLength = 6;
  code.required = true;
  const status = document.createElement('p');
  status.className = 'help-text';
  status.textContent = 'Enter the 6-digit code sent to ' + (result.email || result.phone) + '.';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'btn btn-primary mt-sm';
  submit.textContent = 'Verify and sign in';
  const resend = document.createElement('button');
  resend.type = 'button';
  resend.className = 'btn btn-outline mt-sm';
  resend.textContent = 'Resend code';
  form.append(label, code, status, submit, resend);
  body.appendChild(form);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      if (result.email) await window.PelluxAuth.verifyEmail(result.email, code.value.trim());
      else await window.PelluxAuth.verifyPhone(result.phone, code.value.trim());
      form.remove();
      closeModal('auth-modal');
      showToast('Signed in successfully!', 'success');
    } catch (error) { status.textContent = error.message || 'Could not verify code.'; }
    finally { submit.disabled = false; }
  });
  resend.addEventListener('click', async () => {
    resend.disabled = true;
    try {
      if (result.email) await window.PelluxAuth.resendCode(result.email);
      else await window.PelluxAuth.resendPhoneCode(result.phone);
      status.textContent = 'A new code was sent.';
    } catch (error) { status.textContent = error.message || 'Could not resend code.'; }
    finally { resend.disabled = false; }
  });
  showAuthError('Verification is required before you are signed in.');
}
function restoreGetDomainHeader(user) {
    const account = document.querySelector('.gd-pill-btn:not(.gd-signup-btn)');
    if (account) {
      account.textContent = user ? 'My Account' : 'Sign In';
      account.onclick = () => user ? switchView('profile') : showLoginModal();
    }
    const signup = document.querySelector('.gd-signup-btn');
    if (signup) signup.style.display = user ? 'none' : '';
}