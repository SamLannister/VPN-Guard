// VPN Guard: checks your public IP and blocks all web traffic when you're not on the VPN.

const LOOKUP_URL = 'https://ipinfo.io/json';
const LOOKUP_HOST = 'ipinfo.io';
const CHECK_EVERY_MINUTES = 0.5; // Chrome's minimum alarm period
const BLOCKED_PAGE = chrome.runtime.getURL('blocked.html');
const RULE_ALLOW_LOOKUP = 1;
const RULE_BLOCK_ALL = 2;

const ALL_RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other'
];

// ---------- settings & evaluation ----------

async function getSettings() {
  const { notVpn = [], vpn = [] } = await chrome.storage.local.get(['notVpn', 'vpn']);
  return { notVpn, vpn };
}

// An entry matches if it equals the IP exactly or appears in the network owner's name.
function matches(entry, info) {
  const e = entry.trim().toLowerCase();
  if (!e) return false;
  return info.ip === e || info.org.toLowerCase().includes(e);
}

function evaluate(info, settings) {
  if (!settings.notVpn.length && !settings.vpn.length) return { ok: false, reason: 'notConfigured' };
  if (settings.notVpn.some(e => matches(e, info))) return { ok: false, reason: 'notVpn' };
  if (settings.vpn.length && !settings.vpn.some(e => matches(e, info))) return { ok: false, reason: 'unknownNetwork' };
  return { ok: true, reason: 'ok' };
}

async function lookup() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(LOOKUP_URL, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error('IP lookup returned HTTP ' + res.status);
    const j = await res.json();
    return { ip: j.ip || '', org: j.org || '', city: j.city || '', country: j.country || '' };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- blocking ----------

async function setBlockRules(blocked) {
  const removeRuleIds = [RULE_ALLOW_LOOKUP, RULE_BLOCK_ALL];
  const addRules = blocked ? [
    { id: RULE_ALLOW_LOOKUP, priority: 2, action: { type: 'allow' },
      condition: { requestDomains: [LOOKUP_HOST], resourceTypes: ['xmlhttprequest', 'other'] } },
    { id: RULE_BLOCK_ALL, priority: 1, action: { type: 'block' },
      condition: { resourceTypes: ALL_RESOURCE_TYPES } }
  ] : [];
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
}

function isWebUrl(url) {
  return /^(https?|ftp|wss?):/i.test(url || '');
}

function blockedUrlFor(original) {
  return original ? `${BLOCKED_PAGE}?url=${encodeURIComponent(original)}` : BLOCKED_PAGE;
}

async function redirectWebTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    const url = tab.pendingUrl || tab.url;
    if (isWebUrl(url)) chrome.tabs.update(tab.id, { url: blockedUrlFor(url) }).catch(() => {});
  }
}

async function ensureBlockedTab() {
  const existing = await chrome.tabs.query({ url: BLOCKED_PAGE + '*' });
  if (existing.length) {
    await chrome.tabs.update(existing[0].id, { active: true }).catch(() => {});
    if (existing[0].windowId) chrome.windows.update(existing[0].windowId, { focused: true }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: BLOCKED_PAGE, active: true }).catch(() => {});
  }
}

// ---------- the check ----------

let inFlight = null;

function check() {
  if (!inFlight) inFlight = runCheck().finally(() => { inFlight = null; });
  return inFlight;
}

async function runCheck() {
  const { state: prev } = await chrome.storage.session.get('state');
  let state;
  try {
    const info = await lookup();
    const verdict = evaluate(info, await getSettings());
    state = { ...verdict, ...info, checkedAt: Date.now() };
  } catch (err) {
    state = { ok: false, reason: 'lookupFailed', error: String(err && err.message || err), checkedAt: Date.now() };
  }

  await setBlockRules(!state.ok);
  await chrome.storage.session.set({ state });

  if (!state.ok && (!prev || prev.ok)) {
    // Just went off-VPN (or browser just started): sweep tabs and show the notice.
    await redirectWebTabs();
    await ensureBlockedTab();
  }
  chrome.action.setBadgeText({ text: state.ok ? '' : 'OFF' });
  chrome.action.setBadgeBackgroundColor({ color: '#c62828' });
  return state;
}

// ---------- events ----------

async function boot() {
  // Fail closed: block until the first check says otherwise.
  await setBlockRules(true);
  chrome.alarms.create('vpn-check', { periodInMinutes: CHECK_EVERY_MINUTES });
  await check();
}

chrome.runtime.onStartup.addListener(boot);
chrome.runtime.onInstalled.addListener(boot);

chrome.alarms.onAlarm.addListener(a => { if (a.name === 'vpn-check') check(); });

// Catch any navigation while blocked and send that tab to the notice page.
chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0 || !isWebUrl(details.url)) return;
  const { state } = await chrome.storage.session.get('state');
  if (state && state.ok) return;
  chrome.tabs.update(details.tabId, { url: blockedUrlFor(details.url) }).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.notVpn || changes.vpn)) check();
});

chrome.action.onClicked.addListener(async () => {
  const { state } = await chrome.storage.session.get('state');
  if (state && state.ok) chrome.runtime.openOptionsPage();
  else ensureBlockedTab();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'check') {
    check().then(reply);
    return true;
  }
  if (msg && msg.type === 'getState') {
    chrome.storage.session.get('state').then(({ state }) => reply(state || null));
    return true;
  }
});
