const $ = id => document.getElementById(id);
let current = null;

const toLines = text => text.split('\n').map(s => s.trim()).filter(Boolean);
// "AS7922 Comcast Cable Communications, LLC" -> "Comcast Cable Communications, LLC"
const orgName = org => (org || '').replace(/^AS\d+\s+/i, '');

function render(state) {
  current = state;
  if (!state) return;
  $('ip').textContent = state.ip || '—';
  $('org').textContent = state.org || state.error || '—';
  $('status').textContent = state.ok ? 'Allowed (VPN)' : 'Blocked';
  $('status').style.color = state.ok ? 'var(--good)' : 'var(--bad)';
  const known = Boolean(state.ip);
  $('mark-normal').disabled = !known;
  $('mark-vpn').disabled = !known;
}

async function load() {
  const { notVpn = [], vpn = [] } = await chrome.storage.local.get(['notVpn', 'vpn']);
  $('notVpn').value = notVpn.join('\n');
  $('vpn').value = vpn.join('\n');
}

async function save() {
  await chrome.storage.local.set({ notVpn: toLines($('notVpn').value), vpn: toLines($('vpn').value) });
  $('saved').hidden = false;
  setTimeout(() => { $('saved').hidden = true; }, 1500);
}

function addLine(id, value) {
  if (!value) return;
  const lines = toLines($(id).value);
  if (!lines.includes(value)) lines.push(value);
  $(id).value = lines.join('\n');
  save();
}

$('mark-normal').addEventListener('click', () => addLine('notVpn', orgName(current && current.org) || (current && current.ip)));
$('mark-vpn').addEventListener('click', () => addLine('vpn', orgName(current && current.org) || (current && current.ip)));
$('save').addEventListener('click', save);
$('refresh').addEventListener('click', async () => render(await chrome.runtime.sendMessage({ type: 'check' })));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.state) render(changes.state.newValue);
});

load();
chrome.runtime.sendMessage({ type: 'getState' }).then(render);
