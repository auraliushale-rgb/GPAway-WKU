(() => {
    'use strict';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduceTransp = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const SESSION_KEY = 'gpaway.session.v1';
    const ACCOUNTS_KEY = 'gpaway.accounts.v1';

    function sha256(str) {
      const utf8 = unescape(encodeURIComponent(str));
      const words = [];
      for (let i = 0; i < utf8.length; i++) words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
      const bitLen = utf8.length * 8;
      words[bitLen >> 5] |= 0x80 << (24 - bitLen % 32);
      words[((bitLen + 64 >> 9) << 4) + 15] = bitLen;
      const K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
      ];
      let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
      const W = new Array(64);
      const rrot = (x, n) => (x >>> n) | (x << (32 - n));
      for (let i = 0; i < words.length; i += 16) {
        let [a, b, c, d, e, f, g, h] = H;
        for (let t = 0; t < 64; t++) {
          if (t < 16) W[t] = words[i + t] | 0;
          else {
            const s0 = rrot(W[t-15], 7) ^ rrot(W[t-15], 18) ^ (W[t-15] >>> 3);
            const s1 = rrot(W[t-2], 17) ^ rrot(W[t-2], 19) ^ (W[t-2] >>> 10);
            W[t] = (W[t-16] + s0 + W[t-7] + s1) | 0;
          }
          const S1 = rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25);
          const ch = (e & f) ^ (~e & g);
          const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
          const S0 = rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22);
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const temp2 = (S0 + maj) | 0;
          h = g; g = f; f = e; e = (d + temp1) | 0;
          d = c; c = b; b = a; a = (temp1 + temp2) | 0;
        }
        H = [(H[0]+a)|0,(H[1]+b)|0,(H[2]+c)|0,(H[3]+d)|0,(H[4]+e)|0,(H[5]+f)|0,(H[6]+g)|0,(H[7]+h)|0];
      }
      return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }

    function randomSalt() {
      const arr = new Uint8Array(12);
      if (window.crypto?.getRandomValues) window.crypto.getRandomValues(arr);
      else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    }

    function readAccounts() {
      try {
        const raw = localStorage.getItem(ACCOUNTS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch { return {}; }
    }
    function saveAccounts(accounts) { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts)); }

    /* ========================================================================
       Authentic leonardseo/liquid-glass-react Optical Engine (Vanilla Runtime)
       - Snell's-law convex squircle bezel refraction (maps.ts / GlassFilter.tsx)
       - Angle-dependent -135deg DPR specular rim + bezel-masked clear-rim tint
       - Works across Desktop (Blink SVG refraction), iPadOS & iOS Safari (0ms scroll cost)
       ======================================================================== */
    const LGR = (() => {
      const SVG_NS = 'http://www.w3.org/2000/svg';
      const ua = navigator.userAgent || '';
      const supportsSvg = !reduceTransp.matches && /Chrome\/\d+/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
      const SAMPLES = 256;
      const CACHE_LIMIT = 64;
      const mapCache = new Map();
      let filterSeq = 0;

      function profileHeight(t) {
        t = Math.min(1, Math.max(0, t));
        return Math.pow(1 - Math.pow(1 - t, 4), 0.25);
      }

      function refractionProfile(bezel, thickness, ior) {
        const out = new Float32Array(SAMPLES);
        const eta = 1 / ior;
        const h = 1e-3;
        for (let i = 0; i < SAMPLES; i++) {
          const t = (i + 0.5) / SAMPLES;
          const z = profileHeight(t) * thickness;
          const slope = ((profileHeight(t + h) - profileHeight(t - h)) / (2 * h)) * (thickness / bezel);
          const inv = 1 / Math.hypot(slope, 1);
          const nx = -slope * inv;
          const nz = inv;
          const k = 1 - eta * eta * (1 - nz * nz);
          if (k < 0) { out[i] = 0; continue; }
          const f = eta * nz - Math.sqrt(k);
          const tx = f * nx;
          const tz = -eta + f * nz;
          out[i] = (tx / -tz) * z;
        }
        return out;
      }

      function roundedRectField(px, py, w, h, r, f) {
        const hw = w / 2, hh = h / 2;
        const dx = px - hw, dy = py - hh;
        const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
        const qx = Math.abs(dx) - (hw - r);
        const qy = Math.abs(dy) - (hh - r);
        if (qx > 0 && qy > 0) {
          const len = Math.hypot(qx, qy) || 1e-4;
          f.dist = r - len;
          f.nx = (sx * qx) / len;
          f.ny = (sy * qy) / len;
        } else if (qx > qy) {
          f.dist = r - qx; f.nx = sx; f.ny = 0;
        } else {
          f.dist = r - qy; f.nx = 0; f.ny = sy;
        }
      }

      function imageDataToUrl(w, h, rgba) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return '';
        const img = ctx.createImageData(w, h);
        img.data.set(rgba);
        ctx.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
      }

      function buildDisplacementMap(width, height, radius, bezel, thickness, ior) {
        const step = (width * height > 110000) ? 0.5 : 1;
        const W = Math.max(8, Math.round(width * step));
        const H = Math.max(8, Math.round(height * step));
        const R = Math.min(radius * step, W / 2, H / 2);
        const B = Math.max(1, Math.min(bezel * step, W / 2, H / 2));
        const prof = refractionProfile(bezel, thickness, ior);
        let max = 0;
        for (let i = 0; i < prof.length; i++) max = Math.max(max, Math.abs(prof[i]));
        max = max || 1;

        const data = new Uint8ClampedArray(W * H * 4);
        const f = { dist: 0, nx: 0, ny: 0 };
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4;
            roundedRectField(x + 0.5, y + 0.5, W, H, R, f);
            let vx = 0, vy = 0;
            if (f.dist >= 0 && f.dist < B) {
              const s = prof[Math.min(SAMPLES - 1, Math.floor((f.dist / B) * SAMPLES))] / max;
              vx = -f.nx * s;
              vy = -f.ny * s;
            }
            data[o] = 128 + vx * 127;
            data[o + 1] = 128 + vy * 127;
            data[o + 2] = 128;
            data[o + 3] = 255;
          }
        }
        return { url: imageDataToUrl(W, H, data), scale: max * 2, width, height };
      }

      function buildSpecularMap(width, height, radius, bezel, angleDeg, dpr) {
        const W = Math.max(4, Math.round(width * dpr));
        const H = Math.max(4, Math.round(height * dpr));
        const data = new Uint8ClampedArray(W * H * 4);
        const rimWidth = 1.25;
        const glowWidth = Math.min(20, Math.max(5, bezel * 0.62));
        const cutoff = Math.max(rimWidth * 6, glowWidth * 3.4);
        const lx = Math.cos((angleDeg * Math.PI) / 180);
        const ly = Math.sin((angleDeg * Math.PI) / 180);
        const f = { dist: 0, nx: 0, ny: 0 };
        const R = Math.max(cutoff, radius) * dpr;
        const skipY0 = cutoff * dpr;
        const skipY1 = H - cutoff * dpr;
        for (let y = 0; y < H; y++) {
          const rowSkip = y > skipY0 && y < skipY1;
          for (let x = 0; x < W; x++) {
            if (rowSkip && x > R && x < W - R) {
              x = Math.floor(W - R);
              continue;
            }
            roundedRectField((x + 0.5) / dpr, (y + 0.5) / dpr, width, height, radius, f);
            if (f.dist < 0 || f.dist > cutoff) continue;
            const facing = f.nx * lx + f.ny * ly;
            const lit = Math.pow(Math.abs(facing), 1.55);
            const directional = facing < 0 ? lit : lit * 0.72;
            const ambient = 0.32;
            const line = Math.exp(-Math.pow(f.dist / rimWidth, 2));
            const inner = Math.exp(-Math.pow((f.dist - rimWidth * 2.2) / rimWidth, 2)) * 0.36;
            const glow = Math.exp(-f.dist / glowWidth) * (0.07 + 0.30 * directional);
            const aa = Math.min(1, f.dist * dpr + 0.5);
            const a = ((line + inner) * (ambient + directional * 0.72) + glow) * aa;
            const o = (y * W + x) * 4;
            data[o] = data[o + 1] = data[o + 2] = 255;
            data[o + 3] = Math.min(255, a * 255);
          }
        }
        return imageDataToUrl(W, H, data);
      }

      function buildInteriorMask(width, height, radius, bezel) {
        const scale = (width * height > 90000) ? 0.5 : 1;
        const W = Math.max(4, Math.round(width * scale));
        const H = Math.max(4, Math.round(height * scale));
        const R = Math.min(radius * scale, W / 2, H / 2);
        const B = Math.max(1, Math.min(bezel * scale, W / 2, H / 2));
        const data = new Uint8ClampedArray(W * H * 4);
        const f = { dist: 0, nx: 0, ny: 0 };
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            roundedRectField(x + 0.5, y + 0.5, W, H, R, f);
            const t = Math.min(1, Math.max(0, f.dist / B));
            const s = t * t * (3 - 2 * t);
            const o = (y * W + x) * 4;
            data[o] = data[o + 1] = data[o + 2] = 255;
            data[o + 3] = Math.round((0.22 + 0.78 * s) * 255);
          }
        }
        return imageDataToUrl(W, H, data);
      }

      function getGlassMaps(rawW, rawH, rawR, variant) {
        const width = Math.max(16, Math.round(rawW / 2) * 2);
        const height = Math.max(16, Math.round(rawH / 2) * 2);
        const radius = Math.min(Math.max(4, Math.round(rawR)), width / 2, height / 2);
        const isNarrow = window.innerWidth <= 760;
        const dpr = Math.min(isNarrow ? 1.5 : 2, window.devicePixelRatio || 1);
        const key = `${width}|${height}|${radius}|${variant}|${dpr}|${supportsSvg ? 1 : 0}`;
        const hit = mapCache.get(key);
        if (hit) return hit;

        const minSide = Math.min(width, height);
        const isClear = (variant === 'clear');
        const bezel = isClear
          ? Math.max(8, Math.min(Math.min(minSide * 0.24, 44), Math.min(radius, minSide / 2)))
          : Math.max(6, Math.min(Math.min(minSide * 0.14, 28), Math.min(radius, minSide / 2)));
        const thickness = bezel * (isClear ? 1.55 : 1.85);
        const refraction = isClear ? 1.35 : 1.55;
        const dispersion = isClear ? 0.055 : 0.035;

        const disp = supportsSvg ? buildDisplacementMap(width, height, radius, bezel, thickness, 1.5) : null;
        const specular = buildSpecularMap(width, height, radius, bezel, -135, dpr);
        const mask = buildInteriorMask(width, height, radius, bezel);
        const res = {
          displacement: disp ? disp.url : '',
          scale: disp ? disp.scale * refraction : 0,
          dispersion,
          specular,
          mask,
          width,
          height
        };
        mapCache.set(key, res);
        if (mapCache.size > CACHE_LIMIT) mapCache.delete(mapCache.keys().next().value);
        return res;
      }

      function svgEl(tag, attrs) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
        return el;
      }

      function getFilterBank() {
        let bank = document.getElementById('lg-svg-defs-bank');
        if (!bank) {
          bank = svgEl('svg', {
            id: 'lg-svg-defs-bank',
            class: 'lg__defs',
            'aria-hidden': 'true',
            focusable: 'false',
            width: '0',
            height: '0'
          });
          bank.appendChild(svgEl('defs'));
          document.body.appendChild(bank);
        }
        return bank.firstChild;
      }

      function upsertSvgFilter(filterId, maps) {
        if (!supportsSvg || !maps.displacement) return;
        const defs = getFilterBank();
        let filter = document.getElementById(filterId);
        if (!filter) {
          filter = svgEl('filter', {
            id: filterId,
            filterUnits: 'userSpaceOnUse',
            primitiveUnits: 'userSpaceOnUse',
            'color-interpolation-filters': 'sRGB'
          });
          defs.appendChild(filter);
        }
        filter.setAttribute('x', '0');
        filter.setAttribute('y', '0');
        filter.setAttribute('width', String(maps.width));
        filter.setAttribute('height', String(maps.height));
        filter.textContent = '';

        filter.appendChild(svgEl('feImage', {
          href: maps.displacement,
          x: '0', y: '0',
          width: String(maps.width),
          height: String(maps.height),
          preserveAspectRatio: 'none',
          result: 'map'
        }));

        const d = maps.dispersion;
        const sc = maps.scale;
        if (d > 0) {
          const channels = [
            { name: 'r', spread: 1, matrix: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
            { name: 'g', spread: 0, matrix: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
            { name: 'b', spread: -1, matrix: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' }
          ];
          channels.forEach(ch => {
            filter.appendChild(svgEl('feDisplacementMap', {
              in: 'SourceGraphic', in2: 'map',
              scale: (sc * (1 + ch.spread * d)).toFixed(2),
              xChannelSelector: 'R', yChannelSelector: 'G',
              result: 'bent-' + ch.name
            }));
            filter.appendChild(svgEl('feColorMatrix', {
              in: 'bent-' + ch.name, type: 'matrix', values: ch.matrix, result: ch.name
            }));
          });
          filter.appendChild(svgEl('feComposite', { in: 'r', in2: 'g', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0', result: 'rg' }));
          filter.appendChild(svgEl('feComposite', { in: 'rg', in2: 'b', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0' }));
        } else {
          filter.appendChild(svgEl('feDisplacementMap', {
            in: 'SourceGraphic', in2: 'map',
            scale: sc.toFixed(2),
            xChannelSelector: 'R', yChannelSelector: 'G'
          }));
        }
      }

      const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
        entries.forEach(ent => scheduleSync(ent.target));
      }) : null;
      const pendingSync = new Set();
      let syncRaf = 0;

      function scheduleSync(el) {
        pendingSync.add(el);
        if (!syncRaf) {
          syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            pendingSync.forEach(node => syncSurface(node));
            pendingSync.clear();
          });
        }
      }

      function syncSurface(el) {
        if (!el || !el.isConnected || reduceTransp.matches) return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 20) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const rad = parseFloat(cs.borderTopLeftRadius) || 24;
        const variant = el.dataset.lgVariant || 'regular';
        const maps = getGlassMaps(rect.width, rect.height, rad, variant);

        const blurVar = 'var(--lg-blur, var(--lg-preset-blur))';
        const toneVars = 'saturate(var(--lg-saturation, var(--lg-preset-saturation))) brightness(var(--lg-brightness, var(--lg-preset-brightness)))';
        let backdrop;
        if (supportsSvg && maps.displacement) {
          const fid = el.dataset.lgFilterId;
          upsertSvgFilter(fid, maps);
          backdrop = `blur(${blurVar}) url(#${fid}) ${toneVars}`;
        } else {
          backdrop = `blur(${blurVar}) ${toneVars}`;
        }
        el.style.backdropFilter = `var(--lg-backdrop-override, ${backdrop})`;
        el.style.webkitBackdropFilter = `var(--lg-backdrop-override, ${backdrop})`;

        if (el.tagName === 'DETAILS') {
          el.style.setProperty('--lg-spec-url', `url("${maps.specular}")`);
        } else {
          const tintEl = el.querySelector(':scope > .lg__tint');
          const specEl = el.querySelector(':scope > .lg__specular');
          if (tintEl) {
            tintEl.style.maskImage = `url("${maps.mask}")`;
            tintEl.style.webkitMaskImage = `url("${maps.mask}")`;
          }
          if (specEl) {
            specEl.style.backgroundImage = `url("${maps.specular}")`;
          }
        }
      }

      function mountSurface(el, variant = 'regular', interactive = false) {
        if (!el || el.dataset.lgMounted === '1') return;
        el.dataset.lgMounted = '1';
        el.dataset.lgVariant = variant;
        el.dataset.lgFilterId = 'lg-f-' + (++filterSeq);
        el.classList.add('lg-surface', 'lg--' + variant);
        if (!supportsSvg) el.classList.add('lg--fallback');
        if (interactive) el.classList.add('lg--interactive');

        if (el.tagName !== 'DETAILS' && el.tagName !== 'INPUT') {
          const tint = document.createElement('span');
          tint.className = 'lg__tint';
          tint.setAttribute('aria-hidden', 'true');
          const spec = document.createElement('span');
          spec.className = 'lg__specular';
          spec.setAttribute('aria-hidden', 'true');
          const glow = document.createElement('span');
          glow.className = 'lg__glow';
          glow.setAttribute('aria-hidden', 'true');
          el.appendChild(tint);
          el.appendChild(spec);
          el.appendChild(glow);
        } else if (el.tagName === 'DETAILS') {
          el.classList.add('lg--details');
          el.addEventListener('toggle', () => scheduleSync(el));
        }

        if (resizeObs) resizeObs.observe(el);
        scheduleSync(el);
      }

      function applySpecularOffset(el, _ox, _oy, mxPct, myPct, activeGlow) {
        if (!el) return;
        if (mxPct != null && myPct != null) {
          el.style.setProperty('--lg-px', mxPct.toFixed(1) + '%');
          el.style.setProperty('--lg-py', myPct.toFixed(1) + '%');
        }
        if (activeGlow != null) {
          el.style.setProperty('--lg-glow-op', String(activeGlow));
        }
      }

      function mountAll() {
        document.querySelectorAll('.masthead, #mobile-dock, #mobile-courses-nav').forEach(el => {
          mountSurface(el, 'clear', el.id === 'mobile-dock');
        });
        document.querySelectorAll('.overview-card, .start-card, .card, .auth-card, dialog').forEach(el => {
          const isBtn = el.tagName === 'BUTTON';
          mountSurface(el, 'regular', isBtn);
        });
        document.querySelectorAll('.doc-download-pill, .settings-back-btn, .overview-card .manage-courses').forEach(el => {
          el.classList.add('lgr-elastic-pill');
        });
      }

      let rafId = 0;
      let lastPtr = null;
      const isCoarsePointer = window.matchMedia('(pointer: coarse)');

      function tickPointer() {
        rafId = 0;
        if (!lastPtr || reduceMotion.matches || isCoarsePointer.matches) return;
        const gx = lastPtr.clientX;
        const gy = lastPtr.clientY;

        const surface = lastPtr.target?.closest?.('.lg-surface');
        if (surface) {
          const r = surface.getBoundingClientRect();
          if (r.width && r.height) {
            const px = ((gx - r.left) / r.width) * 100;
            const py = ((gy - r.top) / r.height) * 100;
            applySpecularOffset(surface, 0, 0, px, py, 0.85);
          }
        }

        const pills = document.querySelectorAll('.lgr-elastic-pill');
        const activationZone = 110;
        const elasticity = 0.10;
        pills.forEach(pill => {
          const r = pill.getBoundingClientRect();
          if (!r.width || !r.height) return;
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dx = gx - cx;
          const dy = gy - cy;
          const edgeX = Math.max(0, Math.abs(dx) - r.width / 2);
          const edgeY = Math.max(0, Math.abs(dy) - r.height / 2);
          const edgeDist = Math.sqrt(edgeX * edgeX + edgeY * edgeY);
          if (edgeDist > activationZone) {
            if (pill.dataset.lgrElasticActive === '1') {
              pill.style.transform = '';
              pill.dataset.lgrElasticActive = '0';
            }
            return;
          }
          const fadeIn = 1 - edgeDist / activationZone;
          const tx = dx * elasticity * 0.08 * fadeIn;
          const ty = dy * elasticity * 0.08 * fadeIn;
          pill.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
          pill.dataset.lgrElasticActive = '1';
        });
      }

      function bindInteractions() {
        window.addEventListener('pointermove', (e) => {
          if (e.pointerType !== 'mouse' || reduceMotion.matches) return;
          lastPtr = e;
          if (!rafId) rafId = requestAnimationFrame(tickPointer);
        }, { passive: true });

        document.addEventListener('pointerout', (e) => {
          const surface = e.target?.closest?.('.lg-surface');
          if (!surface || surface.contains(e.relatedTarget)) return;
          surface.style.setProperty('--lg-glow-op', '0');
        }, { passive: true });

        document.addEventListener('pointerdown', (e) => {
          const surface = e.target?.closest?.('.lg--interactive');
          if (!surface) return;
          const r = surface.getBoundingClientRect();
          if (r.width && r.height) {
            surface.style.setProperty('--lg-px', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
            surface.style.setProperty('--lg-py', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
          }
          surface.classList.add('lg--pressed');
        }, { passive: true });

        const clearPressed = () => {
          document.querySelectorAll('.lg--pressed').forEach(el => el.classList.remove('lg--pressed'));
        };
        document.addEventListener('pointerup', clearPressed, { passive: true });
        document.addEventListener('pointercancel', clearPressed, { passive: true });

        let mutRaf = 0;
        const domObs = new MutationObserver(() => {
          if (!mutRaf) {
            mutRaf = requestAnimationFrame(() => {
              mutRaf = 0;
              mountAll();
            });
          }
        });
        const mainWrap = document.querySelector('main.wrap');
        if (mainWrap) domObs.observe(mainWrap, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
        const appShellEl = document.getElementById('app-shell');
        if (appShellEl) domObs.observe(appShellEl, { attributes: true, attributeFilter: ['hidden'] });
        const authFormEl = document.getElementById('auth-form');
        if (authFormEl) new MutationObserver(() => scheduleSync(authFormEl)).observe(authFormEl, { attributes: true, attributeFilter: ['class'] });
        document.querySelectorAll('dialog').forEach(dlg => {
          new MutationObserver(() => { if (dlg.open) scheduleSync(dlg); }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
        });
      }

      function syncAllVisible() {
        document.querySelectorAll('.lg-surface').forEach(el => scheduleSync(el));
      }

      return {
        init() {
          mountAll();
          bindInteractions();
          window.addEventListener('resize', syncAllVisible, { passive: true });
        },
        mountAll() {
          mountAll();
          syncAllVisible();
        },
        syncSurface,
        applySpecularOffset
      };
    })();
    window.__gpawayLGR = LGR;

    /* Standalone Auth Page Controller */
    const authPage = document.getElementById('auth-page');
    const appShell = document.getElementById('app-shell');
    const form = document.getElementById('auth-form');
    const cardTitle = document.getElementById('auth-card-title');
    const cardSubtitle = document.getElementById('auth-card-subtitle');
    const tabsWrap = document.getElementById('auth-tabs');
    const tabButtons = Array.from(document.querySelectorAll('[data-auth-mode]'));
    const userInput = document.getElementById('auth-user');
    const stepNextBtn = document.getElementById('auth-step-next');
    const passReveal = document.getElementById('auth-pass-reveal');
    const passInput = document.getElementById('auth-pass');
    const confirmReveal = document.getElementById('auth-confirm-reveal');
    const confirmInput = document.getElementById('auth-confirm');
    const togglePass = document.getElementById('auth-toggle-pass');
    const errorEl = document.getElementById('auth-error');
    const submitBtn = document.getElementById('auth-submit');
    const lockBtn = document.getElementById('lock-system');
    const accountLabel = document.getElementById('settings-account-name');
    const logoutForm = document.getElementById('logout-form');
    const logoutDialog = document.getElementById('logout-dialog');
    const openChangePwBtn = document.getElementById('open-change-password');
    const cpDialog = document.getElementById('change-password-dialog');
    const cpForm = document.getElementById('change-password-form');
    const cpCurrent = document.getElementById('cp-current');
    const cpNext = document.getElementById('cp-next');
    const cpConfirm = document.getElementById('cp-confirm');
    const cpError = document.getElementById('cp-error');
    const openDeleteAcctBtn = document.getElementById('open-delete-account');
    const delAcctDialog = document.getElementById('delete-account-dialog');
    const delAcctForm = document.getElementById('delete-account-form');
    const delAcctLabel = document.getElementById('delete-account-label');
    const delAcctPass = document.getElementById('delete-account-pass');
    const delAcctError = document.getElementById('delete-account-error');
    const userReveal = document.getElementById('auth-user-reveal');
    const agreeReveal = document.getElementById('auth-agree-reveal');
    const agreeCheck = document.getElementById('auth-agree-check');
    const openAgreeBtn = document.getElementById('open-agreement-btn');
    const agreeStatus = document.getElementById('auth-agree-status');
    const agreeDialog = document.getElementById('agreement-dialog');
    const agreeForm = document.getElementById('agreement-form');
    const agreeConfirmBtn = document.getElementById('agreement-confirm-btn');

    const settingsRootView = document.getElementById('settings-root-view');
    const settingsPageHead = document.querySelector('#settings-page > .page-heading');
    const settingsSubpages = Array.from(document.querySelectorAll('.settings-subpage'));
    const profileForm = document.getElementById('profile-form');
    const profileDisplayInput = document.getElementById('profile-display-name');
    const profileDisplayValue = document.getElementById('profile-display-value');
    const profileEditNameBtn = document.getElementById('profile-edit-name-btn');
    const profileCancelNameBtn = document.getElementById('profile-cancel-name-btn');
    const profileUserLabel = document.getElementById('profile-username-label');
    const profileAvatarPreview = document.getElementById('profile-avatar-preview');
    const settingsAvatarPreview = document.getElementById('settings-avatar-preview');
    const settingsDisplayName = document.getElementById('settings-display-name');
    const profileAvatarFile = document.getElementById('profile-avatar-file');
    const profileAvatarUpload = document.getElementById('profile-avatar-upload');
    const profileAvatarReset = document.getElementById('profile-avatar-reset');
    const openProfileAgreeBtn = document.getElementById('open-profile-agreement');
    const agreeRegisterActions = document.getElementById('agreement-register-actions');
    const agreeReviewActions = document.getElementById('agreement-review-actions');
    const agreeObjectDeleteBtn = document.getElementById('agreement-object-delete');

    const onboardingDialog = document.getElementById('onboarding-dialog');
    const onboardingForm = document.getElementById('onboarding-form');
    const onboardingYear = document.getElementById('onboarding-year');
    const onboardingSeason = document.getElementById('onboarding-season');

    const cropDialog = document.getElementById('avatar-crop-dialog');
    const cropForm = document.getElementById('avatar-crop-form');
    const cropStage = document.getElementById('avatar-crop-stage');
    const cropCanvas = document.getElementById('avatar-crop-canvas');
    const cropZoom = document.getElementById('avatar-crop-zoom');
    const DEFAULT_LOGO_URL = document.querySelector('.auth-topbar-logo')?.getAttribute('src') || '';

    let mode = 'login';
    let passStepOpen = false;
    let lastStepOpenAt = 0;
    let transitioning = false;
    let agreementReadDone = false;
    let agreementTimer = 0;
    let agreementSecondsLeft = 15;
    let pendingAvatarDataUrl = '';

    function profileKey(acct) { return 'gpaway.profile.v1:' + (acct?.keyId || 'guest'); }
    function readProfile(acct) {
      if (!acct) return { displayName: '', avatar: '' };
      try {
        const raw = localStorage.getItem(profileKey(acct));
        const p = raw ? JSON.parse(raw) : {};
        return { displayName: String(p.displayName || ''), avatar: String(p.avatar || '') };
      } catch { return { displayName: '', avatar: '' }; }
    }
    function saveProfile(acct, prof) {
      if (!acct) return;
      try { localStorage.setItem(profileKey(acct), JSON.stringify(prof)); } catch {}
    }
    function renderAvatarCircle(el, avatarUrl) {
      if (!el) return;
      if (avatarUrl) {
        el.classList.remove('is-default-logo');
        el.innerHTML = `<img src="${avatarUrl}" alt="头像">`;
      } else {
        el.classList.add('is-default-logo');
        el.innerHTML = DEFAULT_LOGO_URL
          ? `<img src="${DEFAULT_LOGO_URL}" alt="GPAway" class="avatar-default-logo">`
          : 'GPAway';
      }
    }

    function syncAccountBadge() {
      const acct = window.__gpawayActiveAccount;
      if (accountLabel) accountLabel.textContent = acct ? acct.username : '';
      const prof = readProfile(acct);
      const shownName = prof.displayName || (acct ? acct.username : '用户信息');
      if (settingsDisplayName) settingsDisplayName.textContent = shownName;
      renderAvatarCircle(settingsAvatarPreview, prof.avatar);
    }

    function verifyCredentials(username, password) {
      const accounts = readAccounts();
      const acct = Object.hasOwn(accounts, username) ? accounts[username] : null;
      if (acct && !acct.deleted) {
        if (sha256(username + ':' + acct.salt + ':' + password) === acct.hash) {
          return { username: acct.username, keyId: acct.keyId };
        }
      }
      return null;
    }

    /* 15-Second Mandatory User Agreement Reading Gate */
    function resetAgreementState() {
      clearInterval(agreementTimer);
      agreementTimer = 0;
      agreementReadDone = false;
      agreementSecondsLeft = 15;
      if (agreeCheck) agreeCheck.checked = false;
    }

    function openAgreementModal(modeOpt = false) {
      clearInterval(agreementTimer);
      const isPublicView = modeOpt === 'public-view';
      const isReview = Boolean(modeOpt);
      if (agreeRegisterActions) agreeRegisterActions.hidden = isReview;
      if (agreeReviewActions) agreeReviewActions.hidden = !isReview;
      if (agreeObjectDeleteBtn) agreeObjectDeleteBtn.hidden = isPublicView || !window.__gpawayActiveAccount;
      if (!isReview) {
        if (agreementReadDone) {
          agreeConfirmBtn.disabled = false;
          agreeConfirmBtn.textContent = '我已完整阅读并同意以上协议';
        } else {
          agreementSecondsLeft = 15;
          agreeConfirmBtn.disabled = true;
          agreeConfirmBtn.textContent = '请先阅读协议（剩余 ' + agreementSecondsLeft + ' 秒）';
          agreementTimer = setInterval(() => {
            agreementSecondsLeft--;
            if (agreementSecondsLeft <= 0) {
              clearInterval(agreementTimer);
              agreementTimer = 0;
              agreementReadDone = true;
              agreeConfirmBtn.disabled = false;
              agreeConfirmBtn.textContent = '我已完整阅读并同意以上协议';
            } else {
              agreeConfirmBtn.textContent = '请先阅读协议（剩余 ' + agreementSecondsLeft + ' 秒）';
            }
          }, 1000);
        }
      }
      if (window.__gpawayOpenDialog) window.__gpawayOpenDialog(agreeDialog);
      else if (agreeDialog && !agreeDialog.open) agreeDialog.showModal();
    }

    const agreeBox = document.getElementById('auth-agree-box');
    agreeBox?.addEventListener('click', (e) => {
      if (e.target === openAgreeBtn || openAgreeBtn?.contains(e.target)) return;
      if (!agreementReadDone) {
        e.preventDefault();
        if (agreeCheck) agreeCheck.checked = false;
        openAgreementModal(false);
      } else if (e.target === agreeBox && agreeCheck) {
        agreeCheck.checked = !agreeCheck.checked;
      }
    });
    agreeCheck?.addEventListener('click', (e) => {
      if (!agreementReadDone) {
        e.preventDefault();
        agreeCheck.checked = false;
        openAgreementModal(false);
      }
    });
    openAgreeBtn?.addEventListener('click', () => openAgreementModal(false));
    openProfileAgreeBtn?.addEventListener('click', () => openAgreementModal(true));
    agreeObjectDeleteBtn?.addEventListener('click', async () => {
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(agreeDialog);
      else if (agreeDialog.open) agreeDialog.close();
      openDeleteAcctBtn?.click();
    });
    agreeDialog?.addEventListener('close', () => {
      if (!agreementReadDone) {
        clearInterval(agreementTimer);
        agreementTimer = 0;
      }
    });
    agreeDialog?.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!agreeDialog.open) return;
        if (window.__gpawayCloseDialog) window.__gpawayCloseDialog(agreeDialog);
        else agreeDialog.close();
      });
    });
    agreeForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!agreementReadDone) return;
      if (agreeCheck) agreeCheck.checked = true;
      showError('');
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(agreeDialog);
      else if (agreeDialog.open) agreeDialog.close();
    });

    /* Native Settings Subpage Push/Pop Navigation (NOT popups!) */
    function showSettingsRoot() {
      settingsSubpages.forEach(p => { p.hidden = true; });
      if (settingsRootView) {
        settingsRootView.hidden = false;
        settingsRootView.classList.remove('is-pop-in');
        void settingsRootView.offsetWidth;
        settingsRootView.classList.add('is-pop-in');
      }
      if (settingsPageHead) settingsPageHead.hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function openSettingsSubpage(name) {
      const target = document.getElementById('settings-sub-' + name);
      if (!target) return;
      if (name === 'profile') {
        const acct = window.__gpawayActiveAccount;
        const prof = readProfile(acct);
        pendingAvatarDataUrl = prof.avatar || '';
        const shown = prof.displayName || (acct ? acct.username : '');
        if (profileDisplayInput) profileDisplayInput.value = prof.displayName || '';
        if (profileDisplayValue) profileDisplayValue.textContent = shown;
        if (profileNameSlot) profileNameSlot.classList.remove('is-editing');
        const profileEmailSlotEl = document.getElementById('profile-email-slot');
        const profileEmailValEl = document.getElementById('profile-email-value');
        const profileEmailInpEl = document.getElementById('profile-email-input');
        const accountsMap = readAccounts();
        const savedEmail = (prof.email || (acct && accountsMap[acct.username]?.email) || '').trim();
        if (profileEmailValEl) profileEmailValEl.textContent = savedEmail || '未设置';
        if (profileEmailInpEl) profileEmailInpEl.value = savedEmail;
        if (profileEmailSlotEl) profileEmailSlotEl.classList.remove('is-editing');
        if (profileUserLabel) profileUserLabel.textContent = acct ? '@' + acct.username : '';
        renderAvatarCircle(profileAvatarPreview, pendingAvatarDataUrl);
      }
      if (settingsRootView) settingsRootView.hidden = true;
      if (settingsPageHead) settingsPageHead.hidden = true;
      settingsSubpages.forEach(p => { p.hidden = p !== target; });
      target.classList.remove('is-push-in');
      void target.offsetWidth;
      target.classList.add('is-push-in');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.querySelectorAll('[data-settings-open]').forEach(btn => {
      btn.addEventListener('click', () => openSettingsSubpage(btn.dataset.settingsOpen));
    });
    document.querySelectorAll('[data-settings-back]').forEach(btn => {
      btn.addEventListener('click', showSettingsRoot);
    });
    /* Clicking "设置当前学期" from Overview jumps straight into Settings -> 学期设置 */
    document.addEventListener('click', (e) => {
      const link = e.target?.closest?.('.inline-link[data-page="settings"]');
      if (link) {
        setTimeout(() => openSettingsSubpage('term'), 30);
      }
    });
    const settingsPageEl = document.getElementById('settings-page');
    if (settingsPageEl) {
      new MutationObserver(() => {
        if (settingsPageEl.hidden) showSettingsRoot();
      }).observe(settingsPageEl, { attributes: true, attributeFilter: ['hidden'] });
    }

    /* Interactive Circular Avatar Cropper (Drag + Zoom) */
    let cropImg = null;
    let cropScale = 1;
    let cropOffX = 0;
    let cropOffY = 0;
    let cropDragging = false;
    let cropStartX = 0;
    let cropStartY = 0;

    function drawCropCanvas() {
      if (!cropCanvas || !cropImg) return;
      const ctx = cropCanvas.getContext('2d');
      const S = cropCanvas.width;
      ctx.clearRect(0, 0, S, S);
      const baseScale = Math.max(S / cropImg.width, S / cropImg.height);
      const drawW = cropImg.width * baseScale * cropScale;
      const drawH = cropImg.height * baseScale * cropScale;
      const maxX = Math.max(0, (drawW - S) / 2);
      const maxY = Math.max(0, (drawH - S) / 2);
      cropOffX = Math.max(-maxX, Math.min(maxX, cropOffX));
      cropOffY = Math.max(-maxY, Math.min(maxY, cropOffY));
      const dx = (S - drawW) / 2 + cropOffX;
      const dy = (S - drawH) / 2 + cropOffY;
      ctx.drawImage(cropImg, dx, dy, drawW, drawH);
    }

    cropZoom?.addEventListener('input', () => {
      cropScale = parseFloat(cropZoom.value) || 1;
      drawCropCanvas();
    });
    cropStage?.addEventListener('pointerdown', (e) => {
      if (!cropImg) return;
      cropDragging = true;
      cropStartX = e.clientX - cropOffX;
      cropStartY = e.clientY - cropOffY;
      try { cropStage.setPointerCapture(e.pointerId); } catch {}
    });
    cropStage?.addEventListener('pointermove', (e) => {
      if (!cropDragging) return;
      cropOffX = e.clientX - cropStartX;
      cropOffY = e.clientY - cropStartY;
      drawCropCanvas();
    });
    const endCropDrag = () => { cropDragging = false; };
    cropStage?.addEventListener('pointerup', endCropDrag);
    cropStage?.addEventListener('pointercancel', endCropDrag);

    const avatarActionDialog = document.getElementById('avatar-action-dialog');
    const avatarActionPreview = document.getElementById('avatar-action-preview');
    profileAvatarPreview?.addEventListener('click', () => {
      const acct = window.__gpawayActiveAccount;
      const curAvatar = acct ? (readProfile(acct).avatar || '') : pendingAvatarDataUrl;
      renderAvatarCircle(avatarActionPreview, curAvatar);
      if (profileAvatarReset) profileAvatarReset.disabled = !curAvatar;
      window.__gpawayOpenDialog?.(avatarActionDialog);
    });
    profileAvatarUpload?.addEventListener('click', () => {
      profileAvatarFile?.click();
      if (avatarActionDialog?.open) {
        if (window.__gpawayCloseDialog) window.__gpawayCloseDialog(avatarActionDialog);
        else avatarActionDialog.close();
      }
    });
    profileAvatarFile?.addEventListener('change', () => {
      const file = profileAvatarFile.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          cropImg = img;
          cropScale = 1;
          cropOffX = 0;
          cropOffY = 0;
          if (cropZoom) cropZoom.value = '1';
          drawCropCanvas();
          window.__gpawayOpenDialog?.(cropDialog);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
      profileAvatarFile.value = '';
    });

    cropForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!cropCanvas || !cropImg) return;
      const out = document.createElement('canvas');
      out.width = 256; out.height = 256;
      const octx = out.getContext('2d');
      octx.drawImage(cropCanvas, 0, 0, 256, 256);
      pendingAvatarDataUrl = out.toDataURL('image/jpeg', 0.88);
      renderAvatarCircle(profileAvatarPreview, pendingAvatarDataUrl);
      const acct = window.__gpawayActiveAccount;
      if (acct) {
        const cur = readProfile(acct);
        saveProfile(acct, { displayName: (profileDisplayInput?.value || cur.displayName || '').trim(), avatar: pendingAvatarDataUrl });
        syncAccountBadge();
      }
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(cropDialog);
      else cropDialog.close();
      window.__gpawayAnnounce?.('头像已更新');
    });

    profileAvatarReset?.addEventListener('click', async () => {
      pendingAvatarDataUrl = '';
      renderAvatarCircle(profileAvatarPreview, '');
      renderAvatarCircle(avatarActionPreview, '');
      const acct = window.__gpawayActiveAccount;
      if (acct) {
        const cur = readProfile(acct);
        saveProfile(acct, { ...cur, avatar: '' });
        syncAccountBadge();
      }
      if (avatarActionDialog?.open) {
        if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(avatarActionDialog);
        else avatarActionDialog.close();
      }
      window.__gpawayAnnounce?.('已恢复默认头像');
    });

    const profileNameSlot = document.getElementById('profile-name-slot');
    function setNameEditing(editing) {
      if (!profileNameSlot) return;
      if (profileForm) profileForm.hidden = false;
      profileNameSlot.classList.toggle('is-editing', Boolean(editing));
      if (editing) {
        const acct = window.__gpawayActiveAccount;
        const cur = readProfile(acct);
        if (profileDisplayInput) {
          profileDisplayInput.value = cur.displayName || '';
          setTimeout(() => window.__gpawaySafeFocus?.(profileDisplayInput), 80);
        }
      }
    }
    /* Mobile Centered Liquid Glass Modal for Editing Display Name / Email */
    const pfDialog = document.getElementById('profile-field-dialog');
    const pfForm = document.getElementById('profile-field-form');
    const pfTitle = document.getElementById('profile-field-title');
    const pfLabel = document.getElementById('profile-field-label');
    const pfInput = document.getElementById('profile-field-input');
    const pfError = document.getElementById('profile-field-error');
    let activeProfileField = 'name';

    function openProfileFieldModal(field) {
      const acct = window.__gpawayActiveAccount;
      if (!acct || !pfDialog) return;
      activeProfileField = field;
      const cur = readProfile(acct);
      const accountsMap = readAccounts();
      const pfSubhint = document.getElementById('profile-field-subhint');
      if (pfError) pfError.textContent = '';
      if (field === 'email') {
        if (pfTitle) pfTitle.textContent = '编辑电子邮件';
        if (pfLabel) pfLabel.textContent = '电子邮件';
        if (pfSubhint) { pfSubhint.textContent = '用于找回密码验证'; pfSubhint.hidden = false; }
        if (pfInput) {
          pfInput.type = 'email';
          pfInput.inputMode = 'email';
          pfInput.maxLength = 64;
          pfInput.placeholder = '请输入电子邮箱';
          pfInput.value = (cur.email || accountsMap[acct.username]?.email || '').trim();
        }
      } else {
        if (pfTitle) pfTitle.textContent = '编辑自定义用户名';
        if (pfLabel) pfLabel.textContent = '自定义用户名';
        if (pfSubhint) { pfSubhint.textContent = ''; pfSubhint.hidden = true; }
        if (pfInput) {
          pfInput.type = 'text';
          pfInput.inputMode = 'text';
          pfInput.maxLength = 24;
          pfInput.placeholder = '请输入自定义用户名';
          pfInput.value = cur.displayName || '';
        }
      }
      window.__gpawayOpenDialog?.(pfDialog);
    }
    pfDialog?.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.__gpawayCloseDialog) window.__gpawayCloseDialog(pfDialog);
        else pfDialog.close();
      });
    });
    pfInput?.addEventListener('input', () => { if (pfError) pfError.textContent = ''; });
    pfForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      const val = (pfInput?.value || '').trim();
      const cur = readProfile(acct);
      if (activeProfileField === 'email') {
        if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
          if (pfError) pfError.textContent = '请输入有效的电子邮箱地址。';
          return;
        }
        saveProfile(acct, { ...cur, email: val });
        try {
          const accounts = readAccounts();
          if (Object.hasOwn(accounts, acct.username)) {
            accounts[acct.username].email = val;
            saveAccounts(accounts);
          }
        } catch {}
        if (profileEmailValue) profileEmailValue.textContent = val || '未设置';
        if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(pfDialog);
        else pfDialog.close();
        window.__gpawayAnnounce?.(val ? '电子邮件已保存' : '已清除电子邮件');
      } else {
        saveProfile(acct, { ...cur, displayName: val, avatar: pendingAvatarDataUrl || cur.avatar || '' });
        if (profileDisplayValue) profileDisplayValue.textContent = val || acct.username;
        syncAccountBadge();
        if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(pfDialog);
        else pfDialog.close();
        window.__gpawayAnnounce?.('自定义用户名已保存');
      }
    });

    profileEditNameBtn?.addEventListener('click', () => {
      if (window.__gpawayIsMobile?.()) openProfileFieldModal('name');
      else setNameEditing(true);
    });
    profileCancelNameBtn?.addEventListener('click', () => setNameEditing(false));
    profileDisplayInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); setNameEditing(false); }
    });

    profileForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      const cur = readProfile(acct);
      const displayName = (profileDisplayInput?.value || '').trim();
      saveProfile(acct, { ...cur, displayName, avatar: pendingAvatarDataUrl || cur.avatar || '' });
      if (profileDisplayValue) profileDisplayValue.textContent = displayName || acct.username;
      setNameEditing(false);
      syncAccountBadge();
      window.__gpawayAnnounce?.('自定义用户名已保存');
    });

    /* Settings -> Profile Email Inline Editor */
    const profileEmailSlot = document.getElementById('profile-email-slot');
    const profileEmailValue = document.getElementById('profile-email-value');
    const profileEmailForm = document.getElementById('profile-email-form');
    const profileEmailInput = document.getElementById('profile-email-input');
    const profileEditEmailBtn = document.getElementById('profile-edit-email-btn');
    const profileCancelEmailBtn = document.getElementById('profile-cancel-email-btn');
    function setEmailEditing(editing) {
      if (!profileEmailSlot) return;
      if (profileEmailForm) profileEmailForm.hidden = false;
      profileEmailSlot.classList.toggle('is-editing', Boolean(editing));
      if (editing) {
        const acct = window.__gpawayActiveAccount;
        const cur = readProfile(acct);
        const accountsMap = readAccounts();
        const curEmail = (cur.email || (acct && accountsMap[acct.username]?.email) || '').trim();
        if (profileEmailInput) {
          profileEmailInput.value = curEmail;
          setTimeout(() => window.__gpawaySafeFocus?.(profileEmailInput), 80);
        }
      }
    }
    profileEditEmailBtn?.addEventListener('click', () => {
      if (window.__gpawayIsMobile?.()) openProfileFieldModal('email');
      else setEmailEditing(true);
    });
    profileCancelEmailBtn?.addEventListener('click', () => setEmailEditing(false));
    profileEmailInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); setEmailEditing(false); }
    });
    profileEmailForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      const email = (profileEmailInput?.value || '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        window.__gpawayAnnounce?.('请输入有效的电子邮箱地址');
        return;
      }
      const cur = readProfile(acct);
      saveProfile(acct, { ...cur, email });
      try {
        const accounts = readAccounts();
        if (Object.hasOwn(accounts, acct.username)) {
          accounts[acct.username].email = email;
          saveAccounts(accounts);
        }
      } catch {}
      if (profileEmailValue) profileEmailValue.textContent = email || '未设置';
      setEmailEditing(false);
      window.__gpawayAnnounce?.(email ? '电子邮件已保存' : '已清除电子邮件');
    });

    /* Always-on Semester Detection & Onboarding Dialog (Grade + Semester) */
    let termCheckTimer = 0;
    function checkCurrentTermPrompt(delayMs = 160) {
      clearTimeout(termCheckTimer);
      termCheckTimer = setTimeout(() => {
        if (!window.__gpawayActiveAccount || appShell.hidden) return;
        if (!onboardingDialog || onboardingDialog.open) return;
        if (window.__gpawayGetCurrentTerm?.()) return;
        if (document.querySelector('dialog[open]')) return;
        window.__gpawayOpenDialog?.(onboardingDialog);
      }, delayMs);
    }
    window.__gpawayCheckCurrentTerm = checkCurrentTermPrompt;
    document.querySelectorAll('dialog').forEach((dlg) => {
      if (dlg === onboardingDialog) return;
      dlg.addEventListener('close', () => checkCurrentTermPrompt(180));
    });
    onboardingDialog?.addEventListener('cancel', (e) => e.preventDefault());
    onboardingForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const yr = onboardingYear?.value ?? '0';
      const sn = onboardingSeason?.value ?? '秋季';
      const termKey = yr + '-' + sn;
      try {
        window.__gpawaySetCurrentTerm?.(termKey);
      } catch (err) {
        console.error('SetCurrentTerm failed:', err);
      }
      try {
        const acct = window.__gpawayActiveAccount;
        if (acct) {
          const cur = readProfile(acct);
          saveProfile(acct, { ...cur, onboardingDone: true });
        }
      } catch {}
      try {
        if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(onboardingDialog);
        else onboardingDialog.close();
      } catch {
        try { onboardingDialog.close(); } catch {}
      }
      window.__gpawayAnnounce?.('已设置当前学期');
    });

    function leaveToAuthPage() {
      const exitMs = reduceMotion.matches ? 30 : 210;
      appShell.classList.add('is-exiting');
      setTimeout(() => {
        try { sessionStorage.removeItem(SESSION_KEY); } catch {}
        window.__gpawayActiveAccount = null;
        syncAccountBadge();
        appShell.hidden = true;
        appShell.classList.remove('is-exiting');

        userInput.value = '';
        passInput.value = '';
        confirmInput.value = '';
        setMaskedInput(passInput, true);
        setMaskedInput(confirmInput, true);
        togglePass.textContent = '显示';
        setMode('login');

        authPage.hidden = false;
        window.scrollTo(0, 0);
        requestAnimationFrame(() => {
          window.__gpawaySafeFocus?.(userInput);
          transitioning = false;
        });
      }, exitMs);
    }

    function showError(msg) {
      errorEl.textContent = msg;
      errorEl.classList.toggle('is-visible', Boolean(msg));
    }

    function triggerShake() {
      if (reduceMotion.matches) return;
      form.classList.remove('is-shaking');
      void form.offsetWidth;
      form.classList.add('is-shaking');
    }
    form.addEventListener('animationend', (e) => {
      if (e.animationName === 'auth-shake') form.classList.remove('is-shaking');
    });

    function openPasswordStep() {
      const u = userInput.value.trim();
      if (!u) {
        showError('请先输入用户名。');
        userInput.focus();
        return false;
      }
      showError('');
      passStepOpen = true;
      lastStepOpenAt = Date.now();
      const forgotRow = document.getElementById('auth-forgot-row');
      if (forgotRow) forgotRow.hidden = false;
      passReveal.classList.remove('is-collapsed');
      stepNextBtn.classList.add('is-done');
      cardSubtitle.textContent = '请输入账号 ' + u + ' 的密码。';
      setTimeout(() => window.__gpawaySafeFocus?.(passInput), reduceMotion.matches ? 0 : 90);
      return true;
    }

    function setMode(nextMode) {
      const changed = mode !== nextMode;
      const isMobileView = window.innerWidth <= 760;
      mode = nextMode;
      if (form) form.dataset.mobileAuthMode = nextMode;
      tabsWrap.dataset.mode = nextMode;
      tabButtons.forEach(btn => btn.setAttribute('aria-selected', String(btn.dataset.authMode === nextMode)));
      const registering = nextMode === 'register';
      showError('');
      if (changed) userInput.value = '';
      passInput.value = '';
      confirmInput.value = '';
      resetAgreementState();
      const forgotRow = document.getElementById('auth-forgot-row');
      if (forgotRow) forgotRow.hidden = registering || (!isMobileView && !passStepOpen);
      if (registering) {
        passStepOpen = true;
        userReveal.hidden = false;
        passReveal.hidden = false;
        confirmReveal.hidden = false;
        agreeReveal.hidden = false;
        userReveal.classList.remove('is-collapsed');
        passReveal.classList.remove('is-collapsed');
        confirmReveal.classList.remove('is-collapsed');
        agreeReveal.classList.remove('is-collapsed');
        stepNextBtn.classList.add('is-done');
        cardTitle.textContent = '创建账号';
        cardSubtitle.textContent = '设置新账号并阅读同意用户协议后即可使用。';
        passInput.autocomplete = 'off';
        confirmInput.autocomplete = 'off';
        submitBtn.textContent = '创建账号并登录';
        setTimeout(() => window.__gpawaySafeFocus?.(userInput), reduceMotion.matches ? 0 : 90);
      } else {
        userReveal.hidden = false;
        passReveal.hidden = false;
        if (isMobileView) {
          /* Dedicated standalone Mobile Login: username + password directly expanded, confirm/agree hidden */
          passStepOpen = true;
          userReveal.classList.remove('is-collapsed');
          passReveal.classList.remove('is-collapsed');
          confirmReveal.classList.add('is-collapsed');
          agreeReveal.classList.add('is-collapsed');
          confirmReveal.hidden = true;
          agreeReveal.hidden = true;
          stepNextBtn.classList.add('is-done');
          cardSubtitle.textContent = '请输入用户名与密码以继续。';
        } else {
          passStepOpen = false;
          confirmReveal.hidden = false;
          agreeReveal.hidden = false;
          userReveal.classList.remove('is-collapsed');
          passReveal.classList.add('is-collapsed');
          confirmReveal.classList.add('is-collapsed');
          agreeReveal.classList.add('is-collapsed');
          stepNextBtn.classList.remove('is-done');
          cardSubtitle.textContent = '请输入用户名以继续。';
        }
        cardTitle.textContent = '账号登录';
        passInput.autocomplete = 'off';
        submitBtn.textContent = '登录';
        window.__gpawaySafeFocus?.(userInput);
      }
    }

    tabButtons.forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.authMode)));

    /* Claude-style Mobile Landing Page -> Standalone Opaque Auth Subpage */
    const mOpenLoginBtn = document.getElementById('m-open-login');
    const mOpenRegisterBtn = document.getElementById('m-open-register');
    const mOpenTermsBtn = document.getElementById('m-open-terms');
    const mAuthCloseBtn = document.getElementById('mobile-auth-close');
    function openMobileAuthModal(targetMode) {
      setMode(targetMode);
      form?.classList.add('is-mobile-open');
    }
    function closeMobileAuthModal() {
      form?.classList.remove('is-mobile-open');
      if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        try { document.activeElement.blur(); } catch {}
      }
    }
    mOpenLoginBtn?.addEventListener('click', () => openMobileAuthModal('login'));
    mOpenRegisterBtn?.addEventListener('click', () => openMobileAuthModal('register'));
    mOpenTermsBtn?.addEventListener('click', () => openAgreementModal('public-view'));
    mAuthCloseBtn?.addEventListener('click', closeMobileAuthModal);

    /* Inline → button inside Username advances smoothly to Password without any error */
    stepNextBtn.addEventListener('click', () => {
      if (mode === 'login') openPasswordStep();
    });

    /* Enter key progression: Username -> Password -> Confirm Password (NEVER premature password error!) */
    userInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      if (mode === 'login') {
        if (!passStepOpen) openPasswordStep();
        else {
          if (!userInput.value.trim()) { showError('请先输入用户名。'); return; }
          showError('');
          lastStepOpenAt = Date.now();
          passInput.focus();
        }
      } else {
        if (!userInput.value.trim()) { showError('请先输入用户名。'); return; }
        showError('');
        passInput.focus();
      }
    });
    userInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    passInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (mode === 'register') {
        e.preventDefault();
        e.stopPropagation();
        if (!passInput.value) { showError('请设置密码。'); return; }
        showError('');
        confirmInput.focus();
      }
    });
    passInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter' && mode === 'register') {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    /* Anti-Strong-Password masking for iOS Safari (-webkit-text-security: disc on type="text") */
    const supportsTextSecurity = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('-webkit-text-security', 'disc');
    function setMaskedInput(el, masked) {
      if (!el) return;
      if (supportsTextSecurity) {
        el.type = 'text';
        el.classList.toggle('is-masked', Boolean(masked));
      } else {
        el.type = masked ? 'password' : 'text';
      }
    }
    const fpDialog = document.getElementById('forgot-password-dialog');
    const fpForm = document.getElementById('forgot-password-form');
    const fpUser = document.getElementById('fp-user');
    const fpVerify = document.getElementById('fp-verify');
    const fpNext = document.getElementById('fp-next');
    const fpConfirm = document.getElementById('fp-confirm');
    const fpError = document.getElementById('fp-error');
    const authForgotBtn = document.getElementById('auth-forgot-btn');
    [passInput, confirmInput, cpCurrent, cpNext, cpConfirm, delAcctPass, fpNext, fpConfirm].forEach(el => setMaskedInput(el, true));

    authForgotBtn?.addEventListener('click', () => {
      if (fpUser) fpUser.value = (userInput?.value || '').trim();
      if (fpVerify) fpVerify.value = '';
      if (fpNext) fpNext.value = '';
      if (fpConfirm) fpConfirm.value = '';
      if (fpError) fpError.textContent = '';
      window.__gpawayOpenDialog?.(fpDialog);
    });
    fpDialog?.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.__gpawayCloseDialog) window.__gpawayCloseDialog(fpDialog);
        else fpDialog.close();
      });
    });
    [fpUser, fpVerify, fpNext, fpConfirm].forEach(el => el?.addEventListener('input', () => { if (fpError) fpError.textContent = ''; }));
    fpForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const uname = (fpUser?.value || '').trim();
      const verifyVal = (fpVerify?.value || '').trim();
      const nextPwd = fpNext?.value || '';
      const confPwd = fpConfirm?.value || '';
      if (!uname) { fpError.textContent = '请输入需要重置密码的用户名。'; return; }
      const accounts = readAccounts();
      const target = Object.hasOwn(accounts, uname) ? accounts[uname] : null;
      if (!target || target.deleted) {
        fpError.textContent = '未找到该用户名，请核对后重试。';
        return;
      }
      if (!verifyVal) {
        fpError.textContent = '请输入绑定的电子邮件地址或管理员密钥。';
        return;
      }
      const boundEmail = (target.email || readProfile({ username: uname, keyId: target.keyId }).email || '').trim().toLowerCase();
      const emailMatched = Boolean(boundEmail) && verifyVal.toLowerCase() === boundEmail;
      const adminMatched = verifyVal === 'Silasity';
      if (!emailMatched && !adminMatched) {
        fpError.textContent = boundEmail ? '电子邮件或管理员密钥不匹配，请重新核对。' : '该账号未绑定电子邮件，请输入管理员密钥重置。';
        return;
      }
      if (!nextPwd) { fpError.textContent = '请输入新密码。'; return; }
      if (nextPwd !== confPwd) { fpError.textContent = '两次输入的新密码不一致。'; return; }
      const salt = randomSalt();
      const hash = sha256(uname + ':' + salt + ':' + nextPwd);
      accounts[uname] = { ...target, salt, hash, updatedAt: Date.now() };
      try { saveAccounts(accounts); } catch {
        fpError.textContent = '本地存储不可用，无法保存新密码。';
        return;
      }
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(fpDialog);
      else fpDialog.close();
      if (userInput) userInput.value = uname;
      window.__gpawayAnnounce?.('密码已重置，请使用新密码登录');
    });

    /* Lock pinch-to-zoom on iOS Safari */
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => {
      document.addEventListener(ev, e => e.preventDefault(), { passive: false });
    });

    togglePass.addEventListener('click', () => {
      const currentlyMasked = supportsTextSecurity ? passInput.classList.contains('is-masked') : passInput.type === 'password';
      setMaskedInput(passInput, !currentlyMasked);
      if (mode === 'register') setMaskedInput(confirmInput, !currentlyMasked);
      togglePass.textContent = currentlyMasked ? '隐藏' : '显示';
      window.__gpawaySafeFocus?.(passInput);
    });

    [userInput, passInput, confirmInput].forEach(el => el.addEventListener('input', () => showError('')));

    /* Zero-Overlap Standalone Page Route Transition (#auth-page -> #app-shell) */
    function enterAppRoute(session, isNewAccount = false) {
      closeMobileAuthModal();
      transitioning = true;
      window.__gpawayActiveAccount = session;
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch {}
      syncAccountBadge();
      showError('');
      submitBtn.disabled = true;

      const exitMs = reduceMotion.matches ? 30 : 230;
      authPage.classList.add('is-exiting');

      setTimeout(() => {
        authPage.hidden = true;
        authPage.classList.remove('is-exiting');
        submitBtn.disabled = false;
        window.__gpawayReloadAccount?.();
        appShell.hidden = false;
        if (!reduceMotion.matches) {
          appShell.classList.add('is-entering');
          setTimeout(() => appShell.classList.remove('is-entering'), 580);
        }
        transitioning = false;
        checkCurrentTermPrompt(280);
      }, exitMs);
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (transitioning) return;
      const u = userInput.value.trim();

      if (mode === 'login') {
        /* If user clicked "登录" or pressed Enter right after typing username (before entering password),
           smoothly jump to password step instead of prematurely crying "password wrong"! */
        if (!passStepOpen) {
          openPasswordStep();
          return;
        }
        if (Date.now() - lastStepOpenAt < 300) {
          showError('');
          passInput.focus();
          return;
        }
        const p = passInput.value;
        if (!u) {
          showError('请先输入用户名。');
          userInput.focus();
          return;
        }
        if (document.activeElement === userInput && !p) {
          showError('');
          passInput.focus();
          return;
        }
        if (!p) {
          showError('请输入密码。');
          passInput.focus();
          return;
        }
        const verified = verifyCredentials(u, p);
        if (!verified) {
          showError('用户名或密码不正确，请重新输入。');
          triggerShake();
          passInput.select();
          return;
        }
        enterAppRoute(verified);
        return;
      }

      /* Create Account mode — free registration with mandatory 15s User Agreement */
      const p = passInput.value;
      const c = confirmInput.value;
      /* Admin ephemeral mode: username & password both "Silasity" -> bypass agreement, unlimited creates, auto-delete on logout */
      if (u === 'Silasity' && p === 'Silasity' && (!c || c === 'Silasity')) {
        const keyId = 'acct-admin-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        enterAppRoute({ username: 'Silasity', keyId, isAdminEphemeral: true }, true);
        return;
      }
      if (!u) { showError('请输入用户名。'); window.__gpawaySafeFocus?.(userInput); return; }
      if (!p) { showError('请设置密码。'); window.__gpawaySafeFocus?.(passInput); return; }
      if (!c) { showError('请再次确认密码。'); window.__gpawaySafeFocus?.(confirmInput); return; }
      if (p !== c) {
        showError('两次输入的密码不一致，请重新确认。');
        triggerShake();
        confirmInput.select();
        return;
      }
      if (!agreementReadDone || !agreeCheck?.checked) {
        showError('请先点击阅读并勾选同意《用户协议与免责声明》。');
        triggerShake();
        return;
      }
      const accounts = readAccounts();
      const existing = Object.hasOwn(accounts, u) ? accounts[u] : null;
      if (existing && !existing.deleted) {
        showError('该用户名已存在，请直接登录或更换用户名。');
        triggerShake();
        userInput.select();
        return;
      }
      const salt = randomSalt();
      const hash = sha256(u + ':' + salt + ':' + p);
      const keyId = 'acct-' + hash.slice(0, 16);
      accounts[u] = { username: u, salt, hash, keyId, createdAt: Date.now() };
      try { saveAccounts(accounts); } catch {
        showError('本地存储不可用，无法保存账号信息。');
        triggerShake();
        return;
      }
      enterAppRoute({ username: u, keyId }, true);
    });

    /* Settings -> Logout (ephemeral Silasity admin auto-deletes without prompt) */
    lockBtn?.addEventListener('click', () => {
      const acct = window.__gpawayActiveAccount;
      if (acct?.isAdminEphemeral) {
        if (transitioning) return;
        transitioning = true;
        try {
          Object.keys(localStorage).forEach((k) => {
            if (k.includes(acct.keyId)) localStorage.removeItem(k);
          });
        } catch {}
        leaveToAuthPage();
        return;
      }
      window.__gpawayOpenLogoutDialog?.();
    });

    logoutForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (transitioning) return;
      transitioning = true;
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(logoutDialog);
      else logoutDialog.close();
      leaveToAuthPage();
    });

    /* Settings -> Change Password */
    openChangePwBtn?.addEventListener('click', () => {
      cpCurrent.value = '';
      cpNext.value = '';
      cpConfirm.value = '';
      cpError.textContent = '';
      window.__gpawayOpenDialog?.(cpDialog);
      setTimeout(() => window.__gpawaySafeFocus?.(cpCurrent), 60);
    });
    [cpCurrent, cpNext, cpConfirm].forEach(el => el?.addEventListener('input', () => { cpError.textContent = ''; }));
    cpForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      const cur = cpCurrent.value;
      const next = cpNext.value;
      const conf = cpConfirm.value;
      if (!cur) { cpError.textContent = '请输入当前密码或管理员密钥。'; window.__gpawaySafeFocus?.(cpCurrent); return; }
      if (cur !== 'Silasity' && !verifyCredentials(acct.username, cur)) {
        cpError.textContent = '当前密码或管理员密钥不正确，请重新输入。';
        window.__gpawaySafeFocus?.(cpCurrent);
        return;
      }
      if (!next) { cpError.textContent = '请输入新密码。'; window.__gpawaySafeFocus?.(cpNext); return; }
      if (next !== conf) {
        cpError.textContent = '两次输入的新密码不一致。';
        cpConfirm.select();
        return;
      }
      const accounts = readAccounts();
      const salt = randomSalt();
      const hash = sha256(acct.username + ':' + salt + ':' + next);
      accounts[acct.username] = {
        username: acct.username,
        salt,
        hash,
        keyId: acct.keyId,
        updatedAt: Date.now()
      };
      try { saveAccounts(accounts); } catch {
        cpError.textContent = '本地存储不可用，无法保存新密码。';
        return;
      }
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(cpDialog);
      else cpDialog.close();
      window.__gpawayAnnounce?.('密码已更新');
    });

    /* Settings -> Delete Account (password-verified, deletes credentials + scoped data) */
    openDeleteAcctBtn?.addEventListener('click', () => {
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      delAcctLabel.textContent = acct.username;
      delAcctPass.value = '';
      delAcctError.textContent = '';
      window.__gpawayOpenDialog?.(delAcctDialog);
      setTimeout(() => window.__gpawaySafeFocus?.(delAcctPass), 60);
    });
    delAcctPass?.addEventListener('input', () => { delAcctError.textContent = ''; });
    delAcctForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (transitioning) return;
      const acct = window.__gpawayActiveAccount;
      if (!acct) return;
      const pwd = delAcctPass.value;
      if (!pwd) { delAcctError.textContent = '请输入当前密码或管理员密钥以确认删除。'; window.__gpawaySafeFocus?.(delAcctPass); return; }
      if (pwd !== 'Silasity' && !verifyCredentials(acct.username, pwd)) {
        delAcctError.textContent = '密码或管理员密钥不正确，无法删除账号。';
        window.__gpawaySafeFocus?.(delAcctPass);
        return;
      }
      transitioning = true;
      try {
        localStorage.removeItem('gpaway.v1:' + acct.keyId);
        localStorage.removeItem(profileKey(acct));
        const accounts = readAccounts();
        delete accounts[acct.username];
        saveAccounts(accounts);
      } catch {
        transitioning = false;
        delAcctError.textContent = '删除账号时发生错误，请稍后重试。';
        return;
      }
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(delAcctDialog);
      else delAcctDialog.close();
      leaveToAuthPage();
    });

    if (window.__gpawayActiveAccount) {
      syncAccountBadge();
      checkCurrentTermPrompt(260);
    } else {
      requestAnimationFrame(() => window.__gpawaySafeFocus?.(userInput));
    }

    /* ========================================================================
       Unhurried Multi-Stroke Living Rough-Ink Claude-Orange Sketch Engine
       - Graceful multi-stroke editorial illustration (NOT rushed, NOT tangled):
         1) Arching botanical branch & unfurling leaves with delicate veins
         2) Soft flowing breeze ribbon
         3) Clean, unmistakably graceful soaring swallow in flight
         4) Hand-sketched Claude warm terracotta sun-starburst & floating petals
       - Calm unhurried drawing cadence (~4.4s) + serene living rhythm (~3.4s)
       - Tactile rough dry-brush paper grain + continuous thick-to-thin width
         pulsation & gentle 6fps hand-drawn boil even after drawing finishes
       ======================================================================== */
    const sceneSketch = document.getElementById('auth-scene-sketch');
    const scenePreview = document.getElementById('auth-scene-preview');
    const sketchCanvas = document.getElementById('auth-sketch-canvas');
    let sceneTimer = 0;
    let sketchRaf = 0;

    function prng(n) {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    }

    function sampleStroke(segs, startMs, durMs, widthScale, seedBase) {
      const raw = [];
      for (let s = 0; s < segs.length; s++) {
        const [x0, y0, x1, y1, x2, y2, x3, y3] = segs[s];
        const approxLen = Math.hypot(x1-x0, y1-y0) + Math.hypot(x2-x1, y2-y1) + Math.hypot(x3-x2, y3-y2);
        const steps = Math.max(12, Math.ceil(approxLen * 0.9));
        for (let i = (s === 0 ? 0 : 1); i <= steps; i++) {
          const t = i / steps, mt = 1 - t;
          raw.push({
            x: mt*mt*mt*x0 + 3*mt*mt*t*x1 + 3*mt*t*t*x2 + t*t*t*x3,
            y: mt*mt*mt*y0 + 3*mt*mt*t*y1 + 3*mt*t*t*y2 + t*t*t*y3
          });
        }
      }
      const cum = [0];
      for (let i = 1; i < raw.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
      }
      const totalLen = Math.max(1, cum[cum.length - 1]);
      const count = 72;
      const pts = [];
      let j = 0;
      for (let k = 0; k <= count; k++) {
        const d = (k / count) * totalLen;
        while (j < cum.length - 2 && cum[j + 1] < d) j++;
        const span = Math.max(1e-5, cum[j + 1] - cum[j]);
        const frac = (d - cum[j]) / span;
        pts.push({
          x: raw[j].x + (raw[j + 1].x - raw[j].x) * frac,
          y: raw[j].y + (raw[j + 1].y - raw[j].y) * frac,
          u: k / count,
          r1: prng(seedBase + k * 1.7 + 3) - 0.5,
          r2: prng(seedBase + k * 2.9 + 11) - 0.5,
          grain: prng(seedBase + k * 5.3 + 19)
        });
      }

      const nibX = Math.cos(-0.62), nibY = Math.sin(-0.62);
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 2)];
        const next = pts[Math.min(pts.length - 1, i + 2)];
        const dx = next.x - prev.x, dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const tx = dx / len, ty = dy / len;
        pts[i].nx = -ty;
        pts[i].ny = tx;

        const nibCross = Math.abs(tx * nibY - ty * nibX);
        const organic = 0.5 + 0.5 * Math.sin(pts[i].u * Math.PI * 5.5 + seedBase);
        let w = (0.95 + nibCross * 2.75 + organic * 0.45 + pts[i].r1 * 0.4) * widthScale;

        if (pts[i].u < 0.08) w *= (0.18 + 0.82 * (pts[i].u / 0.08));
        if (pts[i].u > 0.90) w *= (0.16 + 0.84 * ((1 - pts[i].u) / 0.10));
        pts[i].w = Math.max(0.42, w);
      }

      for (let pass = 0; pass < 2; pass++) {
        const copy = pts.map(p => p.w);
        for (let i = 2; i < pts.length - 2; i++) {
          pts[i].w = (copy[i-2] + copy[i-1]*2 + copy[i]*3 + copy[i+1]*2 + copy[i+2]) / 9;
        }
      }
      return { pts, startMs, durMs, seedBase };
    }

    /* ========================================================================
       Act 1 -> True Geometric Swirl Morph -> Act 2 (GPAway Logo)
       - 10 paired strokes (73 uniform points each) for 1-to-1 point morphing
       - Multi-nib orchestral drawing: 3-4 glowing nibs paint flower, leaves,
         branch, wind ribbon & soaring swallow simultaneously!
       - Seamless curved vortex morph + sparkling terracotta ink-dust trail
         sculpts the exact botanical strokes directly into "GPAway" + arc!
       ======================================================================== */
    const sketchStrokes = [
      /* 0 (Nib A, 0.00s): Sweeping botanical branch -> morphs into GPAway underline arc */
      sampleStroke([
        [ 32, 164,  88, 152, 154, 134, 212, 114],
        [212, 114, 238, 105, 256,  98, 270,  94]
      ], 0, 1250, 1.16, 11),

      /* 1 (Nib B, 0.25s, parallel!): Blooming Flower — Left & Upper Petals -> morphs into 'G' */
      sampleStroke([
        [134, 106, 112,  98,  96,  76, 106,  58],
        [106,  58, 118,  42, 136,  54, 138,  84],
        [138,  84, 138,  52, 156,  38, 170,  54],
        [170,  54, 180,  68, 166,  92, 146, 104]
      ], 250, 1200, 1.04, 73),

      /* 2 (Nib C, 0.38s, parallel!): Blooming Flower — Outer Side & Lower Petals -> morphs into 'P' stem */
      sampleStroke([
        [132, 106, 104, 114,  82, 104,  82,  86],
        [ 82,  86,  84,  70, 104,  76, 130,  96]
      ], 380, 980, 0.96, 141),

      /* 3 (Nib D, 0.52s, parallel!): Blooming Flower — Right Petal & Inner Crown -> morphs into 'P' bowl */
      sampleStroke([
        [146, 102, 174, 104, 194,  90, 190,  72],
        [190,  72, 184,  58, 164,  68, 146,  92],
        [146,  92, 138,  82, 130,  86, 126,  96]
      ], 520, 1050, 0.96, 209),

      /* 4 (Nib B, 0.85s, parallel!): Sprouting Lower-Left Leaf -> morphs into 'A' legs */
      sampleStroke([
        [ 84, 150,  68, 130,  70, 106,  86,  98],
        [ 86,  98, 102, 112, 100, 134,  88, 148]
      ], 850, 880, 0.94, 277),

      /* 5 (Nib C, 1.05s, parallel!): Sprouting Lower-Right Leaf -> morphs into 'A' crossbar */
      sampleStroke([
        [168, 128, 186, 136, 204, 148, 212, 164],
        [212, 164, 190, 166, 170, 152, 164, 132]
      ], 1050, 820, 0.92, 349),

      /* 6 (Nib A, 1.25s, parallel!): Flowing Wind Ribbon curling upward -> morphs into 'w' */
      sampleStroke([
        [218, 118, 254, 128, 286, 114, 314,  96],
        [314,  96, 336,  82, 358,  80, 382,  86]
      ], 1250, 960, 0.78, 419),

      /* 7 (Nib D, 1.55s, parallel!): Soaring Swallow — sweeping front wing & back -> morphs into 'a' */
      sampleStroke([
        [284,  84, 300,  48, 322,  22, 348,  16],
        [348,  16, 350,  40, 340,  58, 328,  68],
        [328,  68, 350,  56, 372,  52, 398,  58]
      ], 1550, 1020, 1.06, 503),

      /* 8 (Nib B, 1.85s, parallel!): Soaring Swallow — far lifted wing -> morphs into 'y' cup */
      sampleStroke([
        [332,  58, 348,  36, 364,  22, 380,  20],
        [380,  20, 376,  38, 366,  50, 354,  58]
      ], 1850, 760, 0.88, 593),

      /* 9 (Nib C, 1.95s, parallel!): Soaring Swallow — chest & forked tail -> morphs into 'y' descender */
      sampleStroke([
        [396,  58, 378,  66, 360,  76, 338,  84],
        [338,  84, 310,  94, 282,  98, 258, 104],
        [258, 104, 286,  92, 304,  86, 318,  84]
      ], 1950, 880, 0.96, 683)
    ];

    /* 10 paired target strokes forming italic "GPAway" + signature sweeping crescent arc */
    const logoStrokes = [
      /* 0 <- Branch: Signature GPAway upward-sweeping crescent underline */
      sampleStroke([
        [ 86, 158, 162, 143, 258, 141, 354, 152],
        [354, 152, 372, 154, 388, 157, 402, 161]
      ], 0, 1, 1.18, 11),

      /* 1 <- Flower main petals: 'G' */
      sampleStroke([
        [133,  74, 126,  60, 106,  58,  92,  70],
        [ 92,  70,  76,  84,  72, 114,  84, 129],
        [ 84, 129,  96, 141, 118, 138, 127, 124],
        [127, 124, 130, 114, 131, 105, 132,  99],
        [132,  99, 123,  99, 115,  99, 107,  99]
      ], 0, 1, 1.32, 73),

      /* 2 <- Flower side petal: 'P' stem */
      sampleStroke([
        [144, 136, 149, 112, 155,  86, 161,  62]
      ], 0, 1, 1.34, 141),

      /* 3 <- Flower right petal: 'P' bowl */
      sampleStroke([
        [161,  62, 184,  60, 196,  70, 192,  84],
        [192,  84, 188,  98, 171, 102, 152, 102]
      ], 0, 1, 1.24, 209),

      /* 4 <- Leaf 1: 'A' legs */
      sampleStroke([
        [191, 136, 203, 108, 215,  82, 227,  62],
        [227,  62, 232,  86, 237, 112, 242, 136]
      ], 0, 1, 1.30, 277),

      /* 5 <- Leaf 2: 'A' crossbar */
      sampleStroke([
        [203, 112, 215, 111, 227, 111, 237, 111]
      ], 0, 1, 1.12, 349),

      /* 6 <- Wind ribbon: 'w' */
      sampleStroke([
        [255,  88, 258, 106, 261, 124, 265, 135],
        [265, 135, 272, 118, 279, 101, 286,  90],
        [286,  90, 289, 108, 292, 124, 296, 135],
        [296, 135, 304, 118, 312, 101, 320,  88]
      ], 0, 1, 1.22, 419),

      /* 7 <- Swallow wing: 'a' */
      sampleStroke([
        [356,  96, 349,  85, 332,  86, 324,  98],
        [324,  98, 316, 112, 319, 131, 332, 136],
        [332, 136, 344, 139, 353, 126, 356, 112],
        [356, 112, 358, 100, 359,  92, 360,  88],
        [360,  88, 356, 106, 353, 124, 354, 136]
      ], 0, 1, 1.20, 503),

      /* 8 <- Swallow back wing: 'y' upper cup */
      sampleStroke([
        [371,  88, 374, 105, 377, 121, 381, 132],
        [381, 132, 389, 118, 397, 102, 405,  88]
      ], 0, 1, 1.18, 593),

      /* 9 <- Swallow tail: 'y' sweeping descender */
      sampleStroke([
        [405,  88, 394, 114, 382, 140, 370, 155],
        [370, 155, 363, 163, 356, 165, 350, 162]
      ], 0, 1, 1.18, 683)
    ];

    const MORPH_START_MS = 4350;
    const MORPH_DUR_MS   = 1850;

    function drawHandSketchedSun(ctx, cx, cy, r, alpha, boilFrame, elapsedMs) {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(elapsedMs * 0.00024);
      ctx.globalAlpha = alpha;
      const rays = 9;
      for (let i = 0; i < rays; i++) {
        const baseAngle = (i / rays) * Math.PI * 2;
        const jA = (prng(i * 13 + boilFrame * 7) - 0.5) * 0.07;
        const jL = 0.88 + prng(i * 17 + boilFrame * 5) * 0.24;
        const len = (i % 2 === 0 ? r : r * 0.65) * jL;
        const baseW = (i % 2 === 0 ? 2.15 : 1.35) * (0.9 + 0.20 * Math.sin(elapsedMs * 0.0032 + i));
        ctx.save();
        ctx.rotate(baseAngle + jA);
        ctx.beginPath();
        ctx.moveTo(2.8, -baseW * 0.55);
        ctx.quadraticCurveTo(len * 0.48, -baseW * 0.36, len, (prng(i + boilFrame) - 0.5) * 0.75);
        ctx.quadraticCurveTo(len * 0.52,  baseW * 0.36, 2.8,  baseW * 0.55);
        ctx.closePath();
        ctx.fillStyle = '#D97757';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    function drawFourPointSpark(ctx, x, y, r, alpha) {
      if (alpha <= 0.02 || r <= 0.4) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#E68A62';
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
      ctx.quadraticCurveTo(r * 0.22,  r * 0.22, 0, r);
      ctx.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
      ctx.quadraticCurveTo(-r * 0.22,-r * 0.22, 0, -r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function easeInOutQuart(t) {
      return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
    }

    function renderCalligraphicFrame(elapsedMs) {
      if (!sketchCanvas) return;
      const ctx = sketchCanvas.getContext('2d');
      if (!ctx) return;
      const W = 468, H = 210;
      const isNarrow = window.innerWidth <= 760;
      const dpr = Math.min(isNarrow ? 1.75 : 2.5, window.devicePixelRatio || 2);
      if (sketchCanvas.width !== Math.round(W * dpr) || sketchCanvas.height !== Math.round(H * dpr)) {
        sketchCanvas.width = Math.round(W * dpr);
        sketchCanvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      /* Graceful fade-out over the final 850ms before looping back to the flower */
      const loopFadeOut = reduceMotion.matches ? 0 : Math.max(0, Math.min(1, (elapsedMs - 8900) / 850));
      const loopAlpha = 1 - (loopFadeOut < 0.5 ? 2 * loopFadeOut * loopFadeOut : 1 - Math.pow(-2 * loopFadeOut + 2, 2) / 2);
      if (loopAlpha <= 0.005) return;
      ctx.save();
      ctx.globalAlpha = loopAlpha;

      const boilFrame = reduceMotion.matches ? 0 : Math.floor(elapsedMs / 150);
      const tSec = reduceMotion.matches ? 0 : elapsedMs * 0.001;
      const wavePhase = tSec * 3.1;

      /* Global morph progress: 0 = Flower+Swallow, 0..1 = Curved Vortex Morph, 1 = GPAway Logo */
      const morphGlobal = reduceMotion.matches
        ? 1
        : Math.max(0, Math.min(1, (elapsedMs - MORPH_START_MS) / MORPH_DUR_MS));

      /* Subtle warm light-sweep shimmer across GPAway right as morph finishes */
      const glintT = Math.max(0, Math.min(1, (elapsedMs - (MORPH_START_MS + MORPH_DUR_MS - 180)) / 920));
      const glintX = 50 + glintT * 380;

      const grad = ctx.createLinearGradient(20, 172, 445, 18);
      grad.addColorStop(0,    '#C25A38');
      grad.addColorStop(0.45, '#D97757');
      grad.addColorStop(0.78, '#E48964');
      grad.addColorStop(1,    '#CB623F');

      const activeTips = [];

      function liveBotanicalOffset(sIdx, p, life) {
        if (reduceMotion.matches || life <= 0) return { dx: 0, dy: 0 };
        if (sIdx >= 7) {
          const glideX = Math.sin(tSec * 1.45) * 5.8;
          const glideY = Math.sin(tSec * 2.25) * 6.8;
          const wingArea = Math.max(0, (78 - p.y) / 60);
          const wingFlap = -Math.sin(tSec * 3.8) * 6.4 * wingArea * wingArea;
          return {
            dx: (glideX + Math.cos(tSec * 2.1 + p.u * 3) * 1.6) * life,
            dy: (glideY + wingFlap) * life
          };
        }
        if (sIdx === 6) {
          return {
            dx: Math.sin(tSec * 1.9 + p.u * 2.5) * 4.0 * life,
            dy: Math.sin(p.u * 6.2 - tSec * 3.4) * 5.2 * life
          };
        }
        if (sIdx >= 1 && sIdx <= 3) {
          /* Flower petals bloom gently outward and breathe */
          const bloom = Math.sin(tSec * 2.1 + sIdx * 0.9) * 3.4;
          const ang = Math.atan2(p.y - 84, p.x - 138);
          return {
            dx: Math.cos(ang) * bloom * life,
            dy: (Math.sin(ang) * bloom + Math.cos(tSec * 1.7 + p.u * 2) * 2.0) * life
          };
        }
        if (sIdx === 4 || sIdx === 5) {
          const ph = sIdx * 1.3;
          return {
            dx: Math.sin(tSec * 1.8 + ph) * 3.4 * life,
            dy: Math.cos(tSec * 2.2 + ph + p.u * 2.2) * 4.2 * life
          };
        }
        const reach = 0.22 + 0.78 * p.u;
        return {
          dx: Math.sin(tSec * 1.35 + p.u * 2.4) * 2.6 * reach * life,
          dy: Math.cos(tSec * 1.65 + p.u * 3.0) * 3.6 * reach * life
        };
      }

      function liveLogoOffset(sIdx, p, life) {
        if (reduceMotion.matches || life <= 0) return { dx: 0, dy: 0 };
        if (sIdx === 0) {
          return {
            dx: Math.sin(tSec * 1.85 + p.u * 2.4) * 3.0 * life,
            dy: Math.sin(p.u * 5.6 - tSec * 3.1) * 4.2 * life
          };
        }
        const ph = sIdx * 0.68;
        return {
          dx: Math.sin(tSec * 1.55 + ph + p.u * 1.8) * 2.2 * life,
          dy: Math.cos(tSec * 2.15 + ph + p.u * 2.4) * 3.6 * life
        };
      }

      for (let sIdx = 0; sIdx < sketchStrokes.length; sIdx++) {
        const stA = sketchStrokes[sIdx];
        const stB = logoStrokes[sIdx];
        if (!reduceMotion.matches && elapsedMs < stA.startMs) continue;

        const rawT = reduceMotion.matches ? 1 : Math.min(1, (elapsedMs - stA.startMs) / stA.durMs);
        const prog = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
        const settleMs = Math.max(0, elapsedMs - (stA.startMs + stA.durMs * 0.68));
        const life = reduceMotion.matches ? 0 : Math.min(1, settleMs / 620);

        const ptsA = stA.pts;
        const ptsB = stB.pts;
        const endIdx = Math.max(2, Math.min(ptsA.length - 1, Math.floor(prog * (ptsA.length - 1))));

        /* Build morphed centerline points for this frame */
        const morphed = new Array(endIdx + 1);
        const swirlDir = (sIdx % 2 === 0 ? 1 : -1);
        for (let i = 0; i <= endIdx; i++) {
          const pA = ptsA[i];
          const pB = ptsB[i];

          /* Staggered wave morph per stroke & point */
          const stagger = sIdx * 0.036 + pA.u * 0.14;
          const localRaw = Math.max(0, Math.min(1, (morphGlobal - stagger) / Math.max(0.25, 1 - 0.46)));
          const m = easeInOutQuart(localRaw);

          const oA = liveBotanicalOffset(sIdx, pA, life);
          const oB = liveLogoOffset(sIdx, pB, life);
          const ax = pA.x + oA.dx, ay = pA.y + oA.dy;
          const bx = pB.x + oB.dx, by = pB.y + oB.dy;

          /* Curved swirling ribbon lift during mid-morph */
          const ddx = bx - ax, ddy = by - ay;
          const dist = Math.hypot(ddx, ddy) || 1;
          const perpX = -ddy / dist, perpY = ddx / dist;
          const arcEnv = Math.sin(Math.PI * m);
          const swirlAmp = Math.min(54, dist * 0.34 + 14) * swirlDir * Math.sin(pA.u * Math.PI * 0.85 + 0.15);

          const x = ax + ddx * m + perpX * arcEnv * swirlAmp;
          const y = ay + ddy * m + perpY * arcEnv * swirlAmp;
          const baseW = pA.w * (1 - m) + pB.w * m;
          const morphRibbonBoost = 1 + arcEnv * 0.24;

          morphed[i] = {
            x, y,
            w: baseW * morphRibbonBoost,
            u: pA.u,
            r1: pA.r1,
            r2: pA.r2,
            grain: pA.grain,
            m,
            arcEnv
          };
        }

        /* Recompute smooth normals along the morphed centerline */
        for (let i = 0; i <= endIdx; i++) {
          const prev = morphed[Math.max(0, i - 2)];
          const next = morphed[Math.min(endIdx, i + 2)];
          const tx = next.x - prev.x, ty = next.y - prev.y;
          const len = Math.hypot(tx, ty) || 1;
          morphed[i].nx = -ty / len;
          morphed[i].ny = tx / len;
        }

        /* 1) Primary rough-edged calligraphic stroke with living thick-thin pulsation */
        ctx.save();
        ctx.fillStyle = grad;
        ctx.beginPath();
        for (let i = 0; i <= endIdx; i++) {
          const p = morphed[i];
          const dHead = endIdx - i;
          const headTaper = (prog < 0.992 && dHead < 9) ? (dHead === 0 ? 0.85 : 1 + 0.34 * Math.sin(((9 - dHead) / 9) * Math.PI)) : 1;
          const wave = 0.5 + 0.5 * Math.sin(p.u * 7.2 + sIdx * 0.95 - wavePhase);
          const pulse = (1 - life) * 1.0 + life * (0.50 + wave * 1.08);
          const boilShift = (prng(stA.seedBase + i * 3.1 + boilFrame * 17.3) - 0.5) * (0.72 + life * 0.55);
          const hw = Math.max(0.24, p.w * 0.5 * pulse * headTaper) + (p.r1 * 0.78 + boilShift * 0.62) * 0.62;
          const lx = p.x + p.nx * hw, ly = p.y + p.ny * hw;
          if (i === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        }
        for (let i = endIdx; i >= 0; i--) {
          const p = morphed[i];
          const dHead = endIdx - i;
          const headTaper = (prog < 0.992 && dHead < 9) ? (dHead === 0 ? 0.85 : 1 + 0.34 * Math.sin(((9 - dHead) / 9) * Math.PI)) : 1;
          const wave = 0.5 + 0.5 * Math.sin(p.u * 7.2 + sIdx * 0.95 - wavePhase);
          const pulse = (1 - life) * 1.0 + life * (0.50 + wave * 1.08);
          const boilShift = (prng(stA.seedBase + i * 4.7 + boilFrame * 23.1) - 0.5) * (0.72 + life * 0.55);
          const hw = Math.max(0.24, p.w * 0.5 * pulse * headTaper) + (p.r2 * 0.78 + boilShift * 0.62) * 0.62;
          ctx.lineTo(p.x - p.nx * hw, p.y - p.ny * hw);
        }
        ctx.closePath();
        ctx.fill();

        /* 2) Dry-brush fibrous secondary scratch & rough paper grain */
        ctx.strokeStyle = 'rgba(196, 90, 54, 0.36)';
        ctx.lineWidth = 0.9;
        ctx.lineCap = 'round';
        for (let i = 3; i < endIdx - 2; i += 4) {
          const p = morphed[i];
          if (p.grain < 0.34) continue;
          const p2 = morphed[Math.min(endIdx, i + 2)];
          const wave = 0.5 + 0.5 * Math.sin(p.u * 7.2 + sIdx * 0.95 - wavePhase);
          const pulse = (1 - life) * 1.0 + life * (0.50 + wave * 1.08);
          const scratchOff = (p.r2 > 0 ? 1 : -1) * (p.w * 0.46 * pulse + 0.65);
          ctx.beginPath();
          ctx.moveTo(p.x + p.nx * scratchOff, p.y + p.ny * scratchOff);
          ctx.lineTo(p2.x + p2.nx * scratchOff, p2.y + p2.ny * scratchOff);
          ctx.stroke();
        }

        /* 3) Paper-tooth flecks + mid-morph stardust particles shedding off flying curves */
        for (let i = 4; i < endIdx; i += 5) {
          const p = morphed[i];
          if (p.arcEnv > 0.18 && p.grain > 0.56) {
            const drift = (prng(stA.seedBase + i * 11 + boilFrame * 2) - 0.5) * 18 * p.arcEnv;
            const driftY = -10 * p.arcEnv + (prng(stA.seedBase + i * 13 + boilFrame * 3) - 0.5) * 14 * p.arcEnv;
            drawFourPointSpark(ctx, p.x + drift, p.y + driftY, (2.2 + p.grain * 2.4) * p.arcEnv, 0.78 * p.arcEnv);
          } else if (p.w >= 1.65 && p.grain >= 0.44) {
            ctx.fillStyle = 'rgba(217, 119, 87, 0.32)';
            const jx = (prng(stA.seedBase + i * 7 + boilFrame * 3) - 0.5) * 4.4;
            const jy = (prng(stA.seedBase + i * 9 + boilFrame * 5) - 0.5) * 4.4;
            ctx.fillRect(p.x + jx, p.y + jy, 1.25, 1.25);
          }
        }

        /* 4) Subtle warm light-glint ripple across GPAway as it settles */
        if (glintT > 0.01 && glintT < 0.99 && !reduceMotion.matches) {
          for (let i = 2; i < endIdx; i += 3) {
            const p = morphed[i];
            const gd = Math.abs(p.x - glintX);
            if (gd < 30) {
              const ga = (1 - gd / 30) * 0.42 * Math.sin(Math.PI * glintT);
              ctx.fillStyle = 'rgba(255, 244, 232, ' + ga.toFixed(3) + ')';
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.w * 0.55 + 1.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();

        /* Collect ALL active simultaneous nib tips (multi-nib orchestra!) */
        if (prog > 0.02 && prog < 0.985) {
          activeTips.push({ x: morphed[endIdx].x, y: morphed[endIdx].y, sIdx });
        }
      }

      /* Flower stamen golden-terracotta dots (fade out gracefully as morph begins) */
      const botAlpha = Math.max(0, 1 - morphGlobal * 2.4);
      if (botAlpha > 0.01 && (elapsedMs > 900 || reduceMotion.matches)) {
        const sa = (reduceMotion.matches ? 1 : Math.min(1, (elapsedMs - 900) / 360)) * botAlpha;
        const stamens = [[133, 84], [140, 80], [146, 85], [139, 90]];
        ctx.save();
        ctx.fillStyle = 'rgba(194, 88, 52, ' + (sa * 0.85).toFixed(3) + ')';
        for (let k = 0; k < stamens.length; k++) {
          const sx = stamens[k][0] + Math.sin(tSec * 2.2 + k) * 1.4;
          const sy = stamens[k][1] + Math.cos(tSec * 2.5 + k) * 1.4;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      /* Expressive bird eye dot (fades cleanly as swallow morphs into 'a' & 'y') */
      if (botAlpha > 0.01 && (elapsedMs > 2350 || reduceMotion.matches)) {
        const ea = (reduceMotion.matches ? 1 : Math.min(1, (elapsedMs - 2350) / 260)) * botAlpha;
        const bLife = reduceMotion.matches ? 0 : Math.min(1, Math.max(0, elapsedMs - 2400) / 620);
        const eyeOff = liveBotanicalOffset(7, { x: 374, y: 58, u: 0.85 }, bLife);
        ctx.save();
        ctx.fillStyle = 'rgba(194, 88, 52, ' + ea.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(374 + eyeOff.dx, 58 + eyeOff.dy, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      /* No artificial halo dots — active ink head naturally swells slightly bolder along the stroke */

      /* Living Claude sun-starbursts orbiting softly through both acts (fade cleanly with loopAlpha!) */
      if (elapsedMs > 2100 || reduceMotion.matches) {
        const p1 = reduceMotion.matches ? 1 : Math.min(1, (elapsedMs - 2100) / 620);
        const breathe = 0.82 + 0.28 * Math.sin(tSec * 2.8);
        const sx1 = 424 * (1 - morphGlobal) + 418 * morphGlobal + Math.cos(tSec * 1.2) * 2.4;
        const sy1 =  38 * (1 - morphGlobal) +  54 * morphGlobal + Math.sin(tSec * 1.7) * 3.5;
        drawHandSketchedSun(ctx, sx1, sy1, (15.5 - morphGlobal * 2.0) * p1 * breathe, 0.92 * p1 * loopAlpha, boilFrame, elapsedMs);
      }
      if (elapsedMs > 1250 || reduceMotion.matches) {
        const p2 = reduceMotion.matches ? 1 : Math.min(1, (elapsedMs - 1250) / 580);
        const breathe2 = 0.78 + 0.30 * Math.sin(tSec * 3.1 + 1.5);
        const sx2 = 248 * (1 - morphGlobal) +  64 * morphGlobal + Math.sin(tSec * 1.4) * 2.8;
        const sy2 =  44 * (1 - morphGlobal) +  52 * morphGlobal + Math.cos(tSec * 2.0) * 3.8;
        drawHandSketchedSun(ctx, sx2, sy2, 8.2 * p2 * breathe2, 0.68 * p2 * loopAlpha, boilFrame + 3, -elapsedMs * 0.7);
      }
      ctx.restore();
    }
    function startCalligraphicDraw() {
      cancelAnimationFrame(sketchRaf);
      if (reduceMotion.matches) {
        renderCalligraphicFrame(5000);
        return;
      }
      const start = performance.now();
      function tick(now) {
        if (authPage.hidden || !sceneSketch.classList.contains('is-active')) return;
        const mobileAuthCard = document.getElementById('auth-form');
        if (!document.hidden && !(mobileAuthCard && mobileAuthCard.classList.contains('is-mobile-open'))) {
          renderCalligraphicFrame(now - start);
        }
        sketchRaf = requestAnimationFrame(tick);
      }
      sketchRaf = requestAnimationFrame(tick);
    }

    function playAuthScene(name) {
      if (!sceneSketch || !scenePreview) return;
      clearTimeout(sceneTimer);
      cancelAnimationFrame(sketchRaf);
      const isMobileLanding = window.matchMedia('(max-width: 760px)').matches;
      const showSketch = isMobileLanding ? true : (name === 'sketch');
      const editorialEl = document.querySelector('.auth-editorial');
      if (editorialEl) editorialEl.classList.toggle('is-preview-mode', !showSketch);
      sceneSketch.classList.remove('is-active');
      scenePreview.classList.remove('is-active');
      if (authPage.hidden) return;
      const target = showSketch ? sceneSketch : scenePreview;
      void target.offsetWidth;
      target.classList.add('is-active');
      if (showSketch) startCalligraphicDraw();
      if (reduceMotion.matches) return;
      const holdMs = showSketch ? 9800 : 4400;
      sceneTimer = setTimeout(() => {
        if (!authPage.hidden) {
          playAuthScene(isMobileLanding ? 'sketch' : (showSketch ? 'preview' : 'sketch'));
        }
      }, holdMs);
    }

    const authObserver = new MutationObserver(() => {
      if (authPage.hidden) {
        clearTimeout(sceneTimer);
        cancelAnimationFrame(sketchRaf);
      } else {
        playAuthScene('sketch');
      }
    });
    authObserver.observe(authPage, { attributes: true, attributeFilter: ['hidden'] });
    if (!authPage.hidden) playAuthScene('sketch');

    /* ========================================================================
       Course Sync Receiver (Shared Plugin: US KeanWISE & China WKU Campus)
       ======================================================================== */
    const openKwBtn = document.getElementById('open-keanwise-sync');
    const openCnBtn = document.getElementById('open-china-sync');
    const kwExtBadge = document.getElementById('kw-ext-badge');
    const cnExtBadge = document.getElementById('cn-ext-badge');
    const kwDialog = document.getElementById('keanwise-dialog');
    const kwKicker = document.getElementById('kw-kicker');
    const kwSourceLabel = document.getElementById('kw-source-label');
    const kwGuideStep2 = document.getElementById('kw-guide-step2');
    const kwForm = document.getElementById('keanwise-form');
    const kwSource = document.getElementById('kw-source');
    const kwSummary = document.getElementById('kw-summary');
    const kwPreview = document.getElementById('kw-preview');
    const kwError = document.getElementById('kw-error');
    const kwSubmit = document.getElementById('kw-import-submit');

    let kwParsedMatches = [];
    let kwParsedCohort = null;
    let kwDialogMode = 'US';

    function parseSyncPluginText(raw) {
      const text = String(raw || '').trim();
      if (!text) return { valid: true, empty: true, mode: kwDialogMode, cohort: null, matched: [], skipped: [] };
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const header = lines[0];
      const isUS = header === '[GPAWAY-KEANWISE-SYNC]' || header === '[GPAWAY-US-SYNC]';
      const isCN = header === '[GPAWAY-CHINA-SYNC]';
      if (!isUS && !isCN) {
        return { valid: false, empty: false, mode: kwDialogMode, cohort: null, matched: [], skipped: [] };
      }

      let cohort = null;
      if (isCN) {
        const matched = [];
        const skipped = [];
        const usedIds = new Set();
        for (let i = 1; i < lines.length; i++) {
          const cm = lines[i].match(/^COHORT:\s*(20\d{2})$/i);
          if (cm) { cohort = parseInt(cm[1], 10); continue; }
          const parts = lines[i].split('|').map(s => s.trim());
          if (!parts[0]) continue;
          const grade = (parts[1] && parts[1] !== '-') ? parts[1] : '';
          const hit = window.__gpawayChinaLookup?.(parts[0], usedIds);
          if (hit) {
            usedIds.add(hit.id);
            matched.push({ ...hit, grade, term: '' });
          } else {
            skipped.push(parts[0]);
          }
        }
        return { valid: true, empty: false, mode: 'CHINA', cohort, matched, skipped };
      }

      let currentTerm = '';
      const rawItems = [];
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const cm = line.match(/^COHORT:\s*(20\d{2})$/i);
        if (cm) { cohort = parseInt(cm[1], 10); continue; }
        const tm = line.match(/^TERM:\s*(.+)$/i);
        if (tm) { currentTerm = tm[1].trim(); continue; }
        const parts = line.split('|').map(s => s.trim());
        if (!parts[0]) continue;
        const code = parts[0].toUpperCase().replace(/\s+/g, ' ');
        const grade = (parts[1] && parts[1] !== '-') ? parts[1].toUpperCase() : '';
        rawItems.push({ code, grade, term: currentTerm });
      }

      const matched = [];
      const skipped = [];
      const seenKey = new Set();
      for (const item of rawItems) {
        const hit = window.__gpawayCatalogLookup?.(item.code);
        const uniq = (item.term || '') + '|' + (hit ? (hit.system + ':' + hit.id) : item.code);
        if (hit && !seenKey.has(uniq)) {
          seenKey.add(uniq);
          matched.push({ ...item, ...hit });
        } else if (!hit) {
          skipped.push(item.code);
        }
      }
      return { valid: true, empty: false, mode: 'US', cohort, matched, skipped };
    }

    function renderKwPreview(rawText) {
      kwError.textContent = '';
      kwPreview.innerHTML = '';
      const { valid, empty, mode, cohort, matched, skipped } = parseSyncPluginText(rawText);
      kwParsedMatches = matched;
      kwParsedCohort = cohort;
      if (empty) {
        kwSummary.textContent = kwDialogMode === 'CHINA'
          ? '请先前往温州肯恩大学官网进入 My WKU → WKU Campus，通过同一插件复制中方同步文本后粘贴至此。'
          : '请粘贴由插件在 KeanWISE 页面生成的同步文本，系统将自动读取学期并同步课程编号与最终成绩。';
        kwSubmit.disabled = true;
        return;
      }
      if (!valid) {
        kwSummary.textContent = '';
        kwError.textContent = '格式不匹配：请粘贴由插件生成的同步文本（以 [GPAWAY-KEANWISE-SYNC] 或 [GPAWAY-CHINA-SYNC] 开头）。';
        kwSubmit.disabled = true;
        return;
      }
      if (!matched.length) {
        kwSummary.textContent = skipped.length
          ? ('检测到 ' + skipped.length + ' 门课程（' + skipped.slice(0, 4).join('、') + '），但均不在当前内置培养方案目录中。')
          : '同步文本中未包含可识别的课程。';
        kwSubmit.disabled = true;
        return;
      }
      const skipNote = skipped.length ? ('（另有 ' + skipped.length + ' 门目录外课程已跳过）') : '';
      const sysLabel = mode === 'CHINA' ? '中方' : '美方';
      kwSummary.textContent = '已自动识别 ' + matched.length + ' 门' + sysLabel + '课程' + skipNote + '：';
      for (let i = 0; i < matched.length; i++) {
        const c = matched[i];
        const row = document.createElement('div');
        row.className = 'kw-preview-row';
        const gradeTag = c.grade ? ('最终成绩 ' + c.grade) : '在修（暂无最终成绩）';
        const termTag = c.term ? (' · ' + c.term) : '';
        const titleTxt = c.system === 'China' ? c.name : (c.code + ' · ' + c.name);
        row.innerHTML = `<label><input type="checkbox" checked data-kw-idx="${i}"><span class="kw-preview-info"><b>${titleTxt}</b><small>${gradeTag}${termTag}</small></span></label>`;
        kwPreview.appendChild(row);
      }
      kwSubmit.disabled = false;
    }

    function openSyncDialog(mode) {
      kwDialogMode = mode === 'CHINA' ? 'CHINA' : 'US';
      if (kwDialogMode === 'CHINA') {
        if (kwKicker) kwKicker.textContent = '中方课程同步';
        if (kwSourceLabel) kwSourceLabel.textContent = '插件生成的中方同步文本（自动识别课程与最终成绩）';
        if (kwSource) kwSource.placeholder = '[GPAWAY-CHINA-SYNC]\n辨与思 | 优秀\n形势与政策 | -';
        if (kwGuideStep2) kwGuideStep2.innerHTML = '前往 <code>www.wku.edu.cn</code> 后，先进入 <strong>My WKU → WKU Campus</strong> 打开中方课表或成绩页面，再点击浏览器右上角同一插件图标。';
      } else {
        if (kwKicker) kwKicker.textContent = '美方课程同步';
        if (kwSourceLabel) kwSourceLabel.textContent = '插件生成的美方同步文本（自动识别学期、课程编号与最终成绩）';
        if (kwSource) kwSource.placeholder = '[GPAWAY-KEANWISE-SYNC]\nTERM: 2025 Fall\nENG 1300 | A\nMATH 2400 | A-';
        if (kwGuideStep2) kwGuideStep2.innerHTML = '前往 <code>www.kean.edu</code> 登录 KeanWISE 并进入课表或 Grades 页面，点击浏览器右上角同一插件图标。';
      }
      kwSource.value = '';
      renderKwPreview('');
      window.__gpawayOpenDialog?.(kwDialog);
      setTimeout(() => window.__gpawaySafeFocus?.(kwSource), 60);
    }

    openKwBtn?.addEventListener('click', () => openSyncDialog('US'));
    openCnBtn?.addEventListener('click', () => openSyncDialog('CHINA'));
    kwSource?.addEventListener('input', () => renderKwPreview(kwSource.value));
    kwPreview?.addEventListener('change', () => {
      kwSubmit.disabled = !kwPreview.querySelector('input:checked');
    });

    kwForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const selected = Array.from(kwPreview.querySelectorAll('input:checked'))
        .map(el => kwParsedMatches[Number(el.dataset.kwIdx)])
        .filter(Boolean);
      if (!selected.length) {
        kwError.textContent = '请至少勾选一门要同步的课程。';
        return;
      }
      const imported = window.__gpawaySyncKeanwise?.(selected, kwParsedCohort) || 0;
      if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(kwDialog);
      else kwDialog.close();
      const label = selected[0]?.system === 'China' ? '中方' : '美方';
      window.__gpawayAnnounce?.('已同步 ' + imported + ' 门' + label + '课程');
    });

    /* Browser-aware single-file plugin download (.crx for Chrome/Edge, .xpi for Firefox) */
    const PLUGIN_CRX_B64 = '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';
    const PLUGIN_XPI_B64 = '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';
    const pluginDlDialog = document.getElementById('plugin-download-dialog');
    const pluginDlForm = document.getElementById('plugin-download-form');
    const pluginDlConfirm = document.getElementById('plugin-dl-confirm');
    const browserTip = document.getElementById('browser-install-tip');
    const browserOptions = Array.from(document.querySelectorAll('.browser-option'));

    function detectCurrentBrowser() {
      const ua = navigator.userAgent || '';
      if (/Edg\//i.test(ua)) return 'edge';
      if (/Firefox\//i.test(ua)) return 'firefox';
      if (/Safari\//i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'safari';
      return 'chrome';
    }

    const BROWSER_META = {
      chrome: {
        file: 'GPAway-课程同步插件-Chrome.crx',
        mime: 'application/x-chrome-extension',
        b64: PLUGIN_CRX_B64,
        btn: '下载 Chrome 插件 (.crx)',
        tip: '下载后在地址栏打开 chrome://extensions，开启右上角「开发者模式」，将 GPAway-课程同步插件-Chrome.crx 直接拖入页面即可安装。'
      },
      edge: {
        file: 'GPAway-课程同步插件-Edge.crx',
        mime: 'application/x-chrome-extension',
        b64: PLUGIN_CRX_B64,
        btn: '下载 Edge 插件 (.crx)',
        tip: '下载后在地址栏打开 edge://extensions，开启左侧「开发人员模式」，将 GPAway-课程同步插件-Edge.crx 直接拖入页面即可安装。'
      },
      firefox: {
        file: 'GPAway-课程同步插件-Firefox.xpi',
        mime: 'application/x-xpinstall',
        b64: PLUGIN_XPI_B64,
        btn: '下载 Firefox 插件 (.xpi)',
        tip: '下载后在地址栏打开 about:debugging#/runtime/this-firefox（或 about:addons），选择「临时载入附加组件」并选中 GPAway-课程同步插件-Firefox.xpi 即可使用。'
      },
      safari: {
        file: null,
        mime: null,
        b64: null,
        btn: '改下 Chrome / Edge 插件 (.crx)',
        tip: 'Safari 不支持直接导入本地单文件浏览器插件；建议在 Chrome 或 Edge 中打开 KeanWISE 并加载单文件 .crx 插件生成同步文本，再回到任意浏览器中的 GPAway 粘贴同步。'
      }
    };

    let selectedBrowser = detectCurrentBrowser();

    function selectBrowserOption(name) {
      selectedBrowser = BROWSER_META[name] ? name : 'chrome';
      const meta = BROWSER_META[selectedBrowser];
      browserOptions.forEach(btn => btn.classList.toggle('is-selected', btn.dataset.browser === selectedBrowser));
      if (browserTip) browserTip.textContent = meta.tip;
      if (pluginDlConfirm) pluginDlConfirm.textContent = meta.btn;
    }

    function openPluginDownloadDialog() {
      const detected = detectCurrentBrowser();
      browserOptions.forEach(btn => {
        const tag = btn.querySelector('.browser-detect-tag');
        if (tag) tag.hidden = btn.dataset.browser !== detected;
      });
      selectBrowserOption(detected);
      window.__gpawayOpenDialog?.(pluginDlDialog);
    }

    browserOptions.forEach(btn => {
      btn.addEventListener('click', () => selectBrowserOption(btn.dataset.browser));
    });

    document.querySelectorAll('[data-download-plugin]').forEach(btn => {
      btn.addEventListener('click', openPluginDownloadDialog);
    });

    pluginDlForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const target = selectedBrowser === 'safari' ? BROWSER_META.chrome : BROWSER_META[selectedBrowser];
      try {
        const bin = atob(target.b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: target.mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = target.file;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (window.__gpawayCloseDialog) await window.__gpawayCloseDialog(pluginDlDialog);
        else pluginDlDialog.close();
        window.__gpawayAnnounce?.('已开始下载 ' + target.file);
      } catch {
        window.__gpawayAnnounce?.('插件包下载失败，请检查浏览器下载权限');
      }
    });

    /* Dedicated iOS 26 Mobile 3-Tab Liquid Glass Dock & Courses Segmented Controller */
    const mobileDock = document.getElementById('mobile-dock');
    const mobileDockTabs = Array.from(document.querySelectorAll('.mobile-dock-tab'));
    const mSysSeg = document.getElementById('m-system-seg');
    const mSysBtns = Array.from(document.querySelectorAll('[data-m-sys]'));
    const mUsWrap = document.getElementById('m-us-subpills-wrap');
    const mViewBtns = Array.from(document.querySelectorAll('[data-m-view]'));
    const mCoursesNav = document.getElementById('mobile-courses-nav');

    let lastMobileCourseSys = 'US';
    let lastMobileUsView = 'registered';

    function syncMobileNavState() {
      const homeVisible = !document.getElementById('home-page')?.hidden;
      const coursesVisible = !document.getElementById('courses-page')?.hidden;
      const settingsVisible = !document.getElementById('settings-page')?.hidden;
      const activeTab = coursesVisible ? 'courses' : (settingsVisible ? 'settings' : 'home');
      const idx = activeTab === 'courses' ? 1 : (activeTab === 'settings' ? 2 : 0);
      if (mobileDock) mobileDock.dataset.activeIdx = String(idx);
      mobileDockTabs.forEach(btn => {
        if (btn.dataset.mTab === activeTab) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      });

      const activeCourseBtn = document.querySelector('#course-navigation button[aria-current="page"]');
      if (activeCourseBtn) {
        const sys = activeCourseBtn.dataset.system === 'China' ? 'China' : 'US';
        lastMobileCourseSys = sys;
        if (sys === 'US' && activeCourseBtn.dataset.usview) lastMobileUsView = activeCourseBtn.dataset.usview;
      }
      if (mSysSeg) mSysSeg.dataset.active = lastMobileCourseSys;
      mSysBtns.forEach(b => b.setAttribute('aria-selected', String(b.dataset.mSys === lastMobileCourseSys)));
      if (mUsWrap) mUsWrap.classList.toggle('is-collapsed', lastMobileCourseSys !== 'US');
      mViewBtns.forEach(b => b.setAttribute('aria-selected', String(b.dataset.mView === lastMobileUsView)));
    }

    function clickDesktopCourseTarget(sys, usView) {
      if (window.__gpawayNavigateCourses) {
        window.__gpawayNavigateCourses(sys, usView || 'registered');
      } else {
        const sel = sys === 'China'
          ? '#course-navigation button[data-system="China"]'
          : `#course-navigation button[data-usview="${usView || 'registered'}"]`;
        document.querySelector(sel)?.click();
      }
      setTimeout(syncMobileNavState, 20);
    }

    mobileDockTabs.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.mTab;
        if (tab === 'home') {
          if (window.__gpawayNavigatePage) window.__gpawayNavigatePage('home');
          else document.querySelector('nav [data-page="home"]')?.click();
        } else if (tab === 'settings') {
          if (window.__gpawayNavigatePage) window.__gpawayNavigatePage('settings');
          else document.querySelector('nav [data-page="settings"]')?.click();
        } else if (tab === 'courses') {
          clickDesktopCourseTarget(lastMobileCourseSys, lastMobileUsView);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(syncMobileNavState, 20);
      });
    });

    mSysBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const sys = btn.dataset.mSys;
        lastMobileCourseSys = sys;
        clickDesktopCourseTarget(sys, lastMobileUsView);
      });
    });

    mViewBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.mView;
        lastMobileCourseSys = 'US';
        lastMobileUsView = view;
        clickDesktopCourseTarget('US', view);
      });
    });

    /* Keep mobile dock & segmented control in sync whenever desktop/app logic switches views */
    const navSyncObs = new MutationObserver(syncMobileNavState);
    ['home-page', 'courses-page', 'settings-page'].forEach(id => {
      const el = document.getElementById(id);
      if (el) navSyncObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    });
    const courseNavEl = document.getElementById('course-navigation');
    if (courseNavEl) navSyncObs.observe(courseNavEl, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    syncMobileNavState();

    /* Centered Liquid Glass Modal: tap backdrop outside modal to dismiss cleanly on mobile */
    const mobileMQ = window.matchMedia('(max-width: 760px)');
    document.querySelectorAll('dialog').forEach(dlg => {
      if (dlg.id === 'onboarding-dialog') return;
      dlg.addEventListener('click', (e) => {
        if (!mobileMQ.matches || e.target !== dlg || !dlg.open) return;
        const rect = dlg.getBoundingClientRect();
        if (e.clientY < rect.top || e.clientY > rect.bottom || e.clientX < rect.left || e.clientX > rect.right) {
          if (window.__gpawayCloseDialog) window.__gpawayCloseDialog(dlg);
          else dlg.close();
        }
      });
    });

    /* Liquid-glass-react style subtle elastic press feedback on 3-tab mobile Dock */
    if (mobileDock) {
      mobileDock.addEventListener('pointerdown', () => {
        if (!reduceMotion.matches) mobileDock.classList.add('is-pressed');
      });
      const clearDockPress = () => mobileDock.classList.remove('is-pressed');
      mobileDock.addEventListener('pointerup', clearDockPress);
      mobileDock.addEventListener('pointercancel', clearDockPress);
      mobileDock.addEventListener('pointerleave', clearDockPress);
    }

    /* Mobile Content Protection: Lock text selection, copy/paste, and long-press callout outside inputs */
    const isEditableTarget = (el) => {
      if (!el || el.nodeType !== 1) return false;
      return Boolean(el.closest('input, textarea, select, [contenteditable="true"]'));
    };
    ['copy', 'cut', 'selectstart', 'contextmenu'].forEach((evtName) => {
      document.addEventListener(evtName, (e) => {
        if (!mobileMQ.matches) return;
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
      }, { passive: false });
    });

    /* ========================================================================
       Single-Element Morphing Mobile Search Bar (40x40 pill <-> Full-width)
       - Expanding focuses input (brings up keyboard) & hides list below
       - Shows ONLY search results while active; collapsing restores courses
       ======================================================================== */
    const coursesHeadRow = document.querySelector('.courses-head-row');
    const coursesPageNode = document.getElementById('courses-page');
    document.querySelectorAll('.courses-head-row .course-search').forEach((wrap) => {
      const inp = wrap.querySelector('input[type="search"]');
      const closeBtn = wrap.querySelector('.m-search-close');
      const expand = () => {
        if (!mobileMQ.matches) return;
        wrap.classList.add('is-expanded');
        coursesHeadRow?.classList.add('is-search-open');
        coursesPageNode?.classList.add('is-mobile-searching');
        if (inp) {
          try { inp.focus(); } catch {}
        }
      };
      const collapse = () => {
        wrap.classList.remove('is-expanded');
        coursesHeadRow?.classList.remove('is-search-open');
        coursesPageNode?.classList.remove('is-mobile-searching');
        if (inp) {
          if (inp.value) {
            inp.value = '';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          }
          try { inp.blur(); } catch {}
        }
      };
      wrap.addEventListener('click', (e) => {
        if (!mobileMQ.matches) return;
        if (e.target === closeBtn || closeBtn?.contains(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          collapse();
          return;
        }
        if (!wrap.classList.contains('is-expanded')) {
          e.preventDefault();
          expand();
        }
      });
      closeBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        collapse();
      });
    });

    /* ========================================================================
       WebGL Real-Time Liquid Glass Refraction + Draggable Finger-Glow Dock
       Paired with rdev/liquid-glass-react dual specular rims + frosted fallback
       ======================================================================== */
    (function initWebGLMobileDock() {
      const dock = document.getElementById('mobile-dock');
      const canvas = document.getElementById('mobile-dock-gl');
      const indicator = dock?.querySelector('.mobile-dock-indicator');
      if (!dock || !canvas) return;

      const tabOrder = ['home', 'courses', 'settings'];
      let targetLens = 0, currentLens = 0;
      let pressTarget = 0, pressCurrent = 0;
      let touchNormX = 0.167, touchNormY = 0.5;
      let dragging = false, dragMoved = false, startX = 0;

      function syncLensFromAttr() {
        const idx = parseInt(dock.dataset.activeIdx || '0', 10) || 0;
        targetLens = (idx + 0.5) / 3;
      }
      syncLensFromAttr();
      new MutationObserver(() => { if (!dragging) syncLensFromAttr(); })
        .observe(dock, { attributes: true, attributeFilter: ['data-active-idx'] });

      /* Drag OR Click to switch tabs + finger-hold luminous glow + LGR specular rim shift */
      dock.addEventListener('contextmenu', (e) => e.preventDefault());
      dock.addEventListener('pointerdown', (e) => {
        if (!mobileMQ.matches) return;
        const r = dock.getBoundingClientRect();
        dragging = true;
        dragMoved = false;
        startX = e.clientX;
        touchNormX = Math.max(0.06, Math.min(0.94, (e.clientX - r.left) / r.width));
        touchNormY = Math.max(0.1, Math.min(0.9, (e.clientY - r.top) / r.height));
        pressTarget = 1;
        dock.classList.add('is-pressed');
        LGR.applySpecularOffset(dock, (touchNormX - 0.5) * 75, (touchNormY - 0.5) * 50, null, null, null);
      });
      dock.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const r = dock.getBoundingClientRect();
        const nx = Math.max(0.08, Math.min(0.92, (e.clientX - r.left) / r.width));
        touchNormX = nx;
        touchNormY = Math.max(0.1, Math.min(0.9, (e.clientY - r.top) / r.height));
        LGR.applySpecularOffset(dock, (nx - 0.5) * 75, (touchNormY - 0.5) * 50, null, null, null);
        if (Math.abs(e.clientX - startX) > 6) {
          if (!dragMoved) {
            try { dock.setPointerCapture(e.pointerId); } catch {}
          }
          dragMoved = true;
          targetLens = nx;
          if (indicator) {
            const pct = Math.max(0, Math.min(200, (nx * 3 - 0.5) * 100));
            indicator.style.transition = 'none';
            indicator.style.transform = `translateX(${pct.toFixed(1)}%) scaleX(1.10) scaleY(0.92)`;
          }
        }
      });
      const finishDockGesture = (e) => {
        if (!dragging) return;
        dragging = false;
        pressTarget = 0;
        dock.classList.remove('is-pressed');
        if (indicator) {
          indicator.style.transition = '';
          indicator.style.transform = '';
        }
        if (dragMoved && e) {
          const idx = Math.max(0, Math.min(2, Math.floor(touchNormX * 3)));
          const tab = tabOrder[idx];
          if (tab === 'home') window.__gpawayNavigatePage?.('home');
          else if (tab === 'settings') window.__gpawayNavigatePage?.('settings');
          else clickDesktopCourseTarget(lastMobileCourseSys, lastMobileUsView);
          dock.dataset.activeIdx = String(idx);
          targetLens = (idx + 0.5) / 3;
          setTimeout(syncMobileNavState, 20);
        } else {
          syncLensFromAttr();
        }
      };
      dock.addEventListener('pointerup', finishDockGesture);
      dock.addEventListener('pointercancel', finishDockGesture);

      /* Apple Safari 26 Official Guideline: Use native CSS Liquid Glass on iOS/mobile touch (no WebGL compositor collision) */
      if (window.matchMedia('(max-width: 760px), (pointer: coarse)').matches) {
        dock.classList.add('no-webgl');
        return;
      }
      /* Real-Time WebGL Shader (Desktop narrow preview fallback) */
      let gl = null;
      try {
        gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
      } catch {}
      if (!gl) {
        dock.classList.add('no-webgl');
        return;
      }

      const vsSrc = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;
      const fsSrc = `
        precision mediump float;
        varying vec2 vUv;
        uniform vec2 uRes;
        uniform float uTime;
        uniform float uLensX;
        uniform vec2 uTouch;
        uniform float uPress;

        float sdRoundedBox(vec2 p, vec2 b, float r) {
          vec2 q = abs(p) - b + vec2(r);
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }

        vec3 sampleAmbient(vec2 uv, float t) {
          vec3 base = vec3(0.945, 0.960, 0.992);
          vec2 b1 = vec2(0.18 + 0.10 * sin(t * 0.52), 0.46 + 0.16 * cos(t * 0.38));
          vec2 b2 = vec2(0.80 + 0.10 * cos(t * 0.44), 0.54 + 0.14 * sin(t * 0.46));
          vec2 b3 = vec2(0.50 + 0.12 * sin(t * 0.32 + 1.4), 0.40 + 0.16 * cos(t * 0.35));
          float w1 = exp(-dot(uv - b1, uv - b1) * 7.2);
          float w2 = exp(-dot(uv - b2, uv - b2) * 6.8);
          float w3 = exp(-dot(uv - b3, uv - b3) * 8.0);
          return base + w1 * vec3(-0.16, 0.03, 0.18) + w2 * vec3(0.16, -0.03, -0.10) + w3 * vec3(0.02, -0.02, 0.16);
        }

        void main() {
          vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
          vec2 p = (vUv - 0.5) * aspect;
          vec2 halfBox = vec2(0.5 * aspect.x, 0.5);
          float d = sdRoundedBox(p, halfBox - 0.01, 0.48);
          if (d > 0.0) discard;

          /* Edge refraction width & Fresnel rim normal */
          float edgeWidth = 0.20;
          float edgeFactor = smoothstep(-edgeWidth, 0.0, d);
          vec2 grad = normalize(p + vec2(1e-4));
          vec2 refrUv = vUv - grad * (edgeFactor * edgeFactor * 0.068);

          /* Active button lens refraction & FOV */
          vec2 lensDelta = (vUv - vec2(uLensX, 0.5)) * vec2(aspect.x * 1.12, 1.32);
          float lensDist = length(lensDelta);
          float lensFov = exp(-lensDist * lensDist * 4.4);
          refrUv -= lensDelta * (lensFov * (0.048 + 0.042 * uPress));

          /* 5-tap Gaussian blur with visible RGB chromatic dispersion at glass rim */
          float disp = edgeFactor * 0.015 + lensFov * 0.007;
          vec3 col;
          col.r = (sampleAmbient(refrUv + vec2(disp, 0.0), uTime).r + sampleAmbient(refrUv + vec2(0.016, 0.009), uTime).r) * 0.5;
          col.g = (sampleAmbient(refrUv, uTime).g + sampleAmbient(refrUv - vec2(0.014, 0.009), uTime).g) * 0.5;
          col.b = (sampleAmbient(refrUv - vec2(disp, 0.0), uTime).b + sampleAmbient(refrUv + vec2(-0.014, 0.011), uTime).b) * 0.5;

          /* Edge specular intensity & size (top-left bright rim + bottom luminous ambient bounce) */
          float rimMask = smoothstep(-0.095, -0.006, d);
          float topLeftSpec = rimMask * smoothstep(-0.25, 0.9, -grad.y * 0.85 - grad.x * 0.45) * 0.85;
          float bottomBounce = rimMask * smoothstep(0.05, 0.9, grad.y) * 0.36;

          /* Finger-press luminous glow */
          vec2 td = (vUv - uTouch) * aspect;
          float fingerGlow = exp(-dot(td, td) * 5.8) * uPress * 0.68;

          float mixAmt = clamp(0.28 + topLeftSpec + lensFov * 0.20 + fingerGlow, 0.0, 1.0);
          vec3 finalCol = mix(col, vec3(1.0), mixAmt);
          finalCol = clamp(finalCol + vec3(0.66, 0.82, 1.0) * bottomBounce * 0.48, 0.0, 1.0);
          float alpha = clamp(0.56 + rimMask * 0.28 + fingerGlow * 0.20, 0.0, 1.0);
          gl_FragColor = vec4(finalCol * alpha, alpha);
        }
      `;

      function compile(type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
        return sh;
      }
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) { dock.classList.add('no-webgl'); return; }
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { dock.classList.add('no-webgl'); return; }

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'aPos');
      const uRes = gl.getUniformLocation(prog, 'uRes');
      const uTime = gl.getUniformLocation(prog, 'uTime');
      const uLensX = gl.getUniformLocation(prog, 'uLensX');
      const uTouch = gl.getUniformLocation(prog, 'uTouch');
      const uPress = gl.getUniformLocation(prog, 'uPress');

      let dockGlRaf = 0;
      function kickDockGL() {
        if (dockGlRaf) return;
        dockGlRaf = requestAnimationFrame(renderDockGL);
      }
      function renderDockGL(now) {
        dockGlRaf = 0;
        if (mobileMQ.matches && !document.getElementById('app-shell')?.hidden) {
          const w = Math.max(1, Math.round(dock.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
          const h = Math.max(1, Math.round(dock.clientHeight * Math.min(2, window.devicePixelRatio || 1)));
          if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
          currentLens += (targetLens - currentLens) * 0.24;
          pressCurrent += (pressTarget - pressCurrent) * 0.26;
          gl.viewport(0, 0, w, h);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(prog);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          gl.uniform2f(uRes, w, h);
          gl.uniform1f(uTime, now * 0.001);
          gl.uniform1f(uLensX, currentLens);
          gl.uniform2f(uTouch, touchNormX, 1.0 - touchNormY);
          gl.uniform1f(uPress, pressCurrent);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
        const settled = !dragging && Math.abs(targetLens - currentLens) < 0.0015 && Math.abs(pressTarget - pressCurrent) < 0.002;
        if (!settled) dockGlRaf = requestAnimationFrame(renderDockGL);
      }
      dock.addEventListener('pointerdown', kickDockGL, { passive: true });
      dock.addEventListener('pointermove', () => { if (dragging) kickDockGL(); }, { passive: true });
      dock.addEventListener('pointerup', kickDockGL, { passive: true });
      dock.addEventListener('pointercancel', kickDockGL, { passive: true });
      new MutationObserver(kickDockGL).observe(dock, { attributes: true, attributeFilter: ['data-active-idx'] });
      const shellEl = document.getElementById('app-shell');
      if (shellEl) new MutationObserver(() => setTimeout(kickDockGL, 40)).observe(shellEl, { attributes: true, attributeFilter: ['hidden'] });
      window.addEventListener('resize', kickDockGL, { passive: true });
      setTimeout(kickDockGL, 80);
    })();

    LGR.init();
  })();