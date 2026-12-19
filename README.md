# securewithharshitrajput.github.io

Personal portfolio of **Harshit Rajput**, security engineer (detection, SIEM, cloud security, VAPT).

Live: https://securewithharshitrajput.github.io/

## What's inside

- A static site: plain HTML, CSS and JavaScript, no build step.
- A Three.js black hole (loaded from jsDelivr): event horizon, a Doppler-beamed accretion disk, the lensed far-side arc and photon ring, matter spiralling in, gravitational lensing of the stars and grid, and a spacetime grid that sinks into a gravity well. The camera, and the disk's colour, follow your scroll through the sections.
- UI effects: boot loader, text decryption, counters, a typing terminal, 3D tilt cards, magnetic buttons, a custom cursor and a rotating skills sphere.
- Accessible fallbacks: honours `prefers-reduced-motion`, works without WebGL, and all content is in the HTML.

## Structure

```
index.html        page content
css/style.css     styles
js/boot.js        runs first: frame guard, service worker registration
js/scene.js       Three.js scene and scroll choreography
js/ui.js          interface effects
sw.js             service worker (caching)
assets/           favicon and portrait (WebP sizes with a JPEG fallback)
404.html          not-found page
.well-known/      security.txt
.nojekyll         serve files as-is on GitHub Pages
```

## Security

A static site has no server code, database or login, so most of the OWASP Top 10 has nothing to attack. What is covered:

- **A01 Broken access control:** nothing private is in the repo. No secrets, no phone number, no CV file.
- **A02 Cryptographic failures:** HTTPS only. GitHub Pages enforces it and sends HSTS, and the CSP upgrades any stray `http://` request.
- **A03 Injection (XSS):** a strict Content-Security-Policy. No inline scripts or styles, no `eval`. The one inline block, the import map, is allowed by hash. The page reads no user input, URL or storage into the DOM.
- **A05 Security misconfiguration:** GitHub Pages can't set custom headers, so the CSP and referrer policy are meta tags. `js/boot.js` stops the page from rendering inside another site's frame (clickjacking).
- **A06 Vulnerable components, A08 integrity failures:** three.js is pinned to 0.169.0. Every module is checked against a SHA-256 hash in the import map, so a tampered CDN file is refused.
- **A07, A10:** no accounts and no server-side requests, so these don't apply.
- Outbound links use `rel="noopener noreferrer"`. `/.well-known/security.txt` says where to report issues.

When you change the inline import map in `index.html`, update its `sha256-` hash in the CSP.

## Caching and memory

- `sw.js` caches pages network-first (new deploys show at once), the pinned three.js cache-first, and CSS, JS, images and fonts stale-while-revalidate. Bump `VERSION` in `sw.js` and the `?v=` numbers in `index.html` on each release.
- The portrait comes in several sizes (`srcset`), lazy-loaded.
- The 3D scene renders at each screen's own sharpness, up to 4K (3840 x 2160 pixels) and never more: up to 2.5x on phones (2x on phones with 4 GB of memory or less), up to 2x on desktops. If a device can't keep its frame rate, it steps its resolution down on its own.
- It draws at full frame rate while you scroll or touch (60 a second on phones), and 30 a second when everything is still. It pauses when the tab is hidden.
- On phones it uses fewer vertices and particles and a half-resolution glow, and panels are solid instead of blurred, since re-blurring the moving background every frame made scrolling stutter.
- On phones the background is sized to the full screen, so it doesn't jump when the address bar hides or shows while scrolling.

## Run locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Deploy

Push to the `main` branch of the `securewithharshitrajput.github.io` repository. In the repository settings, Pages should build from `main` and `/ (root)`.
