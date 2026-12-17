import * as THREE from "./vendor/three.module.min.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 760;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ============================================================
   1. The map: a procedurally generated lidar-style point cloud
   ============================================================ */
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function buildCloud() {
  const pos = [], scatter = [], rand = [];
  const density = small ? 1.1 : 2.4;
  const push = (x, y, z) => {
    pos.push(x, y, z);
    // where each point starts before the map "resolves"
    const r = 160 + rnd() * 260, a = rnd() * Math.PI * 2, b = (rnd() - 0.5) * Math.PI;
    scatter.push(Math.cos(a) * Math.cos(b) * r, 30 + Math.sin(b) * r * 0.6, -170 + Math.sin(a) * Math.cos(b) * r);
    rand.push(rnd());
  };

  // ground: sparse returns plus dense lane markings
  for (let i = 0; i < 9000 * density; i++) push((rnd() - 0.5) * 60, rnd() * 0.12, 30 - rnd() * 450);
  for (let z = 30; z > -420; z -= 0.35) {
    if (Math.floor(z / 4) % 2) continue;
    for (const lx of [-3.2, 3.2]) if (rnd() < density) push(lx + (rnd() - 0.5) * 0.15, 0.02, z);
  }

  // buildings on both sides, scanned in horizontal lidar rings
  for (const side of [-1, 1]) {
    let z = 26;
    while (z > -415) {
      const w = 7 + rnd() * 12, h = 8 + rnd() * 34, d = 6 + rnd() * 10;
      const xn = side * (8.5 + rnd() * 4);
      const xf = xn + side * d;
      const ring = 0.9 + rnd() * 0.5;
      const faceN = Math.floor(w * h * 1.6 * density);
      for (let i = 0; i < faceN; i++) {
        const y = Math.floor((rnd() * h) / ring) * ring + rnd() * 0.08;
        push(xn + (rnd() - 0.5) * 0.12, y, z - rnd() * w);
      }
      // side walls facing the camera as it approaches
      const sideN = Math.floor(d * h * 0.6 * density);
      for (let i = 0; i < sideN; i++) {
        const y = Math.floor((rnd() * h) / ring) * ring;
        push(xn + side * rnd() * d, y, z + (rnd() - 0.5) * 0.12);
      }
      // roof edge
      for (let i = 0; i < w * 4 * density; i++) push(xn + side * rnd() * 0.6, h, z - rnd() * w);
      // trees in some gaps
      if (rnd() < 0.45) {
        const tx = side * (6.5 + rnd()), tz = z - w - 1.5, th = 4 + rnd() * 3;
        for (let i = 0; i < 26 * density; i++) push(tx + (rnd() - .5) * .2, rnd() * th, tz + (rnd() - .5) * .2);
        for (let i = 0; i < 260 * density; i++) {
          const u = rnd() * Math.PI * 2, v = Math.acos(2 * rnd() - 1), r = 2 + rnd() * 0.6;
          push(tx + Math.sin(v) * Math.cos(u) * r, th + 1.5 + Math.cos(v) * r * 0.8, tz + Math.sin(v) * Math.sin(u) * r);
        }
      }
      z -= w + 1.5 + rnd() * 3;
    }
  }

  // footbridges across the street
  for (let bz = -60; bz > -400; bz -= 85 + rnd() * 30) {
    const by = 13 + rnd() * 4;
    for (let i = 0; i < 1600 * density; i++) {
      const x = (rnd() - 0.5) * 26, z = bz - rnd() * 3.5;
      const face = rnd();
      push(x, face < 0.5 ? by : face < 0.8 ? by + 1.6 : by + rnd() * 1.6, face < 0.9 ? z : bz - (rnd() < .5 ? 0 : 3.5));
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aScatter", new THREE.Float32BufferAttribute(scatter, 3));
  g.setAttribute("aRand", new THREE.Float32BufferAttribute(rand, 1));
  return g;
}

const TURBO = /* glsl */ `
vec3 turbo(float x){
  const vec4 kR=vec4(0.13572138,4.61539260,-42.66032258,132.13108234);
  const vec4 kG=vec4(0.09140261,2.19418839,4.84296658,-14.18503333);
  const vec4 kB=vec4(0.10667330,12.64194608,-60.58204836,110.36276771);
  const vec2 kR2=vec2(-152.94239396,59.28637943);
  const vec2 kG2=vec2(4.27729857,2.82956604);
  const vec2 kB2=vec2(-89.90310912,27.34824973);
  x=clamp(x,0.,1.);
  vec4 v4=vec4(1.,x,x*x,x*x*x); vec2 v2=v4.zw*v4.z;
  return vec3(dot(v4,kR)+dot(v2,kR2),dot(v4,kG)+dot(v2,kG2),dot(v4,kB)+dot(v2,kB2));
}`;

/* ============================================================
   2. Scene, camera path, trajectory
   ============================================================ */
const canvas = document.getElementById("map");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
} catch (e) {
  document.documentElement.classList.add("no-webgl");
}

const hudX = document.getElementById("hud-x"), hudY = document.getElementById("hud-y"), hudZ = document.getElementById("hud-z"), hudP = document.getElementById("hud-pts");

if (renderer) {
  const dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x30123b, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(small ? 70 : 58, 1, 0.1, 900);

  const geo = buildCloud();
  hudP.textContent = `${(geo.attributes.position.count / 1000).toFixed(0)}k points`;

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uReveal: { value: reduce ? 1 : 0 },
      uSize: { value: small ? 2.2 : 2.6 },
      uPR: { value: dpr },
      uNear: { value: 3.0 },
      uFar: { value: 85.0 },
      uFade: { value: 190.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aScatter; attribute float aRand;
      uniform float uReveal, uSize, uPR;
      varying float vDepth; varying float vT;
      void main(){
        float t = clamp(uReveal*1.7 - aRand*0.7, 0., 1.);
        t = t*t*(3.-2.*t);
        vec3 p = mix(aScatter, position, t);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vDepth = -mv.z; vT = t;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * uPR * (0.8 + aRand*0.6) * 34.0 / max(vDepth, 0.5), 1.4 * uPR, 6.5 * uPR);
      }`,
    fragmentShader: /* glsl */ `
      ${TURBO}
      uniform float uNear, uFar, uFade;
      varying float vDepth; varying float vT;
      void main(){
        vec2 c = gl_PointCoord - .5;
        float m = smoothstep(.5, .2, length(c));
        float x = 1. - smoothstep(uNear, uFar, vDepth);
        vec3 col = turbo(.14 + x*.82) * 1.15;
        float fade = 1. - smoothstep(uFar*.7, uFade, vDepth);
        float a = m * fade * mix(.45, 1., vT);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // flight path through the street
  const path = new THREE.CatmullRomCurve3([
    [0, 5, 34], [1.5, 4.5, 0], [-2.5, 6, -45], [3, 5, -95], [-2, 8, -150],
    [2.5, 5.5, -205], [-3, 7.5, -255], [2, 5, -305], [0, 6.5, -350], [-1, 7, -385],
  ].map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.4);
  const SAMPLES = 900;
  const pathPts = path.getSpacedPoints(SAMPLES);

  // the trajectory, drawn behind the camera as it flies
  const trajGeo = new THREE.BufferGeometry().setFromPoints(pathPts.map((p) => new THREE.Vector3(p.x, p.y - 1.6, p.z)));
  trajGeo.setDrawRange(0, 0);
  const traj = new THREE.Line(trajGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
  traj.frustumCulled = false;
  scene.add(traj);

  // overview pose for the contact section: rise and look down on the whole map
  const overPos = new THREE.Vector3(small ? 40 : 150, small ? 230 : 135, small ? 10 : 30);
  const overLook = new THREE.Vector3(small ? 0 : -80, small ? 0 : -70, -175);

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  // scroll → flight progress
  const contact = document.getElementById("contact");
  const projects = document.getElementById("projects");
  let target = 0, prog = 0, over = 0, overT = 0;
  function readScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const contactStart = contact.offsetTop - innerHeight * 1.1;
    target = clamp01(scrollY / Math.max(1, contactStart));
    overT = smooth(contactStart, max, scrollY);
  }
  addEventListener("scroll", readScroll, { passive: true });
  addEventListener("resize", readScroll);
  readScroll();
  prog = target; over = overT;

  // gentle pointer parallax
  let mx = 0, my = 0, pmx = 0, pmy = 0;
  addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });

  // skip drawing while an opaque project panel covers the screen
  let covered = false;
  const coverIO = new IntersectionObserver((es) => {
    for (const e of es) e.target._cover = e.intersectionRatio > 0.98;
    covered = [...document.querySelectorAll(".proj")].some((p) => p._cover);
  }, { threshold: [0, 0.98, 1] });
  document.querySelectorAll(".proj").forEach((p) => coverIO.observe(p));

  const start = performance.now();
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3();
  function frame(now) {
    requestAnimationFrame(frame);
    const k = reduce ? 1 : 0.075;
    prog += (target - prog) * k;
    over += (overT - over) * k;
    pmx += (mx - pmx) * 0.05; pmy += (my - pmy) * 0.05;
    if (!reduce) mat.uniforms.uReveal.value = Math.min(1, (now - start) / 3200);

    const u = Math.min(prog, 0.999);
    path.getPointAt(u, pos);
    path.getPointAt(Math.min(u + 0.025, 1), look);
    look.x += pmx * 6; look.y -= pmy * 3;
    pos.lerp(overPos, over);
    look.lerp(overLook, over);
    camera.position.copy(pos);
    camera.lookAt(look);

    // the far plane opens up as we rise, so the whole map shows
    mat.uniforms.uFar.value = 85 + over * 250;
    mat.uniforms.uFade.value = 190 + over * 260;
    mat.uniforms.uNear.value = 3 + over * 120;
    trajGeo.setDrawRange(0, Math.max(0, Math.floor(u * SAMPLES)));

    if (!covered) renderer.render(scene, camera);
    hudX.textContent = `x ${camera.position.x.toFixed(1)}`;
    hudY.textContent = `y ${camera.position.y.toFixed(1)}`;
    hudZ.textContent = `z ${camera.position.z.toFixed(1)}`;
  }
  requestAnimationFrame(frame);
}

