const el = id => document.getElementById(id);
const copy = {
  title: ['ASHA inbox', 'ଆଶା ଇନବକ୍ସ'],
  intro: ['Sign in with your assigned worker account.', 'ଆପଣଙ୍କ କର୍ମୀ ଆକାଉଣ୍ଟରେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।'],
  email: ['Email', 'ଇମେଲ୍'],
  password: ['Password', 'ପାସୱାର୍ଡ'],
  login: ['Sign in', 'ସାଇନ୍ ଇନ୍'],
  logout: ['Sign out', 'ସାଇନ୍ ଆଉଟ୍'],
  waiting: ['Waiting', 'ଅପେକ୍ଷାରତ'],
  active: ['My cases', 'ମୋ ମାମଲା'],
  closed: ['Resolved', 'ସମାଧାନ ହୋଇଛି'],
  back: ['Back to inbox', 'ଇନବକ୍ସକୁ ଫେରନ୍ତୁ'],
  claim: ['Claim case', 'ମାମଲା ଗ୍ରହଣ କରନ୍ତୁ'],
  claimHint: ['Claim this case to view messages and reply on WhatsApp.', 'ବାର୍ତ୍ତା ଦେଖିବାକୁ ଓ ହ୍ୱାଟସ୍ଆପ୍‌ରେ ଉତ୍ତର ଦେବାକୁ ଏହି ମାମଲା ଗ୍ରହଣ କରନ୍ତୁ।'],
  reply: ['Reply on WhatsApp', 'ହ୍ୱାଟସ୍ଆପ୍‌ରେ ଉତ୍ତର'],
  send: ['Send reply', 'ଉତ୍ତର ପଠାନ୍ତୁ'],
  guidance: ['Guidance shared', 'ପରାମର୍ଶ ଦିଆଗଲା'],
  visit: ['Home visit planned', 'ଘର ପରିଦର୍ଶନ ଯୋଜନା'],
  anm: ['Referred to ANM / CHO', 'ANM / CHOଙ୍କୁ ପଠାଗଲା'],
  phc: ['Referred to PHC', 'PHCକୁ ପଠାଗଲା'],
  resolve: ['Resolve case', 'ମାମଲା ବନ୍ଦ କରନ୍ତୁ'],
  empty: ['No cases here.', 'ଏଠାରେ କୌଣସି ମାମଲା ନାହିଁ।'],
  select: ['Select a case', 'ଏକ ମାମଲା ବାଛନ୍ତୁ'],
  expired: ['24h WhatsApp reply window expired. Waiting for the resident to message again.', '୨୪ ଘଣ୍ଟାର ହ୍ୱାଟସ୍ଆପ୍ ଉତ୍ତର ସମୟ ସୀମା ଶେଷ ହୋଇଛି। ବାସିନ୍ଦାଙ୍କ ପରବର୍ତ୍ତୀ ବାର୍ତ୍ତାକୁ ଅପେକ୍ଷା।'],
  windowExpiredShort: ['Reply window expired', 'ଉତ୍ତର ସମୟ ସୀମା ଶେଷ'],
  media: ['Open attachment', 'ସଂଲଗ୍ନ ଫାଇଲ୍ ଖୋଲନ୍ତୁ'],
  pincodes: ['Pincodes', 'ପିନକୋଡ୍'],
  downloadPdf: ['Download PDF', 'PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ'],
  attachmentAlt: ['Resident attachment', 'ବାସିନ୍ଦାଙ୍କ ସଂଲଗ୍ନ ଛବି'],
  unconfirmed: ['WhatsApp delivery could not be confirmed.', 'ହ୍ୱାଟସ୍ଆପ୍ ଡେଲିଭରି ନିଶ୍ଚିତ ହୋଇପାରିଲା ନାହିଁ।'],
  skippedSend: ['Case updated; WhatsApp reply window had expired.', 'ମାମଲା ଅପଡେଟ୍ ହୋଇଛି; ହ୍ୱାଟସ୍ଆପ୍ ଉତ୍ତର ସମୟ ଶେଷ ହୋଇସାରିଥିଲା।'],
  conflict: ['This case was already claimed or closed.', 'ଏହି ମାମଲା ପୂର୍ବରୁ ଗ୍ରହଣ କିମ୍ବା ବନ୍ଦ ହୋଇସାରିଛି।'],
  forbidden: ['This account has no portal access.', 'ଏହି ଆକାଉଣ୍ଟରେ ପୋର୍ଟାଲ୍ ଅନୁମତି ନାହିଁ।'],
  authExpired: ['Session expired. Please sign in again.', 'ସେସନ୍ ଶେଷ ହୋଇଛି। ଦୟାକରି ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।'],
  signInUnavailable: ['Portal sign-in is unavailable.', 'ପୋର୍ଟାଲ୍ ସାଇନ୍ ଇନ୍ ଉପଲବ୍ଧ ନାହିଁ।'],
  signInFailed: ['Sign-in failed. Check your worker credentials.', 'ସାଇନ୍ ଇନ୍ ବିଫଳ ହୋଇଛି। ଆପଣଙ୍କ ଇମେଲ୍ ଓ ପାସୱାର୍ଡ ଯାଞ୍ଚ କରନ୍ତୁ।'],
  requestFailed: ['The request could not be completed. Please retry.', 'ଅନୁରୋଧ ସମ୍ପୂର୍ଣ୍ଣ ହୋଇପାରିଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'],
  mediaMissing: ['Attachment is no longer available from WhatsApp.', 'ସଂଲଗ୍ନ ଫାଇଲ୍‌ଟି ହ୍ୱାଟସ୍ଆପ୍‌ରେ ଆଉ ଉପଲବ୍ଧ ନାହିଁ।'],
  emptyReply: ['Please enter a reply message.', 'ଦୟାକରି ଉତ୍ତର ଲେଖନ୍ତୁ।'],
  accepted: ['sent', 'ପଠାଗଲା'],
  pending: ['sending', 'ପଠାଯାଉଛି'],
  skipped: ['not sent (window)', 'ପଠାଯାଇନାହିଁ'],
  deliveryUnconfirmed: ['unconfirmed', 'ଅନିଶ୍ଚିତ']
};

