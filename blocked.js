const $ = id => document.getElementById(id);
const target = new URLSearchParams(location.search).get('url');

const MESSAGES = {
  notVpn: 'Your connection isn\'t a VPN. All connections are blocked until you connect to your VPN.',
  home: 'You\'re on your home network. All connections are blocked until you connect to your VPN.',
  classifyFailed: 'Couldn\'t confirm whether your connection is a VPN, so connections stay blocked. If this keeps happening, the free daily limit may be used up: add a free proxycheck.io API key in Settings.',
  lookupFailed: 'Couldn\'t find your public IP (no internet, or your VPN kill switch is blocking traffic). Connections stay blocked until the VPN is up.'
};

if (target) {
  $('target').textContent = target;
  $('target-line').hidden = false;
}

function render(state) {
  if (!state) return;
  renderResults($('results'), state);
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
