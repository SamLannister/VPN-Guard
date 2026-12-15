const $ = id => document.getElementById(id);
const target = new URLSearchParams(location.search).get('url');

const MESSAGES = {
  notConfigured: 'VPN Guard isn\'t set up yet, so everything is blocked. Open Settings to tell it what your normal (non-VPN) connection looks like.',
  notVpn: 'You\'re on your normal connection. All connections are blocked until you connect to your VPN.',
  unknownNetwork: 'This network isn\'t one of your VPN networks. All connections are blocked until you connect to your VPN.',
  lookupFailed: 'Couldn\'t reach the IP check (no internet, or your VPN kill switch is blocking traffic). Connections stay blocked until the VPN is up.'
};

if (target) {
  $('target').textContent = target;
  $('target-line').hidden = false;
}

function render(state) {
  if (!state) return;
  $('ip').textContent = state.ip || '—';
  $('org').textContent = state.org || (state.error ? state.error : '—');
  $('checked').textContent = new Date(state.checkedAt).toLocaleTimeString();

  if (state.ok) {
    document.body.className = 'status-good';
    $('title').textContent = 'VPN connected';
    if (target) {
      $('message').textContent = 'Taking you back…';
      location.replace(target);
    } else {
      $('message').textContent = 'Connections are allowed again. You can close this tab.';
    }
  } else {
    document.body.className = 'status-bad';
    $('title').textContent = 'VPN is not enabled';
    $('message').textContent = MESSAGES[state.reason] || MESSAGES.notVpn;
  }
}

async function checkNow() {
  const btn = $('check');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    render(await chrome.runtime.sendMessage({ type: 'check' }));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check now';
  }
}

$('check').addEventListener('click', checkNow);
$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());

// Background checks (every 30s) update this page too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.state) render(changes.state.newValue);
});

chrome.runtime.sendMessage({ type: 'getState' }).then(render);
setInterval(() => { if (document.visibilityState === 'visible') checkNow(); }, 15000);
