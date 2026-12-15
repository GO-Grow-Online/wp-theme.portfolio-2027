jQuery(function($) {

  // Init functions on page load
  fixed_header();
  smooth_scroll();

  if($('.js--open, .js--close, .js--toggle').length) { open_stuff(); }
  if($('.js--anim').length) { onScroll_animation(); }
  if($('.splide').length) { sliders(); }
  if($('.form').length) { ajax_form(); }
  // Choix du canvas interactif du hero :
  // - 'stripe'  : dégradé mesh 3D interactif façon Stripe (WebGL ultra-léger)
  // - 'ribbons' : rubans chromatiques élastiques interactifs
  // - 'slime'   : particules fluides effet slime (WebGL 2 passes)
  const HERO_CANVAS_MODE = 'stripe';
  if($('.hero-fp').length) {
    if (HERO_CANVAS_MODE === 'stripe') hero_canva_stripe();
    else if (HERO_CANVAS_MODE === 'ribbons') hero_canva_ribbons();
    else hero_canva();
  }
  if($('.js--drag').length) { cool_drag(); }

  // Gemini's - desktop drag-to-scroll with inertia + optional tilt of direct children (touch keeps native scroll)
  function cool_drag() {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    $('.js--drag').each(function () {
        const slider = this;
        const $slider = $(slider);

        let isDown = false, isDragging = false, momentumID = null;
        let startX = 0, startScroll = 0, velX = 0;
        let history = []; // Tracks [{ x, t }] over the last ~100ms for robust cross-browser velocity

        // Tilt driven by the real scroll delta: one source for drag, inertia, trackpad and touch.
        // Exposed as a CSS var (--tilt) read by the children, instead of writing inline styles on each child.
        let lastScroll = slider.scrollLeft, lastDeg = 0, resetTimer = null;

        const setTilt = (deg) => {
            if (deg === lastDeg) return; // Skip useless style invalidations
            lastDeg = deg;
            slider.style.setProperty('--tilt', `${deg}deg`);
        };

        slider.addEventListener('scroll', () => {
            const delta = slider.scrollLeft - lastScroll;
            lastScroll = slider.scrollLeft;
            setTilt(Math.round(Math.max(-7, Math.min(7, delta * 0.35)) * 10) / 10);

            clearTimeout(resetTimer);
            resetTimer = setTimeout(() => setTilt(0), 100);
        }, { passive: true });

        $slider.on('dragstart', 'a, img', (e) => e.preventDefault());

        $slider.on('mousedown', (e) => {
            if (e.button !== 0) return;
            cancelAnimationFrame(momentumID);
            isDown = true;
            isDragging = false;
            startX = e.pageX;
            startScroll = slider.scrollLeft;
            velX = 0;
            history = [{ x: e.pageX, t: performance.now() }];
            $slider.addClass('active');
        });

        $(window).on('mousemove', (e) => {
            if (!isDown) return;
            e.preventDefault();

            const walk = (e.pageX - startX) * 1.5;
            if (Math.abs(walk) > 5) isDragging = true;
            slider.scrollLeft = startScroll - walk;

            const now = performance.now();
            history.push({ x: e.pageX, t: now });

            // Keep only points from the last 100ms to calculate an accurate flick velocity
            const cutoff = now - 100;
            while (history.length > 2 && history[0].t < cutoff) {
            history.shift();
            }
        });

        $(window).on('mouseup', (e) => {
            if (!isDown) return;
            isDown = false;
            $slider.removeClass('active');

            const now = performance.now();
            // Compute velocity from the moving history buffer
            const recent = history.filter(p => now - p.t <= 100);

            if (recent.length >= 2) {
            const oldest = recent[0];
            const newest = recent[recent.length - 1];
            const dt = newest.t - oldest.t;
            const dx = newest.x - oldest.x;

            // Only launch inertia if the gesture was moving recently and duration is sufficient
            if (dt > 10 && (now - newest.t) < 80) {
                // Speed in px per standard 16.67ms frame
                velX = (dx / dt) * 16.67;
                // Cap maximum throw velocity for stability
                velX = Math.max(-70, Math.min(70, velX));
            } else {
                velX = 0;
            }
            } else {
            velX = 0;
            }

            history = [];
            if (Math.abs(velX) >= 0.5) {
            glide();
            }
        });

        $slider.on('click', 'a', (e) => { if (isDragging) e.preventDefault(); });

        // Inertia, frame-rate independent
        function glide() {
            let last = null;
            const friction = 0.96; // Smooth natural decay

            const step = (now) => {
            const dt = last === null ? 1 : Math.min((now - last) / 16.67, 3);
            last = now;
            if (Math.abs(velX) < 0.2) return;

            const prevScroll = slider.scrollLeft;
            slider.scrollLeft -= velX * 1.5 * dt;

            // Stop if reached scroll edges
            if (
                (velX > 0 && slider.scrollLeft <= 0) ||
                (velX < 0 && slider.scrollLeft >= slider.scrollWidth - slider.clientWidth - 1)
            ) {
                return;
            }

            velX *= Math.pow(friction, dt);
            momentumID = requestAnimationFrame(step);
            };
            momentumID = requestAnimationFrame(step);
        }
    });
  }


  function hero_canva() {
      var canvasEl = document.getElementById('c');
      if (!canvasEl) return;

      var heroEl = canvasEl.closest('.hero-fp') || canvasEl.parentElement;
      var isDesktop = window.innerWidth >= 1024;
      var hasSimulated = false;

      setTimeout(function() {
          $('.hero-fp').addClass('hero-fp--interacted');
      }, 2000);

      // Accessibilité : pas de boucle d'animation si l'utilisateur demande moins de mouvement
      var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      // États de visibilité (hors écran / onglet en arrière-plan) → 0 % CPU/GPU hors écran
      var inView = true;
      var tabVisible = !document.hidden;

      /* Gravité vers le bas & Gyroscope */
      var ENABLE_GRAVITY   = false,  // true pour activer la gravité constante vers le bas, false pour la désactiver
          GRAVITY_STRENGTH = 0.04;   // Puissance de la gravité vers le bas (0.02 = très doux, 0.04 = naturel, 0.08 = marqué)

      /* Attraction vers le centre */
      var ATTRACT_TO_CENTER       = false,
          CENTER_ATTRACTION_FORCE = 0.00045;

      /* Paramètres physiques légers (beaucoup moins de particules, rayon plus généreux = même effet slime, > 20x plus léger) */
      var STEP_MS         = 1000 / 60,
          MOUSE_INFLUENCE = 3.0,
          FLOW_SPEED      = 0.016,
          FLOW_RELAX      = 0.007,
          EDGE_ZONE_RATIO = 0.075,
          EDGE_ACCEL      = 0.0022,
          WALL_BOUNCE     = 0.35;

      var GRAVITY_X = 0,
          GRAVITY_Y = ENABLE_GRAVITY ? GRAVITY_STRENGTH : 0;

      /*
       * Palette générative harmonique :
       * Dominante chaude (Orange #FB8F2B, Corail #F55F37, Framboise #DC2153)
       * + accent froid contrasté (Violet #9939D8 ou Indigo nuit lumineux #2D3787).
       */
      var activePalette = null;

      function createHarmonicPalette() {
          var warm = [
              [Math.round(248 + Math.random() * 7), Math.round(138 + Math.random() * 15), Math.round(38 + Math.random() * 12)],
              [Math.round(242 + Math.random() * 8), Math.round(92 + Math.random() * 16),  Math.round(52 + Math.random() * 14)],
              [Math.round(218 + Math.random() * 10), Math.round(32 + Math.random() * 16), Math.round(78 + Math.random() * 14)]
          ];
          var coldAccents = [
              [Math.round(148 + Math.random() * 15), Math.round(52 + Math.random() * 15), Math.round(212 + Math.random() * 15)],
              [Math.round(42 + Math.random() * 12),  Math.round(52 + Math.random() * 18), Math.round(132 + Math.random() * 25)],
              [Math.round(115 + Math.random() * 20), Math.round(42 + Math.random() * 15), Math.round(225 + Math.random() * 18)]
          ];
          var contrast = coldAccents[Math.floor(Math.random() * coldAccents.length)];
          return [warm[0], warm[1], warm[2], contrast];
      }

      function getPalette() {
          if (!activePalette) activePalette = createHarmonicPalette();
          return activePalette;
      }

      /* ---------- Moteur de simulation + rendu WebGL 2 passes (fallback 2D ultra-léger) ---------- */
      var fluid = (function() {
          var targetEl = null,
              cssW = 800, cssH = 450,
              play = false, eventsBound = false,
              rafId = 0, lastTs = 0, acc = 0, flowT = 0,
              lowPowerMode = false, slowFrameCount = 0, frameSkip = false;

          // Dimensions physiques (en pixels CSS)
          var radius = 56, drawBase = 90, spacing = 84, invSpacing = 1 / 84, spacingSq = 84 * 84, limit = 40;
          var edgeZone = 0, edgeAccel = 0, flowSpeed = 0, flowKx = 0, flowKy = 0;

          // Structure of Arrays (TypedArrays : 0 allocation GC par frame)
          var count = 0;
          var px, py, ox, oy, vx, vy, rad, pType, pPhase;
          var numX = 1, numY = 1, gridSize = 1;
          var cellHead = null, nextIdx = null;
          var nbIdx = new Int32Array(256),
              nbM   = new Float32Array(256),
              nbDfx = new Float32Array(256),
              nbDfy = new Float32Array(256);

          var mouse = { down: false, x: 0, y: 0 };
          var currentCursor = 'default';

          // Balayage horizontal initial (dégage doucement le titre au centre)
          var simCenterClick = {
              active: false, startTime: 0, duration: 1200,
              x: 0, y: 0, startX: 0, endX: 0, startY: 0, endY: 0,
              force: 0, radius: 0, radiusSq: 0
          };

          function startSimCenterClick() {
              simCenterClick.active = true;
              simCenterClick.startTime = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
              simCenterClick.duration = isDesktop ? 1200 : 1400;
              simCenterClick.startX = isDesktop ? cssW * 0.2 : cssW * 0.08;
              simCenterClick.endX   = isDesktop ? cssW * 0.8 : cssW * 0.92;
              simCenterClick.x      = simCenterClick.startX;
              simCenterClick.startY = cssH * 0.5;
              simCenterClick.endY   = cssH * 0.5;
              simCenterClick.y      = simCenterClick.startY;
              simCenterClick.force  = 0;

              var cRadius = isDesktop
                  ? Math.max(radius * MOUSE_INFLUENCE * 1.4, cssW * 0.28)
                  : Math.max(radius * MOUSE_INFLUENCE * 2.5, cssW * 0.48, cssH * 0.35);
              simCenterClick.radius   = cRadius;
              simCenterClick.radiusSq = cRadius * cRadius;
          }

          function updateSimCenterClick() {
              if (!simCenterClick.active) return;
              var now = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
              var progress = Math.min(1, Math.max(0, (now - simCenterClick.startTime) / simCenterClick.duration));
              var eased = progress < 0.5
                  ? 4 * progress * progress * progress
                  : 1 - Math.pow(-2 * progress + 2, 3) * 0.5;

              simCenterClick.x = simCenterClick.startX + (simCenterClick.endX - simCenterClick.startX) * eased;
              simCenterClick.y = simCenterClick.startY + (simCenterClick.endY - simCenterClick.startY) * eased;
              var maxForce = isDesktop ? 0.015 : 0.04;
              simCenterClick.force = Math.sin(progress * Math.PI) * maxForce;

              if (progress >= 1) {
                  simCenterClick.active = false;
                  simCenterClick.force = 0;
              }
          }

          /* ---------- Renderer WebGL 2 passes ---------- */
          var gl = null, glReady = false, isSoftwareGL = false;
          var splatProg = null, postProg = null;
          var splatBuf = null, quadBuf = null, splatVerts = null;
          var fbo = null, fboTex = null, fboW = 256, fboH = 144;
          var uSplatRes, uPostField, uPostCanvas, uPostMouse, uPostRingCol;
          var aSplatPos = 0, aSplatUv = 1, aSplatCol = 2, aPostPos = 0;

          /* ---------- Fallback Canvas 2D ultra-léger (uniquement si WebGL indisponible) ---------- */
          var ctx2d = null, metaCtx2d = null, metaCanvas2d = null, sprites2d = [], alphaLUT2d = null;
          var fbW = 280, fbH = 160, fbScaleX = 1, fbScaleY = 1;
          var LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

          function compileShader(g, type, src) {
              var sh = g.createShader(type);
              g.shaderSource(sh, src);
              g.compileShader(sh);
              if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
                  g.deleteShader(sh);
                  return null;
              }
              return sh;
          }

          function createProgram(g, vsSrc, fsSrc, attribBindings) {
              var vs = compileShader(g, g.VERTEX_SHADER, vsSrc);
              var fs = compileShader(g, g.FRAGMENT_SHADER, fsSrc);
              if (!vs || !fs) return null;
              var prog = g.createProgram();
              g.attachShader(prog, vs);
              g.attachShader(prog, fs);
              if (attribBindings) {
                  for (var name in attribBindings) {
                      g.bindAttribLocation(prog, attribBindings[name], name);
                  }
              }
              g.linkProgram(prog);
              g.deleteShader(vs);
              g.deleteShader(fs);
              if (!g.getProgramParameter(prog, g.LINK_STATUS)) {
                  g.deleteProgram(prog);
                  return null;
              }
              return prog;
          }

          function initWebGL(canvas) {
              if (glReady && gl && !gl.isContextLost()) return true;
              try {
                  var opts = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false };
                  gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
              } catch (e) {
                  gl = null;
              }
              if (!gl) return false;

              // Détection rendu logiciel (SwiftShader / llvmpipe) → mode éco automatique
              try {
                  var dbg = gl.getExtension('WEBGL_debug_renderer_info');
                  if (dbg) {
                      var ren = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
                      isSoftwareGL = /swiftshader|llvmpipe|software|microsoft basic/i.test(ren);
                      if (isSoftwareGL) lowPowerMode = true;
                  }
              } catch (e) {}

              // Pass 1 : Splat radial des gouttes dans un FBO basse résolution (1 seul draw call)
              var splatVS =
                  'attribute vec2 aPos;' +
                  'attribute vec2 aUv;' +
                  'attribute vec3 aCol;' +
                  'uniform vec2 uRes;' +
                  'varying vec2 vUv;' +
                  'varying vec3 vCol;' +
                  'void main() {' +
                  '  vUv = aUv;' +
                  '  vCol = aCol;' +
                  '  vec2 ndc = (aPos / uRes) * 2.0 - 1.0;' +
                  '  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);' +
                  '}';

              var splatFS =
                  'precision mediump float;' +
                  'varying vec2 vUv;' +
                  'varying vec3 vCol;' +
                  'void main() {' +
                  '  float r2 = dot(vUv, vUv);' +
                  '  if (r2 >= 1.0) discard;' +
                  '  float t = 1.0 - r2;' +
                  '  float a = t * t * (1.28 - 0.28 * t);' +
                  '  gl_FragColor = vec4(vCol * a, a);' +
                  '}';

              // Pass 2 : Seuillage slime net anti-aliasé + mélange chromatique + anneau souris
              var postVS =
                  'attribute vec2 aPos;' +
                  'varying vec2 vUv;' +
                  'void main() {' +
                  '  vUv = aPos * 0.5 + 0.5;' +
                  '  gl_Position = vec4(aPos, 0.0, 1.0);' +
                  '}';

              var postFS =
                  '#ifdef GL_FRAGMENT_PRECISION_HIGH\n' +
                  'precision highp float;\n' +
                  '#else\n' +
                  'precision mediump float;\n' +
                  '#endif\n' +
                  'uniform sampler2D uField;' +
                  'uniform vec2 uCanvas;' +
                  'uniform vec4 uMouse;' +
                  'uniform vec3 uRingCol;' +
                  'varying vec2 vUv;' +
                  'void main() {' +
                  '  vec4 f = texture2D(uField, vUv);' +
                  '  float mask = smoothstep(0.455, 0.495, f.a);' +
                  '  vec4 outCol = vec4(0.0);' +
                  '  if (mask > 0.001) {' +
                  '    vec3 col = clamp(f.rgb / max(f.a, 0.001), 0.0, 1.0);' +
                  '    outCol = vec4(col * mask, mask);' +
                  '  }' +
                  '  if (uMouse.z > 0.5) {' +
                  '    vec2 fragPx = vec2(vUv.x * uCanvas.x, (1.0 - vUv.y) * uCanvas.y);' +
                  '    float d = length(fragPx - uMouse.xy);' +
                  '    float rOuter = uMouse.w;' +
                  '    float ring = smoothstep(rOuter, rOuter - 2.0, d) * smoothstep(rOuter - 4.0, rOuter - 2.0, d) * 0.45;' +
                  '    float dotC = smoothstep(4.5, 3.0, d) * 0.7;' +
                  '    float fillC = smoothstep(rOuter, 0.0, d) * 0.08;' +
                  '    float uiA = clamp(ring + dotC + fillC, 0.0, 0.75);' +
                  '    if (uiA > 0.001) {' +
                  '      vec3 uiPremul = uRingCol * uiA;' +
                  '      outCol = vec4(uiPremul + outCol.rgb * (1.0 - uiA), uiA + outCol.a * (1.0 - uiA));' +
                  '    }' +
                  '  }' +
                  '  gl_FragColor = outCol;' +
                  '}';

              splatProg = createProgram(gl, splatVS, splatFS, { aPos: 0, aUv: 1, aCol: 2 });
              postProg  = createProgram(gl, postVS, postFS, { aPos: 0 });
              if (!splatProg || !postProg) { gl = null; return false; }

              uSplatRes  = gl.getUniformLocation(splatProg, 'uRes');

              uPostField   = gl.getUniformLocation(postProg, 'uField');
              uPostCanvas  = gl.getUniformLocation(postProg, 'uCanvas');
              uPostMouse   = gl.getUniformLocation(postProg, 'uMouse');
              uPostRingCol = gl.getUniformLocation(postProg, 'uRingCol');

              splatBuf = gl.createBuffer();
              quadBuf  = gl.createBuffer();
              gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
              // Un seul triangle plein écran (plus léger qu'un quad)
              gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

              fbo = gl.createFramebuffer();
              fboTex = gl.createTexture();
              gl.bindTexture(gl.TEXTURE_2D, fboTex);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

              canvas.addEventListener('webglcontextlost', function(e) {
                  e.preventDefault();
                  glReady = false;
                  loopStop();
              }, false);

              canvas.addEventListener('webglcontextrestored', function() {
                  glReady = false;
                  startFluid();
              }, false);

              glReady = true;
              return true;
          }

          function resizeWebGLTargets() {
              if (!gl || !glReady) return;
              // Résolution finale plafonnée (1x max, jamais 4K Retina inutile sur des blobs lisses)
              var maxCanvasW = isSoftwareGL ? 800 : 1280;
              var cScale = Math.min(1, maxCanvasW / Math.max(1, cssW));
              targetEl.width  = Math.max(240, Math.round(cssW * cScale));
              targetEl.height = Math.max(140, Math.round(cssH * cScale));

              // FBO de champ scalaire très compact : l'interpolation bilinéaire GPU recrée des courbes nettes
              var maxFboW = isSoftwareGL ? 240 : 420;
              var fScale  = Math.min(0.35, maxFboW / Math.max(1, cssW));
              fboW = Math.max(128, Math.round(cssW * fScale));
              fboH = Math.max(80,  Math.round(cssH * fScale));

              gl.bindTexture(gl.TEXTURE_2D, fboTex);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fboW, fboH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
              gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
              gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          }

          function init2DFallback(canvas) {
              ctx2d = canvas.getContext('2d');
              if (!ctx2d) return;
              lowPowerMode = true;

              var maxPx = 75000;
              var sc = Math.min(0.45, Math.sqrt(maxPx / Math.max(1, cssW * cssH)));
              fbW = Math.max(160, Math.round(cssW * sc));
              fbH = Math.max(100, Math.round(cssH * sc));
              fbScaleX = fbW / cssW;
              fbScaleY = fbH / cssH;

              canvas.width = fbW;
              canvas.height = fbH;

              if (!metaCanvas2d) metaCanvas2d = document.createElement('canvas');
              metaCanvas2d.width = fbW;
              metaCanvas2d.height = fbH;
              metaCtx2d = metaCanvas2d.getContext('2d', { willReadFrequently: true });

              if (!alphaLUT2d) {
                  alphaLUT2d = new Uint8Array(256);
                  var low = 114, high = 128;
                  for (var a = 0; a < 256; a++) {
                      if (a <= low) alphaLUT2d[a] = 0;
                      else if (a >= high) alphaLUT2d[a] = 255;
                      else {
                          var t = (a - low) / (high - low);
                          alphaLUT2d[a] = Math.round(t * t * (3 - 2 * t) * 255);
                      }
                  }
              }

              var pal = getPalette();
              sprites2d = [];
              var spR = 32;
              for (var i = 0; i < pal.length; i++) {
                  var c = pal[i];
                  var scvs = document.createElement('canvas');
                  scvs.width = spR * 2;
                  scvs.height = spR * 2;
                  var sctx = scvs.getContext('2d');
                  var colStr = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2];
                  var grad = sctx.createRadialGradient(spR, spR, 0, spR, spR, spR);
                  grad.addColorStop(0,    colStr + ',1)');
                  grad.addColorStop(0.3,  colStr + ',0.85)');
                  grad.addColorStop(0.6,  colStr + ',0.5)');
                  grad.addColorStop(0.85, colStr + ',0.2)');
                  grad.addColorStop(1,    colStr + ',0)');
                  sctx.fillStyle = grad;
                  sctx.beginPath();
                  sctx.arc(spR, spR, spR, 0, Math.PI * 2);
                  sctx.fill();
                  sprites2d[i] = scvs;
              }
          }

          /* ---------- Pas de simulation SPH-lite (TypedArrays, 0 allocation) ---------- */
          function step() {
              if (simCenterClick.active) updateSimCenterClick();
              flowT++;

              cellHead.fill(-1);

              var mouseR   = radius * MOUSE_INFLUENCE;
              var mouseRSq = mouseR * mouseR;
              var fxScale  = ENABLE_GRAVITY ? 0.25 : 1.0;
              var fyScale  = ENABLE_GRAVITY ? 0.40 : 1.0;
              var tA = flowT * 0.0023;
              var tB = flowT * 0.0017;
              var halfW = cssW * 0.5, halfH = cssH * 0.5;
              var edgeInv = 1 / Math.max(1, edgeZone - limit);

              // Passe 1 : intégration Verlet, courants ambiants, gravité, interaction souris/balayage + insertion grille
              for (var i = 0; i < count; i++) {
                  var x = px[i], y = py[i];
                  var curVx = x - ox[i];
                  var curVy = y - oy[i];

                  var ph = pPhase[i];
                  var fx = flowSpeed * fxScale * Math.sin(y * flowKy + tA + ph);
                  var fy = flowSpeed * fyScale * Math.cos(x * flowKx + tB + ph * 1.3);
                  curVx += (fx - curVx) * FLOW_RELAX;
                  curVy += (fy - curVy) * FLOW_RELAX;

                  if (ENABLE_GRAVITY) {
                      curVx *= 0.985;
                  } else {
                      if (x < edgeZone) {
                          var tl = (edgeZone - x) * edgeInv;
                          if (tl > 1) tl = 1;
                          curVx += edgeAccel * tl * tl * (3 - 2 * tl);
                      } else if (x > cssW - edgeZone) {
                          var tr = (x - (cssW - edgeZone)) * edgeInv;
                          if (tr > 1) tr = 1;
                          curVx -= edgeAccel * tr * tr * (3 - 2 * tr);
                      }
                  }

                  if (mouse.down) {
                      var mdx = x - mouse.x, mdy = y - mouse.y;
                      var mdSq = mdx * mdx + mdy * mdy;
                      if (mdSq < mouseRSq && mdSq > 0.01) {
                          var mInv = 1.15 / Math.sqrt(mdSq);
                          curVx -= mdx * mInv;
                          curVy -= mdy * mInv;
                      }
                  } else if (simCenterClick.active && simCenterClick.force > 0.001) {
                      var cdx = x - simCenterClick.x, cdy = y - simCenterClick.y;
                      var cdSq = cdx * cdx + cdy * cdy;
                      if (cdSq < simCenterClick.radiusSq && cdSq > 0.01) {
                          var cInv = simCenterClick.force / Math.sqrt(cdSq);
                          curVx += cdx * cInv;
                          curVy += cdy * cInv;
                      }
                  }

                  if (ATTRACT_TO_CENTER) {
                      curVx += (halfW - x) * CENTER_ATTRACTION_FORCE;
                      curVy += (halfH - y) * CENTER_ATTRACTION_FORCE;
                  }

                  curVx += GRAVITY_X;
                  curVy += GRAVITY_Y;

                  // Limiteur de vitesse douce pour éviter toute instabilité
                  var spdSq = curVx * curVx + curVy * curVy;
                  if (spdSq > 144) {
                      var scS = 12 / Math.sqrt(spdSq);
                      curVx *= scS;
                      curVy *= scS;
                  }

                  ox[i] = x;
                  oy[i] = y;
                  x += curVx;
                  y += curVy;
                  px[i] = x;
                  py[i] = y;
                  vx[i] = curVx;
                  vy[i] = curVy;

                  var cx = (x * invSpacing) | 0;
                  var cy = (y * invSpacing) | 0;
                  if (cx < 0) cx = 0; else if (cx >= numX) cx = numX - 1;
                  if (cy < 0) cy = 0; else if (cy >= numY) cy = numY - 1;
                  var cellIdx = cy * numX + cx;
                  nextIdx[i] = cellHead[cellIdx];
                  cellHead[cellIdx] = i;
              }

              // Passe 2 : cohésion & pression fluide (effet slime) + rebonds doux sur parois
              var restDensity = ENABLE_GRAVITY ? 2.8 : 2.35;
              for (var i = 0; i < count; i++) {
                  var xi = px[i], yi = py[i], ti = pType[i];
                  var cx = (xi * invSpacing) | 0;
                  var cy = (yi * invSpacing) | 0;
                  if (cx < 0) cx = 0; else if (cx >= numX) cx = numX - 1;
                  if (cy < 0) cy = 0; else if (cy >= numY) cy = numY - 1;

                  var x0 = cx > 0 ? cx - 1 : 0, x1 = cx + 1 < numX ? cx + 1 : numX - 1;
                  var y0 = cy > 0 ? cy - 1 : 0, y1 = cy + 1 < numY ? cy + 1 : numY - 1;

                  var force = 0, forceB = 0, nCount = 0;

                  for (var gy = y0; gy <= y1; gy++) {
                      var row = gy * numX;
                      for (var gx = x0; gx <= x1; gx++) {
                          var j = cellHead[row + gx];
                          while (j !== -1) {
                              if (j !== i) {
                                  var dfx = px[j] - xi;
                                  var dfy = py[j] - yi;
                                  var dSq = dfx * dfx + dfy * dfy;
                                  if (dSq < spacingSq && dSq > 0.0001) {
                                      var dist = Math.sqrt(dSq);
                                      var m = 1 - dist * invSpacing;
                                      var m2 = m * m;
                                      force  += m2;
                                      forceB += m2 * m * 0.55;
                                      if (nCount < 256) {
                                          var invDM = m / dist;
                                          nbIdx[nCount] = j;
                                          nbM[nCount]   = m;
                                          nbDfx[nCount] = dfx * invDM;
                                          nbDfy[nCount] = dfy * invDM;
                                          nCount++;
                                      }
                                  }
                              }
                              j = nextIdx[j];
                          }
                      }
                  }

                  var pressBase = (force - restDensity) * 0.45;
                  for (var k = 0; k < nCount; k++) {
                      var j = nbIdx[k];
                      var press = pressBase + forceB * nbM[k];
                      if (ti !== pType[j]) press *= 0.28;
                      var dispX = nbDfx[k] * press * 0.48;
                      var dispY = nbDfy[k] * press * 0.48;
                      px[j] += dispX;
                      py[j] += dispY;
                      xi    -= dispX;
                      yi    -= dispY;
                  }

                  // Évite qu'un énorme amas ne reste figé (sans gravité) : légère poussée organique si très dense
                  if (!ENABLE_GRAVITY && nCount > 11) {
                      var ang = pPhase[i] * 2.1 + flowT * 0.015;
                      xi += Math.cos(ang) * 0.22;
                      yi += Math.sin(ang) * 0.22;
                  }

                  // Parois : rebond très amorti
                  if (xi < limit) {
                      ox[i] = limit + (xi - ox[i]) * WALL_BOUNCE;
                      xi = limit;
                  } else if (xi > cssW - limit) {
                      ox[i] = (cssW - limit) + (xi - ox[i]) * WALL_BOUNCE;
                      xi = cssW - limit;
                  }

                  if (yi < limit) {
                      oy[i] = limit + (yi - oy[i]) * WALL_BOUNCE;
                      yi = limit;
                  } else if (yi > cssH - limit) {
                      oy[i] = (cssH - limit) + (yi - oy[i]) * WALL_BOUNCE;
                      yi = cssH - limit;
                  }

                  px[i] = xi;
                  py[i] = yi;
              }
          }

          /* ---------- Rendu GPU WebGL ---------- */
          function renderWebGL() {
              var pal = getPalette();
              var vIdx = 0;

              // Remplissage du buffer de quads (ordre inverse : couleurs chaudes devant, contraste en transparence)
              for (var i = count - 1; i >= 0; i--) {
                  var x = px[i], y = py[i];
                  var halfS = drawBase * rad[i] * 0.5;
                  var x0 = x - halfS, x1 = x + halfS;
                  var y0 = y - halfS, y1 = y + halfS;
                  var col = pal[pType[i]];
                  var r = col[0] * (1 / 255), g = col[1] * (1 / 255), b = col[2] * (1 / 255);

                  // Triangle 1
                  splatVerts[vIdx++] = x0; splatVerts[vIdx++] = y0; splatVerts[vIdx++] = -1; splatVerts[vIdx++] = -1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
                  splatVerts[vIdx++] = x1; splatVerts[vIdx++] = y0; splatVerts[vIdx++] =  1; splatVerts[vIdx++] = -1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
                  splatVerts[vIdx++] = x0; splatVerts[vIdx++] = y1; splatVerts[vIdx++] = -1; splatVerts[vIdx++] =  1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
                  // Triangle 2
                  splatVerts[vIdx++] = x1; splatVerts[vIdx++] = y0; splatVerts[vIdx++] =  1; splatVerts[vIdx++] = -1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
                  splatVerts[vIdx++] = x1; splatVerts[vIdx++] = y1; splatVerts[vIdx++] =  1; splatVerts[vIdx++] =  1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
                  splatVerts[vIdx++] = x0; splatVerts[vIdx++] = y1; splatVerts[vIdx++] = -1; splatVerts[vIdx++] =  1; splatVerts[vIdx++] = r; splatVerts[vIdx++] = g; splatVerts[vIdx++] = b;
              }

              // Pass 1 : Splat dans le FBO basse résolution (source-over prémultiplié)
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, null);
              gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
              gl.viewport(0, 0, fboW, fboH);
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);

              gl.enable(gl.BLEND);
              gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

              gl.useProgram(splatProg);
              gl.uniform2f(uSplatRes, cssW, cssH);

              gl.bindBuffer(gl.ARRAY_BUFFER, splatBuf);
              gl.bufferSubData(gl.ARRAY_BUFFER, 0, splatVerts);

              var stride = 7 * 4;
              gl.enableVertexAttribArray(aSplatPos);
              gl.vertexAttribPointer(aSplatPos, 2, gl.FLOAT, false, stride, 0);
              gl.enableVertexAttribArray(aSplatUv);
              gl.vertexAttribPointer(aSplatUv,  2, gl.FLOAT, false, stride, 2 * 4);
              gl.enableVertexAttribArray(aSplatCol);
              gl.vertexAttribPointer(aSplatCol, 3, gl.FLOAT, false, stride, 4 * 4);

              gl.drawArrays(gl.TRIANGLES, 0, count * 6);

              // Pass 2 : Seuillage net + anneau souris sur le canvas principal
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
              gl.viewport(0, 0, targetEl.width, targetEl.height);
              gl.disable(gl.BLEND);
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);

              gl.useProgram(postProg);
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, fboTex);
              gl.uniform1i(uPostField, 0);
              gl.uniform2f(uPostCanvas, cssW, cssH);
              gl.uniform4f(uPostMouse, mouse.x, mouse.y, mouse.down ? 1.0 : 0.0, radius * MOUSE_INFLUENCE * 0.45);

              var ringC = pal[0];
              gl.uniform3f(uPostRingCol, ringC[0] / 255, ringC[1] / 255, ringC[2] / 255);

              gl.disableVertexAttribArray(aSplatUv);
              gl.disableVertexAttribArray(aSplatCol);
              gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
              gl.enableVertexAttribArray(aPostPos);
              gl.vertexAttribPointer(aPostPos, 2, gl.FLOAT, false, 0, 0);

              gl.drawArrays(gl.TRIANGLES, 0, 3);
              gl.bindTexture(gl.TEXTURE_2D, null);
          }

          /* ---------- Rendu Fallback 2D ---------- */
          function render2DFallback() {
              metaCtx2d.clearRect(0, 0, fbW, fbH);
              for (var i = count - 1; i >= 0; i--) {
                  var dSize = drawBase * rad[i] * fbScaleX;
                  var half = dSize * 0.5;
                  metaCtx2d.drawImage(sprites2d[pType[i]], px[i] * fbScaleX - half, py[i] * fbScaleY - half, dSize, dSize);
              }
              var img = metaCtx2d.getImageData(0, 0, fbW, fbH);
              var pix = new Uint32Array(img.data.buffer);
              var n = pix.length, v;
              if (LITTLE_ENDIAN) {
                  for (var idx = 0; idx < n; idx++) {
                      v = pix[idx];
                      if (v !== 0) pix[idx] = (alphaLUT2d[v >>> 24] << 24) | (v & 0x00FFFFFF);
                  }
              } else {
                  for (var idx = 0; idx < n; idx++) {
                      v = pix[idx];
                      if (v !== 0) pix[idx] = (v & 0xFFFFFF00) | alphaLUT2d[v & 255];
                  }
              }
              ctx2d.putImageData(img, 0, 0);
          }

          function render() {
              if (mouse.down) {
                  if (currentCursor !== 'none') {
                      targetEl.style.cursor = 'none';
                      currentCursor = 'none';
                  }
              } else if (currentCursor !== 'default') {
                  targetEl.style.cursor = 'default';
                  currentCursor = 'default';
              }

              if (glReady && gl) {
                  renderWebGL();
              } else if (ctx2d) {
                  render2DFallback();
              }
          }

          function frame(ts) {
              rafId = 0;
              if (!play) return;

              var tStart = (window.performance && window.performance.now) ? window.performance.now() : 0;

              if (!lastTs) lastTs = ts;
              acc += Math.min(ts - lastTs, 100);
              lastTs = ts;

              // Gouverneur adaptatif : en mode éco (PC très faible / GPU logiciel), on rend 1 frame sur 2 (~30 fps)
              var steps = 0;
              var maxSteps = lowPowerMode ? 1 : 2;
              while (acc >= STEP_MS - 2 && steps < maxSteps) {
                  step();
                  acc -= STEP_MS;
                  steps++;
              }
              if (acc > STEP_MS) acc = STEP_MS;

              if (steps) {
                  if (lowPowerMode) {
                      frameSkip = !frameSkip;
                      if (!frameSkip) render();
                  } else {
                      render();
                  }
              }

              // Si le temps d'exécution CPU dépasse durablement 14ms par frame, bascule silencieusement en mode éco
              if (!lowPowerMode && tStart) {
                  var dtExec = window.performance.now() - tStart;
                  if (dtExec > 14) {
                      if (++slowFrameCount > 12) lowPowerMode = true;
                  } else if (slowFrameCount > 0) {
                      slowFrameCount--;
                  }
              }

              rafId = requestAnimationFrame(frame);
          }

          function loopStart() {
              if (rafId || !play) return;
              lastTs = 0;
              acc = 0;
              rafId = requestAnimationFrame(frame);
          }

          function loopStop() {
              play = false;
              if (rafId) {
                  cancelAnimationFrame(rafId);
                  rafId = 0;
              }
          }

          function bindEvents(el) {
              if (eventsBound) return;
              eventsBound = true;

              function updateCoords(clientX, clientY) {
                  var rect = el.getBoundingClientRect();
                  if (!rect.width || !rect.height) return;
                  mouse.x = (clientX - rect.left) * (cssW / rect.width);
                  mouse.y = (clientY - rect.top) * (cssH / rect.height);
              }

              var lastUserX = null, lastUserY = null;

              el.addEventListener('mousedown', function(e) {
                  simCenterClick.active = false;
                  mouse.down = true;
                  updateCoords(e.clientX, e.clientY);
                  e.preventDefault();
              });

              el.addEventListener('mousemove', function(e) {
                  if (lastUserX !== null && (Math.abs(e.clientX - lastUserX) > 4 || Math.abs(e.clientY - lastUserY) > 4)) {
                      simCenterClick.active = false;
                  }
                  lastUserX = e.clientX;
                  lastUserY = e.clientY;
                  if (mouse.down) updateCoords(e.clientX, e.clientY);
              });

              el.addEventListener('touchstart', function(e) {
                  simCenterClick.active = false;
                  mouse.down = true;
                  if (e.touches && e.touches[0]) {
                      updateCoords(e.touches[0].clientX, e.touches[0].clientY);
                  }
              }, { passive: true });

              el.addEventListener('touchmove', function(e) {
                  if (e.touches && e.touches[0]) {
                      updateCoords(e.touches[0].clientX, e.touches[0].clientY);
                  }
              }, { passive: true });
          }

          return {
              init: function(canvas, w, h) {
                  targetEl = (typeof canvas === 'string') ? document.getElementById(canvas) : canvas;
                  if (!targetEl) return;

                  cssW = Math.max(240, Math.round(w || window.innerWidth));
                  cssH = Math.max(180, Math.round(h || window.innerHeight));

                  // Nombre de gouttes réduit et rayons généreux : même richesse organique, ~20x moins de calcul
                  var groups;
                  if (ENABLE_GRAVITY) {
                      groups = isDesktop ? [68, 44, 40, 20] : [52, 34, 30, 16];
                  } else {
                      groups = isDesktop ? [40, 28, 26, 14] : [22, 16, 14, 8];
                  }

                  radius     = isDesktop ? 56 : 40;
                  drawBase   = radius * (ENABLE_GRAVITY ? 2.05 : 1.95);
                  spacing    = Math.round(radius * 1.55);
                  invSpacing = 1 / spacing;
                  spacingSq  = spacing * spacing;
                  limit      = radius * 0.7;

                  edgeZone  = limit + Math.max(cssW * EDGE_ZONE_RATIO, radius);
                  edgeAccel = EDGE_ACCEL * radius;
                  flowSpeed = FLOW_SPEED * radius;
                  flowKx    = Math.PI * 2 / (cssW * 0.8);
                  flowKy    = Math.PI * 2 / (cssH * 0.9);
                  flowT     = 0;

                  count = 0;
                  for (var g = 0; g < groups.length; g++) count += groups[g];

                  px     = new Float32Array(count);
                  py     = new Float32Array(count);
                  ox     = new Float32Array(count);
                  oy     = new Float32Array(count);
                  vx     = new Float32Array(count);
                  vy     = new Float32Array(count);
                  rad    = new Float32Array(count);
                  pType  = new Uint8Array(count);
                  pPhase = new Float32Array(count);

                  var idx = 0;
                  for (var g = 0; g < groups.length; g++) {
                      for (var k = 0; k < groups[g]; k++) {
                          var sx = limit + Math.random() * Math.max(1, cssW - limit * 2);
                          var sy = limit + Math.random() * Math.max(1, cssH - limit * 2);
                          px[idx]     = sx;
                          py[idx]     = sy;
                          ox[idx]     = sx;
                          oy[idx]     = sy;
                          rad[idx]    = 0.86 + Math.random() * 0.28;
                          pType[idx]  = g;
                          pPhase[idx] = g * 1.7 + (Math.random() - 0.5) * 0.35;
                          idx++;
                      }
                  }

                  numX     = Math.max(1, Math.ceil(cssW / spacing) + 1);
                  numY     = Math.max(1, Math.ceil(cssH / spacing) + 1);
                  gridSize = numX * numY;
                  cellHead = new Int32Array(gridSize);
                  nextIdx  = new Int32Array(count);

                  if (initWebGL(targetEl)) {
                      resizeWebGLTargets();
                      splatVerts = new Float32Array(count * 6 * 7);
                      gl.bindBuffer(gl.ARRAY_BUFFER, splatBuf);
                      gl.bufferData(gl.ARRAY_BUFFER, splatVerts.byteLength, gl.DYNAMIC_DRAW);
                      targetEl.dataset.renderer = isSoftwareGL ? 'webgl-eco' : 'webgl';
                  } else {
                      init2DFallback(targetEl);
                      targetEl.dataset.renderer = '2d-lite';
                  }

                  bindEvents(targetEl);

                  // Pré-chauffe légère (45 pas) pour afficher immédiatement des formes slime organiques dès le fondu
                  var prewarm = reduceMotion ? 160 : 45;
                  for (var s = 0; s < prewarm; s++) step();
                  render();

                  if (reduceMotion) {
                      play = false;
                      return;
                  }

                  play = inView && tabVisible;
                  loopStart();

                  if (!hasSimulated) {
                      hasSimulated = true;
                      if (!ENABLE_GRAVITY) {
                          setTimeout(startSimCenterClick, 50);
                      }
                  }
              },

              isReady: function() { return count > 0; },
              releaseMouse: function() { mouse.down = false; },
              pause: function() { loopStop(); },
              resume: function() {
                  if (reduceMotion) return;
                  if (!play && count > 0) {
                      play = true;
                      loopStart();
                  }
              },
              stop: function() { loopStop(); }
          };
      })();

      var lastW = 0, lastH = 0;

      function startFluid() {
          isDesktop = window.innerWidth >= 1024;
          GRAVITY_X = 0;
          GRAVITY_Y = ENABLE_GRAVITY ? GRAVITY_STRENGTH : 0;
          var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : (window.innerWidth || 800);
          var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : (window.innerHeight || 400);
          lastW = w;
          lastH = h;
          fluid.init(canvasEl, w, h);
          if (heroEl) heroEl.classList.add('hero-fp--ready');
      }

      if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(startFluid, { timeout: 1200 });
      } else {
          setTimeout(startFluid, 120);
      }

      window.addEventListener('mouseup', function() { fluid.releaseMouse(); });
      window.addEventListener('touchend', function() { fluid.releaseMouse(); }, { passive: true });
      window.addEventListener('touchcancel', function() { fluid.releaseMouse(); }, { passive: true });

      function syncRunState() {
          if (inView && tabVisible) fluid.resume();
          else fluid.pause();
      }

      if ('IntersectionObserver' in window && heroEl) {
          var observer = new IntersectionObserver(function(entries) {
              for (var i = 0; i < entries.length; i++) {
                  inView = entries[i].isIntersecting;
              }
              syncRunState();
          }, { threshold: 0.05 });
          observer.observe(heroEl);
      }

      document.addEventListener('visibilitychange', function() {
          tabVisible = !document.hidden;
          syncRunState();
      });

      var resizeTimer;
      window.addEventListener('resize', function() {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function() {
              if (!fluid.isReady()) return;
              var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : window.innerWidth;
              var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : window.innerHeight;
              if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 150) return;
              fluid.stop();
              startFluid();
          }, 200);
      });

      // Gyroscope / inclinaison sur mobile (penche ton téléphone)
      function handleOrientation(e) {
          if (e.gamma !== null && e.beta !== null) {
              var gyroX = Math.max(-1.5, Math.min(1.5, (e.gamma / 18)));
              var gyroY = Math.max(-1.5, Math.min(1.5, ((e.beta - 40) / 22)));
              var baseGravity = ENABLE_GRAVITY ? GRAVITY_STRENGTH : 0;
              GRAVITY_X = gyroX;
              GRAVITY_Y = Math.max(-1.5, Math.min(1.5, baseGravity + gyroY));
          }
      }

      if (window.DeviceOrientationEvent) {
          if (typeof DeviceOrientationEvent.requestPermission === 'function') {
              var requestOrient = function() {
                  DeviceOrientationEvent.requestPermission().then(function(state) {
                      if (state === 'granted') {
                          window.addEventListener('deviceorientation', handleOrientation);
                      }
                  }).catch(function() {});
                  window.removeEventListener('touchstart', requestOrient);
                  window.removeEventListener('click', requestOrient);
              };
              window.addEventListener('touchstart', requestOrient, { once: true });
              window.addEventListener('click', requestOrient, { once: true });
          } else {
              window.addEventListener('deviceorientation', handleOrientation);
          }
      }
  }
  
  /*
   * Alternative interactive hero canvas : "Rubans Chromatiques Élastiques"
   * Des rubans calligraphiques colorés tendus à travers le hero :
   * - Survol souris : pince et fait vibrer chaque ruban comme une harpe élastique (onde harmonique réelle)
   * - Clic maintenu + glisser : attrape et étire les rubans, puis les relâche en onde + éclats de gouttelettes
   * - Mobile : toucher/glisser + gyroscope qui balance le poids des rubans
   * - Ultra-léger (~200 nœuds ressort, zéro getImageData, 60 fps même sur PC faible)
   */
  function hero_canva_ribbons() {
      var canvasEl = document.getElementById('c');
      if (!canvasEl) return;

      var heroEl = canvasEl.closest('.hero-fp') || canvasEl.parentElement;
      var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var inView = true;
      var tabVisible = !document.hidden;
      var hasStrummed = false;

      setTimeout(function() {
          $('.hero-fp').addClass('hero-fp--interacted');
      }, 2000);

      var ctx = canvasEl.getContext('2d');
      if (!ctx) return;

      var STEP_MS = 1000 / 60;
      var NODES   = 24; // Nombre de points de contrôle par ruban

      var cssW = 800, cssH = 450, renderScale = 1;
      var ribbons = [];
      var play = false, rafId = 0, lastTs = 0, acc = 0, timeT = 0;
      var lowPowerMode = false, slowFrames = 0, frameSkip = false;
      var gyroX = 0, gyroY = 0;

      // Tampons pré-alloués pour le tracé des rubans (zéro allocation par frame)
      var topX = new Float32Array(NODES), topY = new Float32Array(NODES);
      var botX = new Float32Array(NODES), botY = new Float32Array(NODES);
      var curX = new Float32Array(NODES), curY = new Float32Array(NODES);

      // Tampon circulaire de petites gouttes d'encre lancées lors d'un pincement vif ou d'un relâchement
      var MAX_DROPS = 36;
      var dropActive = new Uint8Array(MAX_DROPS),
          dropX      = new Float32Array(MAX_DROPS),
          dropY      = new Float32Array(MAX_DROPS),
          dropVx     = new Float32Array(MAX_DROPS),
          dropVy     = new Float32Array(MAX_DROPS),
          dropR      = new Float32Array(MAX_DROPS),
          dropLife   = new Float32Array(MAX_DROPS),
          dropMaxL   = new Float32Array(MAX_DROPS),
          dropCol    = new Array(MAX_DROPS),
          dropCursor = 0;

      function spawnDrop(x, y, vx, vy, r, color) {
          var i = dropCursor;
          dropCursor = (dropCursor + 1) % MAX_DROPS;
          dropActive[i] = 1;
          dropX[i]      = x;
          dropY[i]      = y;
          dropVx[i]     = vx;
          dropVy[i]     = vy;
          dropR[i]      = r;
          dropLife[i]   = 1.0;
          dropMaxL[i]   = 0.018 + Math.random() * 0.016;
          dropCol[i]    = color;
      }

      // État pointeur (survol + clic maintenu)
      var pointer = {
          active: false,
          down: false,
          x: 0, y: 0,
          px: 0, py: 0,
          vx: 0, vy: 0,
          ringEnergy: 0
      };

      // Plectre invisible de démarrage : effleure tous les rubans de gauche à droite au chargement
      var introStrum = {
          active: false,
          startTime: 0,
          duration: 1450,
          x: 0, y: 0, px: 0, py: 0
      };

      function startIntroStrum() {
          introStrum.active    = true;
          introStrum.startTime = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
          introStrum.x         = -cssW * 0.05;
          introStrum.px        = introStrum.x;
          introStrum.y         = cssH * 0.52;
          introStrum.py        = introStrum.y;
      }

      // Palette signatures du portfolio (Orange #FB8F2B, Corail #F55F37, Framboise #DC2153, Violet #9939D8, Indigo #2D3787)
      var PALETTES = [
          ['#FB8F2B', '#F55F37', '#DC2153'],
          ['#DC2153', '#B62C96', '#9939D8'],
          ['#FFAD3B', '#FB8F2B', '#F55F37'],
          ['#9939D8', '#3B429F', '#DC2153'],
          ['#F55F37', '#DC2153', '#FB8F2B'],
          ['#FB8F2B', '#FF844B', '#9939D8']
      ];

      // Composition graphique asymétrique (coordonnées normalisées : les ancrages dépassent légèrement l'écran)
      var DESKTOP_SPECS = [
          { ax: -0.06, ay: 0.24, bx: 1.06, by: 0.14, bend:  0.19, width: 52, pal: 0, alpha: 0.90, k: 0.032, tension: 0.28, damp: 0.938, waveAmp: 12, waveSpd: 0.017, phase: 0.2 },
          { ax: -0.06, ay: 0.78, bx: 1.06, by: 0.28, bend: -0.22, width: 62, pal: 2, alpha: 0.92, k: 0.028, tension: 0.26, damp: 0.942, waveAmp: 15, waveSpd: 0.014, phase: 1.4 },
          { ax: -0.06, ay: 0.42, bx: 1.06, by: 0.76, bend:  0.21, width: 44, pal: 1, alpha: 0.88, k: 0.036, tension: 0.30, damp: 0.935, waveAmp: 13, waveSpd: 0.019, phase: 2.7 },
          { ax: -0.05, ay: 0.10, bx: 1.05, by: 0.58, bend: -0.19, width: 22, pal: 3, alpha: 0.86, k: 0.048, tension: 0.36, damp: 0.930, waveAmp: 11, waveSpd: 0.023, phase: 3.9 },
          { ax: -0.06, ay: 0.92, bx: 1.06, by: 0.62, bend:  0.17, width: 54, pal: 4, alpha: 0.90, k: 0.030, tension: 0.27, damp: 0.940, waveAmp: 14, waveSpd: 0.015, phase: 5.0 },
          { ax: -0.05, ay: 0.60, bx: 1.05, by: 0.44, bend: -0.18, width: 34, pal: 5, alpha: 0.86, k: 0.040, tension: 0.32, damp: 0.936, waveAmp: 12, waveSpd: 0.020, phase: 0.9 },
          { ax:  0.12, ay: -0.08, bx: 0.88, by: 1.08, bend:  0.24, width: 18, pal: 1, alpha: 0.82, k: 0.052, tension: 0.37, damp: 0.928, waveAmp: 10, waveSpd: 0.024, phase: 2.1 },
          { ax: -0.06, ay: 0.50, bx: 1.06, by: 0.88, bend: -0.16, width: 14, pal: 0, alpha: 0.80, k: 0.056, tension: 0.38, damp: 0.926, waveAmp:  9, waveSpd: 0.026, phase: 4.3 }
      ];

      var MOBILE_SPECS = [
          { ax: -0.10, ay: 0.16, bx: 1.10, by: 0.28, bend:  0.18, width: 36, pal: 0, alpha: 0.90, k: 0.034, tension: 0.28, damp: 0.938, waveAmp: 11, waveSpd: 0.018, phase: 0.4 },
          { ax: -0.10, ay: 0.46, bx: 1.10, by: 0.34, bend: -0.20, width: 42, pal: 2, alpha: 0.92, k: 0.030, tension: 0.26, damp: 0.942, waveAmp: 13, waveSpd: 0.015, phase: 1.8 },
          { ax: -0.10, ay: 0.66, bx: 1.10, by: 0.52, bend:  0.19, width: 32, pal: 1, alpha: 0.88, k: 0.038, tension: 0.30, damp: 0.935, waveAmp: 11, waveSpd: 0.020, phase: 3.1 },
          { ax: -0.10, ay: 0.86, bx: 1.10, by: 0.72, bend: -0.18, width: 38, pal: 4, alpha: 0.90, k: 0.032, tension: 0.28, damp: 0.940, waveAmp: 12, waveSpd: 0.016, phase: 4.4 },
          { ax: -0.10, ay: 0.30, bx: 1.10, by: 0.62, bend:  0.16, width: 16, pal: 3, alpha: 0.84, k: 0.050, tension: 0.36, damp: 0.928, waveAmp:  9, waveSpd: 0.024, phase: 5.5 },
          { ax: -0.10, ay: 0.78, bx: 1.10, by: 0.92, bend:  0.14, width: 18, pal: 5, alpha: 0.84, k: 0.044, tension: 0.34, damp: 0.932, waveAmp: 10, waveSpd: 0.022, phase: 2.3 }
      ];

      function buildRibbons() {
          var isDesktop = cssW >= 1024;
          var specs = isDesktop ? DESKTOP_SPECS : MOBILE_SPECS;
          var sizeFactor = isDesktop ? Math.min(1.18, Math.max(0.82, cssW / 1380)) : Math.min(1.1, Math.max(0.85, cssW / 390));
          ribbons = [];

          for (var s = 0; s < specs.length; s++) {
              var sp = specs[s];
              var ax = sp.ax * cssW, ay = sp.ay * cssH;
              var bx = sp.bx * cssW, by = sp.by * cssH;

              // Vecteur normal au segment pour créer une belle arche calligraphique au repos
              var segX = bx - ax, segY = by - ay;
              var segLen = Math.sqrt(segX * segX + segY * segY) || 1;
              var nX = -segY / segLen, nY = segX / segLen;
              var archPx = sp.bend * Math.min(cssW, cssH);

              var rx = new Float32Array(NODES), ry = new Float32Array(NODES);
              var dx = new Float32Array(NODES), dy = new Float32Array(NODES);
              var vx = new Float32Array(NODES), vy = new Float32Array(NODES);
              var wProf = new Float32Array(NODES);

              for (var i = 0; i < NODES; i++) {
                  var u = i / (NODES - 1);
                  // Courbe en S douce au repos pour un rendu organique dès le premier regard
                  var arch = Math.sin(u * Math.PI) * archPx + Math.sin(u * Math.PI * 2) * archPx * 0.28;
                  rx[i] = ax + segX * u + nX * arch;
                  ry[i] = ay + segY * u + nY * arch;
                  // Profil calligraphique : effilé aux extrémités, généreux au centre
                  wProf[i] = sp.width * sizeFactor * 0.5 * (0.38 + 0.62 * Math.sin(u * Math.PI));
              }

              var cols = PALETTES[sp.pal % PALETTES.length];
              var grad = ctx.createLinearGradient(ax, ay, bx, by);
              grad.addColorStop(0,   cols[0]);
              grad.addColorStop(0.5, cols[1]);
              grad.addColorStop(1,   cols[2]);

              ribbons.push({
                  rx: rx, ry: ry,
                  dx: dx, dy: dy,
                  vx: vx, vy: vy,
                  wProf: wProf,
                  grad: grad,
                  mainColor: cols[1],
                  accentColor: cols[0],
                  alpha: sp.alpha,
                  k: sp.k,
                  tension: sp.tension,
                  damp: sp.damp,
                  waveAmp: sp.waveAmp * sizeFactor,
                  waveSpd: sp.waveSpd,
                  phase: sp.phase,
                  nx: nX, ny: nY,
                  energy: 0
              });
          }
      }

      function applyPluckForce(x, y, mvx, mvy, radiusPx, strength, allowDrops) {
          var rSq = radiusPx * radiusPx;
          var speed = Math.sqrt(mvx * mvx + mvy * mvy);
          var clampedVx = Math.max(-24, Math.min(24, mvx));
          var clampedVy = Math.max(-24, Math.min(24, mvy));

          for (var r = 0; r < ribbons.length; r++) {
              var rb = ribbons[r];
              for (var i = 1; i < NODES - 1; i++) {
                  var nx = rb.rx[i] + rb.dx[i];
                  var ny = rb.ry[i] + rb.dy[i];
                  var ex = nx - x;
                  var ey = ny - y;
                  var dSq = ex * ex + ey * ey;
                  if (dSq < rSq) {
                      var dist = Math.sqrt(dSq);
                      var falloff = 1 - dist / radiusPx;
                      var f2 = falloff * falloff;
                      rb.vx[i] += clampedVx * f2 * strength;
                      rb.vy[i] += clampedVy * f2 * strength;

                      if (allowDrops && speed > 10 && f2 > 0.55 && Math.random() < 0.08) {
                          spawnDrop(
                              nx, ny,
                              clampedVx * 0.28 + (Math.random() - 0.5) * 4,
                              clampedVy * 0.28 + (Math.random() - 0.5) * 4,
                              3.5 + Math.random() * 5.5,
                              Math.random() < 0.5 ? rb.mainColor : rb.accentColor
                          );
                      }
                  }
              }
          }
      }

      function releaseSnapBurst(x, y) {
          var grabR = Math.max(150, Math.min(cssW, cssH) * 0.36);
          var grabRSq = grabR * grabR;
          var spawned = 0;

          for (var r = 0; r < ribbons.length; r++) {
              var rb = ribbons[r];
              for (var i = 2; i < NODES - 2; i += 2) {
                  var nx = rb.rx[i] + rb.dx[i];
                  var ny = rb.ry[i] + rb.dy[i];
                  var ex = nx - x, ey = ny - y;
                  var dSq = ex * ex + ey * ey;
                  if (dSq < grabRSq) {
                      var falloff = 1 - Math.sqrt(dSq) / grabR;
                      // Petite impulsion perpendiculaire pour enrichir le claquement élastique
                      rb.vx[i] += -rb.dx[i] * 0.12 * falloff;
                      rb.vy[i] += -rb.dy[i] * 0.12 * falloff;

                      if (spawned < 10 && Math.random() < 0.45) {
                          var ang = Math.random() * Math.PI * 2;
                          var spd = 2.5 + Math.random() * 5.5;
                          spawnDrop(
                              nx, ny,
                              Math.cos(ang) * spd - rb.dx[i] * 0.08,
                              Math.sin(ang) * spd - rb.dy[i] * 0.08,
                              4 + Math.random() * 6,
                              Math.random() < 0.5 ? rb.mainColor : rb.accentColor
                          );
                          spawned++;
                      }
                  }
              }
          }
      }

      function step() {
          timeT++;

          // Plectre d'introduction : balaye doucement le hero au chargement
          if (introStrum.active) {
              var now = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
              var p = Math.min(1, Math.max(0, (now - introStrum.startTime) / introStrum.duration));
              var eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) * 0.5;
              introStrum.px = introStrum.x;
              introStrum.py = introStrum.y;
              introStrum.x = -cssW * 0.05 + cssW * 1.10 * eased;
              introStrum.y = cssH * (0.5 + 0.16 * Math.sin(p * Math.PI * 2));

              var svx = introStrum.x - introStrum.px;
              var svy = introStrum.y - introStrum.py;
              applyPluckForce(introStrum.x, introStrum.y, svx * 0.65, svy * 1.8 + Math.sin(p * Math.PI) * 7, Math.max(130, cssH * 0.34), 0.11, false);

              if (p >= 1) introStrum.active = false;
          }

          // Interaction souris / toucher
          var grabRadius = Math.max(165, Math.min(cssW, cssH) * 0.42);
          var grabRSq    = grabRadius * grabRadius;

          if (pointer.down) {
              pointer.ringEnergy += (1 - pointer.ringEnergy) * 0.18;
              // Étirement magnétique des rubans proches vers le curseur
              for (var r = 0; r < ribbons.length; r++) {
                  var rb = ribbons[r];
                  for (var i = 1; i < NODES - 1; i++) {
                      var nx = rb.rx[i] + rb.dx[i];
                      var ny = rb.ry[i] + rb.dy[i];
                      var toX = pointer.x - nx;
                      var toY = pointer.y - ny;
                      var dSq = toX * toX + toY * toY;
                      if (dSq < grabRSq) {
                          var falloff = 1 - Math.sqrt(dSq) / grabRadius;
                          var pull = falloff * falloff * 0.26;
                          rb.vx[i] += toX * pull;
                          rb.vy[i] += toY * pull;
                      }
                  }
              }
          } else {
              pointer.ringEnergy *= 0.85;
              if (pointer.active && (Math.abs(pointer.vx) > 0.3 || Math.abs(pointer.vy) > 0.3)) {
                  applyPluckForce(pointer.x, pointer.y, pointer.vx, pointer.vy, Math.max(105, cssH * 0.24), 0.20, true);
              }
          }

          pointer.vx *= 0.72;
          pointer.vy *= 0.72;

          // Intégration de la physique ressort-corde couplée pour chaque ruban
          var maxDisp = Math.min(cssW, cssH) * 0.42;
          var maxDispSq = maxDisp * maxDisp;

          for (var r = 0; r < ribbons.length; r++) {
              var rb = ribbons[r];
              var dx = rb.dx, dy = rb.dy, vx = rb.vx, vy = rb.vy;
              var kRest = rb.k, kTens = rb.tension, damp = rb.damp;
              var wAmp = rb.waveAmp, wSpd = rb.waveSpd, ph = rb.phase;
              var rNx = rb.nx, rNy = rb.ny;
              var sumEnergy = 0;

              for (var i = 1; i < NODES - 1; i++) {
                  var u = i / (NODES - 1);
                  var env = Math.sin(u * Math.PI);

                  // Onde organique ambiante (respiration continue)
                  var amb = Math.sin(u * Math.PI * 2.2 - timeT * wSpd + ph) * wAmp * env;
                  var targetDx = rNx * amb + gyroX * 55 * env;
                  var targetDy = rNy * amb + gyroY * 55 * env;

                  // Force de rappel vers la courbe au repos + couplage élastique aux voisins (propagation d'onde)
                  var fx = (targetDx - dx[i]) * kRest + ((dx[i - 1] + dx[i + 1]) * 0.5 - dx[i]) * kTens;
                  var fy = (targetDy - dy[i]) * kRest + ((dy[i - 1] + dy[i + 1]) * 0.5 - dy[i]) * kTens;

                  vx[i] = (vx[i] + fx) * damp;
                  vy[i] = (vy[i] + fy) * damp;
              }

              for (var i = 1; i < NODES - 1; i++) {
                  dx[i] += vx[i];
                  dy[i] += vy[i];

                  // Borne souple pour éviter tout étirement excessif
                  var dSq = dx[i] * dx[i] + dy[i] * dy[i];
                  if (dSq > maxDispSq) {
                      var sc = maxDisp / Math.sqrt(dSq);
                      dx[i] *= sc;
                      dy[i] *= sc;
                      vx[i] *= 0.6;
                      vy[i] *= 0.6;
                  }
                  sumEnergy += vx[i] * vx[i] + vy[i] * vy[i];
              }
              rb.energy = Math.min(1, Math.sqrt(sumEnergy / NODES) * 0.09);
          }

          // Mise à jour des gouttelettes d'encre
          for (var i = 0; i < MAX_DROPS; i++) {
              if (!dropActive[i]) continue;
              dropX[i]  += dropVx[i];
              dropY[i]  += dropVy[i];
              dropVx[i] *= 0.96;
              dropVy[i] = dropVy[i] * 0.96 + 0.08 + gyroY * 0.15;
              dropLife[i] -= dropMaxL[i];
              if (dropLife[i] <= 0) dropActive[i] = 0;
          }
      }

      function drawRibbon(rb) {
          var rx = rb.rx, ry = rb.ry, dx = rb.dx, dy = rb.dy, wProf = rb.wProf;
          var energyBoost = 1 + rb.energy * 0.22;

          for (var i = 0; i < NODES; i++) {
              curX[i] = rx[i] + dx[i];
              curY[i] = ry[i] + dy[i];
          }

          for (var i = 0; i < NODES; i++) {
              var prev = i > 0 ? i - 1 : 0;
              var next = i < NODES - 1 ? i + 1 : NODES - 1;
              var tx = curX[next] - curX[prev];
              var ty = curY[next] - curY[prev];
              var len = Math.sqrt(tx * tx + ty * ty) || 1;
              var nx = -ty / len;
              var ny =  tx / len;

              var hw = wProf[i] * energyBoost;
              topX[i] = curX[i] + nx * hw;
              topY[i] = curY[i] + ny * hw;
              botX[i] = curX[i] - nx * hw;
              botY[i] = curY[i] - ny * hw;
          }

          // Polygone lissé par courbes de Bézier quadratiques (bord supérieur puis bord inférieur)
          ctx.beginPath();
          ctx.moveTo(topX[0], topY[0]);
          for (var i = 1; i < NODES - 1; i++) {
              var mx = (topX[i] + topX[i + 1]) * 0.5;
              var my = (topY[i] + topY[i + 1]) * 0.5;
              ctx.quadraticCurveTo(topX[i], topY[i], mx, my);
          }
          ctx.lineTo(topX[NODES - 1], topY[NODES - 1]);
          ctx.lineTo(botX[NODES - 1], botY[NODES - 1]);
          for (var i = NODES - 2; i >= 1; i--) {
              var mx = (botX[i] + botX[i - 1]) * 0.5;
              var my = (botY[i] + botY[i - 1]) * 0.5;
              ctx.quadraticCurveTo(botX[i], botY[i], mx, my);
          }
          ctx.lineTo(botX[0], botY[0]);
          ctx.closePath();

          ctx.globalAlpha = rb.alpha;
          ctx.fillStyle = rb.grad;
          ctx.fill();

          // Fin reflet soyeux sur l'arête centrale (s'intensifie quand le ruban vibre)
          if (rb.energy > 0.04) {
              ctx.beginPath();
              ctx.moveTo(curX[0], curY[0]);
              for (var i = 1; i < NODES - 1; i++) {
                  var cxm = (curX[i] + curX[i + 1]) * 0.5;
                  var cym = (curY[i] + curY[i + 1]) * 0.5;
                  ctx.quadraticCurveTo(curX[i], curY[i], cxm, cym);
              }
              ctx.globalAlpha = Math.min(0.42, 0.1 + rb.energy * 0.35);
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = Math.max(1.5, wProf[NODES >> 1] * 0.14);
              ctx.lineCap = 'round';
              ctx.stroke();
          }
      }

      function render() {
          ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
          ctx.clearRect(0, 0, cssW, cssH);

          for (var r = 0; r < ribbons.length; r++) {
              drawRibbon(ribbons[r]);
          }

          // Gouttelettes d'encre cinétiques
          for (var i = 0; i < MAX_DROPS; i++) {
              if (!dropActive[i]) continue;
              var life = dropLife[i];
              var rad = dropR[i] * life;
              if (rad < 0.5) continue;
              ctx.globalAlpha = Math.min(0.95, life * 1.15);
              ctx.fillStyle = dropCol[i];
              ctx.beginPath();
              ctx.arc(dropX[i], dropY[i], rad, 0, Math.PI * 2);
              ctx.fill();
          }

          // Anneau tactile discret lors du clic maintenu
          if (pointer.ringEnergy > 0.02) {
              var rr = 14 + pointer.ringEnergy * 26;
              ctx.globalAlpha = pointer.ringEnergy * 0.35;
              ctx.strokeStyle = '#FB8F2B';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(pointer.x, pointer.y, rr, 0, Math.PI * 2);
              ctx.stroke();

              ctx.globalAlpha = pointer.ringEnergy * 0.7;
              ctx.fillStyle = '#DC2153';
              ctx.beginPath();
              ctx.arc(pointer.x, pointer.y, 4, 0, Math.PI * 2);
              ctx.fill();
          }

          ctx.globalAlpha = 1;
      }

      function frame(ts) {
          rafId = 0;
          if (!play) return;

          if (!lastTs) lastTs = ts;
          var dtReal = ts - lastTs;
          acc += Math.min(dtReal, 100);
          lastTs = ts;

          // Gouverneur adaptatif : si la machine manque de GPU (rasterisation logicielle lente), passe en 30 fps doux
          if (!lowPowerMode && dtReal > 22 && dtReal < 100) {
              if (++slowFrames > 10) lowPowerMode = true;
          } else if (slowFrames > 0) {
              slowFrames--;
          }

          var steps = 0;
          var maxSteps = lowPowerMode ? 1 : 2;
          while (acc >= STEP_MS - 2 && steps < maxSteps) {
              step();
              acc -= STEP_MS;
              steps++;
          }
          if (acc > STEP_MS) acc = STEP_MS;

          if (steps) {
              if (lowPowerMode) {
                  frameSkip = !frameSkip;
                  if (!frameSkip) render();
              } else {
                  render();
              }
          }

          rafId = requestAnimationFrame(frame);
      }

      function loopStart() {
          if (rafId || !play) return;
          lastTs = 0;
          acc = 0;
          rafId = requestAnimationFrame(frame);
      }

      function loopStop() {
          play = false;
          if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
          }
      }

      var lastW = 0, lastH = 0;

      function initSize() {
          var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : (window.innerWidth || 800);
          var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : (window.innerHeight || 400);
          lastW = w;
          lastH = h;
          cssW        = Math.max(240, Math.round(w));
          cssH        = Math.max(180, Math.round(h));
          var rawDpr  = Math.min(window.devicePixelRatio || 1, 1.5);
          renderScale = Math.min(rawDpr, 1080 / Math.max(1, cssW));

          canvasEl.width  = Math.round(cssW * renderScale);
          canvasEl.height = Math.round(cssH * renderScale);
          canvasEl.dataset.renderer = 'ribbons-2d';

          buildRibbons();
          render();
          if (heroEl) heroEl.classList.add('hero-fp--ready');

          if (reduceMotion) {
              play = false;
              return;
          }

          play = inView && tabVisible;
          loopStart();

          if (!hasStrummed) {
              hasStrummed = true;
              setTimeout(startIntroStrum, 180);
          }
      }

      // Évènements souris / toucher
      function updatePointer(clientX, clientY) {
          var rect = canvasEl.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          var nx = (clientX - rect.left) * (cssW / rect.width);
          var ny = (clientY - rect.top) * (cssH / rect.height);
          if (pointer.active) {
              pointer.vx = nx - pointer.x;
              pointer.vy = ny - pointer.y;
          }
          pointer.px = pointer.x;
          pointer.py = pointer.y;
          pointer.x  = nx;
          pointer.y  = ny;
          pointer.active = true;
      }

      canvasEl.addEventListener('mousemove', function(e) {
          introStrum.active = false;
          updatePointer(e.clientX, e.clientY);
      });

      canvasEl.addEventListener('mouseleave', function() {
          pointer.active = false;
      });

      canvasEl.addEventListener('mousedown', function(e) {
          introStrum.active = false;
          pointer.down = true;
          updatePointer(e.clientX, e.clientY);
          canvasEl.style.cursor = 'grabbing';
          e.preventDefault();
      });

      window.addEventListener('mouseup', function() {
          if (pointer.down) {
              pointer.down = false;
              canvasEl.style.cursor = 'default';
              releaseSnapBurst(pointer.x, pointer.y);
          }
      });

      canvasEl.addEventListener('touchstart', function(e) {
          introStrum.active = false;
          pointer.down = true;
          if (e.touches && e.touches[0]) {
              updatePointer(e.touches[0].clientX, e.touches[0].clientY);
          }
      }, { passive: true });

      canvasEl.addEventListener('touchmove', function(e) {
          if (e.touches && e.touches[0]) {
              updatePointer(e.touches[0].clientX, e.touches[0].clientY);
          }
      }, { passive: true });

      window.addEventListener('touchend', function() {
          if (pointer.down) {
              pointer.down = false;
              pointer.active = false;
              releaseSnapBurst(pointer.x, pointer.y);
          }
      }, { passive: true });

      window.addEventListener('touchcancel', function() {
          pointer.down = false;
          pointer.active = false;
      }, { passive: true });

      // Pause automatique hors écran & onglet caché
      function syncRunState() {
          if (reduceMotion) return;
          if (inView && tabVisible) {
              if (!play) {
                  play = true;
                  loopStart();
              }
          } else {
              loopStop();
          }
      }

      if ('IntersectionObserver' in window && heroEl) {
          var obs = new IntersectionObserver(function(entries) {
              for (var i = 0; i < entries.length; i++) inView = entries[i].isIntersecting;
              syncRunState();
          }, { threshold: 0.05 });
          obs.observe(heroEl);
      }

      document.addEventListener('visibilitychange', function() {
          tabVisible = !document.hidden;
          syncRunState();
      });

      var resizeTimer;
      window.addEventListener('resize', function() {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function() {
              var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : window.innerWidth;
              var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : window.innerHeight;
              if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 150) return;
              loopStop();
              initSize();
          }, 200);
      });

      // Gyroscope mobile (incline doucement les rubans)
      function handleOrientation(e) {
          if (e.gamma !== null && e.beta !== null) {
              gyroX = Math.max(-1.2, Math.min(1.2, e.gamma / 32));
              gyroY = Math.max(-1.2, Math.min(1.2, (e.beta - 40) / 36));
          }
      }

      if (window.DeviceOrientationEvent) {
          if (typeof DeviceOrientationEvent.requestPermission === 'function') {
              var reqOrient = function() {
                  DeviceOrientationEvent.requestPermission().then(function(state) {
                      if (state === 'granted') {
                          window.addEventListener('deviceorientation', handleOrientation);
                      }
                  }).catch(function() {});
                  window.removeEventListener('touchstart', reqOrient);
                  window.removeEventListener('click', reqOrient);
              };
              window.addEventListener('touchstart', reqOrient, { once: true });
              window.addEventListener('click', reqOrient, { once: true });
          } else {
              window.addEventListener('deviceorientation', handleOrientation);
          }
      }

      if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(initSize, { timeout: 1200 });
      } else {
          setTimeout(initSize, 120);
      }
  }

  /*
   * Alternative interactive hero canvas : "Dégradé Mesh 3D Interactif (façon Stripe)"
   * - Maillage 3D animé par bruit Simplex dans le vertex shader (~1 800 sommets seulement → ultra-léger sur tout appareil)
   * - Palette signature du portfolio : Orange (#FB8F2B), Corail (#F55F37), Framboise (#DC2153), Violet (#9939D8) & Or doux (#FFD06B)
   * - Légère ondulation blanche nette en bas du canva, synchronisée avec le mouvement du dégradé, le curseur, les clics et le gyroscope
   * - Survol souris : déformation soyeuse et vague lumineuse qui suit le curseur avec inertie
   * - Clic / appui maintenu : ondes concentriques (jusqu'à 3 simultanées) + vortex chromatique soyeux
   * - Mobile : toucher/glisser + gyroscope qui fait glisser la perspective du maillage comme une carte irisée
   * - Fallback Canvas 2D fluide si WebGL est indisponible
   */
  function hero_canva_stripe() {
      var canvasEl = document.getElementById('c');
      if (!canvasEl) return;

      var heroEl = canvasEl.closest('.hero-fp') || canvasEl.parentElement;
      var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var inView = true;
      var tabVisible = !document.hidden;

      setTimeout(function() {
          $('.hero-fp').addClass('hero-fp--interacted');
      }, 2000);

      var cssW = 800, cssH = 450;
      var play = false, rafId = 0, lastTs = 0, lastRenderTs = 0, timeSec = 0;
      var lowPowerMode = false, slowFrames = 0, isSoftwareGL = false;

      // État interactif lissé (inertie soyeuse, zéro saut à la ré-entrée)
      var mouse = {
          inside: false,
          tx: 0.5, ty: 0.45, // cible normalisée [0..1]
          x:  0.5, y:  0.45, // position lissée
          tEnergy: 0,        // énergie cible (lissée vers energy pour éviter tout flash)
          energy: 0,         // intensité survol / mouvement
          down: false,
          hold: 0            // intensité clic maintenu [0..1]
      };
      var lastTouchTs = 0;
      var tilt = { tx: 0, ty: 0, x: 0, y: 0 };

      // 3 ondes de choc concentriques simultanées au clic : (x, y, age, amp)
      var ripples = [
          { x: 0.5, y: 0.5, age: 10, amp: 0 },
          { x: 0.5, y: 0.5, age: 10, amp: 0 },
          { x: 0.5, y: 0.5, age: 10, amp: 0 }
      ];
      var rippleIdx = 0;

      function triggerRipple(nx, ny, amp) {
          var r = ripples[rippleIdx];
          rippleIdx = (rippleIdx + 1) % ripples.length;
          r.x = nx;
          r.y = ny;
          r.age = 0;
          r.amp = amp || 1.0;
      }

      // ---------- WebGL Mesh Renderer (technique Stripe MiniGL) ----------
      var gl = null, glReady = false;
      var prog = null, vbo = null, ibo = null, indexCount = 0;
      var uTime, uRes, uMouse, uTilt, uRip0, uRip1, uRip2, uSeed;
      var seedOffset = Math.random() * 100.0;

      // ---------- Fallback Canvas 2D (si WebGL absent) ----------
      var ctx2d = null;

      // ---------- Légère ondulation blanche vectorielle nette (SVG synchronisé avec le canva) ----------
      var SVG_NS = 'http://www.w3.org/2000/svg';
      var wavePath = null;
      var WAVE_SAMPLES = 28;
      var waveX = new Float32Array(WAVE_SAMPLES + 1);
      var waveY = new Float32Array(WAVE_SAMPLES + 1);
      for (var wsi = 0; wsi <= WAVE_SAMPLES; wsi++) {
          waveX[wsi] = (wsi / WAVE_SAMPLES) * 1000;
      }

      function initWaveOverlay() {
          var host = canvasEl.parentElement;
          if (!host) return;
          var existing = host.querySelector('.hero-fp__waves');
          if (existing) existing.remove();

          var svg = document.createElementNS(SVG_NS, 'svg');
          svg.setAttribute('class', 'hero-fp__waves');
          svg.setAttribute('viewBox', '0 0 1000 100');
          svg.setAttribute('preserveAspectRatio', 'none');
          svg.setAttribute('aria-hidden', 'true');
          svg.style.cssText = 'position:absolute;left:0;bottom:-1px;width:100%;height:9%;min-height:40px;max-height:76px;display:block;pointer-events:none;z-index:1;';

          wavePath = document.createElementNS(SVG_NS, 'path');
          wavePath.setAttribute('fill', '#ffffff');
          svg.appendChild(wavePath);
          host.appendChild(svg);
      }

      function evalWaveRipJS(u, rip, aspect) {
          if (rip.amp <= 0.001 || rip.age > 2.6) return 0;
          var dx = (u - rip.x) * aspect;
          var dy = 0.95 - rip.y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          var radius = rip.age * 0.58;
          var attack = Math.min(1, Math.max(0, rip.age / 0.24));
          attack = attack * attack * (3 - 2 * attack);
          var ring = Math.exp(-Math.pow((dist - radius) * 3.6, 2));
          var wave = Math.cos((dist - radius) * 7.0) * ring;
          var fade = Math.max(0, 1 - rip.age / 2.6);
          return wave * attack * fade * fade * rip.amp;
      }

      function renderWaves() {
          if (!wavePath) return;
          var aspect = cssW / Math.max(cssH, 1);
          var span = Math.max(1.35, Math.min(2.2, aspect));
          var t = timeSec * 0.16;
          var ph1 = seedOffset + tilt.x * 1.25 + (mouse.x - 0.5) * 0.48;
          var ph2 = seedOffset * 1.7 + 1.6;
          var mProx = 0.35 + 0.65 * Math.max(0, Math.min(1, (mouse.y - 0.15) / 0.8));
          var mAmp = mProx * (mouse.energy * 0.85 + mouse.hold * 1.55);

          for (var k = 0; k <= WAVE_SAMPLES; k++) {
              var u = k / WAVE_SAMPLES;
              var wx = u * span;
              var mx = (u - mouse.x) * span;
              var mWave = mAmp > 0.0005 ? Math.exp(-mx * mx * 3.0) * mAmp : 0;
              var bRip = evalWaveRipJS(u, ripples[0], aspect)
                       + evalWaveRipJS(u, ripples[1], aspect)
                       + evalWaveRipJS(u, ripples[2], aspect);
              var y = 58
                  + Math.sin(wx * 3.25 + t * 1.75 + ph1) * 18.0
                  + Math.sin(wx * 5.60 - t * 1.45 + ph2) * 6.5
                  - mWave * 18.0
                  + bRip * 18.0
                  + (u - 0.5) * tilt.x * 18.0;
              if (y < 14) y = 14;
              else if (y > 96) y = 96;
              waveY[k] = y;
          }

          // Spline quadratique C1 ultra-fluide et nette
          var d = 'M0,100L0,' + waveY[0].toFixed(1);
          for (var j = 1; j < WAVE_SAMPLES - 1; j++) {
              var midX = ((waveX[j] + waveX[j + 1]) * 0.5).toFixed(1);
              var midY = ((waveY[j] + waveY[j + 1]) * 0.5).toFixed(1);
              d += 'Q' + waveX[j].toFixed(1) + ',' + waveY[j].toFixed(1) + ' ' + midX + ',' + midY;
          }
          d += 'Q' + waveX[WAVE_SAMPLES - 1].toFixed(1) + ',' + waveY[WAVE_SAMPLES - 1].toFixed(1) + ' 1000,' + waveY[WAVE_SAMPLES].toFixed(1) + 'L1000,100Z';
          wavePath.setAttribute('d', d);
      }

      initWaveOverlay();

      function compileShader(g, type, source) {
          var sh = g.createShader(type);
          g.shaderSource(sh, source);
          g.compileShader(sh);
          if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
              g.deleteShader(sh);
              return null;
          }
          return sh;
      }

      function initWebGL() {
          if (glReady && gl && !gl.isContextLost()) return true;
          try {
              var opts = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false };
              gl = canvasEl.getContext('webgl', opts) || canvasEl.getContext('experimental-webgl', opts);
          } catch (e) {
              gl = null;
          }
          if (!gl) return false;

          try {
              var dbg = gl.getExtension('WEBGL_debug_renderer_info');
              if (dbg) {
                  var ren = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
                  isSoftwareGL = /swiftshader|llvmpipe|software|microsoft basic/i.test(ren);
                  if (isSoftwareGL) lowPowerMode = true;
              }
          } catch (e) {}

          // Vertex shader : 3D Simplex Noise (Ashima) + couches chromatiques Stripe + interaction curseur/ondes
          var vsSrc =
              'precision highp float;' +
              'attribute vec2 aUv;' +
              'uniform float uTime;' +
              'uniform vec2 uRes;' +
              'uniform vec4 uMouse;' +     // xy = pos [0..1], z = energy, w = hold
              'uniform vec2 uTilt;' +      // xy = gyro tilt
              'uniform vec4 uRip0;' +      // xy = pos, z = age, w = amp
              'uniform vec4 uRip1;' +
              'uniform vec4 uRip2;' +
              'uniform float uSeed;' +
              'varying vec2 vUv;' +
              'varying vec3 vColor;' +
              'varying float vSheen;' +
              // 3D Simplex Noise compact (Ashima Arts)
              'vec3 mod289(vec3 x){return x - floor(x * (1.0/289.0)) * 289.0;}' +
              'vec4 mod289(vec4 x){return x - floor(x * (1.0/289.0)) * 289.0;}' +
              'vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}' +
              'vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}' +
              'float snoise(vec3 v){' +
              '  const vec2 C = vec2(1.0/6.0, 1.0/3.0);' +
              '  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);' +
              '  vec3 i  = floor(v + dot(v, C.yyy));' +
              '  vec3 x0 = v - i + dot(i, C.xxx);' +
              '  vec3 g = step(x0.yzx, x0.xyz);' +
              '  vec3 l = 1.0 - g;' +
              '  vec3 i1 = min(g.xyz, l.zxy);' +
              '  vec3 i2 = max(g.xyz, l.zxy);' +
              '  vec3 x1 = x0 - i1 + C.xxx;' +
              '  vec3 x2 = x0 - i2 + C.yyy;' +
              '  vec3 x3 = x0 - D.yyy;' +
              '  i = mod289(i);' +
              '  vec4 p = permute(permute(permute(' +
              '      i.z + vec4(0.0, i1.z, i2.z, 1.0))' +
              '    + i.y + vec4(0.0, i1.y, i2.y, 1.0))' +
              '    + i.x + vec4(0.0, i1.x, i2.x, 1.0));' +
              '  float n_ = 0.142857142857;' +
              '  vec3 ns = n_ * D.wyz - D.xzx;' +
              '  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);' +
              '  vec4 x_ = floor(j * ns.z);' +
              '  vec4 y_ = floor(j - 7.0 * x_);' +
              '  vec4 x = x_ * ns.x + ns.yyyy;' +
              '  vec4 y = y_ * ns.x + ns.yyyy;' +
              '  vec4 h = 1.0 - abs(x) - abs(y);' +
              '  vec4 b0 = vec4(x.xy, y.xy);' +
              '  vec4 b1 = vec4(x.zw, y.zw);' +
              '  vec4 s0 = floor(b0) * 2.0 + 1.0;' +
              '  vec4 s1 = floor(b1) * 2.0 + 1.0;' +
              '  vec4 sh = -step(h, vec4(0.0));' +
              '  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;' +
              '  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;' +
              '  vec3 p0 = vec3(a0.xy, h.x);' +
              '  vec3 p1 = vec3(a0.zw, h.y);' +
              '  vec3 p2 = vec3(a1.xy, h.z);' +
              '  vec3 p3 = vec3(a1.zw, h.w);' +
              '  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));' +
              '  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;' +
              '  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);' +
              '  m = m * m;' +
              '  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));' +
              '}' +
              'float evalRipple(vec2 uv, vec4 rip, float aspect) {' +
              '  if (rip.w <= 0.001 || rip.z > 2.6) return 0.0;' +
              '  vec2 d = (uv - rip.xy) * vec2(aspect, 1.0);' +
              '  float dist = length(d);' +
              '  float radius = rip.z * 0.58;' +
              '  float attack = smoothstep(0.0, 0.24, rip.z);' +
              '  float ring = exp(-pow((dist - radius) * 3.6, 2.0));' +
              '  float wave = cos((dist - radius) * 7.0) * ring;' +
              '  float fade = max(0.0, 1.0 - rip.z / 2.6);' +
              '  return wave * attack * fade * fade * rip.w;' +
              '}' +
              'void main() {' +
              '  vUv = aUv;' +
              '  float aspect = uRes.x / max(uRes.y, 1.0);' +
              '  float t = uTime * 0.16;' +
              // Interaction curseur + gyroscope : déformation C∞ sans singularité centrale
              '  vec2 mDiff = (aUv - uMouse.xy) * vec2(aspect, 1.0);' +
              '  float mDist = length(mDiff);' +
              '  float mLens = exp(-mDist * mDist * 4.2);' +
              '  float mHoldLens = exp(-mDist * mDist * 2.6);' +
              '  float angle = (uMouse.w * 0.72 + uMouse.z * 0.22) * mHoldLens;' +
              '  float ca = cos(angle), sa = sin(angle);' +
              '  vec2 rotDiff = vec2(mDiff.x * ca - mDiff.y * sa, mDiff.x * sa + mDiff.y * ca);' +
              '  vec2 warpUv = aUv + (rotDiff - mDiff) / vec2(aspect, 1.0) * 0.5;' +
              '  warpUv -= (mDiff / (mDist + 0.18)) * mLens * (0.04 * uMouse.z + 0.08 * uMouse.w) / vec2(aspect, 1.0);' +
              '  warpUv += uTilt * 0.16;' +
              // Ondes de clic concentriques douces (sans facettes ni repliement de triangles)
              '  float rip = evalRipple(aUv, uRip0, aspect) + evalRipple(aUv, uRip1, aspect) + evalRipple(aUv, uRip2, aspect);' +
              '  vec2 noiseCoord = warpUv * vec2(1.45 * min(aspect, 2.1), 1.55);' +
              // Plis soyeux 3D bornés en dessous du pas de maillage (aucun artéfact géométrique)
              '  float baseWave = snoise(vec3(noiseCoord * 0.85 + vec2(t * 0.55, -t * 0.35), t * 0.7 + uSeed));' +
              '  float dispY = baseWave * 0.055 + rip * 0.020 + mLens * (uMouse.z * 0.020 + uMouse.w * 0.035);' +
              // Palette signature du portfolio : base lumineuse + 4 couches chromatiques superposées façon Stripe
              '  vec3 cOrange    = vec3(0.984, 0.561, 0.169);' + // #FB8F2B
              '  vec3 cGold      = vec3(1.000, 0.788, 0.355);' + // #FFC95A (éclat soyeux chaud)
              '  vec3 cCoral     = vec3(0.961, 0.373, 0.216);' + // #F55F37
              '  vec3 cRaspberry = vec3(0.863, 0.129, 0.325);' + // #DC2153
              '  vec3 cViolet    = vec3(0.600, 0.224, 0.847);' + // #9939D8
              '  vec3 cIndigo    = vec3(0.220, 0.255, 0.620);' + // Indigo nuit lumineux (dérivé #1B204C)
              '  vec3 col = mix(cOrange, cGold, smoothstep(0.0, 1.0, aUv.x * 0.65 + (1.0 - aUv.y) * 0.35));' +
              // Couche 1 : Corail / Framboise
              '  float n1 = snoise(vec3(noiseCoord * 1.15 + vec2(t * 0.8, t * 0.45), t * 0.6 + 11.3 + uSeed));' +
              '  float m1 = smoothstep(-0.08, 0.68, n1 + rip * 0.45 + 0.12);' +
              '  col = mix(col, mix(cCoral, cRaspberry, smoothstep(-0.2, 0.6, aUv.y + n1 * 0.4)), m1 * 0.92);' +
              // Couche 2 : Violet électrique soyeux
              '  float n2 = snoise(vec3(noiseCoord * 1.35 + vec2(-t * 0.65, t * 0.55), t * 0.75 + 27.9 + uSeed));' +
              '  float m2 = smoothstep(0.06, 0.74, n2 + mHoldLens * uMouse.w * 0.42 - rip * 0.35);' +
              '  col = mix(col, cViolet, m2 * 0.86);' +
              // Couche 3 : Touche Indigo profond (principalement en périphérie pour garder le titre central très lumineux)
              '  float n3 = snoise(vec3(noiseCoord * 1.05 + vec2(t * 0.4, -t * 0.7), t * 0.55 + 43.1 + uSeed));' +
              '  float edgeBias = smoothstep(0.18, 0.82, length((aUv - vec2(0.5, 0.46)) * vec2(1.1, 1.3)));' +
              '  float m3 = smoothstep(0.18, 0.80, n3 + edgeBias * 0.28);' +
              '  col = mix(col, cIndigo, m3 * 0.62);' +
              // Couche 4 : Éclat or/pêche sur les crêtes des plis et sous le curseur
              '  float n4 = snoise(vec3(noiseCoord * 1.65 + vec2(-t * 0.9, -t * 0.5), t * 0.9 + 61.7 + uSeed));' +
              '  float crest = smoothstep(0.28, 0.85, n4 + mLens * (uMouse.z * 0.38 + uMouse.w * 0.25) + abs(rip) * 0.55);' +
              '  col = mix(col, cGold, crest * 0.48);' +
              '  vColor = col;' +
              '  vSheen = clamp(baseWave * 0.5 + 0.5 + abs(rip) * 0.8 + mLens * (uMouse.z * 0.35 + uMouse.w * 0.5), 0.0, 1.4);' +
              // Position NDC sur-dimensionnée pour garantir zéro jour blanc sur les bords lors des plis 3D
              '  vec2 pos = aUv * 2.0 - 1.0;' +
              '  pos.x *= 1.12;' +
              '  pos.y = (1.0 - aUv.y) * 2.45 - 1.225 + dispY;' +
              '  gl_Position = vec4(pos, 0.0, 1.0);' +
              '}';

          // Fragment shader ultra-léger : couleur interpolée + léger reflet soyeux plein cadre
          var fsSrc =
              '#ifdef GL_FRAGMENT_PRECISION_HIGH\n' +
              'precision highp float;\n' +
              '#else\n' +
              'precision mediump float;\n' +
              '#endif\n' +
              'varying vec2 vUv;' +
              'varying vec3 vColor;' +
              'varying float vSheen;' +
              'void main() {' +
              '  vec3 col = clamp(vColor + vec3(0.055, 0.04, 0.025) * max(0.0, vSheen - 0.55), 0.0, 1.0);' +
              '  gl_FragColor = vec4(col, 1.0);' +
              '}';

          var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
          var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
          if (!vs || !fs) { gl = null; return false; }

          prog = gl.createProgram();
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.bindAttribLocation(prog, 0, 'aUv');
          gl.linkProgram(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
              gl.deleteProgram(prog);
              gl = null;
              return false;
          }

          uTime  = gl.getUniformLocation(prog, 'uTime');
          uRes   = gl.getUniformLocation(prog, 'uRes');
          uMouse = gl.getUniformLocation(prog, 'uMouse');
          uTilt  = gl.getUniformLocation(prog, 'uTilt');
          uRip0  = gl.getUniformLocation(prog, 'uRip0');
          uRip1  = gl.getUniformLocation(prog, 'uRip1');
          uRip2  = gl.getUniformLocation(prog, 'uRip2');
          uSeed  = gl.getUniformLocation(prog, 'uSeed');

          // Maillage statique 64x36 (~2 300 sommets, uploadé 1 seule fois en VRAM !)
          var segX = isSoftwareGL ? 44 : 64;
          var segY = isSoftwareGL ? 26 : 36;
          var verts = new Float32Array((segX + 1) * (segY + 1) * 2);
          var vi = 0;
          for (var y = 0; y <= segY; y++) {
              var v = y / segY;
              for (var x = 0; x <= segX; x++) {
                  verts[vi++] = x / segX;
                  verts[vi++] = v;
              }
          }
          var indices = new Uint16Array(segX * segY * 6);
          var ii = 0;
          var stride = segX + 1;
          for (var y = 0; y < segY; y++) {
              for (var x = 0; x < segX; x++) {
                  var i0 = y * stride + x;
                  var i1 = i0 + 1;
                  var i2 = i0 + stride;
                  var i3 = i2 + 1;
                  indices[ii++] = i0; indices[ii++] = i2; indices[ii++] = i1;
                  indices[ii++] = i1; indices[ii++] = i2; indices[ii++] = i3;
              }
          }
          indexCount = indices.length;

          vbo = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

          ibo = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

          canvasEl.addEventListener('webglcontextlost', function(e) {
              e.preventDefault();
              glReady = false;
              loopStop();
          }, false);
          canvasEl.addEventListener('webglcontextrestored', function() {
              glReady = false;
              initSize();
          }, false);

          glReady = true;
          return true;
      }

      function renderWebGL() {
          gl.viewport(0, 0, canvasEl.width, canvasEl.height);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.disable(gl.BLEND);

          gl.useProgram(prog);
          gl.uniform1f(uTime, timeSec);
          gl.uniform2f(uRes, cssW, cssH);
          gl.uniform4f(uMouse, mouse.x, mouse.y, mouse.energy, mouse.hold);
          gl.uniform2f(uTilt, tilt.x, tilt.y);
          gl.uniform4f(uRip0, ripples[0].x, ripples[0].y, ripples[0].age, ripples[0].amp);
          gl.uniform4f(uRip1, ripples[1].x, ripples[1].y, ripples[1].age, ripples[1].amp);
          gl.uniform4f(uRip2, ripples[2].x, ripples[2].y, ripples[2].age, ripples[2].amp);
          gl.uniform1f(uSeed, seedOffset);

          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
          gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
      }

      // Fallback Canvas 2D fluide (si WebGL indisponible)
      function render2DFallback() {
          var w = canvasEl.width, h = canvasEl.height;
          ctx2d.clearRect(0, 0, w, h);

          var baseG = ctx2d.createLinearGradient(0, 0, w, h);
          baseG.addColorStop(0, '#FB8F2B');
          baseG.addColorStop(0.55, '#F55F37');
          baseG.addColorStop(1, '#DC2153');
          ctx2d.fillStyle = baseG;
          ctx2d.fillRect(0, 0, w, h);

          var blobs = [
              { x: 0.25 + Math.sin(timeSec * 0.5) * 0.16 + tilt.x * 0.1, y: 0.35 + Math.cos(timeSec * 0.4) * 0.14, r: 0.58, c: 'rgba(255, 201, 90, 0.85)' },
              { x: 0.72 + Math.cos(timeSec * 0.45) * 0.16, y: 0.30 + Math.sin(timeSec * 0.55) * 0.15, r: 0.55, c: 'rgba(153, 57, 216, 0.80)' },
              { x: mouse.x, y: mouse.y, r: 0.42 + mouse.hold * 0.18, c: 'rgba(220, 33, 83, 0.75)' }
          ];
          for (var i = 0; i < blobs.length; i++) {
              var b = blobs[i];
              var gx = b.x * w, gy = b.y * h, gr = b.r * Math.max(w, h);
              var rg = ctx2d.createRadialGradient(gx, gy, 0, gx, gy, gr);
              rg.addColorStop(0, b.c);
              rg.addColorStop(1, 'rgba(251, 143, 43, 0)');
              ctx2d.fillStyle = rg;
              ctx2d.fillRect(0, 0, w, h);
          }
      }

      function step(dt) {
          timeSec += dt;

          // Inertie douce sur le curseur, son énergie (montée + descente lissées) et le gyroscope
          var kPos = 1 - Math.exp(-dt * 6.5);
          mouse.x += (mouse.tx - mouse.x) * kPos;
          mouse.y += (mouse.ty - mouse.y) * kPos;
          mouse.tEnergy *= Math.exp(-dt * 2.8);
          mouse.energy += (mouse.tEnergy - mouse.energy) * (1 - Math.exp(-dt * 8.0));
          mouse.hold += ((mouse.down ? 1 : 0) - mouse.hold) * (1 - Math.exp(-dt * 5.5));

          tilt.x += (tilt.tx - tilt.x) * (1 - Math.exp(-dt * 5.0));
          tilt.y += (tilt.ty - tilt.y) * (1 - Math.exp(-dt * 5.0));

          for (var i = 0; i < ripples.length; i++) {
              if (ripples[i].age < 3.0) ripples[i].age += dt;
          }
      }

      function render() {
          if (glReady && gl) renderWebGL();
          else if (ctx2d) render2DFallback();
          renderWaves();
      }

      function frame(ts) {
          rafId = 0;
          if (!play) return;

          if (!lastTs) lastTs = ts;
          var dtMs = Math.min(ts - lastTs, 64);
          lastTs = ts;

          // Gouverneur éco automatique si la frame est lente
          if (!lowPowerMode && dtMs > 24) {
              if (++slowFrames > 10) lowPowerMode = true;
          } else if (slowFrames > 0) {
              slowFrames--;
          }

          step(dtMs * 0.001);

          if (!lowPowerMode || (ts - lastRenderTs) >= 30) {
              lastRenderTs = ts;
              render();
          }

          rafId = requestAnimationFrame(frame);
      }

      function loopStart() {
          if (rafId || !play) return;
          lastTs = 0;
          rafId = requestAnimationFrame(frame);
      }

      function loopStop() {
          play = false;
          if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
          }
      }

      var lastW = 0, lastH = 0;

      function initSize() {
          var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : (window.innerWidth || 800);
          var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : (window.innerHeight || 400);
          lastW = w;
          lastH = h;
          cssW  = Math.max(240, Math.round(w));
          cssH  = Math.max(180, Math.round(h));

          if (initWebGL()) {
              // Un dégradé lisse n'a pas besoin de 4K : plafonné à 1280px (ou 720px en rendu logiciel)
              var maxW = isSoftwareGL ? 720 : 1280;
              var sc = Math.min(1, maxW / Math.max(1, cssW));
              canvasEl.width  = Math.max(240, Math.round(cssW * sc));
              canvasEl.height = Math.max(140, Math.round(cssH * sc));
              canvasEl.dataset.renderer = isSoftwareGL ? 'stripe-webgl-eco' : 'stripe-webgl';
          } else {
              ctx2d = canvasEl.getContext('2d');
              lowPowerMode = true;
              var sc2 = Math.min(0.5, 480 / Math.max(1, cssW));
              canvasEl.width  = Math.max(200, Math.round(cssW * sc2));
              canvasEl.height = Math.max(120, Math.round(cssH * sc2));
              canvasEl.dataset.renderer = 'stripe-2d-lite';
          }

          render();
          if (heroEl) heroEl.classList.add('hero-fp--ready');

          if (reduceMotion) {
              play = false;
              return;
          }

          play = inView && tabVisible;
          loopStart();
      }

      // Évènements souris & toucher (sans saut / flicker à la ré-entrée)
      function updateMouse(clientX, clientY, boost, isFreshContact) {
          var rect = canvasEl.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          var nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          var ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));

          if (!mouse.inside || isFreshContact) {
              mouse.inside = true;
              mouse.tx = nx;
              mouse.ty = ny;
              // Si la lentille était au repos, on la place silencieusement au nouveau point sans traverser l'écran
              if (mouse.energy < 0.04 && mouse.hold < 0.04) {
                  mouse.x = nx;
                  mouse.y = ny;
              }
              mouse.tEnergy = Math.min(1.0, mouse.tEnergy + (boost || 0.08));
              return;
          }

          var move = Math.hypot(nx - mouse.tx, ny - mouse.ty);
          mouse.tx = nx;
          mouse.ty = ny;
          mouse.tEnergy = Math.min(1.0, mouse.tEnergy + Math.min(0.28, move * 3.0) + (boost || 0));
      }

      canvasEl.addEventListener('mouseenter', function(e) {
          if (Date.now() - lastTouchTs < 650) return;
          updateMouse(e.clientX, e.clientY, 0.08, true);
      });

      canvasEl.addEventListener('mouseleave', function() {
          mouse.inside = false;
          mouse.tEnergy = 0;
      });

      canvasEl.addEventListener('mousemove', function(e) {
          if (Date.now() - lastTouchTs < 650) return;
          updateMouse(e.clientX, e.clientY, 0.03, false);
      });

      canvasEl.addEventListener('mousedown', function(e) {
          if (Date.now() - lastTouchTs < 650) return;
          mouse.down = true;
          updateMouse(e.clientX, e.clientY, 0.35, !mouse.inside);
          triggerRipple(mouse.tx, mouse.ty, 0.95);
          e.preventDefault();
      });

      window.addEventListener('mouseup', function() {
          if (mouse.down) {
              mouse.down = false;
              triggerRipple(mouse.x, mouse.y, 0.6);
          }
      });

      canvasEl.addEventListener('touchstart', function(e) {
          lastTouchTs = Date.now();
          mouse.down = true;
          if (e.touches && e.touches[0]) {
              updateMouse(e.touches[0].clientX, e.touches[0].clientY, 0.3, true);
              triggerRipple(mouse.tx, mouse.ty, 0.95);
          }
      }, { passive: true });

      canvasEl.addEventListener('touchmove', function(e) {
          lastTouchTs = Date.now();
          if (e.touches && e.touches[0]) {
              updateMouse(e.touches[0].clientX, e.touches[0].clientY, 0.06, false);
          }
      }, { passive: true });

      window.addEventListener('touchend', function() {
          mouse.down = false;
          mouse.inside = false;
          mouse.tEnergy = 0;
      }, { passive: true });
      window.addEventListener('touchcancel', function() {
          mouse.down = false;
          mouse.inside = false;
          mouse.tEnergy = 0;
      }, { passive: true });

      // Pause automatique hors écran & onglet caché
      function syncRunState() {
          if (reduceMotion) return;
          if (inView && tabVisible) {
              if (!play) {
                  play = true;
                  loopStart();
              }
          } else {
              loopStop();
          }
      }

      if ('IntersectionObserver' in window && heroEl) {
          var obs = new IntersectionObserver(function(entries) {
              for (var i = 0; i < entries.length; i++) inView = entries[i].isIntersecting;
              syncRunState();
          }, { threshold: 0.05 });
          obs.observe(heroEl);
      }

      document.addEventListener('visibilitychange', function() {
          tabVisible = !document.hidden;
          syncRunState();
      });

      var resizeTimer;
      window.addEventListener('resize', function() {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function() {
              var w = (heroEl && heroEl.clientWidth)  ? heroEl.clientWidth  : window.innerWidth;
              var h = (heroEl && heroEl.clientHeight) ? heroEl.clientHeight : window.innerHeight;
              if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 150) return;
              loopStop();
              initSize();
          }, 200);
      });

      // Gyroscope mobile (incline la perspective du maillage 3D)
      function handleOrientation(e) {
          if (e.gamma !== null && e.beta !== null) {
              tilt.tx = Math.max(-1.0, Math.min(1.0, e.gamma / 35));
              tilt.ty = Math.max(-1.0, Math.min(1.0, (e.beta - 40) / 40));
          }
      }

      if (window.DeviceOrientationEvent) {
          if (typeof DeviceOrientationEvent.requestPermission === 'function') {
              var reqOrient = function() {
                  DeviceOrientationEvent.requestPermission().then(function(state) {
                      if (state === 'granted') {
                          window.addEventListener('deviceorientation', handleOrientation);
                      }
                  }).catch(function() {});
                  window.removeEventListener('touchstart', reqOrient);
                  window.removeEventListener('click', reqOrient);
              };
              window.addEventListener('touchstart', reqOrient, { once: true });
              window.addEventListener('click', reqOrient, { once: true });
          } else {
              window.addEventListener('deviceorientation', handleOrientation);
          }
      }

      if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(initSize, { timeout: 1200 });
      } else {
          setTimeout(initSize, 120);
      }
  }

  function smooth_scroll() {
    var scroll_duration = 550;
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function getTopOffset(hash) {
      if (hash === '#accueil') return 0;
      return window.innerWidth >= 1024 ? 76 : 20;
    }

    function scrollToHash(hash, instant) {
      if (!hash || hash === '#') return false;
      var $target = $(hash);
      if (!$target.length) return false;

      var top = hash === '#accueil' ? 0 : Math.max(0, $target.offset().top - getTopOffset(hash));
      if (instant || reduceMotion) {
        window.scrollTo(0, top);
      } else {
        $('html, body').stop(true).animate({ scrollTop: top }, scroll_duration);
      }
      return true;
    }

    function normalizePath(path) {
      return (path || '/').replace(/\/+$/, '') || '/';
    }

    // Intercepte les ancres locales (#ancre, /#ancre ou URL complète de la page courante + #ancre)
    $('a[href*="#"]').on('click', function (e) {
      var href = $(this).attr('href');
      if (!href || href === '#') return;

      var url;
      try {
        url = new URL(href, window.location.href);
      } catch (err) {
        return;
      }

      if (!url.hash || url.origin !== window.location.origin) return;
      if (normalizePath(url.pathname) !== normalizePath(window.location.pathname)) return;

      if (scrollToHash(url.hash, false)) {
        e.preventDefault();
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', url.hash);
        }
      }
    });

    // Défilement fluide à l'arrivée sur la page si une ancre est présente dans l'URL
    if (window.location.hash) {
      setTimeout(function () {
        scrollToHash(window.location.hash, false);
      }, 120);
    }

    // Scroll-spy léger : met en surbrillance l'onglet actif dans la barre de navigation
    var $navItems = $('.header__nav > ul > li');
    var spyPairs = [];
    $navItems.each(function () {
      var $li = $(this);
      var href = $li.children('a').attr('href') || '';
      var hashIdx = href.indexOf('#');
      if (hashIdx === -1) return;
      var hash = href.slice(hashIdx);
      var el = document.querySelector(hash);
      if (el) spyPairs.push({ $li: $li, el: el });
    });

    if (spyPairs.length) {
      var spyTicking = false;
      function updateActiveNav() {
        spyTicking = false;
        var scrollPos = window.scrollY + (window.innerWidth >= 1024 ? 180 : 120);
        var active = spyPairs[0];

        for (var i = 0; i < spyPairs.length; i++) {
          if (spyPairs[i].el.offsetTop <= scrollPos) {
            active = spyPairs[i];
          }
        }
        // Tout en bas de page, active la dernière section (Contact)
        if ((window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 60)) {
          active = spyPairs[spyPairs.length - 1];
        }

        $navItems.removeAttr('aria-current');
        if (active) active.$li.attr('aria-current', 'page');
      }

      updateActiveNav();
      window.addEventListener('scroll', function () {
        if (!spyTicking) {
          spyTicking = true;
          requestAnimationFrame(updateActiveNav);
        }
      }, { passive: true });
    }
  }

  function onScroll_animation() {
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var hidden_elements = $('.js--anim');
    if (!hidden_elements.length) return;

    // Découpe les mots des titres (.title-anim) en <span class="title-word"> en préservant <b>, <span> et .icon
    function prepareAnimatedTitle(el) {
      if (el.dataset.titleSplit === '1') return;
      el.dataset.titleSplit = '1';

      var idx = 0;

      function walk(node) {
        var children = Array.prototype.slice.call(node.childNodes);
        for (var c = 0; c < children.length; c++) {
          var child = children[c];

          if (child.nodeType === 3) {
            var text = child.nodeValue;
            if (!text || !text.trim()) continue;

            // Préserve les espaces tout en enveloppant chaque mot dans un <span>
            var tokens = text.split(/(\s+)/);
            var frag = document.createDocumentFragment();
            for (var t = 0; t < tokens.length; t++) {
              var tok = tokens[t];
              if (!tok) continue;
              if (/^\s+$/.test(tok)) {
                frag.appendChild(document.createTextNode(tok));
              } else {
                var span = document.createElement('span');
                span.className = 'title-word';
                span.style.setProperty('--anim-i', idx++);
                span.textContent = tok;
                frag.appendChild(span);
              }
            }
            node.replaceChild(frag, child);
          } else if (child.nodeType === 1) {
            if (child.classList.contains('icon')) {
              child.style.setProperty('--anim-i', idx++);
            } else if (child.tagName === 'B' || child.tagName === 'STRONG') {
              // Stocke l'index de départ du bloc coloré pour synchroniser sa coloration avec l'arrivée de ses mots
              child.style.setProperty('--anim-i', idx);
              walk(child);
            } else if (child.classList.contains('title__st')) {
              child.style.setProperty('--anim-i', idx);
              walk(child);
            } else {
              walk(child);
            }
          }
        }
      }

      walk(el);
      el.classList.add('title-anim--ready');
    }

    // Accessibilité : affiche tout immédiatement si l'utilisateur demande moins de mouvement
    if (reduceMotion) {
      hidden_elements.removeClass('js--anim');
      return;
    }

    hidden_elements.each(function() {
      if (this.classList.contains('title-anim')) {
        prepareAnimatedTitle(this);
      }
    });

    var show_at_breakpoint = '1200px';
    var viewport_portion = window.matchMedia('(max-width: ' + show_at_breakpoint + ')').matches ? 100 : 300;

    var observer = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) {
          var elHeight = entry.boundingClientRect.height || 0;
          var requiredPixels = Math.min(viewport_portion, Math.max(24, elHeight * 0.5));
          var visiblePixels = entry.intersectionRect.height;

          if (visiblePixels >= requiredPixels || entry.intersectionRatio >= 0.65) {
            $(entry.target).removeClass('js--anim');
            observer.unobserve(entry.target);
          }
        }
      });
    }, {
      rootMargin: '0px 0px -8% 0px',
      threshold: Array.from({ length: 21 }, function(_, i) { return i * 0.05; })
    });

    hidden_elements.each(function() {
      observer.observe(this);
    });
  }

  function fixed_header() {
    $(window).on('scroll', function () {
      var scroll = $(window).scrollTop();
      if (scroll > Math.max(40, $('header').height())) {
        $('body').addClass('scrolled');
      } else {
        $('body').removeClass('scrolled');
      }
    });
  }
  
  function open_stuff() {
    $('.js--open').on('click', function() {
      $('body').addClass($(this).attr('data-open') + "--open");
    });

    $('.js--close').on('click', function() {
      $('body').removeClass($(this).attr('data-close') + "--open");
    });

    $('.js--toggle').on('click', function(e) {
      e.stopPropagation();
      var target = $(this).attr('data-toggle');
      var isOpen = $('body').toggleClass(target + "--open").hasClass(target + "--open");
      $(this).attr('aria-expanded', isOpen ? 'true' : 'false');
    });

    // Ferme le menu de navigation au clic extérieur, sur un lien, ou via Échap
    $(document).on('click', function(e) {
      if ($('body').hasClass('header__nav--open') && !$(e.target).closest('.header__nav, .btn-menu').length) {
        $('body').removeClass('header__nav--open');
        $('.btn-menu').attr('aria-expanded', 'false');
      }
    });

    $('.header__nav a').on('click', function() {
      $('body').removeClass('header__nav--open');
      $('.btn-menu').attr('aria-expanded', 'false');
    });

    $(document).on('keydown', function(e) {
      if (e.key === 'Escape') {
        $('body').removeClass('header__nav--open cookie-banner--open');
        $('.btn-menu').attr('aria-expanded', 'false');
      }
    });
  }

  function sliders() {

    const baseConfig = {
      arrowPath: "M25 20L23.9519 21.0476L15.0481 29.9477L14 31L14 9L15.0481 10.0523L23.9519 18.9524L25 20Z",
      updateOnMove: true,
      bezier: "cubic-bezier(0.25, 1, 0.5, 1)",
      speed: 600,
      gap: 'var(--card-spacing)', 
    };

    const sliderConfigs = {
      'splide--default': {
        ...baseConfig,
        perPage: 1,
        mediaQuery: 'min',
        breakpoints: {
          720: { perPage: 2 },
          1200 : { perPage: 3 },
        },
      },

      'splide--tablet': {
        ...baseConfig,
        perPage: 1,
        mediaQuery: 'min',
        autoHeight : true,

        breakpoints: {
          720: { perPage: 2, },
          1024: { destroy: true, },
        }
      },

      'splide--mobile': {
        ...baseConfig,
        perPage: 1,
        mediaQuery: 'min',
        autoHeight : true,

        breakpoints: {
          720: { destroy: true, },
        }
      }
    }

    var configKeys = Object.keys(sliderConfigs);

    $('[class*="splide--"]').each(function() {
      
      var $sliderElement = $(this);
      var splideInstance = null;

      for (var i = 0; i < configKeys.length; i++) {
          
        var key = configKeys[i];
          
        if ($sliderElement.hasClass(key)) {
          splideInstance = new Splide(this, sliderConfigs[key]);
          break;
        }
      }

      if (splideInstance) {
          splideInstance.mount();
      }
    });
  }

  function ajax_archive() {

      // TO WRITE

      var $form = $('#archive-form');
      var $container = $('#archive-container');
      var post_type = $form.attr('data-post-type');
      var parent_term = $form.attr('data-parent-term');

      $form.find('input, select').on('change', function() {

        $container.addClass('archive__results--loading');

        var formData = $form.serializeArray(); 
        
        var ajaxData = {
          action: 'update_archive',
          security: my_ajax_object.nonce,
          post_type: post_type,
          parent_term: parent_term
        };

        $.each(formData, function(i, field){
          ajaxData[field.name] = field.value;
        });

        $.ajax({
          type: 'POST',
          url: my_ajax_object.ajax_url,
          data: ajaxData,
          success: function(response) {
            if (response.success) {
              $container.html(response.data);
            } else {
              var message = response.data.message ? response.data.message : 'Une erreur est survenue.';
              $container.html('<p>Erreur: ' + message + '</p>');
            }
          },
          error: function() {
            $container.html("<p>Une erreur réseau est survenue.</p>");
          },
          complete: function() {
            $container.removeClass('archive__results--loading');
          }
        });
      });
  }

  function ajax_form() {
    var $inputs = $('.form .form__field input:not([type="checkbox"]):not([type="hidden"]), .form .form__field textarea, .form .form__field select');
    var phoneRegex = /^\+?(\d{1,4}[-.\s]?){1,14}(\(\d+\))?[-.\s]?\d+$/;

    function evaluateField($el, showInvalid) {
      var el = $el[0];
      var $field = $el.closest('.form__field');
      if (!$field.length) return;
      var val = ($el.val() || '').trim();
      var hasVal = val !== '';

      $field.toggleClass('form__field--complete', hasVal);

      if (!hasVal) {
        $field.removeClass('form__field--valid');
        if (showInvalid && el.required) {
          $field.addClass('form__field--invalid form__field--error');
        } else {
          $field.removeClass('form__field--invalid form__field--error');
        }
        return;
      }

      var isValid = typeof el.checkValidity === 'function' ? el.checkValidity() : true;
      if (isValid && $el.attr('name') === 'phone') {
        isValid = phoneRegex.test(val);
      }

      if (isValid) {
        $field.addClass('form__field--valid').removeClass('form__field--invalid form__field--error');
      } else {
        $field.removeClass('form__field--valid');
        if (showInvalid) {
          $field.addClass('form__field--invalid form__field--error');
        }
      }
    }

    // Synchronisation initiale (autofill navigateur / retour arrière)
    $inputs.each(function() {
      if ($(this).val() && $(this).val().trim() !== '') {
        evaluateField($(this), false);
      }
    });

    $inputs.on('focus', function() {
      $(this).parent().addClass('form__field--focus').removeClass('form__field--error form__field--invalid');
      $(this).closest('.form').removeClass('form--failed form--succes');
    }).on('input change', function() {
      var $el = $(this);
      var wasInvalid = $el.parent().hasClass('form__field--invalid') || $el.parent().hasClass('form__field--error');
      evaluateField($el, wasInvalid);
    }).on('blur', function() {
      var $el = $(this);
      $el.parent().removeClass('form__field--focus');
      evaluateField($el, true);
    });

    $('.form input[type="checkbox"]').on('change', function() {
      var checked = $(this).is(':checked');
      $(this).parent()
        .toggleClass('form__field--valid', checked)
        .removeClass('form__field--error form__field--invalid');
    });

    $('form.ajax-form').on('submit', function(event) {

      var form = $(this);
      var formData = form.serialize();

      // Évalue tous les champs (requis + formats email/téléphone)
      form.find('.form__field input:not([type="checkbox"]):not([type="hidden"]), .form__field textarea, .form__field select').each(function() {
        evaluateField($(this), true);
      });
      form.find('input[type="checkbox"]:required').each(function() {
        if (!$(this).is(':checked')) {
          $(this).parent().addClass('form__field--error form__field--invalid');
        } else {
          $(this).parent().removeClass('form__field--error form__field--invalid');
        }
      });

      event.preventDefault();

      form.removeClass('form--loaded');
      form.addClass('form--sended');
      form.removeClass('form--sending');

      // Send the AJAX request
      $.ajax({
        type: 'POST',

        url: form.attr("action"),
        data: formData,
        dataType: 'json',

        success: function(response) {

          // Handle response if not AJAX hapenned
          if (response.success === true) {
            form.addClass('form--succes');
            form.find('.form__field').removeClass('form__field--focus form__field--complete form__field--valid form__field--invalid form__field--error');
            form.trigger('reset');
            // Use this line to redirect the user avec the form was sent
            // window.location.href = 'success-page.html';
            
          }else{
            $('.form__message--failed').html(response.error);
            form.addClass('form--failed');
          }
        },
        error: function(response) {
          // Handle AJAX errors, if any
          form.addClass('form--failed');
          $('.form__message--failed').text(response);
          console.log(response);
        }
      });
      
    });
  }
});