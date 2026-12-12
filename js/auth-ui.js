/* ==========================================================================
   HASATZ EXPENSE - Animated 3D Robot Mascot & Multi-Step Auth UI Controller
   ========================================================================== */

(function (global) {
  'use strict';

  const AuthService = global.HasatzAuthService;
  const UI = global.HasatzUI;

  let callbacks = {
    onAuthenticated: () => {},
    onSignedOut: () => {}
  };

  let authMode = 'signin'; // 'signin' | 'signup'
  let activeSubview = 'main'; // 'main' | 'forgot' | 'forgot-sent' | 'reset' | 'reset-success'
  let lastResetEmail = '';
  let resendTimerId = null;
  let redirectTimerId = null;
  let activeResetParams = null;
  let waveTimeoutId = null;
  let activePasswordInput = null;

  function prefersReducedMotion() {
    return Boolean(
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function showBoxError(id, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.remove('visible');
      return;
    }
    el.textContent = msg;
    el.classList.add('visible');
  }

  function setButtonLoading(btn, isLoading) {
    if (!btn) return;
    btn.disabled = Boolean(isLoading);
    btn.classList.toggle('is-loading', Boolean(isLoading));
    const spinner = btn.querySelector('.btn-spinner');
    if (spinner) {
      spinner.classList.toggle('is-hidden', !isLoading);
    }
  }

  /* ------------------------------------------------------------------------
     Cute 3D Robot Mascot Animations & Interactive Reactions
     ------------------------------------------------------------------------ */
  function setRobotSpeech(text) {
    const pill = document.getElementById('robotSpeechPill');
    if (pill && text) pill.textContent = text;
  }

  function triggerRobotWave(speechText) {
    const robot = document.getElementById('hasatzRobot');
    if (!robot) return;
    if (speechText) setRobotSpeech(speechText);
    if (prefersReducedMotion()) return;
    robot.classList.remove('is-waving');
    void robot.offsetWidth;
    robot.classList.add('is-waving');
    if (waveTimeoutId) clearTimeout(waveTimeoutId);
    waveTimeoutId = setTimeout(() => {
      robot.classList.remove('is-waving');
    }, 2800);
  }

  function setRobotPrivacyMode(mode) {
    const robot = document.getElementById('hasatzRobot');
    const mouth = document.getElementById('robotMouth');
    if (!robot) return;

    robot.classList.remove('is-privacy-shield', 'is-peeking');
    if (mode === 'covered') {
      robot.classList.add('is-privacy-shield');
      setRobotSpeech('Secrets safe! Shield on');
      if (mouth) mouth.setAttribute('d', 'M106 89 C108 92, 112 92, 114 89');
    } else if (mode === 'peeking') {
      robot.classList.add('is-peeking');
      setRobotSpeech('Just checking...');
      if (mouth) mouth.setAttribute('d', 'M103 88 C107 93, 113 93, 117 88');
    } else {
      setRobotSpeech(authMode === 'signup' ? 'Let us set up your ledger!' : 'Hi! Ready to track ₹');
      if (mouth) mouth.setAttribute('d', 'M101 87 C105 93, 115 93, 119 87');
    }
  }

  function syncRobotWithFocusedPassword() {
    if (!activePasswordInput || document.activeElement !== activePasswordInput) {
      setRobotPrivacyMode('normal');
      return;
    }
    setRobotPrivacyMode(activePasswordInput.type === 'text' ? 'peeking' : 'covered');
  }

  function initRobotInteractions() {
    const screen = document.getElementById('authScreen');
    const robot = document.getElementById('hasatzRobot');
    const pupils = document.getElementById('robotEyePupils');
    const head = document.getElementById('robotHeadGroup');
    if (!screen || !robot) return;

    robot.addEventListener('click', () => {
      triggerRobotWave('HasaBot at your service!');
    });

    // Cursor tracking on fine-pointer desktops
    const hasFinePointer = global.matchMedia && global.matchMedia('(pointer: fine)').matches;
    if (hasFinePointer && !prefersReducedMotion() && pupils) {
      screen.addEventListener('mousemove', (e) => {
        if (screen.classList.contains('is-hidden')) return;
        if (robot.classList.contains('is-privacy-shield')) return;
        const rect = robot.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height * 0.42;
        const dx = (e.clientX - cx) / Math.max(window.innerWidth * 0.42, 220);
        const dy = (e.clientY - cy) / Math.max(window.innerHeight * 0.42, 220);
        const clampedX = Math.max(-1, Math.min(1, dx));
        const clampedY = Math.max(-1, Math.min(1, dy));

        pupils.style.transform = `translate(${(clampedX * 4.5).toFixed(2)}px, ${(clampedY * 3).toFixed(2)}px)`;
        if (head) {
          head.style.transform = `rotate(${(clampedX * 2.4).toFixed(2)}deg)`;
        }
      });

      screen.addEventListener('mouseleave', () => {
        pupils.style.transform = '';
        if (head) head.style.transform = '';
      });
    }

    // Bind cute privacy reactions for all password fields
    ['authPassInput', 'authConfirmPassInput', 'resetNewPassInput', 'resetConfirmPassInput'].forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;
      input.addEventListener('focus', () => {
        activePasswordInput = input;
        syncRobotWithFocusedPassword();
      });
      input.addEventListener('blur', () => {
        setTimeout(() => {
          if (
            document.activeElement !== document.getElementById('authPassInput') &&
            document.activeElement !== document.getElementById('authConfirmPassInput') &&
            document.activeElement !== document.getElementById('resetNewPassInput') &&
            document.activeElement !== document.getElementById('resetConfirmPassInput')
          ) {
            activePasswordInput = null;
            setRobotPrivacyMode('normal');
          }
        }, 60);
      });
    });

    const emailInput = document.getElementById('authEmailInput');
    if (emailInput) {
      emailInput.addEventListener('focus', () => {
        setRobotSpeech('Looking good!');
      });
    }
  }

  /* ------------------------------------------------------------------------
     Password Visibility & Live Strength Meters
     ------------------------------------------------------------------------ */
  function wirePasswordToggle(toggleBtnId, inputId) {
    const btn = document.getElementById(toggleBtnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.setAttribute('title', show ? 'Hide password' : 'Show password');
      const eyeOpen = btn.querySelector('.eye-open');
      const eyeClosed = btn.querySelector('.eye-closed');
      if (eyeOpen) eyeOpen.classList.toggle('is-hidden', show);
      if (eyeClosed) eyeClosed.classList.toggle('is-hidden', !show);
      activePasswordInput = input;
      input.focus({ preventScroll: true });
      setRobotPrivacyMode(show ? 'peeking' : 'covered');
    });
  }

  function updateStrengthMeter(password, fillId, labelId) {
    const fill = document.getElementById(fillId);
    const label = document.getElementById(labelId);
    if (!fill || !label) return;
    if (!password) {
      fill.style.width = '0%';
      fill.dataset.level = '';
      label.textContent = 'Min 8 chars with letter & number';
      return;
    }
    const res = AuthService.validatePasswordStrength(password);
    const pct = Math.max(18, res.score * 25);
    fill.style.width = `${pct}%`;
    fill.dataset.level = res.score >= 4 ? 'strong' : res.score >= 3 ? 'good' : res.score === 2 ? 'fair' : 'weak';
    label.textContent = res.valid ? `${res.label} password` : res.error;
  }

  /* ------------------------------------------------------------------------
     Subview Navigation & Modes
     ------------------------------------------------------------------------ */
  function showSubview(name) {
    activeSubview = name;
    const views = {
      main: 'authMainView',
      forgot: 'authForgotView',
      'forgot-sent': 'authForgotSentView',
      reset: 'authResetView',
      'reset-success': 'authResetSuccessView'
    };
    Object.entries(views).forEach(([key, id]) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('is-hidden', key !== name);
    });

    if (name === 'forgot') {
      setRobotSpeech('No worries! Let us reset');
      triggerRobotWave('No worries! Let us reset');
    } else if (name === 'forgot-sent') {
      setRobotSpeech('Email sent cleanly!');
      triggerRobotWave('Check your inbox!');
    } else if (name === 'reset-success') {
      setRobotSpeech('Password updated!');
      triggerRobotWave('Password Changed!');
    } else if (name === 'main') {
      setRobotPrivacyMode('normal');
    }
  }

  function setAuthMode(mode) {
    authMode = mode === 'signup' ? 'signup' : 'signin';
    const nameGroup = document.getElementById('authNameGroup');
    const nameInput = document.getElementById('authNameInput');
    const confirmGroup = document.getElementById('authConfirmPassGroup');
    const confirmInput = document.getElementById('authConfirmPassInput');
    const strengthWrap = document.getElementById('signupStrengthWrap');
    const optionsRow = document.getElementById('authOptionsRow');
    const forgotBtn = document.getElementById('authForgotBtn');
    const titleEl = document.getElementById('authHeadingTitle');
    const subEl = document.getElementById('authHeadingSub');
    const submitLabel = document.querySelector('#authSubmitBtn .btn-label');
    const passInput = document.getElementById('authPassInput');
    const hintEl = document.getElementById('authSwitchHint');

    showBoxError('authErrorBox', '');
    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-auth-mode') === authMode);
    });

    const isSignup = authMode === 'signup';
    if (nameGroup) nameGroup.classList.toggle('is-hidden', !isSignup);
    if (nameInput) nameInput.required = isSignup;
    if (confirmGroup) confirmGroup.classList.toggle('is-hidden', !isSignup);
    if (confirmInput) confirmInput.required = isSignup;
    if (strengthWrap) strengthWrap.classList.toggle('is-hidden', !isSignup);
    if (forgotBtn) forgotBtn.classList.toggle('is-hidden', isSignup);
    if (optionsRow) optionsRow.classList.toggle('signup-only', isSignup);

    if (passInput) {
      passInput.autocomplete = isSignup ? 'new-password' : 'current-password';
      passInput.placeholder = isSignup ? 'Min 8 chars, letter + number' : 'Enter your password';
    }
    if (titleEl) titleEl.textContent = isSignup ? 'Create Your Account' : 'Welcome Back';
    if (subEl) {
      subEl.textContent = isSignup
        ? 'Start tracking your ₹ income, UPI spends, and monthly savings.'
        : 'Sign in to your HASATZ EXPENSE tracker securely.';
    }
    if (submitLabel) submitLabel.textContent = isSignup ? 'Create Account' : 'Login';

    if (hintEl) {
      hintEl.innerHTML = isSignup
        ? 'Already have an account? <button type="button" class="auth-link-btn" id="authQuickSwitchBtn">Login here</button>'
        : 'New to HASATZ EXPENSE? <button type="button" class="auth-link-btn" id="authQuickSwitchBtn">Create an account</button>';
      const switchBtn = document.getElementById('authQuickSwitchBtn');
      if (switchBtn) {
        switchBtn.addEventListener('click', () => setAuthMode(isSignup ? 'signin' : 'signup'));
      }
    }

    setRobotSpeech(isSignup ? 'Join HASATZ EXPENSE!' : 'Hi! Ready to track ₹');
    if (isSignup) triggerRobotWave('Join HASATZ EXPENSE!');
  }

  /* ------------------------------------------------------------------------
     Submission Handlers (Login, Register, Google, Forgot, Reset)
     ------------------------------------------------------------------------ */
  async function handleMainAuthSubmit(e) {
    e.preventDefault();
    showBoxError('authErrorBox', '');

    const submitBtn = document.getElementById('authSubmitBtn');
    const name = (document.getElementById('authNameInput')?.value || '').trim();
    const email = (document.getElementById('authEmailInput')?.value || '').trim();
    const password = document.getElementById('authPassInput')?.value || '';
    const confirmPassword = document.getElementById('authConfirmPassInput')?.value || '';
    const rememberMe = Boolean(document.getElementById('authRememberCheckbox')?.checked);

    setButtonLoading(submitBtn, true);
    try {
      const result =
        authMode === 'signup'
          ? await AuthService.signUp({ name, email, password, confirmPassword, rememberMe })
          : await AuthService.signIn({ email, password, rememberMe });

      if (!result.ok) {
        showBoxError('authErrorBox', result.error || 'Authentication failed.');
        if (result.code === 'EXISTS' && authMode === 'signup') {
          setAuthMode('signin');
          document.getElementById('authEmailInput').value = email;
          showBoxError('authErrorBox', 'An account with this email already exists. Please sign in.');
        } else if (result.code === 'NOT_FOUND' && authMode === 'signin') {
          setAuthMode('signup');
          document.getElementById('authEmailInput').value = email;
          showBoxError('authErrorBox', 'New email on this device — enter your Full Name above to create your account.');
          const nameEl = document.getElementById('authNameInput');
          if (nameEl) nameEl.focus();
        }
        return;
      }

      setRobotPrivacyMode('normal');
      triggerRobotWave('Welcome aboard!');
      callbacks.onAuthenticated(result.user);
      if (UI) UI.showToast(`Signed in as ${result.user.email}`, 'success');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  }

  async function handleGoogleSignIn() {
    showBoxError('authErrorBox', '');
    const googleBtn = document.getElementById('authGoogleBtn');
    const rememberMe = Boolean(document.getElementById('authRememberCheckbox')?.checked);
    setButtonLoading(googleBtn, true);
    try {
      const res = await AuthService.signInWithGoogle({ rememberMe });
      if (!res.ok) {
        showBoxError('authErrorBox', res.error || 'Google Sign-In failed.');
        return;
      }
      setRobotPrivacyMode('normal');
      triggerRobotWave('Signed in with Google!');
      callbacks.onAuthenticated(res.user);
      if (UI) UI.showToast(`Signed in as ${res.user.email}`, 'success');
    } finally {
      setButtonLoading(googleBtn, false);
    }
  }

  function startResendCooldown(seconds) {
    const resendBtn = document.getElementById('resendResetEmailBtn');
    const label = resendBtn && resendBtn.querySelector('.btn-label');
    if (!resendBtn || !label) return;
    if (resendTimerId) clearInterval(resendTimerId);

    let remaining = seconds;
    resendBtn.disabled = true;
    label.textContent = `Resend Email (${remaining}s)`;
    resendTimerId = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(resendTimerId);
        resendTimerId = null;
        resendBtn.disabled = false;
        label.textContent = 'Resend Email';
      } else {
        label.textContent = `Resend Email (${remaining}s)`;
      }
    }, 1000);
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    showBoxError('forgotErrorBox', '');
    const emailInput = document.getElementById('forgotEmailInput');
    const submitBtn = document.getElementById('forgotSubmitBtn');
    const email = (emailInput?.value || '').trim();

    setButtonLoading(submitBtn, true);
    try {
      const res = await AuthService.requestPasswordReset(email);
      if (!res.ok) {
        showBoxError('forgotErrorBox', res.error || 'Could not send reset link.');
        return;
      }
      lastResetEmail = email;
      const msgEl = document.getElementById('forgotSentMessage');
      if (msgEl) msgEl.textContent = res.message;
      showBoxError('forgotSentErrorBox', '');
      showSubview('forgot-sent');
      startResendCooldown(30);
    } finally {
      setButtonLoading(submitBtn, false);
    }
  }

  async function handleResendEmail() {
    if (!lastResetEmail) {
      showSubview('forgot');
      return;
    }
    showBoxError('forgotSentErrorBox', '');
    const btn = document.getElementById('resendResetEmailBtn');
    setButtonLoading(btn, true);
    try {
      const res = await AuthService.requestPasswordReset(lastResetEmail);
      if (!res.ok) {
        showBoxError('forgotSentErrorBox', res.error || 'Could not resend reset email.');
        return;
      }
      if (UI) UI.showToast('Password reset link re-sent to your inbox.', 'info');
      startResendCooldown(30);
    } finally {
      setButtonLoading(btn, false);
    }
  }

  function clearResetUrlQuery() {
    if (typeof window === 'undefined' || !window.history || !window.location) return;
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  async function openResetLinkScreen(linkParams) {
    activeResetParams = linkParams;
    const verifyingEl = document.getElementById('resetVerifyingState');
    const invalidEl = document.getElementById('resetInvalidState');
    const formEl = document.getElementById('authResetForm');
    const invalidMsgEl = document.getElementById('resetInvalidMsg');
    const subtitleEl = document.getElementById('resetEmailSubtitle');

    showSubview('reset');
    if (verifyingEl) verifyingEl.classList.remove('is-hidden');
    if (invalidEl) invalidEl.classList.add('is-hidden');
    if (formEl) formEl.classList.add('is-hidden');
    showBoxError('resetErrorBox', '');

    const verified = await AuthService.verifyResetCode(linkParams);
    if (verifyingEl) verifyingEl.classList.add('is-hidden');

    if (!verified.ok) {
      if (invalidMsgEl) invalidMsgEl.textContent = verified.error || 'Reset link is invalid or expired.';
      if (invalidEl) invalidEl.classList.remove('is-hidden');
      return;
    }

    if (subtitleEl && verified.email) {
      subtitleEl.textContent = `Create a strong new password for ${verified.email}.`;
    }
    if (formEl) {
      formEl.reset();
      formEl.classList.remove('is-hidden');
    }
    updateStrengthMeter('', 'resetStrengthFill', 'resetStrengthLabel');
  }

  async function handleResetSubmit(e) {
    e.preventDefault();
    showBoxError('resetErrorBox', '');
    const newPassword = document.getElementById('resetNewPassInput')?.value || '';
    const confirmPassword = document.getElementById('resetConfirmPassInput')?.value || '';
    const submitBtn = document.getElementById('resetSubmitBtn');

    setButtonLoading(submitBtn, true);
    try {
      const res = await AuthService.confirmResetPassword({
        linkParams: activeResetParams,
        newPassword,
        confirmPassword
      });
      if (!res.ok) {
        showBoxError('resetErrorBox', res.error || 'Could not update password.');
        return;
      }

      clearResetUrlQuery();
      activeResetParams = null;
      setRobotPrivacyMode('normal');
      showSubview('reset-success');
      if (UI) UI.showToast('Password Changed Successfully!', 'success');

      if (redirectTimerId) clearTimeout(redirectTimerId);
      redirectTimerId = setTimeout(() => {
        showMainLogin();
      }, 2800);
    } finally {
      setButtonLoading(submitBtn, false);
    }
  }

  function showMainLogin() {
    if (redirectTimerId) {
      clearTimeout(redirectTimerId);
      redirectTimerId = null;
    }
    const authForm = document.getElementById('authForm');
    if (authForm) authForm.reset();
    showSubview('main');
    setAuthMode('signin');
    updateStrengthMeter('', 'signupStrengthFill', 'signupStrengthLabel');
    triggerRobotWave('Hi! Ready to track ₹');
  }

  function bindAuthEvents() {
    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setAuthMode(btn.getAttribute('data-auth-mode'));
      });
    });

    const authForm = document.getElementById('authForm');
    if (authForm) authForm.addEventListener('submit', handleMainAuthSubmit);

    const googleBtn = document.getElementById('authGoogleBtn');
    if (googleBtn) googleBtn.addEventListener('click', handleGoogleSignIn);

    const forgotBtn = document.getElementById('authForgotBtn');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', () => {
        const currentEmail = (document.getElementById('authEmailInput')?.value || '').trim();
        const forgotEmailInput = document.getElementById('forgotEmailInput');
        if (forgotEmailInput && currentEmail) forgotEmailInput.value = currentEmail;
        showBoxError('forgotErrorBox', '');
        showSubview('forgot');
      });
    }

    const forgotBackBtn = document.getElementById('forgotBackBtn');
    if (forgotBackBtn) forgotBackBtn.addEventListener('click', showMainLogin);

    const forgotSentBackBtn = document.getElementById('forgotSentBackBtn');
    if (forgotSentBackBtn) forgotSentBackBtn.addEventListener('click', showMainLogin);

    const resetBackToLoginBtn = document.getElementById('resetBackToLoginBtn');
    if (resetBackToLoginBtn) {
      resetBackToLoginBtn.addEventListener('click', () => {
        clearResetUrlQuery();
        showMainLogin();
      });
    }

    const resetRequestNewBtn = document.getElementById('resetRequestNewBtn');
    if (resetRequestNewBtn) {
      resetRequestNewBtn.addEventListener('click', () => {
        clearResetUrlQuery();
        showSubview('forgot');
      });
    }

    const resetSuccessLoginBtn = document.getElementById('resetSuccessLoginBtn');
    if (resetSuccessLoginBtn) {
      resetSuccessLoginBtn.addEventListener('click', showMainLogin);
    }

    const forgotForm = document.getElementById('authForgotForm');
    if (forgotForm) forgotForm.addEventListener('submit', handleForgotSubmit);

    const resendBtn = document.getElementById('resendResetEmailBtn');
    if (resendBtn) resendBtn.addEventListener('click', handleResendEmail);

    const resetForm = document.getElementById('authResetForm');
    if (resetForm) resetForm.addEventListener('submit', handleResetSubmit);

    // Password toggles
    wirePasswordToggle('authPassToggleBtn', 'authPassInput');
    wirePasswordToggle('resetNewPassToggleBtn', 'resetNewPassInput');

    // Live strength meters
    const signupPassInput = document.getElementById('authPassInput');
    if (signupPassInput) {
      signupPassInput.addEventListener('input', () => {
        if (authMode === 'signup') {
          updateStrengthMeter(signupPassInput.value, 'signupStrengthFill', 'signupStrengthLabel');
        }
      });
    }

    const resetNewInput = document.getElementById('resetNewPassInput');
    if (resetNewInput) {
      resetNewInput.addEventListener('input', () => {
        updateStrengthMeter(resetNewInput.value, 'resetStrengthFill', 'resetStrengthLabel');
      });
    }
  }

  async function init(opts) {
    callbacks = Object.assign({}, callbacks, opts || {});
    initRobotInteractions();
    bindAuthEvents();
    setAuthMode('signin');
    triggerRobotWave('Hi! Ready to track ₹');

    const resetLink = AuthService.detectResetLinkParams();
    if (resetLink) {
      document.getElementById('appShell').classList.add('is-hidden');
      document.getElementById('authScreen').classList.remove('is-hidden');
      await openResetLinkScreen(resetLink);
      return { resetFlowActive: true, authenticated: false };
    }

    const sessionState = await AuthService.verifySession();
    return {
      resetFlowActive: false,
      authenticated: Boolean(sessionState.authenticated),
      user: sessionState.user || null
    };
  }

  global.HasatzAuthUI = {
    init,
    setAuthMode,
    showMainLogin,
    triggerRobotWave
  };
})(typeof window !== 'undefined' ? window : globalThis);
