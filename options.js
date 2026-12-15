const $ = id => document.getElementById(id);
let current = null;

const toLines = text => text.split('\n').map(s => s.trim()).filter(Boolean);
const normalizeAsn = v => { const m = String(v || '').match(/(?:AS)?\s*(\d+)/i); return m ? 'AS' + m[1] : ''; };

function render(state) {
  current = state;
  renderResults($('results'), state);
  const asns = currentNonVpnAsns();
  $('mark-home').disabled = !asns.length;
  $('mark-home').title = asns.length ? '' : 'Only available when the current connection is not a VPN';
}

// Home networks can only be added from a connection that isn't a VPN, so a VPN can't be blocked by mistake.
function currentNonVpnAsns() {
  if (!current || !current.results) return [];
  return current.results.filter(r => r.asn && (r.verdict === 'notVpn' || r.verdict === 'home')).map(r => r.asn);
}

async function load() {
  const { homeAsns = [], apiKey = '' } = await chrome.storage.local.get(['homeAsns', 'apiKey']);
  $('homeAsns').value = homeAsns.join('\n');
  $('apiKey').value = apiKey;
  updateKeyWarning();
}

function updateKeyWarning() {
  $('key-warning').hidden = Boolean($('apiKey').value.trim());
}
$('apiKey').addEventListener('input', updateKeyWarning);

async function save() {
  const homeAsns = [...new Set(toLines($('homeAsns').value).map(normalizeAsn).filter(Boolean))];
  $('homeAsns').value = homeAsns.join('\n');
  await chrome.storage.local.set({ homeAsns, apiKey: $('apiKey').value.trim() });
  $('saved').hidden = false;
  setTimeout(() => { $('saved').hidden = true; }, 1500);
}

$('mark-home').addEventListener('click', () => {
  const lines = toLines($('homeAsns').value);
  for (const asn of currentNonVpnAsns()) if (!lines.includes(asn)) lines.push(asn);
  $('homeAsns').value = lines.join('\n');
  save();
});
$('save').addEventListener('click', save);
$('refresh').addEventListener('click', async () => render(await chrome.runtime.sendMessage({ type: 'check' })));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.state) render(changes.state.newValue);
});

load();
chrome.runtime.sendMessage({ type: 'getState' }).then(render);
