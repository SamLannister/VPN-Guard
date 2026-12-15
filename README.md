# VPN Guard

A Chrome extension that blocks all browsing until your public IP shows you're on your VPN.

When you're off the VPN, every web request is blocked and open tabs are sent to a local
"VPN is not enabled" page with a **Check now** button. Once the VPN is up, you're taken back
to the page you were trying to open.

## How it works

- Looks up your public IP and network name at [ipinfo.io](https://ipinfo.io) every 30 seconds
  (every 15 seconds while the notice tab is open, or right away with **Check now**).
- If the network matches your "not VPN" list (or isn't on your optional "VPN" list),
  it blocks all requests with `declarativeNetRequest` and redirects web tabs to the notice page.
- If the lookup fails (no internet, kill switch active), it stays blocked.
- On browser startup everything is blocked until the first check passes.
- The toolbar icon shows a red **OFF** badge while blocked.

## Install

1. Go to `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Everything is blocked until it's set up. Open **Settings** from the notice tab.
4. With the VPN **off**, click **"This is my normal connection (block it)"**. That saves your
   internet provider's name to the block list.
5. Connect the VPN and click **Check now**.
6. Optional: on the extension's **Details** page, turn on **Allow in Incognito**.

## Settings

- **Not VPN: always block**: one entry per line, either an exact IP or part of the network name
  (for example `Comcast`). Network names are more reliable than IPs, because home IPs change.
- **VPN: only allow these** (optional): if filled in, only matching networks are allowed.
  VPN servers often show their hosting company's name rather than the VPN brand, so check
  what it says with the VPN on first.

## Limits

- Chrome's own pages (`chrome://`, the new tab page) can't be blocked.
- Turning the extension off removes the block. This is a browser guard, not a replacement
  for your VPN's kill switch.
