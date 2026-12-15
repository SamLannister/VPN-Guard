// VPN Guard: blocks all web traffic unless every public IP you have looks like a VPN.
//
// How a check works:
//   1. Find your public IPv4 (and IPv6, if you have one) using small "what's my IP" services.
//   2. Ask proxycheck.io (or ipquery.io as a backup) what kind of network each IP is on.
//      Answers are cached per IP for 7 days, so they're only asked again for a new IP.
//   3. Allow only if every IP is a VPN, proxy or data-centre (hosting) address, and none
//      is on one of your saved home networks. Anything else, including any error, blocks.

const IPV4_SOURCES = [
  'https://api.ipify.org?format=json',
  'https://ipinfo.io/json',
  'https://ipwho.is/'
];
const IPV6_SOURCE = 'https://api6.ipify.org?format=json';
const CLASSIFY_URL = 'https://proxycheck.io/v2/';
const BACKUP_CLASSIFY_URL = 'https://api.ipquery.io/';
const LOOKUP_HOSTS = ['api.ipify.org', 'api6.ipify.org', 'ipinfo.io', 'ipwho.is', 'proxycheck.io', 'api.ipquery.io'];

const VPN_TYPES = ['vpn', 'hosting', 'data centre'];
const CACHE_DAYS = 7; // whether an IP is a data centre or home broadband almost never changes
const CACHE_MAX = 100;
const CHECK_EVERY_MINUTES = 0.5; // Chrome's minimum alarm period
const BLOCKED_PAGE = chrome.runtime.getURL('blocked.html');
const RULE_ALLOW_LOOKUPS = 1;
const RULE_BLOCK_ALL = 2;

const ALL_RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other'
];

// ---------- helpers ----------

