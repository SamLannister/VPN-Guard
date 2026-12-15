// Shared by the notice page and Settings: draws one card per public IP.

const VERDICT_LABELS = {
  vpn: 'VPN / data centre: allowed',
  notVpn: 'Not a VPN: blocked',
  home: 'Your home network: blocked',
  classifyFailed: 'Couldn\'t check: blocked'
};

function renderResults(container, state) {
  container.textContent = '';
  if (!state) return;
  if (!state.results || !state.results.length) {
    const card = document.createElement('div');
    card.className = 'card';
    card.textContent = state.error ? 'Error: ' + state.error : 'No result yet.';
    container.appendChild(card);
    return;
  }
  for (const r of state.results) {
    const card = document.createElement('div');
    card.className = 'card';
    const rows = [
      ['IP', r.ip],
      ['Network', [r.asn, r.provider].filter(Boolean).join(' ') || '—'],
      ['Type', r.type || '—'],
      ['VPN', r.operator || (r.proxy ? 'yes' : '—')],
      ['Result', VERDICT_LABELS[r.verdict] || r.verdict]
    ];
    if (r.source) rows.push(['Checked by', r.source]);
    if (r.error) rows.push(['Error', r.error]);
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = 'row';
      const a = document.createElement('span');
      a.textContent = label;
      const b = document.createElement(label === 'IP' ? 'code' : 'span');
      b.textContent = value;
      if (label === 'Result') b.style.color = r.verdict === 'vpn' ? 'var(--good)' : 'var(--bad)';
      row.append(a, b);
      card.appendChild(row);
    }
    container.appendChild(card);
  }
}