let language = 0;
let authConfig;
let access;
let refreshToken;
let tokenExpiresAt = 0;
let cases = [];
let tab = 'waiting';
let selected;
let busy = false;
let refreshing = false;
let refreshPending = false;
const attachments = new Set();
const messageNodes = new Map();

const tr = name => copy[name]?.[language] ?? name;
const status = message => { el('status').textContent = message; };
const shortCode = id => String(id || '').slice(0, 4).toUpperCase();
const isWindowExpired = ticket => !ticket || Date.now() - Date.parse(ticket.last_inbound) >= (24 * 60 - 5) * 60000;

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function clearThread() {
  for (const url of attachments) URL.revokeObjectURL(url);
  attachments.clear();
  messageNodes.clear();
  el('thread').replaceChildren();
}

function formatMeta(message) {
  const time = new Date(message.created_at).toLocaleTimeString(language ? 'or-IN' : 'en-IN');
  if (message.delivery === 'received') return time;
  const label = message.delivery === 'unconfirmed' ? tr('deliveryUnconfirmed') : tr(message.delivery);
  return `${time} · ${label}`;
}

function updateBusyUi() {
  el('claim').disabled = busy;
  el('close').querySelector('button').disabled = busy;
  const current = cases.find(ticket => ticket.id === selected);
  const expired = isWindowExpired(current);
  el('reply').querySelector('button').disabled = busy || expired;
  el('reply').elements.content.readOnly = expired;
}

async function loadAuthConfig() {
  if (authConfig) return authConfig;
  const config = await fetch('/asha/config');
  if (!config.ok) throw new Error(tr('signInUnavailable'));
  authConfig = await config.json();
  return authConfig;
}

async function ensureFreshToken() {
  if (!access || !refreshToken || !tokenExpiresAt || Date.now() < tokenExpiresAt - 60000) return;
  try {
    const { url, key } = await loadAuthConfig();
    const response = await fetch(new URL('/auth/v1/token?grant_type=refresh_token', url), {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken })
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) {
        logout();
        throw new Error(tr('authExpired'));
      }
      return;
    }
    const data = await response.json();
    access = data.access_token;
    refreshToken = data.refresh_token || refreshToken;
    tokenExpiresAt = data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : 0;
  } catch (error) {
    if (!access) throw error;
  }
}

