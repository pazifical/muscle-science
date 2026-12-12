"use strict";
/* ============================================================
   Shared model for all exercise pages.
   Each page defines before loading:  window.EXERCISE = {...}

   Mechanics (2D rigid-body statics):
     Force components:  Fx = F·cos α,  Fy = F·sin α
     Joint torque:      M = r × F,  lever arm r = L·sin β
     Muscle force:      F_muscle = M / r_muscle
   Weight is entered in kg and converted:  F = m · g  (g = 9.81)
   ============================================================ */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const G = 9.81; // m/s²
  const ex = window.EXERCISE;
  if (!ex) { console.error("window.EXERCISE missing"); return; }

  const $ = id => document.getElementById(id);
  const svg = $("scene");
  let animId = null;

  // ---------- Inputs ----------
  function lengths() {
    const len = {};
    ex.body.forEach(b => { len[b.key] = parseFloat($("len-" + b.key).value) / 100; });
    return len;
  }
  function pctToTheta(p) { return ex.thetaMin + p / 100 * (ex.thetaMax - ex.thetaMin); }
  function state() {
    const len = lengths();
    const pct = parseFloat($("pos").value);
    return {
      pct,                                        // movement position 0..100 %
      theta: pctToTheta(pct) * Math.PI / 180,
      mass: parseFloat($("mass").value),          // kg
      F: parseFloat($("mass").value) * G,         // N
      rm: parseFloat($("lenRm").value) / 100,
      L: len[ex.boneKey],
      len
    };
  }

  // ---------- Mechanics ----------
  // Torque of the cable force about the pivot joint; ex.sign flips the sign
  // so that "pull" (muscle working against the load) is positive.
  function torqueAt(theta, F, fig, L) {
    const j = fig.joints[ex.pivot];
    const hand = ex.handAt(theta, fig.joints, L);
    const cx = ex.pulley.x - hand.x, cy = ex.pulley.y - hand.y;
    const cl = Math.hypot(cx, cy);
    const rx = hand.x - j.x, ry = hand.y - j.y;
    const cross = rx * (F * cy / cl) - ry * (F * cx / cl); // r × F
    return { hand, joint: j, cross, ux: cx / cl, uy: cy / cl };
  }

  function mechanics() {
    const { theta, pct, F, rm, L, len } = state();
    const fig = ex.figure(len);
    const t = torqueAt(theta, F, fig, L);
    const M = ex.sign * t.cross;                 // torque (pull positive)
    const lever = Math.abs(t.cross) / F;         // lever arm r = L·sin β
    const beta = Math.asin(Math.min(1, Math.abs(t.cross) / (Math.hypot(t.hand.x - t.joint.x, t.hand.y - t.joint.y) * F)));
    const Fm = M / rm;
    return { theta, pct, F, mass: F / G, L, rm, fig, hand: t.hand, joint: t.joint, ux: t.ux, uy: t.uy, M, lever, beta, Fm };
  }

  // ---------- SVG scene ----------
  const PX = 380; // pixels per meter
  const P = p => ({ x: p.x * PX, y: -p.y * PX });

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  }
  function arrow(a, b, color, width, dash) {
    el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: color, "stroke-width": width, "stroke-dasharray": dash || "", "marker-end": "url(#" + color.replace("#", "") + "head)" });
  }

  // trapezoid between points a and b: width `bottom` at a, `top` at b
  function trapPoints(a, b, bottom, top) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const hb = bottom / 2, ht = top / 2;
    return `${a.x + nx * hb},${a.y + ny * hb} ${a.x - nx * hb},${a.y - ny * hb} ${b.x - nx * ht},${b.y - ny * ht} ${b.x + nx * ht},${b.y + ny * ht}`;
  }

  function drawFigure(fig) {
    // ground
    el("line", { x1: -320, y1: 0, x2: 320, y2: 0, stroke: "#2a2f3a", "stroke-width": 2 });
    // body chain as capsules: each point {x, y, w}, w = segment width in px
    const chain = fig.chain;
    const pts = chain.map(P);
    for (let i = 0; i < pts.length - 1; i++) {
      const w = chain[i + 1].w || 9;
      const c = chain[i + 1].c || "#e6e9ef";
      if (chain[i + 1].trap) {
        // tapered segment as filled trapezoid (width at a -> width at b)
        el("polygon", {
          points: trapPoints(pts[i], pts[i + 1], chain[i + 1].trap.bottom, chain[i + 1].trap.top),
          fill: c, stroke: "none"
        });
      } else {
        el("line", { x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, stroke: c, "stroke-width": w, "stroke-linecap": "round" });
      }
      el("circle", { cx: pts[i + 1].x, cy: pts[i + 1].y, r: Math.max(5, w / 2), fill: "#4da3ff" });
    }
    el("circle", { cx: pts[0].x, cy: pts[0].y, r: Math.max(5, (chain[0].w || 9) / 2), fill: "#4da3ff" }); // ankle joint
    // foot as a triangle: apex at the ankle (top of the shin), base on the ground
    const ankle = pts[0];
    el("polygon", {
      points: `${ankle.x},${ankle.y} ${ankle.x + 0.12 * PX},0 ${ankle.x - 0.03 * PX},0`,
      fill: "#e6e9ef", stroke: "none"
    });
    // head: filled circle at the head joint, radius ~9 cm
    const head = pts[pts.length - 1];
    el("circle", { cx: head.x, cy: head.y, r: 0.09 * PX, fill: "#e6e9ef" });
    // extra static segments (e.g. upper arm): {a, b, w}
    (fig.staticSegments || []).forEach(seg => {
      const a = P(seg.a), b = P(seg.b), w = seg.w || 9;
      if (seg.trap) {
        el("polygon", { points: trapPoints(a, b, seg.trap.bottom, seg.trap.top), fill: "#e6e9ef", stroke: "none" });
      } else {
        el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#e6e9ef", "stroke-width": w, "stroke-linecap": "round" });
      }
      el("circle", { cx: b.x, cy: b.y, r: Math.max(5, w / 2), fill: "#4da3ff" });
    });
  }

  function drawScene() {
    const m = mechanics();
    svg.innerHTML = "";

    const defs = el("defs", {});
    ["7ee081", "ff5d5d", "ffb84d"].forEach(c => {
      const mk = document.createElementNS(NS, "marker");
      mk.setAttribute("id", c + "head");
      mk.setAttribute("viewBox", "0 0 10 10");
      mk.setAttribute("refX", "9"); mk.setAttribute("refY", "5");
      mk.setAttribute("markerWidth", "7"); mk.setAttribute("markerHeight", "7");
      mk.setAttribute("orient", "auto-start-reverse");
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
      p.setAttribute("fill", "#" + c);
      mk.appendChild(p); defs.appendChild(mk);
    });

    drawFigure(m.fig);

    const jointP = P(m.joint), hand = P(m.hand), pulley = P(ex.pulley);

    // cable + pulley
    arrow(pulley, hand, "#7ee081", 2, "6 5");
    el("circle", { cx: pulley.x, cy: pulley.y, r: 8, fill: "#0f1115", stroke: "#7ee081", "stroke-width": 2 });
    el("text", { x: pulley.x + 12, y: pulley.y + 4, fill: "#9aa3b2", "font-size": 12 }).textContent = "pulley";

    // dashed measurement lines: vertical to the ground (x), horizontal to the right edge (y)
    const pxCm = (ex.pulley.x * 100).toFixed(0), pyCm = (ex.pulley.y * 100).toFixed(0);
    el("line", { x1: pulley.x, y1: pulley.y, x2: pulley.x, y2: 0, stroke: "#7ee081", "stroke-width": 1, "stroke-dasharray": "5 5" });
    el("line", { x1: pulley.x, y1: pulley.y, x2: 340, y2: pulley.y, stroke: "#7ee081", "stroke-width": 1, "stroke-dasharray": "5 5" });
    el("text", { x: pulley.x - 24, y: 20, fill: "#7ee081", "font-size": 12 }).textContent = "x = " + pxCm + " cm";
    el("text", { x: 246, y: pulley.y - 6, fill: "#7ee081", "font-size": 12 }).textContent = "z = " + pyCm + " cm";

    // moving bone (pivot → hand), optionally tapered
    if (ex.movingTrap) {
      el("polygon", { points: trapPoints(jointP, hand, ex.movingTrap.bottom, ex.movingTrap.top), fill: "#e6e9ef", stroke: "none" });
    } else {
      el("line", { x1: jointP.x, y1: jointP.y, x2: hand.x, y2: hand.y, stroke: "#e6e9ef", "stroke-width": 9, "stroke-linecap": "round" });
    }
    el("circle", { cx: jointP.x, cy: jointP.y, r: 7, fill: "#4da3ff", stroke: "#0f1115", "stroke-width": 2 });
    el("circle", { cx: hand.x, cy: hand.y, r: 6, fill: "#e6e9ef" });

    // force arrow at the handle along the cable direction
    const fLen = Math.min(m.F / 600, 1) * 130 + 30;
    const tip = { x: hand.x + m.ux * fLen, y: hand.y - m.uy * fLen };
    arrow(hand, tip, "#ff5d5d", 3.5);
    el("text", { x: tip.x + 6, y: tip.y - 6, fill: "#ff5d5d", "font-size": 13 }).textContent = "F = " + Math.round(m.F) + " N (" + m.mass.toFixed(0) + " kg)";

    // muscle force arrow at the joint
    const tx = -m.uy, ty = m.ux, s = Math.sign(m.M) || 1;
    const mTip = { x: jointP.x + tx * s * 55, y: jointP.y - ty * s * 55 };
    arrow({ x: jointP.x - tx * s * 15, y: jointP.y + ty * s * 15 }, mTip, "#ffb84d", 3);
    el("text", { x: mTip.x + 6, y: mTip.y + 16, fill: "#ffb84d", "font-size": 13 }).textContent = "F_muscle = " + Math.round(Math.abs(m.Fm)) + " N";

    // lever arm: perpendicular from joint to the line of force
    const wx = m.joint.x - m.hand.x, wy = m.joint.y - m.hand.y;
    const d = wx * m.ux + wy * m.uy;
    const footP = P({ x: m.hand.x + m.ux * d, y: m.hand.y + m.uy * d });
    el("line", { x1: jointP.x, y1: jointP.y, x2: footP.x, y2: footP.y, stroke: "#4da3ff", "stroke-width": 1.5, "stroke-dasharray": "4 4" });
    el("circle", { cx: footP.x, cy: footP.y, r: 3, fill: "#4da3ff" });
    el("text", { x: (jointP.x + footP.x) / 2 + 6, y: (jointP.y + footP.y) / 2, fill: "#4da3ff", "font-size": 12 }).textContent = "r = " + (m.lever * 100).toFixed(1) + " cm";

    // angle arc θ
    const rArc = 34;
    const a0 = ex.zeroDown ? 90 : -90;
    const a1 = a0 + (ex.zeroDown ? -1 : 1) * m.theta * 180 / Math.PI;
    const p0 = { x: jointP.x + rArc * Math.cos(a0 * Math.PI / 180), y: jointP.y + rArc * Math.sin(a0 * Math.PI / 180) };
    const p1 = { x: jointP.x + rArc * Math.cos(a1 * Math.PI / 180), y: jointP.y + rArc * Math.sin(a1 * Math.PI / 180) };
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    el("path", { d: `M ${p0.x} ${p0.y} A ${rArc} ${rArc} 0 ${large} ${ex.zeroDown ? 0 : 1} ${p1.x} ${p1.y}`, fill: "none", stroke: "#9aa3b2", "stroke-width": 1.5 });
    el("text", { x: jointP.x + rArc + 14, y: jointP.y + (ex.zeroDown ? 8 : -8), fill: "#9aa3b2", "font-size": 13 }).textContent = "θ = " + Math.round(m.theta * 180 / Math.PI) + "°";

    // readouts
    $("roTheta").textContent = Math.round(m.theta * 180 / Math.PI) + "°";
    $("roBeta").textContent = Math.round(m.beta * 180 / Math.PI) + "°";
    $("roLever").textContent = (m.lever * 100).toFixed(1) + " cm";
    $("roTorque").textContent = m.M.toFixed(1) + " Nm";
    $("roMuscle").textContent = Math.round(Math.abs(m.Fm)) + " N";
    $("roDir").textContent = m.Fm >= 0 ? "pull" : "push";
    $("roMuscle").style.color = $("roDir").style.color = m.Fm >= 0 ? "var(--muscle)" : "var(--force)";
    $("roPulleyY").textContent = (ex.pulley.y * 100).toFixed(0) + " cm"; // vertical = x
    $("roPulleyX").textContent = (ex.pulley.x * 100).toFixed(0) + " cm"; // horizontal = z
  }

  // ---------- Force-over-movement chart ----------
  function drawChart() {
    const { F, rm, L, len } = state();
    const fig = ex.figure(len);
    const cv = $("chart"), ctx = cv.getContext("2d");
    if (!ctx) return; // e.g. headless without canvas support
    const W = cv.width, H = cv.height;
    const padL = 56, padR = 14, padT = 14, padB = 34;
    const iw = W - padL - padR, ih = H - padT - padB;

    const N = 200, pts = [];
    let maxFm = 1;
    for (let i = 0; i <= N; i++) {
      const pct = 100 * i / N;
      const t = torqueAt(pctToTheta(pct) * Math.PI / 180, F, fig, L);
      const fm = ex.sign * t.cross / rm;
      pts.push({ pct, fm });
      maxFm = Math.max(maxFm, Math.abs(fm));
    }

    const xOf = p => padL + p / 100 * iw;
    const yOf = v => padT + ih / 2 - (v / maxFm) * (ih / 2 - 4);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#171a21"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#2a2f3a"; ctx.strokeRect(padL, padT, iw, ih);

    ctx.font = "11px sans-serif"; ctx.textAlign = "right";
    for (let k = -2; k <= 2; k++) {
      const v = maxFm * k / 2, y = yOf(v);
      ctx.strokeStyle = k === 0 ? "#3a4150" : "#222733";
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = "#9aa3b2";
      ctx.fillText(Math.round(v) + " N", padL - 6, y + 4);
    }
    ctx.textAlign = "center";
    for (let p = 0; p <= 100; p += 20) ctx.fillText(p + "%", xOf(p), H - padB + 16);
    ctx.fillText("movement progress →", padL + iw / 2, H - 6);

    ctx.strokeStyle = "#ffb84d"; ctx.lineWidth = 2.5;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = xOf(p.pct), y = yOf(p.fm);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.lineTo(xOf(100), yOf(0));
    ctx.lineTo(xOf(0), yOf(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(255,184,77,0.08)"; ctx.fill();

    const m = mechanics();
    const mx = xOf(m.pct), my = yOf(m.Fm);
    ctx.strokeStyle = "#4da3ff"; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(mx, padT); ctx.lineTo(mx, padT + ih); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = m.Fm >= 0 ? "#ffb84d" : "#ff5d5d";
    ctx.beginPath(); ctx.arc(mx, my, 5, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#e6e9ef"; ctx.textAlign = "left";
    ctx.fillText(Math.round(Math.abs(m.Fm)) + " N " + (m.Fm >= 0 ? "(pull)" : "(push)"), Math.min(mx + 8, W - 110), my - 8);
  }

  function render() {
    const { pct, theta } = state();
    $("posVal").textContent = Math.round(pct) + "%";
    $("thetaVal").textContent = Math.round(theta * 180 / Math.PI) + "°";
    $("massVal").textContent = $("mass").value + " kg";
    drawScene();
    drawChart();
  }

  function stopAnim() {
    if (animId) cancelAnimationFrame(animId);
    animId = null;
    $("play").textContent = "▶ Play movement";
  }

  // ---------- Build inputs ----------
  function buildInputs() {
    // body proportions (cm)
    ex.body.forEach(b => {
      const lbl = document.createElement("label");
      lbl.appendChild(document.createTextNode(b.label + " [cm] "));
      const inp = document.createElement("input");
      inp.type = "number"; inp.id = "len-" + b.key;
      inp.min = 5; inp.max = 120; inp.step = 0.5; inp.value = b.def;
      inp.style.width = "70px";
      inp.addEventListener("input", () => { stopAnim(); render(); });
      lbl.appendChild(inp);
      $("bodyControls").appendChild(lbl);
    });
    // muscle lever arm
    $("lenRm").value = (ex.rm * 100).toFixed(1);
    $("lenRm").addEventListener("input", () => { stopAnim(); render(); });
    // pulley: height + distance
    const mkSlider = (id, lblText, min, max, val) => {
      const lbl = document.createElement("label");
      const span = document.createElement("span");
      span.id = id + "Val"; span.textContent = val + " cm";
      const inp = document.createElement("input");
      inp.type = "range"; inp.id = id; inp.min = min; inp.max = max; inp.step = 1; inp.value = val;
      inp.addEventListener("input", () => {
        span.textContent = inp.value + " cm";
        stopAnim(); render();
      });
      lbl.appendChild(document.createTextNode(lblText + ": "));
      lbl.appendChild(span); lbl.appendChild(inp);
      $("pulleyControls").appendChild(lbl);
      return inp;
    };
    const h = mkSlider("pulleyH", "Pulley height", 10, 250, Math.round(ex.pulley.y * 100));
    const d = mkSlider("pulleyD", "Pulley distance", 10, 150, Math.round(ex.pulley.x * 100));
    const syncPulley = () => {
      ex.pulley.y = parseFloat(h.value) / 100;
      ex.pulley.x = parseFloat(d.value) / 100;
    };
    h.addEventListener("input", syncPulley);
    d.addEventListener("input", syncPulley);
  }

  $("pos").addEventListener("input", () => { stopAnim(); render(); });
  $("mass").addEventListener("input", () => { stopAnim(); render(); });

  $("play").addEventListener("click", () => {
    if (animId) { stopAnim(); return; }
    const s = $("pos");
    $("play").textContent = "⏹ Stop";
    let dir = 1, last = performance.now();
    const dur = 4000; // ms for one full sweep 0..100 %
    function step(now) {
      animId = requestAnimationFrame(step); // schedule first so a render error can't kill the loop
      const dt = (now - last) / dur * 100;
      last = now;
      let v = parseFloat(s.value) + dir * dt;
      if (v >= 100) { v = 100; dir = -1; }
      if (v <= 0) { v = 0; dir = 1; }
      s.value = v;
      try { render(); } catch (e) { console.error(e); stopAnim(); }
    }
    animId = requestAnimationFrame(step);
  });

  // init
  const s = $("pos");
  s.min = 0; s.max = 100; s.value = (ex.theta0 - ex.thetaMin) / (ex.thetaMax - ex.thetaMin) * 100;
  document.title = ex.label + " — force curve";
  buildInputs();
  render();
})();
