/* ==========================================================================
   HASATZ EXPENSE - Contact Members Directory & 1-Tap Send Money Flow
   ========================================================================== */

(function (global) {
  'use strict';

  const C = global.HasatzConstants;
  const Store = global.HasatzStorage;
  const UI = global.HasatzUI;

  let deps = null;
  const contactState = {
    search: '',
    editingContactId: null
  };

  function getInitials(name) {
    const parts = String(name || 'C').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return (parts[0] || 'C').slice(0, 2).toUpperCase();
  }

  function populateContactCategories(selected) {
    const sel = document.getElementById('contactCategorySelect');
    if (!sel) return;
    sel.innerHTML = C.EXPENSE_CATEGORIES.map(
      (cat) => `<option value="${UI.escapeHtml(cat.id)}">${UI.escapeHtml(cat.label)}</option>`
    ).join('');
    sel.value = selected && C.EXPENSE_CATEGORIES.some((c) => c.id === selected) ? selected : 'Others';
  }

  function renderQuickContactStrip() {
    const container = document.getElementById('quickContactsRow');
    if (!container || !deps) return;
    const appState = deps.getState();
    const email = appState.currentUser && appState.currentUser.email;
    const contacts = email ? Store.loadUserContacts(email) : [];

    const addButtonHtml = `
      <button type="button" id="quickAddContactBtn" class="quick-contact-item add" title="Add Contact Member" aria-label="Add Contact Member">
        <span class="quick-contact-avatar add-circle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </span>
        <span class="quick-contact-name">Add</span>
      </button>
    `;

    if (contacts.length === 0) {
      container.innerHTML = `
        ${addButtonHtml}
        <div class="quick-contacts-empty-hint">
          <span>Add friends, family, or regular shops with their UPI ID to send money in 1 tap.</span>
        </div>
      `;
      return;
    }

    const itemsHtml = contacts
      .slice(0, 8)
      .map((c) => {
        const firstName = String(c.name || '').trim().split(/\s+/)[0] || c.name;
        return `
          <button type="button" class="quick-contact-item" data-pay-contact-id="${UI.escapeHtml(c.id)}" title="Pay ${UI.escapeHtml(c.name)} (${UI.escapeHtml(c.upiId)})">
            <span class="quick-contact-avatar" style="background:${UI.escapeHtml(c.avatarColor || '#1d4ed8')};">${UI.escapeHtml(getInitials(c.name))}</span>
            <span class="quick-contact-name">${UI.escapeHtml(firstName)}</span>
          </button>
        `;
      })
      .join('');

    container.innerHTML = addButtonHtml + itemsHtml;
  }

  function renderContactsModalList() {
    const listEl = document.getElementById('contactsModalList');
    if (!listEl || !deps) return;
    const appState = deps.getState();
    const email = appState.currentUser && appState.currentUser.email;
    const contacts = email ? Store.loadUserContacts(email) : [];
    const q = contactState.search.trim().toLowerCase();

    const filtered = q
      ? contacts.filter((c) =>
          `${c.name} ${c.upiId} ${c.phone || ''} ${c.defaultCategory || ''}`.toLowerCase().includes(q)
        )
      : contacts;

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="contacts-empty-box">
          <p>${contacts.length === 0 ? 'No saved contact members yet. Add your first contact below to send money via UPI.' : 'No contacts match your search.'}</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((c) => {
        const catMeta = C.getCategoryMeta('expense', c.defaultCategory || 'Others');
        return `
          <div class="contact-member-row" data-contact-id="${UI.escapeHtml(c.id)}">
            <div class="contact-member-left">
              <span class="contact-member-avatar" style="background:${UI.escapeHtml(c.avatarColor || '#1d4ed8')};">${UI.escapeHtml(getInitials(c.name))}</span>
              <div class="contact-member-info">
                <strong>${UI.escapeHtml(c.name)}</strong>
                <span class="contact-member-upi">${UI.escapeHtml(c.upiId)}${c.phone ? ` &bull; ${UI.escapeHtml(c.phone)}` : ''}</span>
                <span class="tx-cat-pill" style="background:${catMeta.bg}; color:${catMeta.color}; margin-top:3px; display:inline-block;">${UI.escapeHtml(catMeta.label)}</span>
              </div>
            </div>
            <div class="contact-member-actions">
              <button type="button" class="btn btn-primary btn-sm" data-contact-action="pay" data-contact-id="${UI.escapeHtml(c.id)}">Pay</button>
              <button type="button" class="tx-action-btn edit" data-contact-action="edit" data-contact-id="${UI.escapeHtml(c.id)}" title="Edit contact" aria-label="Edit contact">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 20h9" stroke-opacity="0.45"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="tx-action-btn delete" data-contact-action="delete" data-contact-id="${UI.escapeHtml(c.id)}" title="Remove contact" aria-label="Remove contact">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3.5 7h17"/><path d="M5 7l.9 12.1a2 2 0 0 0 2 1.9h8.2a2 2 0 0 0 2-1.9L19 7"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function render() {
    renderQuickContactStrip();
    renderContactsModalList();
  }

  function toggleContactForm(show, contactObj) {
    const form = document.getElementById('contactMemberForm');
    const toggleBtn = document.getElementById('showAddContactFormBtn');
    const errEl = document.getElementById('contactFormError');
    const titleEl = document.getElementById('contactFormHeading');
    if (errEl) errEl.textContent = '';

    if (!form) return;
    if (!show) {
      contactState.editingContactId = null;
      form.reset();
      form.classList.add('is-hidden');
      if (toggleBtn) toggleBtn.classList.remove('is-hidden');
      return;
    }

    form.classList.remove('is-hidden');
    if (toggleBtn) toggleBtn.classList.add('is-hidden');

    if (contactObj) {
      contactState.editingContactId = contactObj.id;
      if (titleEl) titleEl.textContent = 'Edit Contact Member';
      document.getElementById('contactNameInput').value = contactObj.name || '';
      document.getElementById('contactUpiInput').value = contactObj.upiId || '';
      document.getElementById('contactPhoneInput').value = contactObj.phone || '';
      populateContactCategories(contactObj.defaultCategory || 'Others');
    } else {
      contactState.editingContactId = null;
      if (titleEl) titleEl.textContent = 'Add Contact Member';
      form.reset();
      populateContactCategories('Others');
    }

    setTimeout(() => {
      const nameInput = document.getElementById('contactNameInput');
      if (nameInput) nameInput.focus();
    }, 60);
  }

  function openContactsModal(openAddForm) {
    const appState = deps && deps.getState();
    if (!appState || !appState.currentUser) return;

    const modal = document.getElementById('contactsModalBackdrop');
    if (!modal) return;

    contactState.search = '';
    const searchEl = document.getElementById('contactSearchInput');
    if (searchEl) searchEl.value = '';

    // Show browser Contact Picker button when supported
    const pickBtn = document.getElementById('pickDeviceContactBtn');
    if (pickBtn) {
      const canPick = Boolean(global.navigator && global.navigator.contacts && typeof global.navigator.contacts.select === 'function');
      pickBtn.classList.toggle('is-hidden', !canPick);
    }

    renderContactsModalList();
    toggleContactForm(Boolean(openAddForm), null);

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeContactsModal() {
    const modal = document.getElementById('contactsModalBackdrop');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    toggleContactForm(false, null);
  }

  function payContactById(contactId) {
    const appState = deps && deps.getState();
    const email = appState && appState.currentUser && appState.currentUser.email;
    if (!email) return;

    const contact = Store.loadUserContacts(email).find((c) => c.id === contactId);
    if (!contact) return;

    closeContactsModal();
    if (global.HasatzScanPay && typeof global.HasatzScanPay.startPaymentForRecipient === 'function') {
      global.HasatzScanPay.startPaymentForRecipient({
        merchantName: contact.name,
        merchantUpiId: contact.upiId,
        note: `Sent to ${contact.name}`,
        category: contact.defaultCategory || 'Others',
        source: 'Send to Contact'
      });
    }
  }

  async function handleDeviceContactPick() {
    if (!global.navigator || !global.navigator.contacts || typeof global.navigator.contacts.select !== 'function') {
      UI.showToast('Phone Contact Picker is not supported on this browser.', 'info');
      return;
    }
    try {
      const selected = await global.navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (selected && selected.length > 0) {
        const picked = selected[0];
        const name = Array.isArray(picked.name) && picked.name[0] ? picked.name[0] : '';
        const tel = Array.isArray(picked.tel) && picked.tel[0] ? picked.tel[0] : '';
        if (name) document.getElementById('contactNameInput').value = name;
        if (tel) document.getElementById('contactPhoneInput').value = tel;
        const upiInput = document.getElementById('contactUpiInput');
        if (upiInput && !upiInput.value) upiInput.focus();
      }
    } catch (_err) {
      // Cancelled by user
    }
  }

  function handleSaveContactSubmit(e) {
    e.preventDefault();
    const appState = deps && deps.getState();
    const email = appState && appState.currentUser && appState.currentUser.email;
    if (!email) return;

    const errEl = document.getElementById('contactFormError');
    if (errEl) errEl.textContent = '';

    const name = document.getElementById('contactNameInput').value;
    const upiId = document.getElementById('contactUpiInput').value;
    const phone = document.getElementById('contactPhoneInput').value;
    const defaultCategory = document.getElementById('contactCategorySelect').value;

    const res = Store.upsertUserContact(email, {
      id: contactState.editingContactId,
      name,
      upiId,
      phone,
      defaultCategory
    });

    if (!res.ok) {
      if (errEl) errEl.textContent = res.error;
      return;
    }

    UI.showToast(
      contactState.editingContactId ? `Updated contact ${res.contact.name}` : `Saved contact ${res.contact.name}`,
      'success'
    );
    toggleContactForm(false, null);
    render();
  }

  function bindContactEvents() {
    const heroBtn = document.getElementById('openSendContactBtn');
    if (heroBtn) heroBtn.addEventListener('click', () => openContactsModal(false));

    const manageBtn = document.getElementById('manageContactsBtn');
    if (manageBtn) manageBtn.addEventListener('click', () => openContactsModal(false));

    const closeBtn = document.getElementById('closeContactsModalBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeContactsModal);

    const backdrop = document.getElementById('contactsModalBackdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target.id === 'contactsModalBackdrop') closeContactsModal();
      });
    }

    const showAddBtn = document.getElementById('showAddContactFormBtn');
    if (showAddBtn) showAddBtn.addEventListener('click', () => toggleContactForm(true, null));

    const cancelFormBtn = document.getElementById('cancelContactFormBtn');
    if (cancelFormBtn) cancelFormBtn.addEventListener('click', () => toggleContactForm(false, null));

    const pickBtn = document.getElementById('pickDeviceContactBtn');
    if (pickBtn) pickBtn.addEventListener('click', handleDeviceContactPick);

    const form = document.getElementById('contactMemberForm');
    if (form) form.addEventListener('submit', handleSaveContactSubmit);

    const searchInput = document.getElementById('contactSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        contactState.search = e.target.value;
        renderContactsModalList();
      });
    }

    const quickRow = document.getElementById('quickContactsRow');
    if (quickRow) {
      quickRow.addEventListener('click', (e) => {
        const addBtn = e.target.closest('#quickAddContactBtn');
        if (addBtn) {
          openContactsModal(true);
          return;
        }
        const contactBtn = e.target.closest('.quick-contact-item[data-pay-contact-id]');
        if (contactBtn) {
          payContactById(contactBtn.getAttribute('data-pay-contact-id'));
        }
      });
    }

    const modalList = document.getElementById('contactsModalList');
    if (modalList) {
      modalList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-contact-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-contact-action');
        const id = btn.getAttribute('data-contact-id');
        const appState = deps.getState();
        const email = appState.currentUser && appState.currentUser.email;
        if (!email || !id) return;

        if (action === 'pay') {
          payContactById(id);
        } else if (action === 'edit') {
          const target = Store.loadUserContacts(email).find((c) => c.id === id);
          if (target) toggleContactForm(true, target);
        } else if (action === 'delete') {
          Store.deleteUserContact(email, id);
          render();
          UI.showToast('Contact removed', 'info');
        }
      });
    }
  }

  function init(appDeps) {
    deps = appDeps;
    populateContactCategories('Others');
    bindContactEvents();
  }

  global.HasatzContacts = {
    init,
    render,
    openContactsModal,
    closeContactsModal
  };
})(window);
