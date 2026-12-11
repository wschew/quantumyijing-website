(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = {
    token: sessionStorage.getItem('qyAdminToken') || '',
    page: 1, pageSize: 25, total: 0, selected: null,
    studentPage: 1, studentPageSize: 25, studentTotal: 0, selectedStudent: null,
    activeModule: 'crm',
    selectedWhatsAppPhone: '',
    selectedWhatsAppReplyMode: 'ai',
    selectedWhatsAppConversationStatus: 'open',
    whatsappInboxFilter: 'all',
    whatsappInboxStatusFilter: 'all',
    whatsappInboxFollowUpFilter: 'all',
    products: [],
    orders: [],
    payments: [],
    selectedPaymentId: 0,
    contentDrafts: [],
    selectedContentDraftId: 0
  };
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

  const api = async (path, options = {}) => {
    const headers = { ...(options.headers || {}), authorization: `Bearer ${state.token}` };
    if (options.body) headers['content-type'] = 'application/json';
    const response = await fetch(path, { ...options, headers, cache: 'no-store' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const error = new Error(body.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return response;
  };

  const filters = () => {
    const params = new URLSearchParams({ page: state.page, pageSize: state.pageSize });
    [['q','filterQ'],['status','filterStatus'],['lifecycle','filterLifecycle'],['priority','filterPriority'],['interest','filterInterest'],['source','filterSource'],['campaign','filterCampaign'],['affiliate','filterAffiliate'],['whatsappConsent','filterWhatsappConsent'],['from','filterFrom'],['to','filterTo']].forEach(([key,id]) => {
      const value = $(id).value.trim(); if (value) params.set(key, value);
    });
    return params;
  };
  const setMessage = (id, text, ok = false) => { const el = $(id); el.textContent = text; el.style.color = ok ? '#217a3d' : '#b42318'; };
  const showDashboard = () => { $('loginPanel').hidden = true; $('dashboard').hidden = false; };
  const showLogin = () => { $('dashboard').hidden = true; $('loginPanel').hidden = false; };
  const detail = (label, value, full = false) => `<div class="detail${full?' full':''}"><span>${esc(label)}</span><p>${esc(value || '—')}</p></div>`;
  const priorityClass = value => `priority-${String(value || 'Normal').toLowerCase()}`;

  function renderBars(id, rows, labelKey, valueKey = 'count') {
    const host = $(id); host.innerHTML = '';
    const max = Math.max(...rows.map(r => Number(r[valueKey] || 0)), 1);
    if (!rows.length) { host.innerHTML = '<p class="empty-state">No data yet.</p>'; return; }
    rows.forEach(row => {
      const label = row[labelKey] || 'Not specified', count = Number(row[valueKey] || 0);
      host.insertAdjacentHTML('beforeend', `<div class="bar-row"><span title="${esc(label)}">${esc(label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(5,(count/max)*100)}%"></div></div><strong>${count}</strong></div>`);
    });
  }

  function renderTasks(tasks) {
    const host = $('taskList'); host.innerHTML = '';
    if (!tasks.length) { host.innerHTML = '<div class="empty-state">No follow-ups scheduled in the next seven days.</div>'; return; }
    tasks.forEach(row => {
      const urgency = row.bucket === 'Overdue' ? ' overdue' : row.bucket === 'Today' ? ' due-today' : '';
      const next = row.next_action ? ` · ${esc(row.next_action)}` : '';
      host.insertAdjacentHTML('beforeend', `<div class="task-item${urgency}"><span class="task-dot"></span><div><strong>${esc(row.name)} <em class="priority-pill ${priorityClass(row.priority)}">${esc(row.priority)}</em></strong><span>${esc(row.bucket)} · ${esc(row.follow_up_date)} · ${esc(row.interest)}${next}${row.student_id ? ` · ${esc(row.student_id)}` : ''}</span></div><button type="button" data-open-id="${row.id}">Open</button></div>`);
    });
  }

  async function loadStats() {
    const response = await api('/api/admin?action=stats');
    const data = await response.json();
    $('statTotal').textContent = data.summary.total;
    $('statOverdue').textContent = data.summary.overdue;
    $('statDueToday').textContent = data.summary.dueToday;
    $('statUpcoming').textContent = data.summary.upcoming;
    $('statPriority').textContent = data.summary.priorityLeads;
    $('statStudents').textContent = data.summary.students;
    renderTasks(data.tasks || []);
    renderBars('lifecycleChart', data.byLifecycle || [], 'lifecycle_stage');
    renderBars('interestChart', data.byInterest || [], 'interest');
    renderBars('countryChart', data.byCountry || [], 'country');
    renderBars('monthlyChart', data.monthly || [], 'month');
  }

  async function loadRecords() {
    setMessage('dashboardMessage', 'Loading…', true);
    const response = await api(`/api/admin?action=enquiries&${filters()}`);
    const data = await response.json();
    state.total = data.total;
    const body = $('recordsBody'); body.innerHTML = '';
    data.results.forEach(row => {
      const student = row.student_id ? `<span class="student-badge">${esc(row.student_id)}</span>` : '';
      const action = row.next_action ? `<strong>${esc(row.next_action)}</strong><br>` : '';
      body.insertAdjacentHTML('beforeend', `<tr data-id="${row.id}"><td>${esc(row.submitted_date)}<br><small>${esc(row.submitted_at_malaysia)}</small></td><td><strong>${esc(row.reference)}</strong><br>${student}</td><td><strong>${esc(row.name)}</strong><br><a href="mailto:${esc(row.email)}">${esc(row.email)}</a><br><small>${esc(row.phone || '')}</small></td><td>${esc(row.interest)}</td><td><strong>${esc(row.utm_source || row.marketing_source || 'Website')}</strong><br><small>${esc(row.utm_medium || '')}</small></td><td>${esc(row.utm_campaign || row.campaign_code || '—')}<br><small>${row.affiliate_code ? `Affiliate: ${esc(row.affiliate_code)}` : ''}</small></td><td><span class="priority-pill ${priorityClass(row.priority)}">${esc(row.priority || 'Normal')}</span></td><td><span class="lifecycle ${esc(row.lifecycle_stage).replace(/\s+/g,'-')}">${esc(row.lifecycle_stage)}</span></td><td><span class="status ${esc(row.status)}">${esc(row.status)}</span></td><td>${action}${esc(row.follow_up_date || '—')}<br><small>${esc(row.contact_preference || 'Any')}</small></td><td><button class="view-button" data-open-id="${row.id}" type="button">Open</button></td></tr>`);
    });
    if (!data.results.length) body.innerHTML = '<tr><td colspan="11">No matching records.</td></tr>';
    $('recordCount').textContent = `${data.total} record${data.total === 1 ? '' : 's'}`;
    const pages = Math.max(Math.ceil(data.total / state.pageSize), 1);
    $('pageInfo').textContent = `Page ${state.page} of ${pages}`;
    $('prevPage').disabled = state.page <= 1;
    $('nextPage').disabled = state.page >= pages;
    setMessage('dashboardMessage', '', true);
  }

  async function loadAll() { await Promise.all([loadStats(), loadRecords()]); }

  function renderTimeline(rows) {
    const host = $('timeline'); host.innerHTML = '';
    if (!rows.length) { host.innerHTML = '<div class="empty-state">No activity has been recorded yet.</div>'; return; }
    rows.forEach(row => host.insertAdjacentHTML('beforeend', `<article class="timeline-item"><strong>${esc(row.activity_type)}</strong><p>${esc(row.description)}</p><time>${esc(row.activity_date)}</time></article>`));
  }

  async function openRecordById(id) {
    try {
      const response = await api(`/api/admin?action=detail&id=${id}`);
      const data = await response.json();
      const row = data.enquiry;
      state.selected = row;
      $('dialogReference').textContent = row.reference;
      $('dialogStudentId').textContent = row.student_id ? `Student ID: ${row.student_id}` : 'Lead / Prospect';
      $('recordDetails').innerHTML = detail('Name',row.name)+detail('Email',row.email)+detail('WhatsApp / Phone',row.phone)+detail('Country',row.country)+detail('Area of interest',row.interest)+detail('Submitted',row.submitted_at_malaysia)+detail('Marketing source',row.utm_source || row.marketing_source || 'Website')+detail('UTM medium',row.utm_medium)+detail('Campaign',row.utm_campaign || row.campaign_code)+detail('Affiliate code',row.affiliate_code)+detail('Landing page',row.landing_page)+detail('Referrer',row.referrer,true)+detail('Message',row.message,true);
      $('editStatus').value = row.status;
      $('editLifecycle').value = row.lifecycle_stage || 'Lead';
      $('editPriority').value = row.priority || 'Normal';
      $('editContactPreference').value = row.contact_preference || 'Any';
      $('editFollowUp').value = row.follow_up_date || '';
      $('editNextAction').value = row.next_action || '';
      $('editTags').value = row.tags || '';
      $('editNotes').value = row.notes || '';
      $('convertStudent').disabled = Boolean(row.student_id);
      $('convertStudent').textContent = row.student_id ? 'Student Created' : 'Convert to Student';
      renderTimeline(data.activities || []);
      $('activityComposer').hidden = true;
      setMessage('dialogMessage','',true);
      if (!$('recordDialog').open) $('recordDialog').showModal();
    } catch(error) { handleError(error); }
  }

  async function saveRecord() {
    if (!state.selected) return;
    try {
      await api(`/api/admin?action=update&id=${state.selected.id}`, { method:'PATCH', body:JSON.stringify({
        status:$('editStatus').value,
        lifecycleStage:$('editLifecycle').value,
        priority:$('editPriority').value,
        contactPreference:$('editContactPreference').value,
        followUpDate:$('editFollowUp').value,
        nextAction:$('editNextAction').value,
        tags:$('editTags').value,
        notes:$('editNotes').value
      }) });
      setMessage('dialogMessage','Record saved.',true);
      await Promise.all([loadAll(), openRecordById(state.selected.id)]);
    } catch(error){ setMessage('dialogMessage',error.message); }
  }

  async function quickFollowUp(days) {
    if (!state.selected) return;
    try {
      const response = await api(`/api/admin?action=quickfollowup&id=${state.selected.id}`, { method:'POST', body:JSON.stringify({ days:Number(days) }) });
      const data = await response.json();
      setMessage('dialogMessage', data.followUpDate ? `Contact logged. Next follow-up: ${data.followUpDate}` : 'Contact logged and follow-up cleared.', true);
      await Promise.all([loadAll(), openRecordById(state.selected.id)]);
    } catch(error){ setMessage('dialogMessage',error.message); }
  }

  async function convertToStudent() {
    if (!state.selected || state.selected.student_id) return;
    if (!confirm(`Convert ${state.selected.name} to a registered student?`)) return;
    try {
      const response = await api(`/api/admin?action=convert&id=${state.selected.id}`, { method:'POST' });
      const data = await response.json();
      setMessage('dialogMessage',`Student created: ${data.studentId}`,true);
      await Promise.all([loadAll(), openRecordById(state.selected.id)]);
    } catch(error){ setMessage('dialogMessage',error.message); }
  }

  async function addActivity() {
    if (!state.selected) return;
    const description = $('activityDescription').value.trim();
    if (!description) { setMessage('dialogMessage','Please enter an activity description.'); return; }
    try {
      await api(`/api/admin?action=activity&id=${state.selected.id}`, { method:'POST', body:JSON.stringify({ type:$('activityType').value, description }) });
      $('activityDescription').value = '';
      $('activityComposer').hidden = true;
      setMessage('dialogMessage','Activity added.',true);
      await Promise.all([loadStats(), openRecordById(state.selected.id)]);
    } catch(error){ setMessage('dialogMessage',error.message); }
  }


  const studentFilters = () => {
    const params = new URLSearchParams({ page: state.studentPage, pageSize: state.studentPageSize });
    [['q','studentFilterQ'],['lifecycle','studentFilterLifecycle'],['programme','studentFilterProgramme']].forEach(([key,id]) => {
      const value = $(id).value.trim(); if (value) params.set(key, value);
    });
    return params;
  };

  function switchModule(module) {
    state.activeModule = module;
    const crmMode = module === 'crm';
    const whatsappMode = module === 'whatsapp';
    const studentMode = module === 'students';
    const marketingMode = module === 'marketing';

    const contentStudioMode = module === 'contentStudio';
    const affiliateAssetsMode = module === 'affiliateAssets';
    const contentLibraryMode = module === 'contentLibrary';
    const commerceMode = module === 'commerce';
    $('crmModule').hidden = !crmMode;
    $('whatsappModule').hidden = !whatsappMode;
    $('studentsModule').hidden = !studentMode;
    $('marketingModule').hidden = !marketingMode;

    contentStudioModule.hidden = !contentStudioMode;
    $('affiliateAssetsModule').hidden = !affiliateAssetsMode;
    contentLibraryModule.hidden = !contentLibraryMode;
    $('commerceModule').hidden = !commerceMode;
    $('crmTab').classList.toggle('active', crmMode);
    $('whatsappTab').classList.toggle('active', whatsappMode);
    $('studentsTab').classList.toggle('active', studentMode);
    $('marketingTab').classList.toggle('active', marketingMode);

    contentStudioTab.classList.toggle('active', contentStudioMode);
    $('affiliateAssetsTab').classList.toggle('active', affiliateAssetsMode);
    contentLibraryTab.classList.toggle('active', contentLibraryMode);
    $('commerceTab').classList.toggle('active', commerceMode);
    if (whatsappMode) loadWhatsAppInbox().catch(error =>
      setMessage('whatsappDashboardMessage', error.message)
    );
    if (studentMode) loadStudentAll().catch(handleStudentError);
    if (contentStudioMode) {
      loadContentStudio().catch(handleContentStudioError);
    }
    if (affiliateAssetsMode) {
      loadAffiliateAssetProducts().catch(handleAffiliateAssetError);
    }
    if (contentLibraryMode) {
      loadContentLibrary().catch(handleContentLibraryError);
    }
    if (marketingMode) {
      loadMarketingStats().catch(handleMarketingError);
      loadWhatsAppMarketingCampaigns().catch(handleWhatsAppMarketingError);
    }
    if (commerceMode) loadCommerceAll().catch(handleCommerceError);
  }

  async function loadWhatsAppInbox() {
  setMessage('whatsappDashboardMessage', 'Loading...', true);

  const search =
    $('whatsappInboxSearch')?.value.trim() || '';

  const params = new URLSearchParams();
  if (search) params.set('q', search);

  if (state.whatsappInboxFilter !== 'all') {
    params.set(
      'filter',
      state.whatsappInboxFilter
    );
  }

  if (state.whatsappInboxStatusFilter !== 'all') {
    params.set(
      'status',
      state.whatsappInboxStatusFilter
    );
  }

  if (state.whatsappInboxFollowUpFilter !== 'all') {
    params.set(
      'followup',
      state.whatsappInboxFollowUpFilter
    );
  }

  const endpoint =
    `/api/admin/whatsapp-inbox${params.toString() ? `?${params}` : ''}`;

  const response = await api(endpoint);
  const data = await response.json();
  const conversations = data.conversations || [];

  $('whatsappConversationCount').textContent =
    `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`;

  const container = $('whatsappInboxContent');

  if (!conversations.length) {
    container.innerHTML =
      '<p>No WhatsApp conversations found.</p>';

    setMessage('whatsappDashboardMessage', '');
    return;
  }

  container.innerHTML = conversations.map(row => {
    const name =
      row.whatsapp_name ||
      row.crm_name ||
      row.sender_wa_id ||
      'Unknown';

    const crm = row.enquiry_id
      ? `CRM #${esc(row.enquiry_id)}${row.crm_reference ? ` · ${esc(row.crm_reference)}` : ''}`
      : 'Not linked to CRM';

    const replyMode =
      row.reply_mode === 'manual'
        ? 'manual'
        : 'ai';

    const replyModeLabel =
      replyMode === 'manual'
        ? 'Manual'
        : 'AI Auto';

    const conversationStatus =
      ['follow_up', 'closed'].includes(row.conversation_status)
        ? row.conversation_status
        : 'open';

    const conversationStatusLabel =
      conversationStatus === 'follow_up'
        ? 'Follow Up'
        : conversationStatus === 'closed'
          ? 'Closed'
          : 'Open';

    const followUpDate =
      String(row.crm_follow_up_date || '').trim();

    const nextAction =
      String(row.crm_next_action || '').trim();

    const followUpIndicator =
      followUpDate || nextAction
        ? `
          <p class="whatsapp-follow-up-indicator">
            <strong>Follow-up${followUpDate ? ` · ${esc(followUpDate)}` : ''}</strong>
            ${nextAction ? `<br><small>${esc(nextAction)}</small>` : ''}
          </p>
        `
        : '';

    const unreadCount =
      Math.max(0, Number(row.unread_count) || 0);

    const unreadLabel =
      unreadCount > 0
        ? `NEW · ${unreadCount}`
        : '';

    const fullLastMessage =
      row.last_message || 'No message text';

    const lastMessage =
      fullLastMessage.length > 120
        ? `${fullLastMessage.slice(0, 120).trim()}…`
        : fullLastMessage;

    return `
      <article
        class="panel whatsapp-conversation-card"
        data-whatsapp-phone="${esc(row.sender_wa_id || '')}"
        role="button"
        tabindex="0"
      >
        <div class="panel-heading">
          <div>
            <h3>${esc(name)}</h3>
            <p>+${esc(row.sender_wa_id || '')}</p>
          </div>
          <div class="whatsapp-card-status">
            ${unreadCount > 0 ? `
              <span class="whatsapp-unread-badge">
                ${esc(unreadLabel)}
              </span>
            ` : ''}
            <span class="whatsapp-mode-badge whatsapp-mode-${replyMode}">
              ${replyModeLabel}
            </span>
            <span class="whatsapp-mode-badge">
              ${esc(conversationStatusLabel)}
            </span>
            <strong>${esc(crm)}</strong>
          </div>
        </div>

        <p>${esc(lastMessage)}</p>

        ${followUpIndicator}

        <p>
          <small>
            ${esc(row.message_count || 0)} messages
            · ${esc(row.last_direction || '')}
          </small>
        </p>
      </article>
    `;
  }).join('');

  setMessage('whatsappDashboardMessage', '');
}

function showWhatsAppConversationList() {
  state.selectedWhatsAppPhone = '';
  state.selectedWhatsAppReplyMode = 'ai';
  state.selectedWhatsAppConversationStatus = 'open';

  if ($('whatsappManualReplyMessage')) {
    $('whatsappManualReplyMessage').value = '';
    updateWhatsAppManualReplyCount();
  }

  $('whatsappConversationPanel').hidden = true;
  $('whatsappInboxContent').hidden = false;
}

function renderWhatsAppReplyMode(mode) {
  const normalized =
    mode === 'manual' ? 'manual' : 'ai';

  state.selectedWhatsAppReplyMode = normalized;

  const aiButton = $('whatsappReplyModeAi');
  const manualButton = $('whatsappReplyModeManual');
  const status = $('whatsappReplyModeStatus');

  aiButton.classList.toggle(
    'active',
    normalized === 'ai'
  );

  manualButton.classList.toggle(
    'active',
    normalized === 'manual'
  );

  aiButton.setAttribute(
    'aria-pressed',
    normalized === 'ai' ? 'true' : 'false'
  );

  manualButton.setAttribute(
    'aria-pressed',
    normalized === 'manual' ? 'true' : 'false'
  );

  status.textContent =
    normalized === 'manual'
      ? 'Manual — automatic AI replies are paused.'
      : 'AI Auto — Academy AI replies automatically.';

  renderWhatsAppManualReplyComposer();
}

function renderWhatsAppConversationStatus(status) {
  const normalized =
    ['follow_up', 'closed'].includes(status)
      ? status
      : 'open';

  state.selectedWhatsAppConversationStatus = normalized;

  const buttons = {
    open: $('whatsappConversationStatusOpen'),
    follow_up: $('whatsappConversationStatusFollowUp'),
    closed: $('whatsappConversationStatusClosed')
  };

  Object.entries(buttons).forEach(([value, button]) => {
    if (!button) return;
    const active = value === normalized;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const statusText = $('whatsappConversationStatusText');
  if (statusText) {
    statusText.textContent =
      normalized === 'follow_up'
        ? 'Follow Up — this conversation needs further action.'
        : normalized === 'closed'
          ? 'Closed — no current follow-up is required.'
          : 'Open — this conversation is active.';
  }
}

async function updateWhatsAppConversationStatus(status) {
  const phone = state.selectedWhatsAppPhone;

  if (!phone) {
    throw new Error('No WhatsApp conversation selected.');
  }

  if (!['open', 'follow_up', 'closed'].includes(status)) {
    throw new Error('Invalid WhatsApp conversation status.');
  }

  const buttons = [
    $('whatsappConversationStatusOpen'),
    $('whatsappConversationStatusFollowUp'),
    $('whatsappConversationStatusClosed')
  ].filter(Boolean);

  buttons.forEach(button => {
    button.disabled = true;
  });

  setMessage(
    'whatsappDashboardMessage',
    'Updating conversation status...',
    true
  );

  try {
    const response = await api(
      '/api/admin/whatsapp-inbox',
      {
        method: 'POST',
        body: JSON.stringify({
          phone,
          action: 'set_status',
          conversation_status: status
        })
      }
    );

    const data = await response.json();

    renderWhatsAppConversationStatus(
      data.conversation_status
    );

    setMessage(
      'whatsappDashboardMessage',
      data.conversation_status === 'follow_up'
        ? 'Conversation marked for follow-up.'
        : data.conversation_status === 'closed'
          ? 'Conversation closed.'
          : 'Conversation reopened.',
      true
    );
  } finally {
    buttons.forEach(button => {
      button.disabled = false;
    });
  }
}

function renderWhatsAppFollowUp(enquiry) {
  const dateInput = $('whatsappFollowUpDate');
  const nextActionInput = $('whatsappFollowUpNextAction');
  const saveButton = $('whatsappFollowUpSave');
  const help = $('whatsappFollowUpHelp');
  const status = $('whatsappFollowUpStatus');

  if (!dateInput || !nextActionInput || !saveButton || !help || !status) {
    return;
  }

  const linked = Boolean(enquiry?.id);

  dateInput.value = linked
    ? String(enquiry.follow_up_date || '')
    : '';

  nextActionInput.value = linked
    ? String(enquiry.next_action || '')
    : '';

  dateInput.disabled = !linked;
  nextActionInput.disabled = !linked;
  saveButton.disabled = !linked;

  help.textContent = linked
    ? `Linked to CRM #${enquiry.id}${enquiry.reference ? ` · ${enquiry.reference}` : ''}.`
    : 'This WhatsApp conversation is not linked to CRM.';

  status.textContent = '';
}

async function saveWhatsAppFollowUp() {
  const phone = state.selectedWhatsAppPhone;
  const dateInput = $('whatsappFollowUpDate');
  const nextActionInput = $('whatsappFollowUpNextAction');
  const saveButton = $('whatsappFollowUpSave');
  const status = $('whatsappFollowUpStatus');

  if (!phone) {
    throw new Error('No WhatsApp conversation selected.');
  }

  if (!dateInput || !nextActionInput || !saveButton || !status) {
    throw new Error('WhatsApp follow-up controls are unavailable.');
  }

  const followUpDate = dateInput.value;
  const nextAction = nextActionInput.value.trim();

  saveButton.disabled = true;
  saveButton.textContent = 'Saving...';
  status.textContent = 'Saving follow-up...';

  try {
    const response = await api(
      '/api/admin/whatsapp-inbox',
      {
        method: 'POST',
        body: JSON.stringify({
          phone,
          action: 'set_follow_up',
          follow_up_date: followUpDate,
          next_action: nextAction
        })
      }
    );

    const data = await response.json();

    await loadWhatsAppConversation(phone);

    const refreshedStatus = $('whatsappFollowUpStatus');
    if (refreshedStatus) {
      refreshedStatus.textContent = data.changed
        ? 'Follow-up saved to CRM.'
        : 'No follow-up changes to save.';
    }

    setMessage(
      'whatsappDashboardMessage',
      data.changed
        ? 'CRM follow-up saved.'
        : 'CRM follow-up is unchanged.',
      true
    );
  } finally {
    saveButton.textContent = 'Save Follow-up';

    if (!saveButton.disabled) {
      return;
    }

    saveButton.disabled = false;
  }
}

function renderWhatsAppManualReplyComposer() {
  const textarea = $('whatsappManualReplyMessage');
  const sendButton = $('whatsappManualReplySend');
  const help = $('whatsappManualReplyHelp');

  if (!textarea || !sendButton || !help) return;

  const manual =
    state.selectedWhatsAppReplyMode === 'manual' &&
    Boolean(state.selectedWhatsAppPhone);

  textarea.disabled = !manual;
  sendButton.disabled = !manual || !textarea.value.trim();
  help.textContent = manual
    ? 'Staff reply is enabled. Automatic AI replies are paused for this conversation.'
    : 'Switch to Manual mode to send a staff reply.';
}

function updateWhatsAppManualReplyCount() {
  const textarea = $('whatsappManualReplyMessage');
  const count = $('whatsappManualReplyCount');
  if (!textarea || !count) return;
  count.textContent = `${textarea.value.length} / 4096`;
  renderWhatsAppManualReplyComposer();
}

async function sendWhatsAppManualReply() {
  const phone = state.selectedWhatsAppPhone;
  const textarea = $('whatsappManualReplyMessage');
  const sendButton = $('whatsappManualReplySend');
  const message = textarea?.value.trim() || '';

  if (!phone) throw new Error('No WhatsApp conversation selected.');
  if (state.selectedWhatsAppReplyMode !== 'manual') {
    throw new Error('Switch this conversation to Manual mode before sending a staff reply.');
  }
  if (!message) throw new Error('Please enter a WhatsApp reply.');

  textarea.disabled = true;
  sendButton.disabled = true;
  sendButton.textContent = 'Sending...';
  setMessage('whatsappDashboardMessage', 'Sending WhatsApp reply...', true);

  try {
    await api('/api/admin/whatsapp-reply', {
      method: 'POST',
      body: JSON.stringify({ phone, message })
    });

    textarea.value = '';
    updateWhatsAppManualReplyCount();
    await loadWhatsAppConversation(phone);
    setMessage('whatsappDashboardMessage', 'WhatsApp reply sent and saved.', true);
  } finally {
    sendButton.textContent = 'Send Reply';
    renderWhatsAppManualReplyComposer();
  }
}

async function updateWhatsAppReplyMode(mode) {
  const phone =
    state.selectedWhatsAppPhone;

  if (!phone) {
    throw new Error(
      'No WhatsApp conversation selected.'
    );
  }

  if (mode !== 'ai' && mode !== 'manual') {
    throw new Error(
      'Invalid WhatsApp reply mode.'
    );
  }

  const aiButton = $('whatsappReplyModeAi');
  const manualButton = $('whatsappReplyModeManual');

  aiButton.disabled = true;
  manualButton.disabled = true;

  setMessage(
    'whatsappDashboardMessage',
    'Updating reply mode...',
    true
  );

  try {
    const response = await api(
      '/api/admin/whatsapp-inbox',
      {
        method: 'POST',
        body: JSON.stringify({
          phone,
          reply_mode: mode
        })
      }
    );

    const data = await response.json();

    renderWhatsAppReplyMode(
      data.reply_mode
    );

    setMessage(
      'whatsappDashboardMessage',
      data.reply_mode === 'manual'
        ? 'Manual mode enabled. Automatic AI replies are paused.'
        : 'AI Auto mode enabled.',
      true
    );
  } finally {
    aiButton.disabled = false;
    manualButton.disabled = false;
  }
}

async function loadWhatsAppConversation(phone) {
  const cleanPhone = String(phone || '').replace(/\D/g, '');

  if (!cleanPhone) {
    throw new Error('Invalid WhatsApp number.');
  }

  setMessage(
    'whatsappDashboardMessage',
    'Loading conversation...',
    true
  );

  const response = await api(
    `/api/admin/whatsapp-inbox?phone=${encodeURIComponent(cleanPhone)}`
  );

  const data = await response.json();
  const conversation = data.conversation;

  if (!conversation) {
    throw new Error('WhatsApp conversation not found.');
  }

  const markReadResponse = await api(
    '/api/admin/whatsapp-inbox',
    {
      method: 'POST',
      body: JSON.stringify({
        phone: cleanPhone,
        action: 'mark_read'
      })
    }
  );

  if (!markReadResponse.ok) {
    console.warn(
      'Unable to mark WhatsApp conversation as read.'
    );
  }

  const name =
    conversation.whatsapp_name ||
    conversation.enquiry?.name ||
    conversation.sender_wa_id ||
    'WhatsApp Conversation';

  $('whatsappConversationName').textContent = name;

  $('whatsappConversationMeta').textContent =
    `+${conversation.sender_wa_id || ''} · ${conversation.message_count || 0} messages`;

  state.selectedWhatsAppPhone =
    conversation.sender_wa_id || cleanPhone;

  if ($('whatsappManualReplyMessage')) {
    $('whatsappManualReplyMessage').value = '';
    updateWhatsAppManualReplyCount();
  }

  renderWhatsAppReplyMode(
    conversation.reply_mode
  );

  renderWhatsAppConversationStatus(
    conversation.conversation_status
  );

  const enquiry = conversation.enquiry;

  renderWhatsAppFollowUp(enquiry);

  $('whatsappConversationCrm').innerHTML = enquiry
    ? `
      <p>
        <strong>CRM:</strong>
        #${esc(enquiry.id)}
        ${enquiry.reference ? ` · ${esc(enquiry.reference)}` : ''}
        ${enquiry.name ? ` · ${esc(enquiry.name)}` : ''}
      </p>
    `
    : '<p><strong>CRM:</strong> Not linked to CRM</p>';

  const messages = conversation.messages || [];

  $('whatsappConversationMessages').innerHTML = messages.length
    ? messages.map(message => {
        const direction =
          message.direction === 'outbound'
            ? 'QY Academy'
            : (message.sender_name || name);

        const text =
          message.message_text ||
          `[${message.message_type || 'message'}]`;

        const timestamp =
          message.received_at ||
          message.message_timestamp ||
          '';

        const messageClass =
          message.direction === 'outbound'
            ? 'whatsapp-message whatsapp-outbound'
            : 'whatsapp-message whatsapp-inbound';

        return `
          <article class="${messageClass}">
            <div class="whatsapp-message-header">
              <strong>${esc(direction)}</strong>
              <small>${esc(timestamp)}</small>
            </div>
            <p>${esc(text)}</p>
          </article>
        `;
      }).join('')
    : '<p>No messages found in this conversation.</p>';

  $('whatsappInboxContent').hidden = true;
  $('whatsappConversationPanel').hidden = false;

  setMessage('whatsappDashboardMessage', '');
}

  async function whatsappMarketingApi(body) {
    const response = await api('/api/admin/whatsapp-marketing-campaigns', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(body || {})
    });

    const data = await response.json();

    if (!response.ok || data.ok === false) {
      const error = new Error(
        data.error ||
        data.result?.error ||
        'WhatsApp marketing request failed'
      );
      error.status = response.status;
      throw error;
    }

    return data;
  }

  function formatMYTDateTime(value) {
    if (!value) return '—';

    const raw = String(value).trim();

    // D1/SQLite CURRENT_TIMESTAMP is UTC but normally has no timezone suffix.
    const utcValue =
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
        ? raw.replace(' ', 'T') + 'Z'
        : raw;

    const date = new Date(utcValue);

    if (Number.isNaN(date.getTime())) {
      return raw;
    }

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(date);

    const get = type =>
      parts.find(part => part.type === type)?.value || '';

    return (
      get('year') + '-' +
      get('month') + '-' +
      get('day') + ' ' +
      get('hour') + ':' +
      get('minute') + ':' +
      get('second') + ' MYT'
    );
  }

  function whatsappMarketingStatusActions(campaign) {
    const id = Number(campaign.id);
    const status = campaign.status || '';

    const button = (action, label, className = 'view-button') =>
      `<button class="${className}"
        type="button"
        data-wa-marketing-action="${action}"
        data-campaign-id="${id}">${label}</button>`;

    if (status === 'Draft') {
      return [
        button('preview', 'Preview Audience'),
        button('generate', 'Generate Recipients'),
        button('mark_ready', 'Mark Ready'),
        button('cancel_campaign', 'Cancel')
      ].join(' ');
    }

    if (status === 'Ready') {
      return [
        button('start_campaign', 'Start'),
        button('cancel_campaign', 'Cancel')
      ].join(' ');
    }

    if (status === 'Sending') {
      return [
        button('send_batch', 'Send 1'),
        button('pause_campaign', 'Pause'),
        button('complete_campaign', 'Complete'),
        button('cancel_campaign', 'Cancel')
      ].join(' ');
    }

    if (status === 'Paused') {
      return button('resume_campaign', 'Resume');
    }

    return '<small>—</small>';
  }

  function renderWhatsAppMarketingAnalytics(campaigns) {
    const rows = Array.isArray(campaigns) ? campaigns : [];

    const totals = rows.reduce((summary, campaign) => {
      summary.recipients += Number(campaign.total_recipients || 0);
      summary.sent += Number(campaign.sent_count || 0);
      summary.skipped += Number(campaign.skipped_count || 0);
      summary.failed += Number(campaign.failed_count || 0);

      if (campaign.status === 'Completed') {
        summary.completed += 1;
      }

      return summary;
    }, {
      recipients: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
      completed: 0
    });

    const rate = value =>
      totals.recipients > 0
        ? ((value / totals.recipients) * 100).toFixed(1) + '%'
        : '—';

    $('waMarketingStatCampaigns').textContent = rows.length;
    $('waMarketingStatCompleted').textContent = totals.completed;
    $('waMarketingStatRecipients').textContent = totals.recipients;
    $('waMarketingStatSendRate').textContent = rate(totals.sent);
    $('waMarketingStatSkipRate').textContent = rate(totals.skipped);
    $('waMarketingStatFailureRate').textContent = rate(totals.failed);
  }

  function parseWhatsAppMarketingUtc(value) {
    if (!value) return null;

    const raw = String(value).trim();

    const utcValue =
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
        ? raw.replace(' ', 'T') + 'Z'
        : raw;

    const date = new Date(utcValue);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  function whatsappMarketingSendRate(campaign) {
    const recipients = Math.max(
      0,
      Number(campaign.total_recipients || 0)
    );

    const sent = Math.max(
      0,
      Number(campaign.sent_count || 0)
    );

    if (!recipients) return '—';

    return ((sent / recipients) * 100).toFixed(1) + '%';
  }

  function whatsappMarketingDuration(campaign) {
    const start = parseWhatsAppMarketingUtc(campaign.started_at);

    if (!start) return '—';

    let end = parseWhatsAppMarketingUtc(campaign.completed_at);

    if (!end) {
      const status = String(campaign.status || '');

      if (status !== 'Sending' && status !== 'Paused') {
        return '—';
      }

      end = new Date();
    }

    const milliseconds = end.getTime() - start.getTime();

    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      return '—';
    }

    const totalSeconds = Math.floor(milliseconds / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (days > 0) {
      return days + 'd ' + hours + 'h ' + minutes + 'm';
    }

    if (hours > 0) {
      return hours + 'h ' + minutes + 'm';
    }

    if (minutes > 0) {
      return minutes + 'm ' + seconds + 's';
    }

    return seconds + 's';
  }

  function renderWhatsAppMarketingCampaigns(campaigns) {
    const body = $('whatsappMarketingCampaignBody');

    if (!body) return;

    body.innerHTML = '';

    if (!campaigns.length) {
      body.innerHTML =
        '<tr><td colspan="11">No WhatsApp marketing campaigns yet.</td></tr>';
      return;
    }

    campaigns.forEach(campaign => {
      body.insertAdjacentHTML('beforeend', `
        <tr>
          <td>
            <strong>${esc(campaign.name || '')}</strong><br>
            <small>${esc(campaign.campaign_code || '')}</small>
          </td>
          <td><strong>${esc(campaign.status || '')}</strong></td>
          <td>
            ${esc(campaign.template_name || '—')}<br>
            <small>${esc(campaign.template_language || campaign.language || '')}</small>
          </td>
          <td>${Number(campaign.total_recipients || 0)}</td>
          <td>${Number(campaign.sent_count || 0)}</td>
          <td>${Number(campaign.skipped_count || 0)}</td>
          <td>${Number(campaign.failed_count || 0)}</td>
          <td>${esc(whatsappMarketingSendRate(campaign))}</td>
          <td>${esc(whatsappMarketingDuration(campaign))}</td>
          <td>${esc(formatMYTDateTime(campaign.created_at))}</td>
          <td class="actions-cell">
            ${whatsappMarketingStatusActions(campaign)}
          </td>
        </tr>
      `);
    });
  }

  async function loadWhatsAppMarketingCampaigns() {
    setMessage('whatsappMarketingMessage', 'Loading campaigns...', true);

    const response =
      await api('/api/admin/whatsapp-marketing-campaigns');

    const data = await response.json();

    if (!response.ok || data.ok === false) {
      const error = new Error(
        data.error || 'Unable to load WhatsApp marketing campaigns'
      );
      error.status = response.status;
      throw error;
    }

    const campaigns = data.campaigns || [];
    renderWhatsAppMarketingAnalytics(campaigns);
    renderWhatsAppMarketingCampaigns(campaigns);
    setMessage('whatsappMarketingMessage', '', true);
  }

  async function createWhatsAppMarketingCampaign(event) {
    event.preventDefault();

    const campaignCode =
      $('whatsappMarketingCampaignCode').value.trim();

    const name =
      $('whatsappMarketingCampaignName').value.trim();

    const language =
      $('whatsappMarketingLanguage').value;

    const templateName =
      $('whatsappMarketingTemplateName').value.trim();

    const templateLanguage =
      $('whatsappMarketingTemplateLanguage').value.trim();

    setMessage(
      'whatsappMarketingMessage',
      'Creating draft campaign...',
      true
    );

    const response =
      await api('/api/admin/whatsapp-marketing-campaigns', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          campaign_code: campaignCode,
          name,
          language,
          template_name: templateName,
          template_language: templateLanguage,
          audience_filters: {
            whatsappConsent: 'opted_in'
          }
        })
      });

    const data = await response.json();

    if (!response.ok || data.ok === false) {
      const error = new Error(
        data.error || 'Unable to create campaign'
      );
      error.status = response.status;
      throw error;
    }

    $('whatsappMarketingCreateForm').reset();
    $('whatsappMarketingLanguage').value = 'en';
    $('whatsappMarketingTemplateLanguage').value = 'en';

    setMessage(
      'whatsappMarketingMessage',
      'Draft campaign created successfully.',
      true
    );

    await loadWhatsAppMarketingCampaigns();
  }

  async function handleWhatsAppMarketingTableClick(event) {
    const button =
      event.target.closest('[data-wa-marketing-action]');

    if (!button) return;

    const action =
      button.dataset.waMarketingAction;

    const campaignId =
      Number(button.dataset.campaignId || 0);

    if (!campaignId) return;

    const lifecycleActions = new Set([
      'mark_ready',
      'start_campaign',
      'pause_campaign',
      'resume_campaign',
      'complete_campaign',
      'cancel_campaign'
    ]);

    if (lifecycleActions.has(action)) {
      const labels = {
        mark_ready: 'Mark this campaign Ready?',
        start_campaign: 'Start this campaign?',
        pause_campaign: 'Pause this campaign?',
        resume_campaign: 'Resume this campaign?',
        complete_campaign: 'Mark this campaign Completed?',
        cancel_campaign: 'Cancel this campaign? This campaign cannot be resumed after cancellation.'
      };

      if (!window.confirm(labels[action])) return;

      setMessage(
        'whatsappMarketingMessage',
        'Updating campaign...',
        true
      );

      await whatsappMarketingApi({
        action,
        campaign_id: campaignId
      });

      await loadWhatsAppMarketingCampaigns();
      return;
    }

    if (action === 'send_batch') {
      const confirmed = window.confirm(
        'Send the next eligible WhatsApp marketing recipient? ' +
        'Consent will be checked again immediately before sending.'
      );

      if (!confirmed) return;

      setMessage(
        'whatsappMarketingMessage',
        'Sending controlled batch of 1...',
        true
      );

      const data = await whatsappMarketingApi({
        action: 'send_batch',
        campaign_id: campaignId,
        limit: 1
      });

      const result = data.result || {};

      const selected =
        Number(
          result.selected_count ??
          result.selected ??
          0
        );

      const sent =
        Number(
          result.sent_count ??
          result.sent ??
          0
        );

      setMessage(
        'whatsappMarketingMessage',
        'Batch finished. Selected: ' +
          selected +
          ', sent: ' +
          sent +
          '.',
        true
      );

      await loadWhatsAppMarketingCampaigns();
      return;
    }

    if (action === 'preview') {
      setMessage(
        'whatsappMarketingMessage',
        'Previewing eligible audience...',
        true
      );

      const data = await whatsappMarketingApi({
        action: 'preview_audience',
        campaign_id: campaignId
      });

      const counts = data.preview?.counts || {};

      const eligible =
        Number(
          counts.eligible_unique_recipients || 0
        );

      const total =
        Number(
          counts.crm_candidates || 0
        );

      const noPhone =
        Number(
          counts.excluded_no_phone || 0
        );

      const notOptedIn =
        Number(
          counts.excluded_not_opted_in || 0
        );

      const duplicate =
        Number(
          counts.excluded_duplicate_contact || 0
        );

      const excluded =
        noPhone + notOptedIn + duplicate;

      const message =
        'Audience Preview\n\n' +
        'CRM candidates: ' + total +
        '\nEligible recipients: ' + eligible +
        '\nExcluded: ' + excluded +
        '\n  No phone: ' + noPhone +
        '\n  Not opted in: ' + notOptedIn +
        '\n  Duplicate contact: ' + duplicate;

      setMessage(
        'whatsappMarketingMessage',
        'Audience preview: ' +
          eligible +
          ' eligible contact(s).',
        true
      );

      window.alert(message);

      return;
    }

    if (action === 'generate') {
      const confirmed = window.confirm(
        'Generate the recipient ledger for this campaign? ' +
        'Only contacts with current explicit WhatsApp marketing consent will be included.'
      );

      if (!confirmed) return;

      setMessage(
        'whatsappMarketingMessage',
        'Generating recipients...',
        true
      );

      const data = await whatsappMarketingApi({
        action: 'generate_recipients',
        campaign_id: campaignId
      });

      const count =
        Number(data.generation?.generated_count || 0);

      setMessage(
        'whatsappMarketingMessage',
        'Recipient generation complete: ' +
          count +
          ' recipient(s).',
        true
      );

      await loadWhatsAppMarketingCampaigns();
    }
  }

  function handleWhatsAppMarketingError(error) {
    if (error.status === 401) {
      sessionStorage.removeItem('qyAdminToken');
      showLogin();
      setMessage(
        'loginMessage',
        'Your session is not authorized. Please log in again.'
      );
      return;
    }

    setMessage(
      'whatsappMarketingMessage',
      error.message || 'WhatsApp marketing operation failed.'
    );
  }
  function contentStudioStatusLabel(status) {
    const value = String(status || 'draft');

    if (value === 'approved') return 'Approved';
    if (value === 'archived') return 'Archived';

    return 'Draft';
  }


  function contentLibraryStatusLabel(value) {
    if (value === 'approved') return 'Approved';
    if (value === 'archived') return 'Archived';
    return value || '';
  }


  function contentLibraryFilters() {
    const params = new URLSearchParams();

    params.set(
      'status',
      $('contentLibraryStatus').value || 'approved'
    );

    [
      ['search','contentLibrarySearch'],
      ['content_type','contentLibraryType'],
      ['language','contentLibraryLanguage'],
      ['platform','contentLibraryPlatform'],
      ['objective','contentLibraryObjective'],
      ['tone','contentLibraryTone']
    ].forEach(([key,id]) => {

      const value =
        $(id).value.trim();

      if (value) {
        params.set(
          key,
          value
        );
      }

    });

    return params;
  }


  function renderContentLibraryItems(rows) {
    const items =
      Array.isArray(rows)
        ? rows
        : [];

    const body =
      $('contentLibraryBody');

    body.innerHTML = '';

    if (!items.length) {

      body.innerHTML =
        '<tr><td colspan="8">No Content Library items match these filters.</td></tr>';

      $('contentLibraryCount').textContent =
        '0 items';

      return;
    }

    items.forEach(item => {

      body.insertAdjacentHTML(
        'beforeend',
        `
          <tr>
            <td>${esc(item.id)}</td>

            <td>
              <strong>${esc(item.title || 'Untitled')}</strong>
            </td>

            <td>${esc(item.content_type || '')}</td>
            <td>${esc(item.language || '')}</td>
            <td>${esc(item.platform || '')}</td>
            <td>${esc(item.objective || '')}</td>

            <td>
              ${esc(contentLibraryStatusLabel(item.status))}
            </td>

            <td>
              <button
                type="button"
                class="view-button"
                data-content-library-id="${esc(item.id)}"
              >
                Open
              </button>
            </td>
          </tr>
        `
      );

    });

    $('contentLibraryCount').textContent =
      `${items.length} item${
        items.length === 1 ? '' : 's'
      }`;
  }


  function renderContentLibraryAudit(events) {
    const timeline =
      $('contentLibraryAuditTimeline');

    const rows =
      Array.isArray(events)
        ? events
        : [];

    timeline.innerHTML = '';

    if (!rows.length) {

      timeline.innerHTML =
        '<p>No audit events recorded.</p>';

      return;
    }

    rows.forEach(event => {

      timeline.insertAdjacentHTML(
        'beforeend',
        `
          <div class="timeline-item">
            <strong>${esc(event.event_type || '')}</strong>
            <span>${esc(event.event_at || '')}</span>
            <p>${esc(event.notes || '')}</p>
          </div>
        `
      );

    });
  }


  async function loadContentLibrary() {

    setMessage(
      'contentLibraryListMessage',
      'Loading Content Library...',
      true
    );

    const params =
      contentLibraryFilters();

    const response =
      await api(
        `/api/admin/content-library?${params.toString()}`
      );

    const data =
      await response.json();

    renderContentLibraryItems(
      data.items || []
    );

    setMessage(
      'contentLibraryListMessage',
      '',
      true
    );
  }


  function closeContentLibraryDetail() {

    const panel =
      $('contentLibraryDetailPanel');

    panel.hidden = true;

    delete panel.dataset.itemId;
    delete panel.dataset.status;

    $('contentLibraryDetailContent').value = '';
    $('contentLibraryAuditTimeline').innerHTML = '';

    setMessage(
      'contentLibraryDetailMessage',
      '',
      true
    );
  }


  async function openContentLibraryItem(id) {

    const itemId =
      Number(id);

    if (!Number.isInteger(itemId) || itemId <= 0) {
      throw new Error(
        'Invalid Content Library item.'
      );
    }

    const response =
      await api(
        `/api/admin/content-library?id=${encodeURIComponent(itemId)}`
      );

    const data =
      await response.json();

    const item =
      data.item;

    if (!item) {
      throw new Error(
        'Content Library item not found.'
      );
    }

    const panel =
      $('contentLibraryDetailPanel');

    panel.dataset.itemId =
      String(item.id);

    panel.dataset.status =
      item.status || '';

    $('contentLibraryDetailTitle').textContent =
      item.title || 'Untitled';

    $('contentLibraryDetailStatus').textContent =
      contentLibraryStatusLabel(
        item.status
      );

    $('contentLibraryDetailContent').value =
      item.content || '';

    $('contentLibraryDetailMeta').innerHTML =
      `
        <p><strong>ID:</strong> ${esc(item.id)}</p>
        <p><strong>Content type:</strong> ${esc(item.content_type || '')}</p>
        <p><strong>Language:</strong> ${esc(item.language || '')}</p>
        <p><strong>Audience:</strong> ${esc(item.audience || '')}</p>
        <p><strong>Objective:</strong> ${esc(item.objective || '')}</p>
        <p><strong>Tone:</strong> ${esc(item.tone || '')}</p>
        <p><strong>Platform:</strong> ${esc(item.platform || '')}</p>
        <p><strong>Output length:</strong> ${esc(item.output_length || '')}</p>
        <p><strong>CTA:</strong> ${esc(item.cta || '')}</p>
        <p><strong>Source type:</strong> ${esc(item.source_type || '')}</p>
        <p><strong>Source reference:</strong> ${esc(item.source_reference || '')}</p>
        <p><strong>Model:</strong> ${esc(item.model || '')}</p>
        <p><strong>Approved at:</strong> ${esc(item.approved_at || '')}</p>
        <p><strong>Updated at:</strong> ${esc(item.updated_at || '')}</p>
      `;

    const archived =
      item.status === 'archived';

    $('contentLibraryArchiveButton').hidden =
      archived;

    $('contentLibraryRestoreButton').hidden =
      !archived;

    renderContentLibraryAudit(
      data.events || []
    );

    panel.hidden = false;

    setMessage(
      'contentLibraryDetailMessage',
      '',
      true
    );

    panel.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }


  async function copyContentLibraryContent() {

    const text =
      $('contentLibraryDetailContent').value || '';

    if (!text) {

      setMessage(
        'contentLibraryDetailMessage',
        'There is no content to copy.'
      );

      return;
    }

    try {

      if (
        navigator.clipboard &&
        navigator.clipboard.writeText
      ) {

        await navigator.clipboard.writeText(
          text
        );

      }
      else {

        const textarea =
          document.createElement('textarea');

        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';

        document.body.appendChild(
          textarea
        );

        textarea.select();

        document.execCommand(
          'copy'
        );

        textarea.remove();
      }

      setMessage(
        'contentLibraryDetailMessage',
        'Content copied.',
        true
      );

    }
    catch {

      setMessage(
        'contentLibraryDetailMessage',
        'Unable to copy content automatically.'
      );

    }
  }


  async function updateContentLibraryStatus(action) {

    const panel =
      $('contentLibraryDetailPanel');

    const id =
      Number(
        panel.dataset.itemId || 0
      );

    if (!id) {
      throw new Error(
        'No Content Library item selected.'
      );
    }

    if (
      action !== 'archive' &&
      action !== 'restore'
    ) {
      throw new Error(
        'Invalid Content Library action.'
      );
    }

    const verb =
      action === 'archive'
        ? 'Archive'
        : 'Restore';

    if (
      !window.confirm(
        `${verb} this Content Library item?`
      )
    ) {
      return;
    }

    const response =
      await api(
        '/api/admin/content-library',
        {
          method: 'PATCH',
          body: JSON.stringify({
            id,
            action
          })
        }
      );

    const data =
      await response.json();

    if (!data.item) {
      throw new Error(
        'Content Library update failed.'
      );
    }

    await Promise.all([
      loadContentLibrary(),
      openContentLibraryItem(id)
    ]);

    setMessage(
      'contentLibraryDetailMessage',
      action === 'archive'
        ? 'Content archived.'
        : 'Content restored.',
      true
    );
  }


  function clearContentLibraryFilters() {

    $('contentLibrarySearch').value = '';
    $('contentLibraryStatus').value = 'approved';
    $('contentLibraryType').value = '';
    $('contentLibraryLanguage').value = '';
    $('contentLibraryPlatform').value = '';
    $('contentLibraryObjective').value = '';
    $('contentLibraryTone').value = '';

    loadContentLibrary()
      .catch(handleContentLibraryError);
  }


  function handleContentLibraryError(error) {

    if (error.status === 401) {

      sessionStorage.removeItem(
        'qyAdminToken'
      );

      state.token = '';

      showLogin();

      setMessage(
        'loginMessage',
        'Your session is not authorized. Please log in again.'
      );

      return;
    }

    setMessage(
      'contentLibraryListMessage',
      error.message || 'Content Library error.'
    );

    setMessage(
      'contentLibraryDetailMessage',
      error.message || 'Content Library error.'
    );
  }


  function renderContentStudioDrafts(rows) {
    state.contentDrafts =
      Array.isArray(rows) ? rows : [];

    const body =
      $('contentStudioDraftsBody');

    body.innerHTML = '';

    if (!state.contentDrafts.length) {

      body.innerHTML =
        '<tr><td colspan="7">No Content Studio drafts yet.</td></tr>';

      $('contentStudioDraftCount').textContent =
        '0 drafts';

      return;
    }

    state.contentDrafts.forEach(row => {

      body.insertAdjacentHTML(
        'beforeend',
        `
          <tr>
            <td>${esc(row.id)}</td>

            <td>
              <strong>
                ${esc(row.title || 'Untitled')}
              </strong>
            </td>

            <td>${esc(row.content_type || '')}</td>

            <td>${esc(row.language || '')}</td>

            <td>
              ${esc(contentStudioStatusLabel(row.status))}
            </td>

            <td>${esc(row.updated_at || '')}</td>

            <td>
              <button
                type="button"
                class="view-button"
                data-content-draft-id="${esc(row.id)}"
              >
                Open
              </button>
            </td>

          </tr>
        `
      );

    });

    $('contentStudioDraftCount').textContent =
      `${state.contentDrafts.length} draft${
        state.contentDrafts.length === 1
          ? ''
          : 's'
      }`;
  }


  function renderContentStudioAudit(events) {

    const host =
      $('contentStudioAuditTimeline');

    host.innerHTML = '';

    const rows =
      Array.isArray(events) ? events : [];

    if (!rows.length) {

      host.innerHTML =
        '<div class="empty-state">No audit events recorded yet.</div>';

      return;
    }

    rows
      .slice()
      .sort(
        (a, b) =>
          Number(a.id || 0) -
          Number(b.id || 0)
      )
      .forEach(event => {

        host.insertAdjacentHTML(
          'beforeend',
          `
            <article class="timeline-item">

              <strong>
                ${esc(event.event_type || 'event')}
              </strong>

              <p>
                ${esc(event.notes || '')}
              </p>

              <time>
                ${esc(event.event_at || '')}
              </time>

            </article>
          `
        );

      });
  }


  let affiliateAssetProducts = [];
  let affiliateAssetLastDraftId = 0;

  function affiliateAssetProductLabel(product) {
    const english = String(product.name_en || "").trim();
    const chinese = String(product.name_zh || "").trim();
    const sku = String(product.sku || "").trim();
    const name = english || chinese || `Product ${product.id}`;

    return [
      sku ? `[${sku}]` : "",
      name,
      chinese && chinese !== english ? ` / ${chinese}` : ""
    ].join("");
  }

  async function loadAffiliateAssetProducts() {
    setMessage(
      "affiliateAssetsMessage",
      "Loading affiliate-enabled products...",
      true
    );

    const response =
      await api("/api/admin/affiliate-assets/products");

    const data =
      await response.json();

    affiliateAssetProducts =
      Array.isArray(data.products)
        ? data.products
        : [];

    const select =
      $("affiliateAssetProduct");

    select.innerHTML =
      '<option value="">Select an affiliate-enabled product</option>';

    affiliateAssetProducts.forEach(product => {
      const option =
        document.createElement("option");

      option.value =
        String(product.id);

      option.textContent =
        affiliateAssetProductLabel(product);

      select.appendChild(option);
    });

    if (!affiliateAssetProducts.length) {
      setMessage(
        "affiliateAssetsMessage",
        "No active affiliate-enabled products with a public affiliate path are available."
      );
      return;
    }

    setMessage(
      "affiliateAssetsMessage",
      `${affiliateAssetProducts.length} affiliate-enabled product${affiliateAssetProducts.length === 1 ? "" : "s"} available.`,
      true
    );
  }

  async function generateAffiliateAsset() {
    const productId =
      Number($("affiliateAssetProduct").value || 0);

    if (!productId) {
      setMessage(
        "affiliateAssetsMessage",
        "Select an affiliate-enabled product first."
      );
      return;
    }

    const button =
      $("affiliateAssetGenerateButton");

    button.disabled = true;

    setMessage(
      "affiliateAssetsMessage",
      "Generating affiliate marketing draft...",
      true
    );

    try {
      const payload = {
        product_id: productId,
        language: $("affiliateAssetLanguage").value,
        asset_format: $("affiliateAssetFormat").value,
        platform: $("affiliateAssetPlatform").value,
        tone: $("affiliateAssetTone").value,
        objective: $("affiliateAssetObjective").value,
        output_length: $("affiliateAssetOutputLength").value,
        cta: $("affiliateAssetCta").value.trim(),
        additional_instructions: $("affiliateAssetInstructions").value.trim()
      };

      const response =
        await api(
          "/api/admin/affiliate-assets/generate",
          {
            method: "POST",
            body: JSON.stringify(payload)
          }
        );

      const data =
        await response.json();

      const draft =
        data.draft || {};

      affiliateAssetLastDraftId =
        Number(draft.id || 0);

      if (!affiliateAssetLastDraftId) {
        throw new Error("Generated draft ID was not returned.");
      }

      $("affiliateAssetResultTitle").value =
        draft.title || "";

      $("affiliateAssetResultContent").value =
        draft.content || "";

      $("affiliateAssetResultMeta").textContent =
        [
          `Draft #${affiliateAssetLastDraftId}`,
          draft.language || "",
          draft.platform || "",
          draft.output_length || "",
          draft.status || "draft"
        ].filter(Boolean).join(" · ");

      $("affiliateAssetResultPanel").hidden = false;

      setMessage(
        "affiliateAssetResultMessage",
        "Draft generated successfully. Review it in Content Studio before approval.",
        true
      );

      setMessage(
        "affiliateAssetsMessage",
        `Affiliate asset draft #${affiliateAssetLastDraftId} generated.`,
        true
      );
    }
    finally {
      button.disabled = false;
    }
  }

  async function openGeneratedAffiliateAsset() {
    if (!affiliateAssetLastDraftId) {
      setMessage(
        "affiliateAssetResultMessage",
        "Generate an affiliate asset first."
      );
      return;
    }

    const id =
      affiliateAssetLastDraftId;

    switchModule("contentStudio");

    await loadContentStudio();
    await openContentStudioDraft(id);
  }

  async function copyGeneratedAffiliateAsset() {
    const content =
      $("affiliateAssetResultContent").value || "";

    if (!content) {
      setMessage(
        "affiliateAssetResultMessage",
        "There is no generated content to copy."
      );
      return;
    }

    await navigator.clipboard.writeText(content);

    setMessage(
      "affiliateAssetResultMessage",
      "Affiliate asset content copied.",
      true
    );
  }

  function handleAffiliateAssetError(error) {
    if (error.status === 401) {
      sessionStorage.removeItem("qyAdminToken");
      state.token = "";
      showLogin();
      setMessage(
        "loginMessage",
        "Your session is not authorized. Please log in again."
      );
      return;
    }

    setMessage(
      "affiliateAssetsMessage",
      error.message || "Affiliate Asset Generator request failed."
    );
  }

  async function loadContentStudio() {

    setMessage(
      'contentStudioListMessage',
      'Loading Content Studio drafts...',
      true
    );

    const response =
      await api('/api/admin/content-studio');

    const data =
      await response.json();

    renderContentStudioDrafts(
      data.drafts || []
    );

    setMessage(
      'contentStudioListMessage',
      '',
      true
    );
  }


  async function openContentStudioDraft(id) {

    const draftId =
      Number(id || 0);

    if (!draftId) return;

    setMessage(
      'contentStudioEditorMessage',
      'Loading draft...',
      true
    );

    const response =
      await api(
        `/api/admin/content-studio?id=${draftId}`
      );

    const data =
      await response.json();

    const draft =
      data.draft;

    state.selectedContentDraftId =
      Number(draft.id);

    $('contentStudioEditId').value =
      draft.id;

    $('contentStudioEditTitle').value =
      draft.title || '';

    $('contentStudioEditContent').value =
      draft.content || '';

    $('contentStudioEditSourceReference').value =
      draft.source_reference || '';

    $('contentStudioEditAudience').value =
      draft.audience || '';

    $('contentStudioEditObjective').value =
      draft.objective || '';

    $('contentStudioEditTone').value =
      draft.tone || '';

    $('contentStudioEditPlatform').value =
      draft.platform || '';

    $('contentStudioEditOutputLength').value =
      draft.output_length || '';

    $('contentStudioEditCta').value =
      draft.cta || '';

    $('contentStudioEditPrompt').value =
      draft.prompt || '';

    $('contentStudioEditorHeading').textContent =
      draft.title || `Draft #${draft.id}`;

    $('contentStudioEditorStatus').textContent =
      contentStudioStatusLabel(
        draft.status
      );

    $('contentStudioApproveButton').disabled =
      draft.status === 'approved' ||
      draft.status === 'archived';

    $('contentStudioSaveButton').disabled =
      draft.status === 'archived';

    renderContentStudioAudit(
      data.events || []
    );

    $('contentStudioEditorPanel').hidden =
      false;

    setMessage(
      'contentStudioEditorMessage',
      '',
      true
    );
  }


  async function generateContentStudioDraft() {

    const prompt =
      $('contentStudioCreatePrompt')
        .value
        .trim();

    if (!prompt) {

      setMessage(
        'contentStudioCreateMessage',
        'Please enter a Prompt / brief before generating with AI.'
      );

      $('contentStudioCreatePrompt').focus();

      return;
    }


    const button =
      $('contentStudioGenerateButton');

    button.disabled = true;

    setMessage(
      'contentStudioCreateMessage',
      'Generating draft with Gemini...',
      true
    );


    try {

      const response =
        await api(
          '/api/admin/content-studio-generate',
          {
            method: 'POST',

            body: JSON.stringify({

              content_type:
                $('contentStudioCreateType').value,

              language:
                $('contentStudioCreateLanguage').value,

              title:
                $('contentStudioCreateTitle')
                  .value
                  .trim(),

              source_reference:
                $('contentStudioCreateSourceReference')
                  .value
                  .trim(),

              audience:
                $('contentStudioCreateAudience')
                  .value
                  .trim(),

              objective:
                $('contentStudioCreateObjective').value,

              tone:
                $('contentStudioCreateTone').value,

              platform:
                $('contentStudioCreatePlatform').value,

              output_length:
                $('contentStudioCreateOutputLength').value,

              cta:
                $('contentStudioCreateCta')
                  .value
                  .trim(),

              prompt
            })
          }
        );


      const data =
        await response.json();


      if (!data?.draft?.id) {
        throw new Error(
          'AI generation completed without a valid draft.'
        );
      }


      const draftId =
        Number(data.draft.id);


      setMessage(
        'contentStudioCreateMessage',
        `AI draft #${draftId} generated with ${data?.generation?.model || 'Gemini'}. Review it before approval.`,
        true
      );


      await loadContentStudio();

      await openContentStudioDraft(
        draftId
      );

    }
    finally {

      button.disabled = false;
    }
  }

  async function createContentStudioDraft(event) {

    event.preventDefault();

    setMessage(
      'contentStudioCreateMessage',
      'Creating draft...',
      true
    );

    const response =
      await api(
        '/api/admin/content-studio',
        {
          method: 'POST',

          body: JSON.stringify({

            content_type:
              $('contentStudioCreateType').value,

            language:
              $('contentStudioCreateLanguage').value,

            title:
              $('contentStudioCreateTitle')
                .value
                .trim(),

            content:
              $('contentStudioCreateContent')
                .value
                .trim(),

            source_type:
              'manual',

            source_reference:
              $('contentStudioCreateSourceReference')
                .value
                .trim(),

            audience:
              $('contentStudioCreateAudience')
                .value
                .trim(),

            objective:
              $('contentStudioCreateObjective').value,

            tone:
              $('contentStudioCreateTone').value,

            platform:
              $('contentStudioCreatePlatform').value,

            output_length:
              $('contentStudioCreateOutputLength').value,

            cta:
              $('contentStudioCreateCta')
                .value
                .trim(),

            prompt:
              $('contentStudioCreatePrompt')
                .value
                .trim(),

            model:
              '',

            created_by:
              'admin'
          })
        }
      );

    const data =
      await response.json();

    $('contentStudioCreateForm').reset();

    $('contentStudioCreateLanguage').value =
      'en';

    $('contentStudioCreateType').value =
      'social_post';

    setMessage(
      'contentStudioCreateMessage',
      `Draft #${data.draft.id} created.`,
      true
    );

    await loadContentStudio();

    await openContentStudioDraft(
      data.draft.id
    );
  }


  async function saveContentStudioDraft() {

    const id =
      Number(
        state.selectedContentDraftId || 0
      );

    if (!id) {

      setMessage(
        'contentStudioEditorMessage',
        'No draft selected.'
      );

      return;
    }

    setMessage(
      'contentStudioEditorMessage',
      'Saving draft...',
      true
    );

    await api(
      '/api/admin/content-studio',
      {
        method: 'PATCH',

        body: JSON.stringify({

          id,

          title:
            $('contentStudioEditTitle')
              .value
              .trim(),

          content:
            $('contentStudioEditContent')
              .value
              .trim(),

          source_reference:
            $('contentStudioEditSourceReference')
              .value
              .trim(),

          audience:
            $('contentStudioEditAudience')
              .value
              .trim(),

          objective:
            $('contentStudioEditObjective').value,

          tone:
            $('contentStudioEditTone').value,

          platform:
            $('contentStudioEditPlatform').value,

          output_length:
            $('contentStudioEditOutputLength').value,

          cta:
            $('contentStudioEditCta')
              .value
              .trim(),

          prompt:
            $('contentStudioEditPrompt')
              .value
              .trim()
        })
      }
    );

    setMessage(
      'contentStudioEditorMessage',
      'Draft saved.',
      true
    );

    await Promise.all([
      loadContentStudio(),
      openContentStudioDraft(id)
    ]);
  }


  async function approveContentStudioDraft() {

    const id =
      Number(
        state.selectedContentDraftId || 0
      );

    if (!id) return;

    if (
      !confirm(
        'Approve this draft? Approval does not publish or send the content.'
      )
    ) {
      return;
    }

    setMessage(
      'contentStudioEditorMessage',
      'Approving draft...',
      true
    );

    await api(
      '/api/admin/content-studio',
      {
        method: 'PATCH',

        body: JSON.stringify({
          id,
          status: 'approved'
        })
      }
    );

    setMessage(
      'contentStudioEditorMessage',
      'Draft approved. It has not been published or sent.',
      true
    );

    await Promise.all([
      loadContentStudio(),
      openContentStudioDraft(id)
    ]);
  }


  function closeContentStudioEditor() {

    state.selectedContentDraftId =
      0;

    $('contentStudioEditId').value =
      '';

    $('contentStudioEditorPanel').hidden =
      true;

    $('contentStudioAuditTimeline').innerHTML =
      '';

    setMessage(
      'contentStudioEditorMessage',
      '',
      true
    );
  }


  function handleContentStudioError(error) {

    if (error.status === 401) {

      sessionStorage.removeItem(
        'qyAdminToken'
      );

      showLogin();

      setMessage(
        'loginMessage',
        'Your session is not authorized. Please log in again.'
      );

      return;
    }

    if (
      !$('contentStudioModule').hidden
    ) {

      const message =
        error.message ||
        'Content Studio request failed.';

      if (
        $('contentStudioGenerateButton').disabled
      ) {
        setMessage(
          'contentStudioCreateMessage',
          message
        );
      }
      else {
        setMessage(
          'contentStudioListMessage',
          message
        );
      }

    }
  }


  async function loadMarketingStats() {
    setMessage('marketingDashboardMessage','Loading…',true);
    const response = await api('/api/admin?action=marketingstats');
    const data = await response.json();
    $('marketingStatAttributed').textContent = data.summary.attributed;
    $('marketingStatCampaigns').textContent = data.summary.campaignLeads;
    $('marketingStatAffiliates').textContent = data.summary.affiliateLeads;
    $('marketingStatStudents').textContent = data.summary.convertedStudents;
    renderBars('marketingSourceChart', data.bySource || [], 'source');
    renderBars('marketingCampaignChart', data.byCampaign || [], 'campaign');
    renderBars('marketingAffiliateChart', data.byAffiliate || [], 'affiliate');
    renderBars('marketingLandingChart', data.byLanding || [], 'landing_page');
    const body = $('marketingRecentBody'); body.innerHTML='';
    (data.recent || []).forEach(row => {
      body.insertAdjacentHTML('beforeend', `<tr><td>${esc(row.submitted_date)}</td><td><strong>${esc(row.name)}</strong><br><small>${esc(row.reference)}</small></td><td><strong>${esc(row.utm_source || row.marketing_source || 'Website')}</strong><br><small>${esc(row.utm_medium || '')}</small></td><td>${esc(row.utm_campaign || row.campaign_code || '—')}</td><td>${esc(row.affiliate_code || '—')}</td><td>${esc(row.landing_page || '—')}</td><td>${Number(row.converted) ? 'Yes' : 'No'}</td><td><button class="view-button" data-open-id="${row.id}" type="button">Open</button></td></tr>`);
    });
    if (!(data.recent || []).length) body.innerHTML='<tr><td colspan="8">No attributed enquiries yet. Submit a test landing-page enquiry with UTM parameters.</td></tr>';
    setMessage('marketingDashboardMessage','',true);
  }

  function handleMarketingError(error){
    if(error.status===401){sessionStorage.removeItem('qyAdminToken');showLogin();setMessage('loginMessage','Your session is not authorized. Please log in again.');}
    else setMessage('marketingDashboardMessage',error.message);
  }

  async function loadStudentStats() {
    const response = await api('/api/admin?action=studentstats');
    const data = await response.json();
    $('studentStatTotal').textContent = data.summary.total;
    $('studentStatRegistered').textContent = data.summary.registered;
    $('studentStatActive').textContent = data.summary.active;
    $('studentStatGraduates').textContent = data.summary.graduates;
    $('studentStatAlumni').textContent = data.summary.alumni;
    renderBars('studentProgrammeChart', data.byProgramme || [], 'programme');
    renderBars('studentCountryChart', data.byCountry || [], 'country');
  }

  async function loadStudents() {
    setMessage('studentDashboardMessage','Loading…',true);
    const response = await api(`/api/admin?action=students&${studentFilters()}`);
    const data = await response.json();
    state.studentTotal = data.total;
    const body = $('studentsBody'); body.innerHTML = '';
    data.results.forEach(row => {
      body.insertAdjacentHTML('beforeend', `<tr>
        <td><strong>${esc(row.student_id)}</strong><br><small>${esc(row.reference || '')}</small></td>
        <td><strong>${esc(row.name)}</strong><br><a href="mailto:${esc(row.email)}">${esc(row.email)}</a><br><small>${esc(row.phone || '')}</small></td>
        <td>${esc(row.country || '—')}</td>
        <td>${esc(row.programme || '—')}</td>
        <td><span class="lifecycle ${esc(row.lifecycle_stage).replace(/\s+/g,'-')}">${esc(row.lifecycle_stage)}</span></td>
        <td>${esc(row.enrolled_date || '—')}</td>
        <td>${esc(row.graduated_date || '—')}</td>
        <td><button class="view-button" data-open-student="${row.id}" type="button">Open</button></td>
      </tr>`);
    });
    if (!data.results.length) body.innerHTML = '<tr><td colspan="8">No matching students.</td></tr>';
    $('studentRecordCount').textContent = `${data.total} student${data.total===1?'':'s'}`;
    const pages=Math.max(Math.ceil(data.total/state.studentPageSize),1);
    $('studentPageInfo').textContent=`Page ${state.studentPage} of ${pages}`;
    $('studentPrevPage').disabled=state.studentPage<=1;
    $('studentNextPage').disabled=state.studentPage>=pages;
    setMessage('studentDashboardMessage','',true);
  }

  async function loadStudentAll() {
    await Promise.all([loadStudentStats(), loadStudents()]);
  }

  function renderStudentTimeline(rows) {
    const host=$('studentTimeline'); host.innerHTML='';
    if(!rows.length){host.innerHTML='<div class="empty-state">No student activity has been recorded yet.</div>';return;}
    rows.forEach(row=>host.insertAdjacentHTML('beforeend',`<article class="timeline-item"><strong>${esc(row.activity_type)}</strong><p>${esc(row.description)}</p><time>${esc(row.activity_date)}</time></article>`));
  }

  async function openStudentById(id) {
    try {
      const response=await api(`/api/admin?action=studentdetail&id=${id}`);
      const data=await response.json();
      const row=data.student;
      state.selectedStudent=row;
      $('studentDialogName').textContent=row.name;
      $('studentDialogId').textContent=`Student ID: ${row.student_id}`;
      $('studentDetails').innerHTML =
        detail('Email',row.email)+detail('WhatsApp / Phone',row.phone)+detail('Country',row.country)+
        detail('Original enquiry',row.reference)+detail('Priority',row.priority)+detail('Preferred contact',row.contact_preference)+
        detail('Original area of interest',row.interest)+detail('Last contacted',row.last_contacted_at);
      $('studentEditProgramme').value=row.programme||'';
      $('studentEditLifecycle').value=row.lifecycle_stage||'Registered';
      $('studentEditEnrolled').value=row.enrolled_date||'';
      $('studentEditGraduated').value=row.graduated_date||'';
      $('studentEditNotes').value=row.private_notes||'';
      renderStudentTimeline(data.activities||[]);
      setMessage('studentDialogMessage','',true);
      if(!$('studentDialog').open) $('studentDialog').showModal();
    } catch(error){handleStudentError(error);}
  }

  async function saveStudent() {
    if(!state.selectedStudent) return;
    try {
      await api(`/api/admin?action=studentupdate&id=${state.selectedStudent.id}`,{
        method:'PATCH',
        body:JSON.stringify({
          programme:$('studentEditProgramme').value,
          lifecycleStage:$('studentEditLifecycle').value,
          enrolledDate:$('studentEditEnrolled').value,
          graduatedDate:$('studentEditGraduated').value,
          privateNotes:$('studentEditNotes').value
        })
      });
      setMessage('studentDialogMessage','Student record saved.',true);
      await Promise.all([loadStudentAll(), loadStats(), openStudentById(state.selectedStudent.id)]);
    } catch(error){setMessage('studentDialogMessage',error.message);}
  }


  const money = (value,currency='MYR') => `${currency === 'MYR' ? 'RM' : currency} ${Number(value||0).toFixed(2)}`;
  async function loadCommerceStats(){
    const response=await api('/api/admin?action=commercestats'), data=await response.json();
    $('commerceStatProducts').textContent=data.summary.products;
    $('commerceStatOrders').textContent=data.summary.orders;
    $('commerceStatPaid').textContent=data.summary.paid;
    $('commerceStatPending').textContent=data.summary.pending;
    $('commerceStatGross').textContent=money(data.summary.grossSales,'MYR');

    renderBars('commerceChannelChart',data.byChannel||[],'label');
    renderBars('commerceProviderChart',data.byProvider||[],'label');
    renderBars('commerceStatusChart',data.byStatus||[],'label');
    renderBars('commerceMethodChart',data.byMethod||[],'label');

    const monthly=(data.monthlyGross||[]).map(r=>({label:r.label,count:Number(r.amount||0)}));
    renderBars('commerceMonthlyGrossChart',monthly,'label');
    const chart=$('commerceMonthlyGrossChart');
    if(chart){
      [...chart.querySelectorAll('.bar-row')].forEach((row,i)=>{
        const item=monthly[i];
        if(!item)return;
        const value=row.querySelector('strong');
        if(value)value.textContent=money(item.count,'MYR');
      });
      if(!monthly.length) chart.innerHTML='<p class="muted">No gross sales data yet.</p>';
    }
  }
  async function loadCommerceProducts(){
    const response=await api('/api/admin?action=commerceproducts'), data=await response.json(); state.products=data.results||[];
    const body=$('commerceProductsBody'); body.innerHTML='';
    state.products.forEach(r=>body.insertAdjacentHTML('beforeend',`<tr><td><strong>${esc(r.sku)}</strong></td><td><strong>${esc(r.name_en)}</strong><br><small>${esc(r.name_zh||'')}</small><br><small>/${esc(r.slug)}</small></td><td>${esc(r.product_type)}</td><td class="money">${r.early_bird_active?`<strong>${money(r.effective_price,r.currency)}</strong><br><small>Early bird</small>`:money(r.price,r.currency)}</td><td>${esc(r.sales_channel)}</td><td>${esc(r.payment_provider)}</td><td>${esc(r.status)}</td><td><button type="button" class="view-button" data-edit-product="${r.id}">Edit</button> ${r.status==='Active'?`<a class="view-button button-link" href="/product/${encodeURIComponent(r.slug)}" target="_blank">View</a>`:''}</td></tr>`));
    if(!state.products.length) body.innerHTML='<tr><td colspan="8">No products yet. Create your first product.</td></tr>';
    const select=$('orderProduct'); select.innerHTML='<option value="">Select product</option>'+state.products.filter(p=>p.status==='Active').map(p=>`<option value="${p.id}">${esc(p.sku)} — ${esc(p.name_en)} (${money(p.price,p.currency)})</option>`).join('');
  }
  async function loadCommerceOrders(){
    setMessage('commerceDashboardMessage','Loading…',true); const response=await api('/api/admin?action=commerceorders'), data=await response.json(); const body=$('commerceOrdersBody'); body.innerHTML='';
    state.orders=data.results||[];
    state.orders.forEach(r=>body.insertAdjacentHTML('beforeend',`<tr><td><strong>${esc(r.order_reference)}</strong><br><small>${esc(String(r.created_at||'').slice(0,16).replace('T',' '))}</small></td><td><strong>${esc(r.customer_name)}</strong><br><small>${esc(r.customer_email)}</small></td><td>${esc(r.product_name||'—')}<br><small>${r.quantity||1} × ${esc(r.sku||'')}</small></td><td>${esc(r.sales_channel)}</td><td>${esc(r.payment_provider)}<br><span class="payment-pill ${esc(r.payment_status)}">${esc(r.payment_status)}</span>${r.verification_status?`<br><small>${esc(r.verification_status)}</small>`:''}</td><td class="money">${Number(r.discount_amount||0)>0?`<small>List ${money(r.list_unit_price,r.currency)}</small><br><small>Discount −${money(r.discount_amount,r.currency)} (${esc(r.pricing_rule||'Discount')})</small><br><strong>${money(r.total,r.currency)}</strong>`:`<strong>${money(r.total,r.currency)}</strong>`}</td><td>${esc(r.campaign_code||'—')}<br><small>${r.affiliate_code?`Affiliate: ${esc(r.affiliate_code)}`:''}</small></td><td><button type="button" class="view-button" data-record-payment="${r.id}">Record Payment</button></td></tr>`));
    if(!state.orders.length) body.innerHTML='<tr><td colspan="8">No orders yet.</td></tr>'; $('commerceOrderCount').textContent=`${state.orders.length} order${state.orders.length===1?'':'s'}`;
    const paymentOrder=$('paymentOrder'); if(paymentOrder) paymentOrder.innerHTML='<option value="">Select order</option>'+state.orders.map(o=>`<option value="${o.id}" data-total="${Number(o.total||0)}" data-currency="${esc(o.currency||'MYR')}">${esc(o.order_reference)} — ${esc(o.customer_name)} — ${money(o.total,o.currency)}</option>`).join('');
    setMessage('commerceDashboardMessage','',true);
  }
  async function loadCommercePayments(){
    const response=await api('/api/admin?action=commercepayments');
    const data=await response.json();
    state.payments=data.results||[];
  }

  async function loadCommerceAll(){await Promise.all([loadCommerceStats(),loadCommerceProducts(),loadCommerceOrders(),loadCommercePayments()]);}
  function slugify(value){return String(value||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120);}
  function openProduct(row=null){delete $('productSlug').dataset.manual; $('productId').value=row?.id||''; $('productDialogTitle').textContent=row?'Edit Product':'New Product'; $('productSku').value=row?.sku||''; $('productSlug').value=row?.slug||''; $('productType').value=row?.product_type||'course'; $('productStatus').value=row?.status||'Draft'; $('productPrice').value=row?.price??''; $('productCurrency').value=row?.currency||'MYR'; $('productChannel').value=row?.sales_channel||'Website'; $('productProvider').value=row?.payment_provider||'SenangPay'; $('productNameEn').value=row?.name_en||''; $('productNameZh').value=row?.name_zh||''; $('productDescriptionEn').value=row?.description_en||''; $('productDescriptionZh').value=row?.description_zh||''; $('productStartsOn').value=row?.starts_on||''; $('productEndsOn').value=row?.ends_on||''; $('productTimeEn').value=row?.time_en||''; $('productTimeZh').value=row?.time_zh||''; $('productDeliveryEn').value=row?.delivery_en||''; $('productDeliveryZh').value=row?.delivery_zh||''; $('productInstructor').value=row?.instructor||''; $('productHeroImage').value=row?.hero_image_url||''; $('productEarlyBirdPrice').value=row?.early_bird_price??''; $('productEarlyBirdEnd').value=row?.early_bird_end||''; $('productExternalUrl').value=row?.external_purchase_url||''; setMessage('productDialogMessage','',true); $('productDialog').showModal();}
  async function saveProduct(){try{const id=$('productId').value, response=await api(`/api/admin?action=productsave${id?`&id=${id}`:''}`,{method:id?'PATCH':'POST',body:JSON.stringify({sku:$('productSku').value,slug:$('productSlug').value||slugify($('productNameEn').value),productType:$('productType').value,status:$('productStatus').value,price:$('productPrice').value,currency:$('productCurrency').value,salesChannel:$('productChannel').value,paymentProvider:$('productProvider').value,nameEn:$('productNameEn').value,nameZh:$('productNameZh').value,descriptionEn:$('productDescriptionEn').value,descriptionZh:$('productDescriptionZh').value,startsOn:$('productStartsOn').value,endsOn:$('productEndsOn').value,timeEn:$('productTimeEn').value,timeZh:$('productTimeZh').value,deliveryEn:$('productDeliveryEn').value,deliveryZh:$('productDeliveryZh').value,instructor:$('productInstructor').value,heroImageUrl:$('productHeroImage').value,earlyBirdPrice:$('productEarlyBirdPrice').value,earlyBirdEnd:$('productEarlyBirdEnd').value,externalPurchaseUrl:$('productExternalUrl').value})}); const data=await response.json(); setMessage('productDialogMessage',`Product saved. Public page: /product/${data.slug||$('productSlug').value}`,true); $('productSlug').value=data.slug||$('productSlug').value; await loadCommerceAll();}catch(e){setMessage('productDialogMessage',e.message);}}
  function openOrder(){if(!state.products.length){setMessage('commerceDashboardMessage','Create an active product first.');return;} $('orderCustomerName').value='';$('orderCustomerEmail').value='';$('orderCustomerPhone').value='';$('orderQuantity').value='1';$('orderCampaign').value='';$('orderAffiliate').value='';setMessage('orderDialogMessage','',true);$('orderDialog').showModal();}
  async function saveOrder(){try{const response=await api('/api/admin?action=ordercreate',{method:'POST',body:JSON.stringify({customerName:$('orderCustomerName').value,customerEmail:$('orderCustomerEmail').value,customerPhone:$('orderCustomerPhone').value,productId:Number($('orderProduct').value),quantity:Number($('orderQuantity').value),salesChannel:$('orderChannel').value,paymentProvider:$('orderProvider').value,paymentStatus:$('orderPaymentStatus').value,campaignCode:$('orderCampaign').value,affiliateCode:$('orderAffiliate').value})});const data=await response.json();setMessage('orderDialogMessage',`Order ${data.orderReference} created — ${money(data.total,data.currency)}${data.discount>0?` (discount ${money(data.discount,data.currency)} · ${data.pricingRule})`:''}.`,true);await loadCommerceAll();}catch(e){setMessage('orderDialogMessage',e.message);}}
  function recalcPayment(){
    // v3.3.15f: Gross Sale is verified now.
    // Provider fee / net / bank receipt are reconciled later from settlement reports.
    $('paymentFee').value='';
    $('paymentNet').value='';
    $('paymentBank').value='';
  }
  function openPayment(orderId=''){
    const oid=Number(orderId||0);
    $('paymentOrder').value=String(orderId||'');
    const existing=state.payments.find(p=>Number(p.order_id)===oid) || null;
    state.selectedPaymentId=Number(existing?.id||0);

    $('paymentMethod').value=existing?.payment_method||existing?.provider||'DOKU';
    $('paymentProviderName').value=existing?.provider||$('paymentMethod').value||'DOKU';
    $('paymentTransactionRef').value=existing?.provider_transaction_id||'';
    $('paymentRecordStatus').value=existing?.status||'Paid';
    $('paymentVerification').value=existing?.verification_status==='Verified'?'Verified':'Unverified';
    $('paymentFee').value='';
    $('paymentSettlementDate').value=existing?.settlement_date||String(existing?.paid_at||new Date().toISOString()).slice(0,10);
    $('paymentReceiptIssuer').value=existing?.customer_receipt_issuer||'Quantum YiJing';
    $('paymentNotes').value=existing?.notes||'';

    const option=$('paymentOrder').selectedOptions[0];
    const orderTotal=Number(option?.dataset.total||0);
    const gross=Number(existing?.gross_amount||existing?.amount||orderTotal||0);
    $('paymentGross').value=gross.toFixed(2);
    $('paymentFee').value='';
    $('paymentNet').value='';
    $('paymentBank').value='';

    const isDoku=String(existing?.provider||existing?.payment_method||$('paymentMethod').value||'').toUpperCase()==='DOKU';
    const needsOverride=!!existing && isDoku && Number(existing.gateway_hash_verified||0)!==1 && existing.verification_status!=='Verified';
    $('manualVerificationOverrideBox').style.display=needsOverride?'block':'none';
    $('manualVerificationOverride').checked=false;

    setMessage(
      'paymentDialogMessage',
      existing
        ? `Editing payment #${existing.id}. ${existing.verification_status==='Verified'?'Already verified.':(needsOverride?'Gateway notification is not hash verified. Independently check the payment and use the manual verification override if appropriate.':'Confirm the Gross Sale and payment evidence, then set Verification to Verified. Saving will issue both QY receipt emails.')}`
        : 'New payment record.',
      true
    );
    $('paymentDialog').showModal();
  }
  function applyPaymentMethodDefaults(){
    const method=$('paymentMethod').value;
    if(method==='Google Play Books'){ $('paymentProviderName').value='Google Play Books'; $('paymentRecordStatus').value='External'; $('paymentReceiptIssuer').value='External Platform'; $('paymentVerification').value='Reconciled'; }
    else if(method==='Bank Transfer'){ $('paymentProviderName').value='Bank Transfer'; $('paymentRecordStatus').value='Paid'; $('paymentReceiptIssuer').value='Quantum YiJing'; $('paymentVerification').value='Unverified'; }
    else if(method==='DOKU'){ $('paymentProviderName').value='DOKU'; $('paymentRecordStatus').value='Paid'; $('paymentReceiptIssuer').value='Quantum YiJing'; $('paymentVerification').value='Unverified'; }
    else if(method==='Marketplace'){ $('paymentProviderName').value='Marketplace'; $('paymentRecordStatus').value='External'; $('paymentReceiptIssuer').value='External Platform'; }
  }
  async function savePayment(){
    try{
      const requestedVerification=$('paymentVerification').value;
      const orderId=Number($('paymentOrder').value);
      const selectedPayment=state.payments.find(p=>Number(p.id)===Number(state.selectedPaymentId||0)) || null;
      const isDoku=String(selectedPayment?.provider||selectedPayment?.payment_method||$('paymentMethod').value||'').toUpperCase()==='DOKU';
      const gatewayHashVerified=Number(selectedPayment?.gateway_hash_verified||0)===1;
      const manualOverride=$('manualVerificationOverride')?.checked===true;

      if(requestedVerification==='Verified' && isDoku && !gatewayHashVerified && !manualOverride){
        throw new Error('Gateway notification is not hash verified. Independently verify the payment and tick the manual verification override checkbox before continuing.');
      }

      const response=await api('/api/admin?action=paymentsave',{
        method:'POST',
        body:JSON.stringify({
          paymentId:Number(state.selectedPaymentId||0),
          orderId,
          paymentMethod:$('paymentMethod').value,
          provider:$('paymentProviderName').value,
          transactionReference:$('paymentTransactionRef').value,
          status:$('paymentRecordStatus').value,
          verificationStatus:requestedVerification,
          grossAmount:$('paymentGross').value,
          providerFee:'',
          netAmount:'',
          bankReceivedAmount:'',
          settlementDate:$('paymentSettlementDate').value,
          customerReceiptIssuer:$('paymentReceiptIssuer').value,
          notes:$('paymentNotes').value,
          currency:'MYR',
          settlementStatus:'Pending'
        })
      });

      const data=await response.json();

      if(data.shouldVerify){
        setMessage('paymentDialogMessage','Payment saved. Verifying and issuing QY receipts…',true);

        const order=state.orders.find(o=>Number(o.id)===orderId);
        const isGeneric=!order?.product_name && !order?.sku;
        const endpoint=isGeneric
          ? '/api/admin/generic-payment-verify'
          : '/api/admin/payment-verify';

        const verifyResponse=await api(endpoint,{
          method:'POST',
          body:JSON.stringify({
            order_id:orderId,
            manual_override:manualOverride,
            manual_override_note:manualOverride
              ? 'QY Admin independently verified the payment against DOKU / bank / payment evidence.'
              : ''
          })
        });
        const verified=await verifyResponse.json();

        setMessage(
          'paymentDialogMessage',
          `Payment verified. Customer receipt and QY accounting receipt processed${verified.receipt_date?` · Receipt date ${verified.receipt_date}`:''}${verified.affiliate_commission_error?` · Affiliate commission warning: ${verified.affiliate_commission_error}`:''}.`,
          true
        );
      }else{
        setMessage(
          'paymentDialogMessage',
          'Payment record saved. Settlement values remain pending reconciliation from the provider report.',
          true
        );
      }

      // Synchronize every Sales & Commerce view from the same database state.
      await loadCommerceAll();

    }catch(e){
      setMessage('paymentDialogMessage',e.message);
    }
  }
  function handleCommerceError(error){if(error.status===401){sessionStorage.removeItem('qyAdminToken');showLogin();setMessage('loginMessage','Your session is not authorized. Please log in again.');}else setMessage('commerceDashboardMessage',error.message);}

  function handleStudentError(error){
    if(error.status===401){sessionStorage.removeItem('qyAdminToken');showLogin();setMessage('loginMessage','Your session is not authorized. Please log in again.');}
    else setMessage('studentDashboardMessage',error.message);
  }

  $('loginForm').addEventListener('submit', async event => {
    event.preventDefault(); state.token = $('adminToken').value.trim();
    if (!state.token) return;
    try {
      await api('/api/admin?action=stats');
      sessionStorage.setItem('qyAdminToken', state.token);
      showDashboard();
      const launchUrl=new URL(window.location.href);
      if(launchUrl.searchParams.get('module')==='commerce') await openCommercePaymentFromUrl();
      else await loadAll();
    }
    catch (error) { setMessage('loginMessage', error.status === 401 ? 'Incorrect administrator token.' : error.message); }
  });
  $('logoutButton').addEventListener('click', () => { sessionStorage.removeItem('qyAdminToken'); state.token=''; $('adminToken').value=''; showLogin(); });
  $('crmTab').addEventListener('click', () => switchModule('crm'));
  $('whatsappTab').addEventListener('click', () => switchModule('whatsapp'));
  $('whatsappRefreshButton').addEventListener('click', () =>
    loadWhatsAppInbox().catch(error =>
      setMessage('whatsappDashboardMessage', error.message)
    )
  );

  $('whatsappInboxSearch').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;

    event.preventDefault();

    showWhatsAppConversationList();

    loadWhatsAppInbox().catch(error =>
      setMessage('whatsappDashboardMessage', error.message)
    );
  });

  $('whatsappInboxSearchClear').addEventListener('click', () => {
    $('whatsappInboxSearch').value = '';

    showWhatsAppConversationList();

    loadWhatsAppInbox().catch(error =>
      setMessage('whatsappDashboardMessage', error.message)
    );
  });

  document.querySelectorAll('[data-whatsapp-filter]').forEach(button => {
    button.addEventListener('click', () => {
      const filter =
        button.dataset.whatsappFilter || 'all';

      state.whatsappInboxFilter =
        ['unread', 'manual', 'ai'].includes(filter)
          ? filter
          : 'all';

      document.querySelectorAll('[data-whatsapp-filter]').forEach(item => {
        const active =
          item.dataset.whatsappFilter ===
          state.whatsappInboxFilter;

        item.classList.toggle('active', active);
        item.setAttribute(
          'aria-pressed',
          active ? 'true' : 'false'
        );
      });

      showWhatsAppConversationList();

      loadWhatsAppInbox().catch(error =>
        setMessage(
          'whatsappDashboardMessage',
          error.message
        )
      );
    });
  });

  document.querySelectorAll('[data-whatsapp-status-filter]').forEach(button => {
    button.addEventListener('click', () => {
      const statusFilter =
        button.dataset.whatsappStatusFilter || 'all';

      state.whatsappInboxStatusFilter =
        ['open', 'follow_up', 'closed'].includes(statusFilter)
          ? statusFilter
          : 'all';

      document.querySelectorAll('[data-whatsapp-status-filter]').forEach(item => {
        const active =
          item.dataset.whatsappStatusFilter ===
          state.whatsappInboxStatusFilter;

        item.classList.toggle('active', active);
        item.setAttribute(
          'aria-pressed',
          active ? 'true' : 'false'
        );
      });

      showWhatsAppConversationList();

      loadWhatsAppInbox().catch(error =>
        setMessage(
          'whatsappDashboardMessage',
          error.message
        )
      );
    });
  });

  document.querySelectorAll('[data-whatsapp-followup-filter]').forEach(button => {
    button.addEventListener('click', () => {
      const followUpFilter =
        button.dataset.whatsappFollowupFilter || 'all';

      state.whatsappInboxFollowUpFilter =
        ['overdue', 'today', 'upcoming'].includes(followUpFilter)
          ? followUpFilter
          : 'all';

      document.querySelectorAll('[data-whatsapp-followup-filter]').forEach(item => {
        const active =
          item.dataset.whatsappFollowupFilter ===
          state.whatsappInboxFollowUpFilter;

        item.classList.toggle('active', active);
        item.setAttribute(
          'aria-pressed',
          active ? 'true' : 'false'
        );
      });

      showWhatsAppConversationList();

      loadWhatsAppInbox().catch(error =>
        setMessage(
          'whatsappDashboardMessage',
          error.message
        )
      );
    });
  });

  $('whatsappConversationBack').addEventListener('click', () => {
    state.selectedWhatsAppPhone = '';
    state.selectedWhatsAppReplyMode = 'ai';
    state.selectedWhatsAppConversationStatus = 'open';
    if ($('whatsappManualReplyMessage')) {
      $('whatsappManualReplyMessage').value = '';
      updateWhatsAppManualReplyCount();
    }
    $('whatsappConversationPanel').hidden = true;
    $('whatsappInboxContent').hidden = false;

      loadWhatsAppInbox().catch(error =>
        setMessage(
          'whatsappDashboardMessage',
        error.message
      )
    );
  });

  $('whatsappReplyModeAi').addEventListener('click', () =>
    updateWhatsAppReplyMode('ai').catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );

  $('whatsappReplyModeManual').addEventListener('click', () =>
    updateWhatsAppReplyMode('manual').catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );
  $('whatsappConversationStatusOpen').addEventListener('click', () =>
    updateWhatsAppConversationStatus('open').catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );

  $('whatsappConversationStatusFollowUp').addEventListener('click', () =>
    updateWhatsAppConversationStatus('follow_up').catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );

  $('whatsappConversationStatusClosed').addEventListener('click', () =>
    updateWhatsAppConversationStatus('closed').catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );

  $('whatsappFollowUpSave').addEventListener('click', () =>
    saveWhatsAppFollowUp().catch(error => {
      const status = $('whatsappFollowUpStatus');
      if (status) status.textContent = error.message;
      setMessage(
        'whatsappDashboardMessage',
        error.message
      );
    })
  );

  $('whatsappManualReplyMessage').addEventListener('input',
    updateWhatsAppManualReplyCount
  );

  $('whatsappManualReplySend').addEventListener('click', () =>
    sendWhatsAppManualReply().catch(error =>
      setMessage(
        'whatsappDashboardMessage',
        error.message
      )
    )
  );

  $('studentsTab').addEventListener('click', () => switchModule('students'));
  const emailOutreachForm = $('emailOutreachForm');
  const emailOutreachRecord = $('emailOutreachRecord');
  const emailOutreachTemplate = $('emailOutreachTemplate');
  const emailOutreachSchedule = $('emailOutreachSchedule');
  let emailOutreachSelection = null;
  let emailOutreachBatch = [];
  const emailOutreachSend = $('emailOutreachSend');

  function renderEmailOutreach(data) {
    emailOutreachBatch = data.recipients.slice(0, 10).map(({email}) => email);
    $('emailOutreachDelivery').hidden = false;
    $('emailOutreachSender').textContent = data.canSend
      ? data.sender
      : `Sender: ${data.sender}. Live sending is unavailable here.`;
    emailOutreachSend.hidden = !data.canSend || !emailOutreachBatch.length;
    emailOutreachSend.textContent = `Send next ${emailOutreachBatch.length}`;
    $('emailOutreachRecipients').innerHTML = data.recipients.map(({email}) => `<li>${esc(email)}</li>`).join('');
    $('emailOutreachHistory').innerHTML = data.history.map(row =>
      `<li>${esc(row.email)} · ${esc(row.status)} · ${row.recorded_at ? esc(row.recorded_at) + ' UTC' : ''}</li>`
    ).join('');
    $('emailOutreachStatus').textContent = `${data.recipients.length} eligible email recipients`;
    const planned = data.scheduledAt ? new Date(Date.parse(data.scheduledAt) + 28800000).toISOString().slice(0, 16) : '';
    emailOutreachSchedule.elements.localTime.value = planned;
    $('emailOutreachScheduleStatus').textContent = planned
      ? `Planned review: ${planned.replace('T', ' ')} MYT. No email is scheduled to send.`
      : 'A planned review time does not send email.';
  }

  emailOutreachForm.addEventListener('input', () => {
    emailOutreachSelection = null;
    emailOutreachRecord.hidden = true;
    emailOutreachTemplate.hidden = true;
    emailOutreachSchedule.hidden = true;
    $('emailOutreachDelivery').hidden = true;
    $('emailOutreachRecipients').replaceChildren();
    $('emailOutreachHistory').replaceChildren();
    $('emailOutreachStatus').textContent = '';
  });

  emailOutreachForm.addEventListener('submit', async event => {
    event.preventDefault();
    const selection = Object.fromEntries(new FormData(emailOutreachForm));
    emailOutreachSelection = selection;
    emailOutreachRecord.hidden = true;
    emailOutreachTemplate.hidden = true;
    emailOutreachSchedule.hidden = true;
    $('emailOutreachDelivery').hidden = true;
    try {
      const response = await api(`/api/admin/email-outreach?${new URLSearchParams(selection)}`);
      const data = await response.json();
      if (emailOutreachSelection !== selection) return;
      renderEmailOutreach(data);
      emailOutreachRecord.hidden = false;
      emailOutreachTemplate.elements.subject.value = data.template?.subject || '';
      emailOutreachTemplate.elements.body.value = data.template?.body || '';
      emailOutreachTemplate.hidden = false;
      emailOutreachSchedule.hidden = false;
    } catch (error) {
      if (emailOutreachSelection === selection) $('emailOutreachStatus').textContent = error.message;
    }
  });

  emailOutreachTemplate.addEventListener('submit', async event => {
    event.preventDefault();
    const selection = emailOutreachSelection;
    if (!selection) return;
    const button = event.submitter;
    button.disabled = true;
    try {
      const response = await api('/api/admin/email-outreach', {
        method: 'POST',
        body: JSON.stringify({...selection, action: 'template', ...Object.fromEntries(new FormData(emailOutreachTemplate))})
      });
      const data = await response.json();
      if (emailOutreachSelection !== selection) return;
      renderEmailOutreach(data);
      $('emailOutreachStatus').textContent += ' · Template saved';
    } catch (error) {
      if (emailOutreachSelection === selection) $('emailOutreachStatus').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  emailOutreachSend.addEventListener('click', async () => {
    const selection = emailOutreachSelection;
    const emails = emailOutreachBatch;
    if (!selection || !emails.length) return;
    if (!window.confirm(`Send the ${selection.step.toLowerCase()} to the first ${emails.length} eligible contacts shown?`)) return;
    emailOutreachSend.disabled = true;
    try {
      const response = await api('/api/admin/email-outreach', {
        method: 'POST',
        body: JSON.stringify({
          ...selection, action: 'send', emails,
          ...Object.fromEntries(new FormData(emailOutreachTemplate))
        })
      });
      const data = await response.json();
      if (emailOutreachSelection !== selection) return;
      renderEmailOutreach(data);
      const {sent, held, skipped} = data.sendResult;
      $('emailOutreachStatus').textContent += ` · ${sent} accepted by Resend, ${held} need delivery review, ${skipped} skipped`;
    } catch (error) {
      if (emailOutreachSelection === selection) $('emailOutreachStatus').textContent = error.message;
    } finally {
      emailOutreachSend.disabled = false;
    }
  });

  emailOutreachSchedule.addEventListener('submit', async event => {
    event.preventDefault();
    const selection = emailOutreachSelection;
    if (!selection) return;
    const button = event.submitter;
    button.disabled = true;
    try {
      const response = await api('/api/admin/email-outreach', {
        method: 'POST',
        body: JSON.stringify({...selection, action: 'schedule', localTime: emailOutreachSchedule.elements.localTime.value})
      });
      const data = await response.json();
      if (emailOutreachSelection === selection) renderEmailOutreach(data);
    } catch (error) {
      if (emailOutreachSelection === selection) $('emailOutreachScheduleStatus').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  emailOutreachRecord.addEventListener('submit', async event => {
    event.preventDefault();
    const selection = emailOutreachSelection;
    if (!selection) return;
    const button = event.submitter;
    button.disabled = true;
    try {
      const response = await api('/api/admin/email-outreach', {
        method: 'POST',
        body: JSON.stringify({...selection, ...Object.fromEntries(new FormData(emailOutreachRecord))})
      });
      const data = await response.json();
      if (emailOutreachSelection !== selection) return;
      emailOutreachRecord.reset();
      renderEmailOutreach(data);
    } catch (error) {
      if (emailOutreachSelection === selection) $('emailOutreachStatus').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  $('marketingTab').addEventListener('click', () => switchModule('marketing'));
  $('contentStudioTab').addEventListener(
    'click',
    () => switchModule('contentStudio')
  );

  $('affiliateAssetsTab').addEventListener(
    'click',
    () => switchModule('affiliateAssets')
  );

  $('affiliateAssetsRefreshProductsButton').addEventListener(
    'click',
    () => loadAffiliateAssetProducts().catch(handleAffiliateAssetError)
  );

  $('affiliateAssetGenerateButton').addEventListener(
    'click',
    () => generateAffiliateAsset().catch(handleAffiliateAssetError)
  );

  $('affiliateAssetOpenStudioButton').addEventListener(
    'click',
    () => openGeneratedAffiliateAsset().catch(handleAffiliateAssetError)
  );

  $('affiliateAssetCopyButton').addEventListener(
    'click',
    () => copyGeneratedAffiliateAsset().catch(handleAffiliateAssetError)
  );

  $('contentStudioRefreshButton').addEventListener(
    'click',
    () =>
      loadContentStudio()
        .catch(handleContentStudioError)
  );

  $('contentStudioGenerateButton').addEventListener(
    'click',
    () =>
      generateContentStudioDraft()
        .catch(handleContentStudioError)
  );
  $('contentStudioCreateForm').addEventListener(
    'submit',
    event =>
      createContentStudioDraft(event)
        .catch(handleContentStudioError)
  );

  $('contentStudioDraftsBody').addEventListener(
    'click',
    event => {

      const button =
        event.target.closest(
          '[data-content-draft-id]'
        );

      if (!button) return;

      openContentStudioDraft(
        button.dataset.contentDraftId
      ).catch(handleContentStudioError);
    }
  );

  $('contentStudioSaveButton').addEventListener(
    'click',
    () =>
      saveContentStudioDraft()
        .catch(handleContentStudioError)
  );

  $('contentStudioApproveButton').addEventListener(
    'click',
    () =>
      approveContentStudioDraft()
        .catch(handleContentStudioError)
  );

  $('contentStudioCloseEditorButton').addEventListener(
    'click',
    closeContentStudioEditor
  );
  $('contentLibraryTab').addEventListener(
    'click',
    () => switchModule('contentLibrary')
  );

  $('contentLibraryRefreshButton').addEventListener(
    'click',
    () =>
      loadContentLibrary()
        .catch(handleContentLibraryError)
  );

  $('contentLibraryFilterForm').addEventListener(
    'submit',
    event => {
      event.preventDefault();

      loadContentLibrary()
        .catch(handleContentLibraryError);
    }
  );

  $('contentLibraryClearFilters').addEventListener(
    'click',
    clearContentLibraryFilters
  );

  $('contentLibraryBody').addEventListener(
    'click',
    event => {

      const button =
        event.target.closest(
          '[data-content-library-id]'
        );

      if (!button) return;

      openContentLibraryItem(
        button.dataset.contentLibraryId
      ).catch(handleContentLibraryError);
    }
  );

  $('contentLibraryCopyButton').addEventListener(
    'click',
    () =>
      copyContentLibraryContent()
        .catch(handleContentLibraryError)
  );

  $('contentLibraryArchiveButton').addEventListener(
    'click',
    () =>
      updateContentLibraryStatus('archive')
        .catch(handleContentLibraryError)
  );

  $('contentLibraryRestoreButton').addEventListener(
    'click',
    () =>
      updateContentLibraryStatus('restore')
        .catch(handleContentLibraryError)
  );

  $('contentLibraryCloseButton').addEventListener(
    'click',
    closeContentLibraryDetail
  );
  $('commerceTab').addEventListener('click', () => switchModule('commerce'));
  $('commerceRefreshButton').addEventListener('click', () => loadCommerceAll().catch(handleCommerceError));
  $('newProductButton').addEventListener('click', () => openProduct());
  $('newOrderButton').addEventListener('click', openOrder);
  if($('newPaymentButton')) $('newPaymentButton').addEventListener('click',()=>openPayment());
  $('paymentDialogClose').addEventListener('click',()=>$('paymentDialog').close()); $('paymentClose').addEventListener('click',()=>$('paymentDialog').close()); $('paymentSave').addEventListener('click',savePayment);
  $('paymentMethod').addEventListener('change',applyPaymentMethodDefaults); $('paymentGross').addEventListener('input',recalcPayment); $('paymentOrder').addEventListener('change',()=>{const o=$('paymentOrder').selectedOptions[0]; const t=Number(o?.dataset.total||0); $('paymentGross').value=t.toFixed(2); recalcPayment();});
  $('productDialogClose').addEventListener('click',()=>$('productDialog').close()); $('productClose').addEventListener('click',()=>$('productDialog').close()); $('productSave').addEventListener('click',saveProduct);
  $('productNameEn').addEventListener('input',()=>{if(!$('productId').value && !$('productSlug').dataset.manual){$('productSlug').value=slugify($('productNameEn').value);}}); $('productSlug').addEventListener('input',()=>{$('productSlug').dataset.manual='1';});
  $('orderDialogClose').addEventListener('click',()=>$('orderDialog').close()); $('orderClose').addEventListener('click',()=>$('orderDialog').close()); $('orderSave').addEventListener('click',saveOrder);
  $('marketingRefreshButton').addEventListener('click', () => loadMarketingStats().catch(handleMarketingError));
  $('whatsappMarketingRefreshButton').addEventListener('click', () =>
    loadWhatsAppMarketingCampaigns().catch(handleWhatsAppMarketingError)
  );
  $('whatsappMarketingCreateForm').addEventListener('submit', event =>
    createWhatsAppMarketingCampaign(event).catch(handleWhatsAppMarketingError)
  );
  $('whatsappMarketingCampaignBody').addEventListener('click', event =>
    handleWhatsAppMarketingTableClick(event).catch(handleWhatsAppMarketingError)
  );
  $('studentFilterForm').addEventListener('submit', async e => { e.preventDefault(); state.studentPage=1; await loadStudents().catch(handleStudentError); });
  $('studentClearFilters').addEventListener('click', async () => { $('studentFilterForm').reset(); state.studentPage=1; await loadStudents().catch(handleStudentError); });
  $('studentRefreshButton').addEventListener('click', () => loadStudentAll().catch(handleStudentError));
  $('studentPrevPage').addEventListener('click', async () => { if(state.studentPage>1){state.studentPage--;await loadStudents().catch(handleStudentError);} });
  $('studentNextPage').addEventListener('click', async () => { if(state.studentPage*state.studentPageSize<state.studentTotal){state.studentPage++;await loadStudents().catch(handleStudentError);} });
  $('studentDialogClose').addEventListener('click', () => $('studentDialog').close());
  $('studentClose').addEventListener('click', () => $('studentDialog').close());
  $('studentSave').addEventListener('click', saveStudent);
  $('studentExportButton').addEventListener('click', async () => {
    try {
      const response=await api(`/api/admin?action=studentexport&${studentFilters()}`);
      const blob=await response.blob(); const url=URL.createObjectURL(blob); const a=document.createElement('a');
      a.href=url; a.download=`quantum-yijing-students-${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch(error){handleStudentError(error);}
  });
  $('filterForm').addEventListener('submit', async e => { e.preventDefault(); state.page=1; await loadRecords().catch(handleError); });
  $('clearFilters').addEventListener('click', async () => { $('filterForm').reset(); state.page=1; await loadRecords().catch(handleError); });
  $('refreshButton').addEventListener('click', () => loadAll().catch(handleError));
  $('prevPage').addEventListener('click', async () => { if(state.page>1){state.page--;await loadRecords().catch(handleError);} });
  $('nextPage').addEventListener('click', async () => { if(state.page*state.pageSize<state.total){state.page++;await loadRecords().catch(handleError);} });
  document.addEventListener('click', async e => {
    const whatsappConversation =
      e.target.closest('[data-whatsapp-phone]');

    if (whatsappConversation) {
      const phone =
        whatsappConversation.dataset.whatsappPhone;

      loadWhatsAppConversation(phone).catch(error =>
        setMessage(
          'whatsappDashboardMessage',
          error.message
        )
      );
    }

    const openButton=e.target.closest('[data-open-id]'); if(openButton) openRecordById(Number(openButton.dataset.openId));
    const followButton=e.target.closest('[data-follow-days]'); if(followButton) quickFollowUp(Number(followButton.dataset.followDays));
    const studentButton=e.target.closest('[data-open-student]'); if(studentButton) openStudentById(Number(studentButton.dataset.openStudent));
    const productButton=e.target.closest('[data-edit-product]'); if(productButton){const row=state.products.find(p=>Number(p.id)===Number(productButton.dataset.editProduct)); if(row) openProduct(row);}
    const paymentButton=e.target.closest('[data-record-payment]');
    if(paymentButton){
      e.preventDefault();
      try{
        const oid=Number(paymentButton.dataset.recordPayment||0);
        if(!oid) throw new Error('Invalid order selected.');
        await loadCommercePayments();
        openPayment(oid);
      }catch(error){
        handleCommerceError(error);
      }
    }
  });
  $('dialogClose').addEventListener('click', () => $('recordDialog').close());
  $('cancelRecord').addEventListener('click', () => $('recordDialog').close());
  $('saveRecord').addEventListener('click', saveRecord);
  $('convertStudent').addEventListener('click', convertToStudent);
  $('addActivityButton').addEventListener('click', () => { $('activityComposer').hidden = false; $('activityDescription').focus(); });
  $('cancelActivity').addEventListener('click', () => { $('activityComposer').hidden = true; $('activityDescription').value=''; });
  $('saveActivity').addEventListener('click', addActivity);
  $('exportButton').addEventListener('click', async () => {
    try {
      const response = await api(`/api/admin?action=export&${filters()}`);
      const blob = await response.blob(); const url=URL.createObjectURL(blob); const a=document.createElement('a');
      a.href=url; a.download=`quantum-yijing-crm-${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch(error){ handleError(error); }
  });

  function handleError(error){
    if(error.status===401){sessionStorage.removeItem('qyAdminToken');showLogin();setMessage('loginMessage','Your session is not authorized. Please log in again.');}
    else setMessage('dashboardMessage',error.message);
  }

  async function openCommercePaymentFromUrl(){
    const url=new URL(window.location.href);
    if(url.searchParams.get('module')!=='commerce') return;
    switchModule('commerce');
    await loadCommerceAll();
    const orderRef=(url.searchParams.get('order')||'').trim();
    if(!orderRef) return;
    const order=state.orders.find(o=>String(o.order_reference||'')===orderRef);
    if(!order){
      setMessage('commerceDashboardMessage',`Order ${orderRef} was not found.`);
      return;
    }
    openPayment(order.id);
  }

  if (state.token) {
    showDashboard();
    const launchUrl=new URL(window.location.href);
    if(launchUrl.searchParams.get('module')==='commerce') openCommercePaymentFromUrl().catch(handleCommerceError);
    else loadAll().catch(handleError);
  } else showLogin();
})();
