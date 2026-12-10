/* ==========================================================================
   HASATZ EXPENSE - Contact Members Directory, Mobile Contact Detection & Pay
   ========================================================================== */

(function (global) {
  'use strict';

  const C = global.HasatzConstants;
  const Store = global.HasatzStorage;
  const UI = global.HasatzUI;
  const Upi = global.HasatzUpi;

  let deps = null;
  const contactState = {
    search: '',
    editingContactId: null,
    deviceContacts: []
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
    const savedContacts = email ? Store.loadUserContacts(email) : [];

    const addButtonHtml = `
      <button type="button" id="quickAddContactBtn" class="quick-contact-item add" title="Add Contact Member" aria-label="Add Contact Member">
        <span class="quick-contact-avatar add-circle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </span>
        <span class="quick-contact-name">Add</span>
      </button>
    `;

    if (savedContacts.length === 0 && contactState.deviceContacts.length === 0) {
      container.innerHTML = `
        ${addButtonHtml}
        <div class="quick-contacts-empty-hint">
          <span>Tap <strong>Pay Contacts</strong> or <strong>+ Add</strong> to auto-detect phone contacts or save a UPI ID.</span>
        </div>
      `;
      return;
    }

    const savedHtml = savedContacts.slice(0, 8).map((c) => {
      const firstName = String(c.name || '').trim().split(/\s+/)[0] || c.name;
      return `
        <button type="button" class="quick-contact-item" data-pay-contact-id="${UI.escapeHtml(c.id)}" title="Pay ${UI.escapeHtml(c.name)} (${UI.escapeHtml(c.upiId)})">
          <span class="quick-contact-avatar" style="background:${UI.escapeHtml(c.avatarColor || '#1d4ed8')};">${UI.escapeHtml(getInitials(c.name))}</span>
          <span class="quick-contact-name">${UI.escapeHtml(firstName)}</span>
        </button>
      `;
    });

    // Show detected mobile contacts (up to 6 total strip items) when user has mobile contacts synced
    const remainingSlots = Math.max(0, 8 - savedContacts.length);
    const detectedHtml = contactState.deviceContacts.slice(0, remainingSlots).map((dc) => {
      const firstName = String(dc.name || '').trim().split(/\s+/)[0] || dc.name;
      return `
        <button type="button" class="quick-contact-item" data-link-device-id="${UI.escapeHtml(dc.id)}" title="Link UPI ID for ${UI.escapeHtml(dc.name)} (${UI.escapeHtml(dc.phone)})">
          <span class="quick-contact-avatar device-detected">${UI.escapeHtml(getInitials(dc.name))}</span>
          <span class="quick-contact-name">${UI.escapeHtml(firstName)}</span>
        </button>
      `;
    });

    container.innerHTML = addButtonHtml + savedHtml.join('') + detectedHtml.join('');
  }

  function renderContactsModalList() {
    const listEl = document.getElementById('contactsModalList');
    const devSec = document.getElementById('deviceContactsSection');
    const devListEl = document.getElementById('deviceContactsList');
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
          <p>${contacts.length === 0 ? 'No UPI-linked contacts saved yet. Sync mobile contacts above or tap + Add Contact.' : 'No saved UPI contacts match your search.'}</p>
        </div>
      `;
    } else {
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

    // Filter out contacts whose normalized phone is already saved with a UPI ID
    if (devSec && devListEl) {
      const savedPhones = new Set(
        contacts
          .map((c) => Upi.normalizeIndianPhone(c.phone).digits10)
          .filter(Boolean)
      );
      const unlinked = contactState.deviceContacts.filter((dc) => {
        if (dc.digits10 && savedPhones.has(dc.digits10)) return false;
        if (q) {
          return `${dc.name} ${dc.phone}`.toLowerCase().includes(q);
        }
        return true;
      });

      if (unlinked.length === 0) {
        devSec.classList.add('is-hidden');
        devListEl.innerHTML = '';
      } else {
        devSec.classList.remove('is-hidden');
        devListEl.innerHTML = unlinked
          .slice(0, 40)
          .map((dc) => `
            <div class="contact-member-row detected-row" data-device-contact-id="${UI.escapeHtml(dc.id)}">
              <div class="contact-member-left">
                <span class="contact-member-avatar detected">${UI.escapeHtml(getInitials(dc.name))}</span>
                <div class="contact-member-info">
                  <strong>${UI.escapeHtml(dc.name)}</strong>
                  <span class="contact-member-upi">${UI.escapeHtml(dc.phone)}</span>
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-link-device-id="${UI.escapeHtml(dc.id)}">Link UPI &amp; Pay</button>
            </div>
          `)
          .join('');
      }
    }
  }

  function updateMobileSyncBanner() {
    const titleEl = document.getElementById('mobileContactsStatusTitle');
    const textEl = document.getElementById('mobileContactsStatusText');
    const btnEl = document.getElementById('syncMobileContactsBtn');
    if (!titleEl || !textEl || !btnEl) return;

    const count = contactState.deviceContacts.length;
    const isNative = Boolean(Upi.getNativeUpiPlugin());
    const hasWebPicker = Boolean(global.navigator && global.navigator.contacts && typeof global.navigator.contacts.select === 'function');

    if (count > 0) {
      titleEl.textContent = `${count} Mobile ${count === 1 ? 'Contact' : 'Contacts'} Detected`;
      textEl.textContent = 'Tap any detected contact below to link their UPI ID and pay.';
      btnEl.textContent = isNative ? 'Refresh Contacts' : hasWebPicker ? 'Add From Phonebook' : 'Detect Contacts';
    } else if (isNative) {
      titleEl.textContent = 'Auto-Detect Phone Contacts';
      textEl.textContent = 'Allow Contacts permission to load your Android phonebook directly.';
      btnEl.textContent = 'Detect Contacts';
    } else if (hasWebPicker) {
      titleEl.textContent = 'Pick From Mobile Phonebook';
      textEl.textContent = 'Select multiple friends or family contacts directly from your phone.';
      btnEl.textContent = 'Select Contacts';
    } else {
      titleEl.textContent = 'Import Mobile Contacts';
      textEl.textContent = 'On desktop browsers, import a .vcf contacts export or tap + Add Contact.';
      btnEl.textContent = 'Phonebook Info';
    }
  }

  function render() {
    updateMobileSyncBanner();
    renderQuickContactStrip();
    renderContactsModalList();
  }

  function toggleContactForm(show, contactObj, prefillDeviceContact) {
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
    } else if (prefillDeviceContact) {
      contactState.editingContactId = null;
      if (titleEl) titleEl.textContent = `Link UPI ID for ${prefillDeviceContact.name}`;
      form.reset();
      document.getElementById('contactNameInput').value = prefillDeviceContact.name || '';
      document.getElementById('contactPhoneInput').value = prefillDeviceContact.phone || '';
      document.getElementById('contactUpiInput').value = prefillDeviceContact.digits10 || '';
      populateContactCategories('Others');
    } else {
      contactState.editingContactId = null;
      if (titleEl) titleEl.textContent = 'Add Contact Member';
      form.reset();
      populateContactCategories('Others');
    }

    setTimeout(() => {
      const target = prefillDeviceContact ? document.getElementById('contactUpiInput') : document.getElementById('contactNameInput');
      if (target) target.focus();
    }, 60);
  }

  function openLinkDeviceContact(deviceContactId, openModalIfNeeded) {
    const dc = contactState.deviceContacts.find((c) => c.id === deviceContactId);
    if (!dc) return;

    if (openModalIfNeeded) {
      openContactsModal(false);
    }
    toggleContactForm(true, null, dc);
  }

  async function autoDetectMobileContacts(requestIfNeeded) {
    const appState = deps && deps.getState();
    const email = appState && appState.currentUser && appState.currentUser.email;
    if (!email) return;

    // 1. Android Native ContactsContract
    if (Upi.getNativeUpiPlugin()) {
      const res = await Upi.fetchNativeDeviceContacts(Boolean(requestIfNeeded));
      if (res.granted && Array.isArray(res.contacts)) {
        contactState.deviceContacts = Store.saveDeviceContactsCache(email, res.contacts);
        render();
        if (requestIfNeeded) {
          UI.showToast(`Detected ${res.contacts.length} mobile contacts`, 'success');
        }
      } else if (requestIfNeeded) {
        UI.showToast(res.error || 'Contacts permission is required to detect Android contacts.', 'warning');
      }
      return;
    }

    // 2. Web Contact Picker API (Android Chrome / Mobile PWA)
    if (global.navigator && global.navigator.contacts && typeof global.navigator.contacts.select === 'function') {
      if (!requestIfNeeded) return;
      try {
        const picked = await global.navigator.contacts.select(['name', 'tel'], { multiple: true });
        if (Array.isArray(picked) && picked.length > 0) {
          const merged = [...contactState.deviceContacts];
          const seen = new Set(merged.map((m) => `${m.name.toLowerCase()}|${m.digits10 || m.phone}`));
          picked.forEach((p, idx) => {
            const name = Array.isArray(p.name) && p.name[0] ? String(p.name[0]).trim() : '';
            const tel = Array.isArray(p.tel) && p.tel[0] ? String(p.tel[0]).trim() : '';
            if (!name || !tel) return;
            const norm = Upi.normalizeIndianPhone(tel);
            const key = `${name.toLowerCase()}|${norm.digits10 || norm.raw}`;
            if (!seen.has(key)) {
              seen.add(key);
              merged.push({
                id: `web_${norm.digits10 || Date.now()}_${idx}`,
                name,
                phone: norm.raw,
                digits10: norm.digits10
              });
            }
          });
          merged.sort((a, b) => a.name.localeCompare(b.name));
          contactState.deviceContacts = Store.saveDeviceContactsCache(email, merged);
          render();
          UI.showToast(`Imported ${picked.length} mobile ${picked.length === 1 ? 'contact' : 'contacts'}`, 'success');
        }
      } catch (_err) {
        // Picker dismissed
      }
      return;
    }

    if (requestIfNeeded) {
      UI.showToast('Use Android app, Chrome Mobile, or "Import .vcf" to auto-detect contacts.', 'info');
    }
  }

  function handleVcfFileImport(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const appState = deps && deps.getState();
    const email = appState && appState.currentUser && appState.currentUser.email;
    if (!email) return;

    const reader = new FileReader();
    reader.onload = () => {
      const parsed = Upi.parseVcardContacts(String(reader.result || ''));
      if (parsed.length === 0) {
        UI.showToast('No phone contacts found inside that .vcf file.', 'warning');
        return;
      }
      const merged = [...contactState.deviceContacts];
      const seen = new Set(merged.map((m) => `${m.name.toLowerCase()}|${m.digits10 || m.phone}`));
      parsed.forEach((c) => {
        const key = `${c.name.toLowerCase()}|${c.digits10 || c.phone}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(c);
        }
      });
      merged.sort((a, b) => a.name.localeCompare(b.name));
      contactState.deviceContacts = Store.saveDeviceContactsCache(email, merged);
      render();
      UI.showToast(`Detected ${parsed.length} contacts from .vcf`, 'success');
    };
    reader.readAsText(file);
  }

  function openContactsModal(openAddForm) {
    const appState = deps && deps.getState();
    if (!appState || !appState.currentUser) return;

    const modal = document.getElementById('contactsModalBackdrop');
    if (!modal) return;

    contactState.search = '';
    const searchEl = document.getElementById('contactSearchInput');
    if (searchEl) searchEl.value = '';

    const pickBtn = document.getElementById('pickDeviceContactBtn');
    if (pickBtn) {
      const canPick = Boolean(global.navigator && global.navigator.contacts && typeof global.navigator.contacts.select === 'function');
      pickBtn.classList.toggle('is-hidden', !canPick);
    }

    render();
    toggleContactForm(Boolean(openAddForm), null, null);

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');

    // Automatically detect Android contacts if READ_CONTACTS is already granted
    autoDetectMobileContacts(false);
  }

  function closeContactsModal() {
    const modal = document.getElementById('contactsModalBackdrop');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    toggleContactForm(false, null, null);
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
        if (tel) {
          document.getElementById('contactPhoneInput').value = tel;
          const norm = Upi.normalizeIndianPhone(tel);
          const upiInput = document.getElementById('contactUpiInput');
          if (upiInput && !upiInput.value && norm.digits10) {
            upiInput.value = norm.digits10;
          }
        }
        const upiInput = document.getElementById('contactUpiInput');
        if (upiInput) upiInput.focus();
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
    toggleContactForm(false, null, null);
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

    const syncBtn = document.getElementById('syncMobileContactsBtn');
    if (syncBtn) syncBtn.addEventListener('click', () => autoDetectMobileContacts(true));

    const vcfInput = document.getElementById('contactVcfInput');
    if (vcfInput) vcfInput.addEventListener('change', handleVcfFileImport);

    const showAddBtn = document.getElementById('showAddContactFormBtn');
    if (showAddBtn) showAddBtn.addEventListener('click', () => toggleContactForm(true, null, null));

    const cancelFormBtn = document.getElementById('cancelContactFormBtn');
    if (cancelFormBtn) cancelFormBtn.addEventListener('click', () => toggleContactForm(false, null, null));

    const pickBtn = document.getElementById('pickDeviceContactBtn');
    if (pickBtn) pickBtn.addEventListener('click', handleDeviceContactPick);

    const upiChips = document.getElementById('contactUpiHandleChips');
    if (upiChips) {
      upiChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.quick-amt-chip[data-upi-suffix]');
        if (!chip) return;
        const suffix = chip.getAttribute('data-upi-suffix');
        const upiInput = document.getElementById('contactUpiInput');
        if (!upiInput) return;
        const base = upiInput.value.trim().split('@')[0];
        if (!base) {
          const phoneVal = document.getElementById('contactPhoneInput').value;
          const norm = Upi.normalizeIndianPhone(phoneVal);
          const nameBase = document.getElementById('contactNameInput').value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          upiInput.value = `${norm.digits10 || nameBase || 'user'}${suffix}`;
        } else {
          upiInput.value = `${base}${suffix}`;
        }
        upiInput.focus();
      });
    }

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
          return;
        }
        const devBtn = e.target.closest('.quick-contact-item[data-link-device-id]');
        if (devBtn) {
          openLinkDeviceContact(devBtn.getAttribute('data-link-device-id'), true);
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
          if (target) toggleContactForm(true, target, null);
        } else if (action === 'delete') {
          Store.deleteUserContact(email, id);
          render();
          UI.showToast('Contact removed', 'info');
        }
      });
    }

    const devList = document.getElementById('deviceContactsList');
    if (devList) {
      devList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-link-device-id]');
        if (!btn) return;
        openLinkDeviceContact(btn.getAttribute('data-link-device-id'), false);
      });
    }
  }

  function onUserUnlocked() {
    const appState = deps && deps.getState();
    const email = appState && appState.currentUser && appState.currentUser.email;
    if (email) {
      contactState.deviceContacts = Store.loadDeviceContactsCache(email);
    }
    render();
    autoDetectMobileContacts(false);
  }

  function init(appDeps) {
    deps = appDeps;
    populateContactCategories('Others');
    bindContactEvents();
  }

  global.HasatzContacts = {
    init,
    render,
    onUserUnlocked,
    openContactsModal,
    closeContactsModal,
    autoDetectMobileContacts
  };
})(window);
