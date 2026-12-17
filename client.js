window.__ModuleLoader__.load({
  id: '@local/dsh-frost-composer',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const STYLE_ID = 'dsh-frost-composer-v2-style';
    const HIDDEN_KEY = 'dsh-frost-composer.hidden';

    /*
     * The numbers below come from the holiday-frost / snow overlay shipped in
     * the local Antigravity 2.41.1 renderer.  Keep the procedural fields and
     * the drawing maths in one place; the React layer only supplies geometry,
     * DSH's draft text length and its context-pressure projection.
     */

    const FROST_NORMALIZER = 175 * 1.36;

    const FROST_DARK = {
      hazeRgb: '196,224,255', hazeAlpha0: 0.13, hazeAlpha1: 0.05,
      speckRgb: '230,242,255', speckAlphaScale: 1,
      fernRgb: '226,240,255', fernAlphaScale: 1,
      rimRgb: '235,246,255', rimAlpha: 0.42,
    };
    const FROST_LIGHT = {
      hazeRgb: '110,162,218', hazeAlpha0: 0.14, hazeAlpha1: 0.055,
      speckRgb: '74,128,188', speckAlphaScale: 0.85,
      fernRgb: '62,118,182', fernAlphaScale: 1.05,
      rimRgb: '92,152,216', rimAlpha: 0.42,
    };
    const SNOW_DARK = {
      flakeRgb: '255,255,255', flakeAlphaScale: 1,
      puffRgb: '255,255,255', puffAlphaScale: 0.85,
      driftTopRgba: 'rgba(255,255,255,0.98)',
      driftBottomRgba: 'rgba(206,224,246,0.95)',
    };
    const SNOW_LIGHT = {
      flakeRgb: '110,162,218', flakeAlphaScale: 0.85,
      puffRgb: '92,152,216', puffAlphaScale: 0.78,
      driftTopRgba: 'rgba(235,245,255,0.98)',
      driftBottomRgba: 'rgba(168,204,240,0.92)',
      driftStrokeRgba: 'rgba(92,152,216,0.38)',
    };

    function clamp01(value) {
      return Math.max(0, Math.min(1, value));
    }

    function makeRandom(initial) {
      let state = initial | 0;
      return () => {
        state = (state + 1831565813) | 0;
        let value = Math.imul(state ^ (state >>> 15), 1 | state);
        value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    }

    function currentDpr() {
      return Math.min(2, window.devicePixelRatio || 1);
    }

    function makeCanvasBacking(canvas, width, height, dpr) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      const ctx = canvas.getContext('2d');
      if (ctx === null) return null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return ctx;
    }

    function resetCanvas(ctx, dpr) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ---------------------------------------------------------------------
    // Frost ferns on the two diagonal corners
    // ---------------------------------------------------------------------

    const speckCache = new Map();
    const fernCache = new Map();

    function takeRecent(cache, key) {
      const value = cache.get(key);
      if (value === undefined) return undefined;
      cache.delete(key);
      cache.set(key, value);
      return value;
    }

    function putRecent(cache, key, value) {
      if (cache.size >= 16) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, value);
    }

    function frostField(seed, factor, cornerRadius) {
      const speckKey = seed + ':' + factor.toFixed(3);
      let specks = takeRecent(speckCache, speckKey);
      if (specks === undefined) {
        const reach = 175 * factor;
        const random = makeRandom(seed);
        const count = Math.round(1300 * factor);
        specks = [];
        for (let i = 0; i < count; i += 1) {
          const distance = Math.pow(random(), 1.7) * reach;
          const angle = random() * Math.PI / 2;
          const alphaSeed = random();
          const large = random() < 0.08;
          specks.push({
            x: Math.cos(angle) * distance,
            y: Math.sin(angle) * distance,
            d: distance,
            baseAlpha: 0.05 + alphaSeed * 0.3,
            size: large ? 1.4 : 0.8,
          });
        }
        putRecent(speckCache, speckKey, specks);
      }

      const fernKey = speckKey + ':' + cornerRadius.toFixed(1);
      let ferns = takeRecent(fernCache, fernKey);
      if (ferns === undefined) {
        const random = makeRandom(seed + 99);
        const roots = [];
        for (let x = cornerRadius - 2; x < 150 * factor; x += 9 + random() * 7) {
          roots.push({ x, y: 0, angle: Math.PI / 2 + (random() - 0.5) * 0.9, d: x });
        }
        for (let y = cornerRadius - 2; y < 84 * factor + 12; y += 9 + random() * 7) {
          roots.push({ x: 0, y, angle: (random() - 0.5) * 0.9, d: y * 1.7 });
        }
        for (let i = 0; i < 2; i += 1) {
          const angle = Math.PI + (i + 0.5) / 2 * (Math.PI / 2);
          roots.push({
            x: cornerRadius + Math.cos(angle) * cornerRadius,
            y: cornerRadius + Math.sin(angle) * cornerRadius,
            angle: angle + Math.PI + (random() - 0.5) * 0.4,
            d: 30 * factor,
          });
        }
        ferns = roots.map((root, index) => {
          const near = 1 - clamp01(root.d / (150 * factor));
          const length = (5 + 24 * Math.pow(near, 1.3)) * Math.sqrt(factor) * (0.6 + random() * 0.7);
          return {
            seed: seed * 13 + index * 101,
            x: root.x,
            y: root.y,
            angle: root.angle,
            length,
            near,
            baseAlpha: 0.1 + 0.3 * near,
          };
        });
        putRecent(fernCache, fernKey, ferns);
      }
      return { specks, ferns };
    }

    function drawFern(ctx, seed, startX, startY, startAngle, length, depth, alpha, progress) {
      if (progress <= 0 || length < 2.5) return;
      const random = makeRandom(seed);
      const segments = Math.max(3, Math.round(length / 4.5));
      const segmentLength = length / segments;
      let x = startX;
      let y = startY;
      let angle = startAngle;

      for (let i = 1; i <= segments; i += 1) {
        angle += (random() - 0.5) * 0.16;
        const along = i / segments;
        const from = (i - 1) / segments;
        const variation = random();
        const branchVariation = random();
        const nextX = x + Math.cos(angle) * segmentLength;
        const nextY = y + Math.sin(angle) * segmentLength;

        if (from < progress) {
          const visible = clamp01((progress - from) * segments);
          ctx.globalAlpha = clamp01(alpha * (1 - along * 0.7));
          ctx.lineWidth = Math.max(0.45, (1.05 - depth * 0.28) * (1 - along * 0.45));
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (nextX - x) * visible, y + (nextY - y) * visible);
          ctx.stroke();

          const mayBranch = depth < 1 || (depth < 2 && length > 13);
          if (mayBranch && i < segments && visible >= 1) {
            const childLength = length * 0.36 * (1 - along * 0.8) * (0.7 + variation * 0.6);
            const childProgress = clamp01((progress - along) / (1 - along + 0.001) * 1.15);
            const childSeed = (seed * 31 + i * 7) % 2147483000;
            drawFern(ctx, childSeed + 1, nextX, nextY, angle + 0.95, childLength, depth + 1, alpha * 0.8, childProgress);
            drawFern(ctx, childSeed + 2, nextX, nextY, angle - 0.95, childLength * (0.6 + branchVariation * 0.6), depth + 1, alpha * 0.8, childProgress);
          }
        }

        x = nextX;
        y = nextY;
      }
    }

    function drawCornerFrost(ctx, originX, originY, scaleX, scaleY, factor, seed, growth, cornerRadius, palette) {
      const reach = 175 * factor * (0.25 + 0.75 * growth);
      if (reach <= 1) return;
      const corner = Math.max(1, Math.min(cornerRadius, reach));
      const field = frostField(seed, factor, corner);

      ctx.save();
      ctx.translate(originX, originY);
      ctx.scale(scaleX, scaleY);

      const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
      haze.addColorStop(0, 'rgba(' + palette.hazeRgb + ',' + (palette.hazeAlpha0 * growth) + ')');
      haze.addColorStop(0.45, 'rgba(' + palette.hazeRgb + ',' + (palette.hazeAlpha1 * growth) + ')');
      haze.addColorStop(1, 'rgba(' + palette.hazeRgb + ',0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, reach, reach);

      const speckAlpha = 0.35 * palette.speckAlphaScale * growth;
      if (speckAlpha > 0.002) {
        const buckets = Array.from({ length: 8 }, () => []);
        for (const speck of field.specks) {
          if (speck.d > reach) continue;
          const strength = (1 - speck.d / reach) * speck.baseAlpha * palette.speckAlphaScale * growth;
          const index = Math.min(7, Math.floor(strength / speckAlpha * 8));
          buckets[index].push(speck);
        }
        ctx.fillStyle = 'rgb(' + palette.speckRgb + ')';
        for (let i = 0; i < 8; i += 1) {
          const bucket = buckets[i];
          if (bucket.length === 0) continue;
          ctx.globalAlpha = clamp01((i + 0.5) / 8 * speckAlpha);
          for (const speck of bucket) ctx.fillRect(speck.x, speck.y, speck.size, speck.size);
        }
      }

      ctx.strokeStyle = 'rgb(' + palette.fernRgb + ')';
      for (const fern of field.ferns) {
        const progress = clamp01(growth * 1.7 - (1 - fern.near) * 0.7);
        drawFern(ctx, fern.seed, fern.x, fern.y, fern.angle, fern.length, 0, fern.baseAlpha * palette.fernAlphaScale, progress);
      }

      ctx.globalAlpha = 1;
      const rim = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.9);
      rim.addColorStop(0, 'rgba(' + palette.rimRgb + ',' + (palette.rimAlpha * growth) + ')');
      rim.addColorStop(1, 'rgba(' + palette.rimRgb + ',0)');
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(reach, 0.5);
      ctx.lineTo(corner, 0.5);
      ctx.arc(corner, corner, Math.max(0.5, corner - 0.5), -Math.PI / 2, Math.PI, true);
      ctx.lineTo(0.5, reach);
      ctx.stroke();
      ctx.restore();
    }

    function drawFrostFilm(ctx, width, height, growth, topRightRadius, bottomLeftRadius, palette) {
      ctx.clearRect(0, 0, width, height);
      if (growth < 0.01 || width <= 0 || height <= 0) return;
      const widthFit = width <= 0 ? 0 : Math.min(1, width * 0.92 / FROST_NORMALIZER);
      if (widthFit <= 0) return;
      drawCornerFrost(ctx, width, 0, -1, 1, widthFit, 7, growth, topRightRadius, palette);
      drawCornerFrost(ctx, 0, height, 1, -1, 0.36 * widthFit, 23, growth, bottomLeftRadius, palette);
    }

    function frostVisibilityForLength(length) {
      return 1 - Math.min(1, Math.max(0, length) / 24) * 0.94;
    }

    // ---------------------------------------------------------------------
    // Snow pile, falling flakes and kicked-up powder
    // ---------------------------------------------------------------------

    function createSnowField() {
      const random = makeRandom(5);
      const flakes = [];
      const puffs = [];
      let canvasWidth = 0;
      let canvasHeight = 0;
      let box = { x: 0, y: 0, w: 0 };
      let fraction = 0;
      let corner = 26;
      let edge = 16;

      let surface = new Float32Array(0);
      let target = new Float32Array(0);
      let rim = new Float32Array(0);
      let dirty = true;
      let outline = null;
      let gradient = null;
      let gradientCtx = null;
      let gradientPalette = null;
      let gradientY = -1;

      function fillTarget(count) {
        const maxHeight = 3.2 + 8.8 * Math.pow(clamp01(fraction), 1.8);
        for (let i = 0; i < count; i += 1) {
          const wave = 0.72
            + 0.16 * Math.sin(i * 0.045 + 1)
            + 0.08 * Math.sin(i * 0.13 + 4)
            + 0.04 * Math.sin(i * 0.31);
          const envelope = clamp01((Math.min(i, count - 1 - i) - edge) / 22);
          target[i] = Math.max(0.3, maxHeight * wave * envelope);
        }
      }

      function respawn(flake, fromTop) {
        flake.x = random() * canvasWidth;
        flake.y = fromTop ? -4 : random() * Math.max(1, box.y);
        flake.vy = 13 + random() * 16;
        flake.r = 0.6 + random();
        flake.a = 0.35 + random() * 0.5;
        flake.sw = 0.6 + random() * 1.2;
        flake.ph = random() * 6.28;
        return flake;
      }

      function burst(count, retain, hardReset) {
        const columns = surface.length;
        if (columns <= 24) return;
        if (hardReset) {
          for (let i = 0; i < columns; i += 1) surface[i] *= retain;
        } else {
          for (let i = 0; i < columns; i += 1) {
            if (surface[i] > target[i]) {
              surface[i] = target[i] + (surface[i] - target[i]) * retain;
            }
          }
        }
        dirty = true;
        for (let i = 0; i < count; i += 1) {
          const column = 12 + Math.floor(random() * (columns - 24));
          puffs.push({
            x: box.x + column,
            y: box.y + rim[column] - surface[column] - 1,
            vx: (random() - 0.5) * 46,
            vy: -(8 + random() * 30),
            life: 0,
            max: 0.7 + random() * 0.6,
            r: 0.7 + random() * 0.9,
          });
        }
      }

      function resize(nextWidth, nextHeight, nextBox) {
        canvasWidth = nextWidth;
        canvasHeight = nextHeight;
        box = nextBox;
        const nextCorner = nextBox.cornerRadiusPx === undefined ? 26 : nextBox.cornerRadiusPx;
        const cornerChanged = nextCorner !== corner;
        corner = nextCorner;
        edge = Math.min(16, Math.max(8, Math.round(corner * 0.62)));
        const count = Math.max(2, Math.round(box.w));
        if (count !== surface.length || cornerChanged) {
          const previousSurface = surface;
          const previousCount = previousSurface.length;
          surface = new Float32Array(count);
          target = new Float32Array(count);
          rim = new Float32Array(count);
          fillTarget(count);
          for (let i = 0; i < count; i += 1) {
            let d = Math.min(i, count - 1 - i);
            if (d >= corner) d = 0;
            else {
              d = corner - d;
              d = corner - Math.sqrt(Math.max(0, corner * corner - d * d));
            }
            rim[i] = d;
          }
          // Keep accumulated snow while the window/sidebar resizes.  A pure
          // resize should not count as fresh snowfall and collapse the ridge.
          if (previousCount > 0) {
            if (previousCount === count) {
              surface.set(previousSurface);
            } else {
              for (let i = 0; i < count; i += 1) {
                const source = Math.min(previousCount - 1, Math.round(i * (previousCount - 1) / Math.max(1, count - 1)));
                surface[i] = previousSurface[source];
              }
            }
          }
          dirty = true;
        }
        if (flakes.length === 0 && canvasWidth > 0 && canvasHeight > 0) {
          for (let i = 0; i < 44; i += 1) flakes.push(respawn({ x: 0, y: 0, vy: 0, r: 0, a: 0, sw: 0, ph: 0 }, false));
        }
      }

      function setContextFraction(nextFraction, options) {
        const value = clamp01(nextFraction);
        const previous = fraction;
        const bigDrop = Boolean(options && options.compacted) || previous - value >= 0.15;
        fraction = value;
        const columns = surface.length;
        if (columns <= 0) return false;
        fillTarget(columns);
        if (options && options.snap) {
          for (let i = 0; i < columns; i += 1) surface[i] = target[i];
          dirty = true;
          return false;
        }
        if (bigDrop) {
          burst(28, 0.15, true);
          return true;
        }
        return false;
      }

      function stepAndDraw(ctx, time, dt, palette) {
        const columns = surface.length;
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        if (canvasWidth <= 0 || canvasHeight <= 0 || columns <= edge * 2) return;

        if (dt > 0) {
          const ease = Math.min(1, dt * 4);
          let shapeChanged = false;
          for (let i = edge; i < columns - edge; i += 1) {
            const low = target[i];
            const high = low + 2.4 * clamp01((Math.min(i, columns - 1 - i) - edge) / 22);
            if (surface[i] < low - 0.02) {
              surface[i] += (low - surface[i]) * ease;
              shapeChanged = true;
            } else if (surface[i] > high + 0.02) {
              surface[i] += (high - surface[i]) * ease;
              shapeChanged = true;
            }
          }
          if (shapeChanged) dirty = true;

          const flakeCount = Math.min(flakes.length, Math.round(20 + 24 * Math.pow(clamp01(fraction), 1.5)));
          ctx.fillStyle = 'rgb(' + palette.flakeRgb + ')';
          for (let j = 0; j < flakeCount; j += 1) {
            const flake = flakes[j];
            const previousY = flake.y;
            flake.y += flake.vy * dt;
            flake.x += Math.sin(time * flake.sw + flake.ph) * 7 * dt;
            const column = Math.round(flake.x - box.x);
            let landed = false;
            if (column > 8 && column < columns - 8) {
              const ridgeY = box.y + rim[column] - surface[column];
              if (previousY < ridgeY && flake.y >= ridgeY) {
                let changed = false;
                for (let offset = -5; offset <= 5; offset += 1) {
                  const at = column + offset;
                  if (at < 0 || at >= columns) continue;
                  const cap = target[at] + 2.4 * clamp01((Math.min(at, columns - 1 - at) - edge) / 22);
                  const raised = Math.min(cap, surface[at] + 0.3 * flake.r * Math.exp(-(offset * offset) / 8));
                  if (raised > surface[at]) {
                    surface[at] = raised;
                    changed = true;
                  }
                }
                if (changed) dirty = true;
                respawn(flake, true);
                continue;
              }
            }
            if (flake.y > canvasHeight + 4) respawn(flake, true);

            const alpha = flake.a * palette.flakeAlphaScale * clamp01(flake.y / 22)
              * (flake.y > box.y + 4 ? clamp01(1 - (flake.y - (box.y + 4)) / 18) : 1);
            if (alpha > 0.01) {
              ctx.globalAlpha = clamp01(alpha);
              ctx.beginPath();
              ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        if (dt > 0 && puffs.length > 0) {
          ctx.fillStyle = 'rgb(' + palette.puffRgb + ')';
          for (let i = puffs.length - 1; i >= 0; i -= 1) {
            const puff = puffs[i];
            puff.life += dt;
            if (puff.life > puff.max) {
              puffs.splice(i, 1);
              continue;
            }
            puff.vy += 70 * dt;
            puff.x += puff.vx * dt;
            puff.y += puff.vy * dt;
            ctx.globalAlpha = clamp01(palette.puffAlphaScale * (1 - puff.life / puff.max));
            ctx.beginPath();
            ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;

        if (dirty || outline === null) {
          const nextOutline = new Path2D();
          nextOutline.moveTo(box.x + edge, box.y + rim[edge] + 0.6);
          for (let i = edge; i < columns - edge; i += 1) {
            nextOutline.lineTo(box.x + i, box.y + rim[i] - surface[i]);
          }
          for (let i = columns - edge - 1; i >= edge; i -= 1) {
            nextOutline.lineTo(box.x + i, box.y + rim[i] + 0.6);
          }
          nextOutline.closePath();
          outline = nextOutline;
          dirty = false;
        }

        if (gradient === null || gradientCtx !== ctx || gradientPalette !== palette || gradientY !== box.y) {
          const nextGradient = ctx.createLinearGradient(0, box.y - 12 - 2.4, 0, box.y + 3);
          nextGradient.addColorStop(0, palette.driftTopRgba);
          nextGradient.addColorStop(1, palette.driftBottomRgba);
          gradient = nextGradient;
          gradientCtx = ctx;
          gradientPalette = palette;
          gradientY = box.y;
        }

        ctx.fillStyle = gradient;
        ctx.fill(outline);
        if (palette.driftStrokeRgba) {
          ctx.strokeStyle = palette.driftStrokeRgba;
          ctx.lineWidth = 0.75;
          ctx.stroke(outline);
        }
      }

      return {
        resize,
        setContextFraction,
        puff(count, retain) {
          burst(count, retain, false);
        },
        clearPuffs() {
          puffs.length = 0;
        },
        hasActivePuffs() {
          return puffs.length > 0;
        },
        stepAndDraw,
      };
    }

    // ---------------------------------------------------------------------
    // Shared decoration state
    // ---------------------------------------------------------------------

    const listeners = new Set();
    let cachedHidden = null;

    function readHidden() {
      if (cachedHidden === null) {
        try {
          cachedHidden = window.localStorage.getItem(HIDDEN_KEY) === '1';
        } catch (_error) {
          cachedHidden = false;
        }
      }
      return cachedHidden;
    }

    function writeHidden(next) {
      cachedHidden = next;
      try {
        window.localStorage.setItem(HIDDEN_KEY, next ? '1' : '0');
      } catch (_error) {
        /* private mode: keep the in-memory choice */
      }
      for (const listener of [...listeners]) listener(next);
    }

    function useHidden() {
      const [hidden, apply] = React.useState(readHidden);
      React.useEffect(() => {
        const listener = (next) => apply(next);
        listeners.add(listener);
        apply(readHidden());
        return () => {
          listeners.delete(listener);
        };
      }, []);
      return hidden;
    }

    function readDarkTheme() {
      if (typeof document === 'undefined' || document.body === null) return true;
      if (document.body.hasAttribute('data-ds-dark-theme')) return true;
      if (document.documentElement.classList.contains('dark')) return true;
      if (document.documentElement.getAttribute('data-theme') === 'dark') return true;
      try {
        const scheme = window.getComputedStyle(document.body).colorScheme;
        if (scheme && /\bdark\b/.test(scheme) && !/\blight\b/.test(scheme)) return true;
      } catch (_error) {
        /* older browser: fall through to the light palette */
      }
      return false;
    }

    function useDarkTheme() {
      const [dark, setDark] = React.useState(readDarkTheme);
      React.useEffect(() => {
        const update = () => setDark(readDarkTheme());
        update();
        const observer = new MutationObserver(update);
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'class', 'style', 'data-theme'] });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        return () => observer.disconnect();
      }, []);
      return dark;
    }

    function useReducedMotion() {
      const [query] = React.useState(() => (
        typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
      ));
      const [reduced, setReduced] = React.useState(() => Boolean(query && query.matches));
      React.useEffect(() => {
        if (query === null) return undefined;
        const update = () => setReduced(query.matches);
        update();
        if (typeof query.addEventListener === 'function') query.addEventListener('change', update);
        else query.addListener(update);
        return () => {
          if (typeof query.removeEventListener === 'function') query.removeEventListener('change', update);
          else query.removeListener(update);
        };
      }, [query]);
      return reduced;
    }

    function pageHasFocus() {
      return document.visibilityState !== 'hidden' && document.hasFocus();
    }

    function parseRadius(value, fallback) {
      const number = Number.parseFloat(value);
      return Number.isFinite(number) && number > 0 ? number : fallback;
    }

    const ZH = typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '');
    const LABEL = ZH
      ? { hide: '隐藏节日氛围特效', show: '显示节日氛围特效' }
      : { hide: 'Hide seasonal touches', show: 'Show seasonal touches' };

    const CSS = `
.dsh-frost-dismiss {
  position: absolute;
  z-index: 4;
  display: flex;
  width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.35));
  border-radius: 9999px;
  background-color: var(--dsw-specific-input-major, var(--dsw-alias-bg-l1, #18181b));
  background-image: none;
  color: var(--dsw-alias-label-tertiary, #8b8c93);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease, background-color 150ms ease, color 150ms ease, transform 150ms ease;
}
.dsh-frost-dismiss[data-visible="true"],
.dsh-frost-dismiss:focus-visible {
  opacity: 1;
  pointer-events: auto;
}
.dsh-frost-dismiss:hover {
  /* The host's hover token is translucent.  Layer it over the opaque card
     colour instead of replacing it, or message text shows through the chip. */
  background-color: var(--dsw-specific-input-major, var(--dsw-alias-bg-l1, #18181b));
  background-image: linear-gradient(
    var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14)),
    var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14))
  );
  color: var(--dsw-alias-label-primary, #fff);
}
.dsh-frost-dismiss[data-restore="true"] {
  opacity: 0.55;
  pointer-events: auto;
}
.dsh-frost-dismiss[data-restore="true"]:not([data-visible="true"]) {
  /* After leaving the hover band, keep a quiet snowflake tab on the card's
     top-right edge instead of floating over conversation text. */
  transform: translateY(102px);
}
.dsh-frost-dismiss[data-restore="true"][data-visible="true"],
.dsh-frost-dismiss[data-restore="true"]:hover,
.dsh-frost-dismiss[data-restore="true"]:focus-visible {
  opacity: 1;
}
.dsh-frost-dismiss:focus-visible {
  outline: none;
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #4f8ef7);
}
`;

    function installStyle() {
      let style = document.getElementById(STYLE_ID);
      if (style === null) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
      }
      style.textContent = CSS;
      return style;
    }

    function FrostComposer(props) {
      const hidden = useHidden();
      const dark = useDarkTheme();
      const reducedMotion = useReducedMotion();

      // Session slots receive the standard hooks bound to the current Session.
      // Keep the property checks defensive so a host without either projection
      // simply falls back to the neutral, empty draft / low usage state.
      const pressure = typeof props.useProjection === 'function' ? props.useProjection('contextPressure') : undefined;
      const draftLength = typeof props.useInput === 'function'
        ? props.useInput((input) => (input && typeof input.draft === 'string' ? input.draft.length : 0))
        : 0;
      const usedTokens = pressure === undefined || pressure === null
        ? undefined
        : (pressure.projectedTokens === undefined ? pressure.pressureTokens : pressure.projectedTokens);
      const fraction = pressure !== undefined && pressure !== null && usedTokens !== undefined && pressure.contextWindow > 0
        ? clamp01(usedTokens / pressure.contextWindow)
        : 0;

      const snowLayerRef = React.useRef(null);
      const snowCanvasRef = React.useRef(null);
      const frostLayerRef = React.useRef(null);
      const frostCanvasRef = React.useRef(null);
      const buttonRef = React.useRef(null);
      const runtimeRef = React.useRef(null);
      const hideButtonRef = React.useRef(null);
      const fractionRef = React.useRef(fraction);
      const draftRef = React.useRef(draftLength);
      fractionRef.current = fraction;
      draftRef.current = draftLength;

      // One overlay entry owns both canvases.  The snow is above the card;
      // the frost is isolated below the card's own children (like Antigravity's
      // inner surface-composer-card) so text and controls stay crisp on top.
      React.useEffect(() => {
        if (hidden) return undefined;
        const snowLayer = snowLayerRef.current;
        const snowCanvas = snowCanvasRef.current;
        const frostLayer = frostLayerRef.current;
        const frostCanvas = frostCanvasRef.current;
        if (!snowLayer || !snowCanvas || !frostLayer || !frostCanvas) return undefined;
        const card = snowLayer.closest('[data-composer-card]');
        if (!card) return undefined;

        const snowPalette = dark ? SNOW_DARK : SNOW_LIGHT;
        const frostPalette = dark ? FROST_DARK : FROST_LIGHT;
        let disposed = false;
        let dpr = 1;
        let cardW = 0;
        let cardH = 0;

        let rafId = 0;
        let timeoutId = null;
        let lastSnowTs = 0;
        let snowCtx = null;
        let snowOnScreen = true;

        let frostRaf = 0;
        let frostLastTs = 0;
        let frostCtx = null;
        let frostW = 0;
        let frostH = 0;
        let frostTR = 20;
        let frostBL = 20;

        let lastTextLen = draftRef.current;
        let lastPuffAt = 0;
        let lastFraction = fractionRef.current;

        const snowSim = createSnowField();
        snowSim.setContextFraction(fractionRef.current, { snap: true });

        let frostTarget = frostVisibilityForLength(draftRef.current);
        let frostGrow = reducedMotion ? 1 : 0;
        frostCanvas.style.transition = reducedMotion ? 'opacity 220ms ease' : '';
        frostCanvas.style.opacity = reducedMotion ? frostTarget.toFixed(3) : '1';

        const previousIsolation = card.style.isolation;
        card.style.isolation = 'isolate';

        function canAnimateSnow() {
          return !disposed && !reducedMotion && snowOnScreen && pageHasFocus();
        }

        function drawSnowStatic() {
          if (snowCtx === null) return;
          resetCanvas(snowCtx, dpr);
          snowSim.stepAndDraw(snowCtx, 0, 0, snowPalette);
        }

        function snowFrame(timestamp) {
          rafId = 0;
          if (disposed || !canAnimateSnow()) {
            lastSnowTs = 0;
            return;
          }
          if (snowCtx === null) return;
          const dt = lastSnowTs > 0 ? Math.min(0.1, (timestamp - lastSnowTs) / 1000) : 0.016;
          lastSnowTs = timestamp;
          resetCanvas(snowCtx, dpr);
          snowSim.stepAndDraw(snowCtx, timestamp / 1000, dt, snowPalette);
          if (snowSim.hasActivePuffs()) {
            rafId = window.requestAnimationFrame(snowFrame);
          } else {
            timeoutId = window.setTimeout(() => {
              timeoutId = null;
              if (canAnimateSnow() && rafId === 0) rafId = window.requestAnimationFrame(snowFrame);
            }, 70);
          }
        }

        function wakeSnow(immediate) {
          if (!canAnimateSnow()) return;
          if (immediate) {
            const wasIdle = rafId === 0 && timeoutId === null;
            if (timeoutId !== null) {
              window.clearTimeout(timeoutId);
              timeoutId = null;
            }
            if (rafId === 0) {
              if (wasIdle) lastSnowTs = 0;
              rafId = window.requestAnimationFrame(snowFrame);
            }
          } else if (rafId === 0 && timeoutId === null) {
            timeoutId = window.setTimeout(() => {
              timeoutId = null;
              if (canAnimateSnow() && rafId === 0) rafId = window.requestAnimationFrame(snowFrame);
            }, 70);
          }
        }

        function stopSnow(clearPuffs) {
          if (rafId !== 0) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
          if (timeoutId !== null) {
            window.clearTimeout(timeoutId);
            timeoutId = null;
          }
          lastSnowTs = 0;
          if (clearPuffs) snowSim.clearPuffs();
          drawSnowStatic();
        }

        function drawFrostNow() {
          if (frostCtx === null || frostW <= 0 || frostH <= 0) return;
          resetCanvas(frostCtx, dpr);
          drawFrostFilm(frostCtx, frostW, frostH, reducedMotion ? 1 : frostGrow, frostTR, frostBL, frostPalette);
        }

        function frostFrame(timestamp) {
          frostRaf = 0;
          if (disposed || reducedMotion) return;
          const dt = frostLastTs > 0 ? Math.min(0.05, (timestamp - frostLastTs) / 1000) : 0.016;
          frostLastTs = timestamp;
          const difference = frostTarget - frostGrow;
          if (Math.abs(difference) > 0.003) {
            frostGrow += difference * Math.min(1, dt * (difference > 0 ? 1.1 : 3.4));
            drawFrostNow();
            frostRaf = window.requestAnimationFrame(frostFrame);
          } else {
            if (frostGrow !== frostTarget) {
              frostGrow = frostTarget;
              drawFrostNow();
            }
            frostLastTs = 0;
          }
        }

        function scheduleFrost() {
          if (disposed || reducedMotion || document.hidden || frostRaf !== 0) return;
          if (Math.abs(frostTarget - frostGrow) > 0.003) {
            frostLastTs = 0;
            frostRaf = window.requestAnimationFrame(frostFrame);
          }
        }

        function cancelFrostAnimation() {
          if (frostRaf !== 0) {
            window.cancelAnimationFrame(frostRaf);
            frostRaf = 0;
          }
          frostLastTs = 0;
        }

        function setFrostTarget(nextLength) {
          frostTarget = frostVisibilityForLength(nextLength);
          if (reducedMotion) {
            frostCanvas.style.opacity = frostTarget.toFixed(3);
          }
          scheduleFrost();
        }

        function layout() {
          if (disposed) return;
          const width = card.clientWidth;
          const height = card.clientHeight;
          if (width <= 0 || height <= 0) return;
          const style = window.getComputedStyle(card);
          const nextDpr = currentDpr();
          cardW = width;
          cardH = height;
          dpr = nextDpr;
          frostW = width;
          frostH = height;
          frostTR = parseRadius(style.borderTopRightRadius, 20);
          frostBL = parseRadius(style.borderBottomLeftRadius, 20);

          frostLayer.style.width = width + 'px';
          frostLayer.style.height = height + 'px';
          frostLayer.style.borderRadius = style.borderRadius || 'inherit';
          frostCanvas.style.width = width + 'px';
          frostCanvas.style.height = height + 'px';
          frostCtx = makeCanvasBacking(frostCanvas, width, height, dpr);
          drawFrostNow();

          // Antigravity's snow canvas is 124px high, bleeds 16px sideways,
          // and starts 96px above the composer's ridge line.
          snowCanvas.style.left = '-16px';
          snowCanvas.style.top = '-96px';
          snowCtx = makeCanvasBacking(snowCanvas, width + 32, 124, dpr);
          snowSim.resize(width + 32, 124, {
            x: 16,
            y: 96,
            w: width,
            cornerRadiusPx: parseRadius(style.borderTopLeftRadius, 20),
          });
          drawSnowStatic();
          scheduleFrost();
          if (canAnimateSnow()) wakeSnow(true);
        }

        function hideButton() {
          if (hideButtonRef.current) hideButtonRef.current();
        }

        const api = {
          onFraction(next) {
            if (disposed || next === lastFraction) return;
            lastFraction = next;
            const bumped = snowSim.setContextFraction(next, {
              snap: reducedMotion || document.hidden || !snowOnScreen,
            });
            if (canAnimateSnow()) wakeSnow(bumped);
            else drawSnowStatic();
          },
          onTextLength(next) {
            if (disposed) return;
            const previous = lastTextLen;
            if (next === previous) return;
            lastTextLen = next;
            hideButton();
            setFrostTarget(next);
            if (reducedMotion) return;
            if (canAnimateSnow()) {
              let bumped = false;
              const now = performance.now();
              if (next === 0 && previous >= 2) {
                snowSim.puff(22, 0.04);
                bumped = true;
              } else if (next > 0 && now - lastPuffAt > 90) {
                lastPuffAt = now;
                snowSim.puff(5, 0.74);
                bumped = true;
              }
              if (bumped) wakeSnow(true);
            }
          },
        };
        runtimeRef.current = api;

        const resizeObserver = new ResizeObserver(layout);
        resizeObserver.observe(card);
        const intersectionObserver = new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          snowOnScreen = entry ? entry.isIntersecting : false;
          if (snowOnScreen) {
            if (canAnimateSnow()) wakeSnow(true);
          } else {
            if (rafId !== 0) {
              window.cancelAnimationFrame(rafId);
              rafId = 0;
            }
            if (timeoutId !== null) {
              window.clearTimeout(timeoutId);
              timeoutId = null;
            }
            lastSnowTs = 0;
          }
        }, { rootMargin: '120px' });
        intersectionObserver.observe(card);

        function onWindowFocus() {
          if (canAnimateSnow()) wakeSnow(true);
        }
        function onWindowBlur() {
          stopSnow(true);
        }
        function onVisibility() {
          if (document.hidden) {
            stopSnow(true);
            cancelFrostAnimation();
          } else {
            layout();
            scheduleFrost();
          }
        }
        function onResize() {
          layout();
        }

        window.addEventListener('focus', onWindowFocus);
        window.addEventListener('blur', onWindowBlur);
        window.addEventListener('resize', onResize);
        document.addEventListener('visibilitychange', onVisibility);

        layout();
        scheduleFrost();
        if (canAnimateSnow()) wakeSnow(true);

        return () => {
          disposed = true;
          runtimeRef.current = null;
          resizeObserver.disconnect();
          intersectionObserver.disconnect();
          window.removeEventListener('focus', onWindowFocus);
          window.removeEventListener('blur', onWindowBlur);
          window.removeEventListener('resize', onResize);
          document.removeEventListener('visibilitychange', onVisibility);
          if (rafId !== 0) window.cancelAnimationFrame(rafId);
          if (timeoutId !== null) window.clearTimeout(timeoutId);
          cancelFrostAnimation();
          card.style.isolation = previousIsolation;
        };
      }, [hidden, dark, reducedMotion]);

      // Feed live draft and context projections to the running canvases without
      // rebuilding the simulation on every keystroke or usage update.
      React.useEffect(() => {
        if (runtimeRef.current) runtimeRef.current.onFraction(fraction);
      }, [fraction]);

      React.useEffect(() => {
        if (runtimeRef.current) runtimeRef.current.onTextLength(draftLength);
      }, [draftLength]);

      // Hovering the whole 96px snow band (and the top few px of the card)
      // reveals the same 20px dismiss control Antigravity puts above it.
      React.useEffect(() => {
        const snowLayer = snowLayerRef.current;
        const button = buttonRef.current;
        if (!snowLayer || !button) return undefined;
        const card = snowLayer.closest('[data-composer-card]');
        if (!card) return undefined;

        let hovered = false;
        let frame = 0;
        let pointerX = 0;
        let pointerY = 0;

        const show = (next) => {
          if (hovered === next) return;
          hovered = next;
          button.setAttribute('data-visible', next ? 'true' : 'false');
        };

        hideButtonRef.current = () => show(false);

        function measure() {
          frame = 0;
          if (document.hidden) {
            show(false);
            return;
          }
          const rect = card.getBoundingClientRect();
          const over = rect.width > 0
            && pointerX >= rect.left - 16
            && pointerX <= rect.right + 16
            && pointerY >= rect.top - 96
            && pointerY <= rect.top + 8;
          show(over);
        }

        function onPointerMove(event) {
          if (event.buttons !== 0) {
            show(false);
            return;
          }
          pointerX = event.clientX;
          pointerY = event.clientY;
          if (frame === 0) frame = window.requestAnimationFrame(measure);
        }

        function hide() {
          if (frame !== 0) {
            window.cancelAnimationFrame(frame);
            frame = 0;
          }
          show(false);
        }

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('blur', hide);
        window.addEventListener('scroll', hide, true);
        window.addEventListener('resize', hide);
        document.documentElement.addEventListener('pointerleave', hide);
        return () => {
          if (frame !== 0) window.cancelAnimationFrame(frame);
          hideButtonRef.current = null;
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('blur', hide);
          window.removeEventListener('scroll', hide, true);
          window.removeEventListener('resize', hide);
          document.documentElement.removeEventListener('pointerleave', hide);
        };
      }, []);

      const label = hidden ? LABEL.show : LABEL.hide;

      return h(React.Fragment, null,
        hidden ? null : h('div', {
          ref: frostLayerRef,
          className: 'dsh-frost-frost-layer',
          'aria-hidden': true,
          style: {
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '0px',
            zIndex: -1,
            overflow: 'hidden',
            pointerEvents: 'none',
          },
        }, h('canvas', {
          ref: frostCanvasRef,
          'aria-hidden': true,
          style: { position: 'absolute', top: 0, left: 0, display: 'block', pointerEvents: 'none' },
        })),
        h('div', {
          ref: snowLayerRef,
          className: 'dsh-frost-snow-layer',
          style: { position: 'absolute', top: 0, left: 0, width: '100%', height: 0, zIndex: 3, pointerEvents: 'none' },
        },
          hidden ? null : h('canvas', {
            ref: snowCanvasRef,
            'aria-hidden': true,
            style: { position: 'absolute', left: '-16px', top: '-96px', display: 'block', pointerEvents: 'none' },
          }),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'dsh-frost-dismiss',
            'data-visible': 'false',
            'data-restore': hidden ? 'true' : 'false',
            'aria-label': label,
            title: label,
            style: { top: '-92px', right: '-12px' },
            onClick: (event) => {
              event.stopPropagation();
              writeHidden(!hidden);
            },
          }, h('svg', {
            width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true,
            fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
          }, hidden
            ? h(React.Fragment, null,
              h('path', { d: 'M6 1.5v9M1.8 3.75l8.4 4.5M10.2 3.75l-8.4 4.5' }))
            : h('path', { d: 'M2 2l8 8M10 2l-8 8' })))),
      );
    }

    const SnowyComposer = React.memo(FrostComposer);

    return {
      inject: ['slots'],
      apply(ctx) {
        const mountStyle = () => {
          const style = installStyle();
          return () => {
            if (style.parentNode !== null) style.parentNode.removeChild(style);
          };
        };
        if (typeof ctx.effect === 'function') ctx.effect(mountStyle);
        else mountStyle();
        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'dsh-frost-composer',
          order: -10,
        }, SnowyComposer));
      },
    };
  },
});
