# VPN Guard

A Chrome extension that blocks all browsing unless your public IP is a VPN or data-centre address.

When you're off the VPN, every web request is blocked and open tabs are sent to a local
"VPN is not enabled" page with a **Check now** button. Once the VPN is up, you're taken back
to the page you were trying to open. There's nothing to configure for your VPN: any server,
any IP, works.

## How a check works

1. **Find your public IPs.** IPv4 from [ipify](https://www.ipify.org), falling back to
   ipinfo.io and ipwho.is. IPv6 too, if your connection has it.
2. **Classify each IP** with [ipquery.io](https://ipquery.io): is it a VPN, a proxy,
   a data centre, or an ordinary home/business connection? If ipquery.io doesn't answer,
   [proxycheck.io](https://proxycheck.io) is asked instead. Neither needs an API key or an
   account. Each IP is looked up once and remembered for 7 days, so lookups only happen for
   IPs it hasn't seen recently.
3. **Decide.** Browsing is allowed only if *every* IP is a VPN, proxy or data-centre (hosting)
   address, and none is on your home-network list. Anything else blocks, including any error:
   no internet, or both detection services unavailable.

Checks run every 30 seconds, every 15 seconds while the notice tab is open, and right away
with **Check now**. On browser startup everything is blocked until the first check passes.
The toolbar icon shows a red **OFF** badge while blocked.

Checking IPv4 and IPv6 separately catches a VPN that only tunnels IPv4 while IPv6 traffic
goes out over your home connection.

## Install

1. Go to `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Optional backup: with the VPN **off**, open **Settings** and click
   **"Add this network as home"**. That saves your provider's network number (like `AS5089`),
   which is always blocked, even if a lookup ever gets it wrong. The number doesn't change if
   the provider renames itself.
4. Optional: on the extension's **Details** page, turn on **Allow in Incognito**.

## Limits

- Both detection services are free third-party APIs. If both are down when you connect to a
  VPN server you haven't used in the last 7 days, browsing stays blocked until one answers.
  Servers you've already used keep working from the saved answer.
- proxycheck.io (the backup) allows 100 lookups a day per IP without a key, shared with
  everyone on the same VPN server, so it's only used when ipquery.io fails.
- Any data-centre IP counts as "VPN", not just your VPN provider's. Being on a cloud server's
  network without a VPN is very unlikely for a home browser, but it would be allowed.
- Detection is only as good as ipquery.io's and proxycheck.io's data. If it ever classifies your VPN server as
  a home connection, that server will be blocked.
- Chrome's own pages (`chrome://`, the new tab page) can't be blocked.
- Turning the extension off removes the block. This is a browser guard, not a replacement
  for your VPN's kill switch.