async function fetchJson(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// "as5089", "5089", "AS5089 Virgin Media" -> "AS5089"
function normalizeAsn(value) {
  const m = String(value || '').match(/(?:AS)?\s*(\d+)/i);
  return m ? 'AS' + m[1] : '';
}

async function getSettings() {
  const { homeAsns = [], apiKey = '' } = await chrome.storage.local.get(['homeAsns', 'apiKey']);
  return { homeAsns: homeAsns.map(normalizeAsn).filter(Boolean), apiKey: apiKey.trim() };
}

// ---------- step 1: public IPs ----------

async function getPublicIps() {
  let v4 = null;
  let lastError = null;
  for (const url of IPV4_SOURCES) {
    try {
      const j = await fetchJson(url);
      if (j && j.ip) { v4 = String(j.ip); break; }
    } catch (err) {
      lastError = err;
    }
  }

  // No IPv6 on this connection is normal, so a failure here just means "no IPv6".
  let v6 = null;
  try {
    const j = await fetchJson(IPV6_SOURCE, 5000);
    if (j && j.ip && j.ip.includes(':')) v6 = String(j.ip);
  } catch (_) { /* no IPv6 */ }

  const ips = [...new Set([v4, v6].filter(Boolean))];
  if (!ips.length) throw new Error(lastError ? lastError.message : 'No IP service answered');
  return ips;
}

// ---------- step 2: what kind of network is each IP on ----------

async function classifyWithProxycheck(ip, apiKey) {
  const params = new URLSearchParams({ vpn: '1', asn: '1' });
  if (apiKey) params.set('key', apiKey);
  const j = await fetchJson(CLASSIFY_URL + encodeURIComponent(ip) + '?' + params);

  // The answer is keyed by the IP; take the first object-valued entry to be safe with IPv6 formatting.
  const r = Object.values(j || {}).find(v => v && typeof v === 'object' && ('proxy' in v || 'type' in v));
  if (!r || (j.status !== 'ok' && j.status !== 'warning')) {
    throw new Error('proxycheck.io: ' + (j && j.message ? j.message : 'no answer (status ' + (j && j.status) + ')'));
  }
  return {
    asn: normalizeAsn(r.asn),
    provider: r.provider || r.organisation || '',
    type: r.type || '',
    proxy: r.proxy === 'yes',
    operator: (r.operator && r.operator.name) || '',
    source: 'proxycheck.io'
  };
}

async function classifyWithIpquery(ip) {
  const j = await fetchJson(BACKUP_CLASSIFY_URL + encodeURIComponent(ip) + '?format=json');
  const risk = j && j.risk;
  if (!risk || typeof risk.is_datacenter !== 'boolean') throw new Error('ipquery.io: no answer');
  const isp = j.isp || {};
  return {
    asn: normalizeAsn(isp.asn),
    provider: isp.org || isp.isp || '',
    type: risk.is_vpn ? 'VPN' : risk.is_datacenter ? 'Data centre' : risk.is_mobile ? 'Mobile' : 'Not a data centre',
    proxy: Boolean(risk.is_vpn || risk.is_proxy || risk.is_tor),
    operator: '',
    source: 'ipquery.io'
  };
}

async function classify(ip, apiKey) {
  const { cache = {} } = await chrome.storage.local.get('cache');
  const hit = cache[ip];
  if (hit && Date.now() - hit.at < CACHE_DAYS * 86400e3) return hit;

  // proxycheck.io first; if it refuses (daily limit, outage), ask ipquery.io instead.
  let result;
  try {
    result = await classifyWithProxycheck(ip, apiKey);
  } catch (primaryErr) {
    try {
      result = await classifyWithIpquery(ip);
    } catch (backupErr) {
      throw new Error(primaryErr.message + '; ' + backupErr.message);
    }
  }

  const info = { ip, ...result, at: Date.now() };
  cache[ip] = info;
  const keys = Object.keys(cache);
  if (keys.length > CACHE_MAX) {
    keys.sort((a, b) => cache[a].at - cache[b].at).slice(0, keys.length - CACHE_MAX).forEach(k => delete cache[k]);
  }
  await chrome.storage.local.set({ cache });
  return info;
}

// ---------- step 3: verdict ----------

function judge(info, homeAsns) {
  if (info.asn && homeAsns.includes(info.asn)) return 'home';
  if (info.proxy || VPN_TYPES.includes(info.type.toLowerCase())) return 'vpn';
  return 'notVpn';
}

// ---------- blocking ----------

async function setBlockRules(blocked) {
  const removeRuleIds = [RULE_ALLOW_LOOKUPS, RULE_BLOCK_ALL];
  const addRules = blocked ? [
    { id: RULE_ALLOW_LOOKUPS, priority: 2, action: { type: 'allow' },
      condition: { requestDomains: LOOKUP_HOSTS, resourceTypes: ['xmlhttprequest', 'other'] } },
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
  const settings = await getSettings();
  let state;

  try {
    const ips = await getPublicIps();
    const results = [];
    for (const ip of ips) {
      try {
        const info = await classify(ip, settings.apiKey);
        results.push({ ...info, verdict: judge(info, settings.homeAsns) });
      } catch (err) {
        results.push({ ip, verdict: 'classifyFailed', error: String(err.message || err) });
      }
    }
    // Worst result wins.
    const order = ['classifyFailed', 'home', 'notVpn', 'vpn'];
    const reason = order.find(v => results.some(r => r.verdict === v));
    state = { ok: reason === 'vpn', reason, results, checkedAt: Date.now() };
  } catch (err) {
    state = { ok: false, reason: 'lookupFailed', error: String(err.message || err), results: [], checkedAt: Date.now() };
  }

  await setBlockRules(!state.ok);
  await chrome.storage.session.set({ state });

  if (!state.ok && (!prev || prev.ok)) {
    // Just went off-VPN (or the browser just started): sweep tabs and show the notice.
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
  await chrome.storage.local.remove(['notVpn', 'vpn']); // settings from version 1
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
  if (area === 'local' && (changes.homeAsns || changes.apiKey)) check();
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