async function api(path, options = {}) {
  await ensureFreshToken();
  const response = await fetch('/asha/api' + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }
  });
  if (!response.ok) {
    if (response.status === 401) {
      logout();
      throw new Error(tr('authExpired'));
    }
    if (response.status === 409) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error === 'window' ? tr('expired') : tr('conflict'));
    }
    if (response.status === 404 && path.includes('/media/')) {
      throw new Error(tr('mediaMissing'));
    }
    throw new Error(response.status === 403 ? tr('forbidden') : tr('requestFailed'));
  }
  return response;
}

function renderList() {
  const counts = { waiting: 0, active: 0, closed: 0 };
  for (const ticket of cases) {
    if (Object.hasOwn(counts, ticket.status)) counts[ticket.status] += 1;
  }
  document.querySelectorAll('[data-tab]').forEach(button => {
    const key = button.dataset.tab;
    button.setAttribute('aria-pressed', key === tab);
    button.textContent = `${tr(key)} (${counts[key] ?? 0})`;
  });

  const visible = cases.filter(ticket => ticket.status === tab);
  el('cases').replaceChildren(...visible.map(ticket => {
    const button = node('button', `${ticket.pincode} · #${shortCode(ticket.id)}`);
    button.type = 'button';
    button.className = 'case';
    button.setAttribute('aria-current', ticket.id === selected);
    button.append(node('small', new Date(ticket.created_at).toLocaleString(language ? 'or-IN' : 'en-IN')));
    if (ticket.status === 'active' && isWindowExpired(ticket)) {
      const warn = node('small', tr('windowExpiredShort'));
      warn.className = 'warn';
      button.append(warn);
    }
    button.onclick = () => {
      selected = ticket.id;
      clearThread();
      el('case-title').textContent = `${ticket.pincode} · #${shortCode(ticket.id)}`;
      el('detail').textContent = ticket.status === 'waiting' ? tr('claimHint') : tr(ticket.status);
      for (const id of ['claim', 'reply', 'close']) el(id).hidden = true;
      el('reply').reset();
      el('layout').classList.add('opened');
      refresh(true);
    };
    return button;
  }));
  if (!visible.length) el('cases').append(node('p', tr('empty')));
}

function renderMessages(caseId, messages) {
  const thread = el('thread');
  const seen = new Set();
  let appended = false;

  for (const message of messages) {
    seen.add(message.id);
    const metaText = formatMeta(message);
    const existing = messageNodes.get(message.id);
    if (existing) {
      if (existing.meta.textContent !== metaText) {
        existing.meta.textContent = metaText;
      }
      continue;
    }

    const item = node('article', message.body);
    item.className = 'bubble ' + message.sender;
    const meta = node('small', metaText);
    item.append(meta);
    if (message.media_kind) {
      const button = node('button', tr('media'));
      button.type = 'button';
      button.onclick = async () => {
        button.disabled = true;
        try {
          const file = await (await api('/cases/' + caseId + '/media/' + message.id)).blob();
          if (!item.isConnected) return;
          const url = URL.createObjectURL(file);
          attachments.add(url);
          const media = message.media_kind === 'audio' ? document.createElement('audio')
            : message.media_kind === 'image' ? document.createElement('img') : node('a', tr('downloadPdf'));
          if (media.tagName === 'A') {
            media.href = url;
            media.download = 'attachment.pdf';
          } else {
            media.src = url;
            media.controls = true;
            media.alt = tr('attachmentAlt');
          }
          button.replaceWith(media);
        } catch (error) {
          button.disabled = false;
          status(error.message);
        }
      };
      item.append(button);
    }
    messageNodes.set(message.id, { item, meta });
    thread.append(item);
    appended = true;
  }

  for (const [id, entry] of messageNodes.entries()) {
    if (!seen.has(id)) {
      entry.item.remove();
      messageNodes.delete(id);
    }
  }
  if (appended) thread.scrollTop = thread.scrollHeight;
}