/* ============================================================
   3. Statement: words light up as you scroll through it
   ============================================================ */
{
  const el = document.getElementById("statement");
  const section = el.closest(".statement");
  // wrap text nodes into word spans, keeping entities intact
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = "";
  const spans = words.map((w, i) => {
    const s = document.createElement("span");
    s.className = "w";
    s.textContent = w;
    el.append(s);
    if (i < words.length - 1) el.append(" ");
    return s;
  });
  if (!reduce) {
    const update = () => {
      const r = section.getBoundingClientRect();
      const p = clamp01((-r.top + innerHeight * 0.25) / (r.height - innerHeight * 0.9));
      const n = Math.round(p * spans.length);
      spans.forEach((s, i) => s.classList.toggle("on", i < n));
    };
    addEventListener("scroll", update, { passive: true });
    update();
  } else spans.forEach((s) => s.classList.add("on"));
}

/* ============================================================
   4. Project panels: tilt in, then sink back as the next one lands
   ============================================================ */
{
  const panels = [...document.querySelectorAll(".proj")];
  const inners = panels.map((p) => p.querySelector(".proj-in"));
  if (!reduce) {
    const update = () => {
      const vh = innerHeight;
      panels.forEach((p, i) => {
        const top = p.getBoundingClientRect().top;
        const enter = clamp01(top / vh);                       // 1 below the fold → 0 when pinned
        const next = panels[i + 1];
        const leave = next ? clamp01(1 - next.getBoundingClientRect().top / vh) : 0;
        const rx = enter * 26 - leave * 9;
        const sc = 1 - leave * 0.1 - enter * 0.06;
        const ty = enter * 6;
        inners[i].style.transform = `translateY(${ty}vh) rotateX(${rx}deg) scale(${sc})`;
        inners[i].style.filter = leave > 0 ? `brightness(${1 - leave * 0.45})` : "";
      });
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    update();
  }
}

/* ============================================================
   5. Project motifs: drawn at their real size, in each panel's ink
   ============================================================ */
{
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  let s2 = 5;
  const r2 = () => ((s2 = (s2 * 16807) % 2147483647) - 1) / 2147483646;

  const motifs = {
    // history, then a forecast with a widening band
    forecast(svg, w, h, ink) {
      s2 = 5;
      const n = 60, split = 40, pad = w * 0.08, base = h * 0.6;
      const ys = []; let v = 0;
      for (let i = 0; i < n; i++) { v += (r2() - 0.48) * 0.5; ys.push(base - (Math.sin(i / 4.2) * 0.12 + v * 0.06) * h); }
      const X = (i) => pad + (i / (n - 1)) * (w - pad * 2);
      const hist = ys.slice(0, split + 1).map((y, i) => `${i ? "L" : "M"}${X(i)},${y}`).join("");
      const fc = ys.slice(split).map((y, i) => `${i ? "L" : "M"}${X(i + split)},${y}`).join("");
      const up = ys.slice(split).map((y, i) => `${X(i + split)},${y - i * h * 0.009}`);
      const dn = ys.slice(split).map((y, i) => `${X(i + split)},${y + i * h * 0.009}`).reverse();
      svg.append(el("polygon", { points: up.concat(dn).join(" "), fill: ink, opacity: 0.18 }));
      svg.append(el("line", { x1: X(split), x2: X(split), y1: h * 0.15, y2: h * 0.88, stroke: ink, "stroke-width": 1.5, "stroke-dasharray": "4 6", opacity: 0.6 }));
      svg.append(el("path", { d: hist, fill: "none", stroke: ink, "stroke-width": 3.5, "stroke-linejoin": "round" }));
      svg.append(el("path", { d: fc, fill: "none", stroke: ink, "stroke-width": 3.5, "stroke-dasharray": "2 9", "stroke-linecap": "round" }));
    },
    // streamlines through a swirling field
    wind(svg, w, h, ink) {
      s2 = 9;
      const field = (x, y) => Math.sin(x * 0.012 + Math.cos(y * 0.01) * 1.6) * 1.3 + Math.cos(y * 0.017) * 0.7;
      for (let i = 0; i < 46; i++) {
        let x = r2() * w * 0.4 - w * 0.1, y = r2() * h;
        let d = `M${x.toFixed(1)},${y.toFixed(1)}`;
        for (let s = 0; s < 70; s++) { const a = field(x, y) * 0.6; x += Math.cos(a) * 9; y += Math.sin(a) * 9; d += `L${x.toFixed(1)},${y.toFixed(1)}`; }
        svg.append(el("path", { d, fill: "none", stroke: ink, "stroke-width": 1.2 + r2() * 1.8, opacity: 0.35 + r2() * 0.55, "stroke-linecap": "round" }));
      }
    },
    // a stack of feature maps
    grid(svg, w, h, ink) {
      s2 = 3;
      const layers = 4;
      for (let l = 0; l < layers; l++) {
        const cells = 10 - l * 2, size = Math.min(w, h) * (0.5 - l * 0.07), cs = size / cells;
        const ox = w * 0.18 + l * w * 0.13, oy = h * 0.22 + l * h * 0.08;
        const g = el("g", { transform: `translate(${ox},${oy}) skewY(-12)` });
        for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
          const v = Math.abs(Math.sin(i * 0.9 + l) * Math.cos(j * 0.7 - l)) * 0.85 + r2() * 0.15;
          g.append(el("rect", { x: i * cs + 1, y: j * cs + 1, width: cs - 2, height: cs - 2, fill: ink, opacity: (0.08 + v * 0.8).toFixed(2), rx: 2 }));
        }
        svg.append(g);
      }
    },
    // the agent's actual steps
    flow(svg, w, h, ink) {
      const steps = ["Find openings", "Tailor résumé", "Apply", "Notify on Telegram", "Verify acknowledgement"];
      const x = w * 0.16, gap = (h * 0.7) / (steps.length - 1), y0 = h * 0.15;
      svg.append(el("line", { x1: x, x2: x, y1: y0, y2: y0 + gap * (steps.length - 1), stroke: ink, "stroke-width": 3 }));
      steps.forEach((s, i) => {
        const y = y0 + i * gap;
        svg.append(el("circle", { cx: x, cy: y, r: 13, fill: i === steps.length - 1 ? "none" : ink, stroke: ink, "stroke-width": 3 }));
        const t = el("text", { x: x + 30, y: y + 8, fill: ink, "font-family": "Big Shoulders, sans-serif", "font-weight": 800, "font-size": Math.max(22, Math.min(40, w * 0.06)) });
        t.textContent = s;
        svg.append(t);
      });
    },
    // weekly demand bars
    bars(svg, w, h, ink) {
      s2 = 21;
      const n = 14, pad = w * 0.1, bw = (w - pad * 2) / n;
      for (let i = 0; i < n; i++) {
        const v = 0.25 + 0.55 * Math.abs(Math.sin(i * 0.55)) + r2() * 0.2;
        svg.append(el("rect", { x: pad + i * bw + bw * 0.15, y: h * 0.85 - v * h * 0.62, width: bw * 0.7, height: v * h * 0.62, fill: ink, opacity: i === n - 1 ? 1 : 0.55, rx: 3 }));
      }
      svg.append(el("line", { x1: pad, x2: w - pad, y1: h * 0.85, y2: h * 0.85, stroke: ink, "stroke-width": 2 }));
    },
  };

  const draws = [...document.querySelectorAll(".proj")].map((p) => {
    const svg = p.querySelector(".motif");
    const ink = getComputedStyle(p).getPropertyValue("--ink").trim() || "#fff";
    const draw = () => {
      const w = svg.clientWidth, h = svg.clientHeight;
      if (!w || !h) return;
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.replaceChildren();
      motifs[p.dataset.motif](svg, w, h, ink);
    };
    const ro = new ResizeObserver(draw);
    ro.observe(svg);
    return draw;
  });
  document.fonts?.ready.then(() => draws.forEach((d) => d()));
}
