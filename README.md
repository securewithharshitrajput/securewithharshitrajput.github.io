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
js/scene.js       Three.js scene and scroll choreography
js/ui.js          interface effects
assets/           favicon
404.html          not-found page
.nojekyll         serve files as-is on GitHub Pages
```

## Run locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Deploy

Push to the `main` branch of the `securewithharshitrajput.github.io` repository. In the repository settings, Pages should build from `main` and `/ (root)`.