async function refresh(force = false) {
  if (!access) return;
  if (refreshing) {
    if (force) refreshPending = true;
    return;
  }
  refreshing = true;
  try {
    const list = await (await api('/cases')).json();
    cases = list.cases;
    const areaText = Array.isArray(list.pincodes) && list.pincodes.length
      ? ` · ${tr('pincodes')}: ${list.pincodes.join(', ')}`
      : '';
    el('worker').textContent = list.worker + areaText;
    renderList();

    const current = cases.find(ticket => ticket.id === selected);
    el('case-title').textContent = current ? `${current.pincode} · #${shortCode(current.id)}` : tr('select');
    if (!current) {
      el('detail').textContent = '';
    } else if (current.status === 'waiting') {
      el('detail').textContent = tr('claimHint');
    } else if (current.status === 'active' && isWindowExpired(current)) {
      el('detail').textContent = tr('expired');
    } else {
      el('detail').textContent = current.outcome || tr(current.status);
    }

    el('claim').hidden = current?.status !== 'waiting';
    const active = current?.status === 'active';
    const expired = isWindowExpired(current);
    const hasDraft = Boolean(el('reply').elements.content.value.trim());
    el('reply').hidden = !active || (expired && !hasDraft);
    el('close').hidden = !active;
    updateBusyUi();

    if (!current || current.status === 'waiting') {
      clearThread();
      return;
    }
    const { messages } = await (await api('/cases/' + current.id)).json();
    if (selected !== current.id || !access) return;
    renderMessages(current.id, messages);
  } catch (error) {
    status(error.message);
  } finally {
    refreshing = false;
    if (refreshPending && access) {
      refreshPending = false;
      refresh();
    }
  }
}

async function act(action, content) {
  if (!selected || busy) return;
  busy = true;
  updateBusyUi();
  try {
    const result = await (await api('/cases/' + selected + '/' + action, {
      method: 'POST',
      body: JSON.stringify({ content, requestKey: crypto.randomUUID() })
    })).json();
    if (result.delivery === 'unconfirmed') status(tr('unconfirmed'));
    else if (result.delivery === 'skipped') status(tr('skippedSend'));
    else status('');
    if (action === 'reply') el('reply').reset();
    if (action === 'claim') tab = 'active';
    if (action === 'close') tab = 'closed';
  } catch (error) {
    status(error.message);
  } finally {
    busy = false;
    updateBusyUi();
    await refresh(true);
  }
}

function logout() {
  const oldToken = access;
  access = undefined;
  refreshToken = undefined;
  tokenExpiresAt = 0;
  selected = undefined;
  cases = [];
  refreshPending = false;
  clearThread();
  el('cases').replaceChildren();
  el('reply').reset();
  el('sign-in').reset();
  el('workspace').hidden = true;
  el('logout').hidden = true;
  el('sign-in').hidden = false;
  if (oldToken && authConfig) {
    fetch(new URL('/auth/v1/logout', authConfig.url), {
      method: 'POST',
      headers: { apikey: authConfig.key, Authorization: 'Bearer ' + oldToken }
    }).catch(() => {});
  }
}

el('sign-in').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const { url, key } = await loadAuthConfig();
    const response = await fetch(new URL('/auth/v1/token?grant_type=password', url), {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    if (!response.ok) throw new Error(tr('signInFailed'));
    const session = await response.json();
    access = session.access_token;
    refreshToken = session.refresh_token;
    tokenExpiresAt = session.expires_in ? Date.now() + Number(session.expires_in) * 1000 : 0;
    form.reset();
    form.hidden = true;
    el('workspace').hidden = false;
    el('logout').hidden = false;
    status('');
    await refresh(true);
  } catch (error) {
    status(error.message);
  } finally {
    button.disabled = false;
  }
};

el('logout').onclick = () => { logout(); status(''); };
el('language').onclick = () => {
  language = 1 - language;
  document.documentElement.lang = language ? 'or' : 'en';
  el('language').textContent = language ? 'English' : 'ଓଡ଼ିଆ';
  document.querySelectorAll('[data-copy]').forEach(item => { item.textContent = tr(item.dataset.copy); });
  clearThread();
  status('');
  renderList();
  refresh(true);
};
document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => {
  tab = button.dataset.tab;
  renderList();
});
el('back').onclick = () => {
  selected = undefined;
  clearThread();
  el('layout').classList.remove('opened');
  refresh(true);
};
el('claim').onclick = () => act('claim', '');
el('reply').onsubmit = event => {
  event.preventDefault();
  const value = event.currentTarget.elements.content.value.trim();
  if (!value) {
    status(tr('emptyReply'));
    return;
  }
  act('reply', value);
};
el('close').onsubmit = event => {
  event.preventDefault();
  act('close', event.currentTarget.elements.outcome.value);
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && access) refresh();
});
setInterval(() => {
  if (!document.hidden && access) refresh();
}, 5000);
