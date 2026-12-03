/**
 * Dynamic Glacial Wall Arc Renderer
 */
export function drawGlacialWallArcs(ctx, currentGs, CS) {
  (currentGs.glacialWalls || []).forEach(w => {
    if (w.duration !== undefined && w.duration <= 0) return;
    if (w.type !== 'glacialArc' || !Array.isArray(w.points) || w.points.length < 2) return;
    const pts = w.points.map(p => ({ x: (p.col + 0.5) * CS, y: (p.row + 0.5) * CS }));
    const maxDur = 6;
    const dur = w.duration !== undefined ? w.duration : maxDur;
    const lifeRatio = Math.max(0.35, Math.min(1, dur / maxDur));
    const baseThickness = CS * 0.36 * (0.78 + 0.22 * lifeRatio);

    ctx.save();
    ctx.globalAlpha = 0.55 + 0.45 * lifeRatio;

    // Build non-overlapping mitered polygon vertices for straight segments
    const halfW = baseThickness * 0.5;
    const tipInset = Math.min(CS * 0.18, baseThickness * 0.65);

    const buildMiteredEdges = () => {
      const left = [];
      const right = [];
      if (pts.length === 2) {
        const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;
        const tLen = Math.min(tipInset, len * 0.25);
        left.push({ x: pts[0].x + ux * tLen + nx * halfW, y: pts[0].y + uy * tLen + ny * halfW, nx, ny });
        right.push({ x: pts[0].x + ux * tLen - nx * halfW, y: pts[0].y + uy * tLen - ny * halfW });
        left.push({ x: pts[1].x - ux * tLen + nx * halfW, y: pts[1].y - uy * tLen + ny * halfW, nx, ny });
        right.push({ x: pts[1].x - ux * tLen - nx * halfW, y: pts[1].y - uy * tLen - ny * halfW });
        return { left, right };
      }

      // 3 points: pts[0] -> pts[1] -> pts[2]
      const d1x = pts[1].x - pts[0].x, d1y = pts[1].y - pts[0].y;
      const l1 = Math.hypot(d1x, d1y) || 1;
      const u1x = d1x / l1, u1y = d1y / l1;
      const n1x = -u1y, n1y = u1x;

      const d2x = pts[2].x - pts[1].x, d2y = pts[2].y - pts[1].y;
      const l2 = Math.hypot(d2x, d2y) || 1;
      const u2x = d2x / l2, u2y = d2y / l2;
      const n2x = -u2y, n2y = u2x;

      const t1 = Math.min(tipInset, l1 * 0.25);
      const t2 = Math.min(tipInset, l2 * 0.25);

      // Start shoulders
      left.push({ x: pts[0].x + u1x * t1 + n1x * halfW, y: pts[0].y + u1y * t1 + n1y * halfW, nx: n1x, ny: n1y });
      right.push({ x: pts[0].x + u1x * t1 - n1x * halfW, y: pts[0].y + u1y * t1 - n1y * halfW });

      // Exact miter joint at pts[1] (clamped to avoid extreme spikes or inner fold)
      let mx = n1x + n2x, my = n1y + n2y;
      const mLen = Math.hypot(mx, my);
      if (mLen < 0.05) {
        // 180-degree reversal fallback
        left.push({ x: pts[1].x + n1x * halfW, y: pts[1].y + n1y * halfW, nx: n1x, ny: n1y });
        right.push({ x: pts[1].x - n1x * halfW, y: pts[1].y - n1y * halfW });
      } else {
        mx /= mLen;
        my /= mLen;
        const dot = mx * n1x + my * n1y;
        const miterDist = Math.min(halfW * 1.85, halfW / Math.max(0.35, dot));
        left.push({ x: pts[1].x + mx * miterDist, y: pts[1].y + my * miterDist, nx: mx, ny: my });
        right.push({ x: pts[1].x - mx * miterDist, y: pts[1].y - my * miterDist });
      }

      // End shoulders
      left.push({ x: pts[2].x - u2x * t2 + n2x * halfW, y: pts[2].y - u2y * t2 + n2y * halfW, nx: n2x, ny: n2y });
      right.push({ x: pts[2].x - u2x * t2 - n2x * halfW, y: pts[2].y - u2y * t2 - n2y * halfW });

      return { left, right };
    };

    const { left: cornerLeft, right: cornerRight } = buildMiteredEdges();

    // Sample points along the clean mitered edges for cracks & chips
    const samples = [];
    const leftEdge = [];
    const rightEdge = [];
    const segSteps = 12;
    const numSegs = pts.length - 1;
    for (let s = 0; s < numSegs; s++) {
      const a = pts[s], b = pts[s + 1];
      const lA = s === 0 ? { x: a.x, y: a.y, nx: cornerLeft[0].nx, ny: cornerLeft[0].ny } : cornerLeft[s];
      const lB = s === numSegs - 1 ? { x: b.x, y: b.y, nx: cornerLeft[cornerLeft.length - 1].nx, ny: cornerLeft[cornerLeft.length - 1].ny } : cornerLeft[s + 1];
      const rA = s === 0 ? { x: a.x, y: a.y } : cornerRight[s];
      const rB = s === numSegs - 1 ? { x: b.x, y: b.y } : cornerRight[s + 1];
      for (let i = 0; i <= segSteps; i++) {
        if (s > 0 && i === 0) continue;
        const u = i / segSteps;
        samples.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
        leftEdge.push({ x: lA.x + (lB.x - lA.x) * u, y: lA.y + (lB.y - lA.y) * u, nx: lA.nx, ny: lA.ny });
        rightEdge.push({ x: rA.x + (rB.x - rA.x) * u, y: rA.y + (rB.y - rA.y) * u });
      }
    }

    const traceChiseledPolygon = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < cornerLeft.length; i++) {
        ctx.lineTo(cornerLeft[i].x, cornerLeft[i].y);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      for (let i = cornerRight.length - 1; i >= 0; i--) {
        ctx.lineTo(cornerRight[i].x, cornerRight[i].y);
      }
      ctx.closePath();
    };

    const seedBase = Math.round(pts[0].x * 13 + pts[0].y * 31 + pts[pts.length - 1].x * 7);
    const rand = (n) => {
      const x = Math.sin(seedBase + n * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };

    // 1. Overlapping multi-tone glacial ice gradients clipped to the wall silhouette
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 3;
    ctx.save();
    traceChiseledPolygon();
    ctx.clip();

    // Base deep-blue ice fill
    const baseGrad = ctx.createLinearGradient(pts[0].x, pts[0].y - baseThickness, pts[pts.length - 1].x, pts[pts.length - 1].y + baseThickness);
    baseGrad.addColorStop(0, 'rgba(38, 96, 152, 0.94)');
    baseGrad.addColorStop(0.5, 'rgba(68, 136, 192, 0.90)');
    baseGrad.addColorStop(1, 'rgba(24, 68, 114, 0.95)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    // Overlapping seeded radial color patches for rich natural ice variation
    const patchColors = [
      ['rgba(128, 192, 236, 0.55)', 'rgba(128, 192, 236, 0)'],
      ['rgba(22, 62, 108, 0.60)', 'rgba(22, 62, 108, 0)'],
      ['rgba(170, 218, 246, 0.48)', 'rgba(170, 218, 246, 0)'],
      ['rgba(44, 108, 168, 0.52)', 'rgba(44, 108, 168, 0)']
    ];
    for (let pIdx = 0; pIdx < 4; pIdx++) {
      const sIdx = Math.floor(rand(80 + pIdx * 3) * (samples.length - 1));
      const sp = samples[sIdx];
      const rad = CS * (0.45 + rand(81 + pIdx * 3) * 0.65);
      const rg = ctx.createRadialGradient(
        sp.x + (rand(82 + pIdx * 3) - 0.5) * 14,
        sp.y + (rand(83 + pIdx * 3) - 0.5) * 14,
        2,
        sp.x,
        sp.y,
        rad
      );
      rg.addColorStop(0, patchColors[pIdx][0]);
      rg.addColorStop(1, patchColors[pIdx][1]);
      ctx.fillStyle = rg;
      ctx.fillRect(sp.x - rad, sp.y - rad, rad * 2, rad * 2);
    }
    ctx.restore();

    // 2. Sharp faceted highlight along upper-left edge for hardness
    ctx.strokeStyle = 'rgba(196, 230, 252, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < cornerLeft.length; i++) {
      ctx.lineTo(cornerLeft[i].x, cornerLeft[i].y);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();

    // 3. Crisp dark-glacial outer rim for sharp silhouette
    ctx.strokeStyle = 'rgba(14, 38, 68, 0.92)';
    ctx.lineWidth = 1.8;
    traceChiseledPolygon();
    ctx.stroke();

    // 4. Sharp, straight internal ice fractures (more cracks as it melts)
    const elapsed = Math.max(0, maxDur - dur);
    const totalCracks = Math.min(16, 4 + Math.floor(elapsed * 2.0));
    ctx.lineCap = 'butt';
    for (let k = 0; k < totalCracks; k++) {
      const idx = Math.max(2, Math.min(samples.length - 3, Math.floor(rand(k * 3 + 1) * (samples.length - 4)) + 2));
      const s = samples[idx];
      const side = rand(k * 3 + 2) > 0.5 ? 1 : -1;
      const edge = side > 0 ? leftEdge[idx] : rightEdge[idx];
      const nextS = samples[Math.min(samples.length - 1, idx + 1)];
      const tanX = nextS.x - s.x;
      const tanY = nextS.y - s.y;
      const shift = (rand(k * 3 + 3) - 0.5) * 1.4;
      const startX = s.x + (rand(k * 3 + 4) - 0.5) * 3;
      const startY = s.y + (rand(k * 3 + 5) - 0.5) * 3;
      const endX = edge.x * 0.82 + s.x * 0.18 + tanX * shift;
      const endY = edge.y * 0.82 + s.y * 0.18 + tanY * shift;
      ctx.strokeStyle = dur <= 2 ? 'rgba(182, 224, 250, 0.68)' : 'rgba(156, 208, 244, 0.44)';
      ctx.lineWidth = dur <= 2 ? 1.25 : 1.0;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }

    // 5. Little in-place shatter chips when 1-2 turns of life remain
    if (dur <= 2) {
      const chipCount = dur <= 1 ? 8 : 5;
      for (let c = 0; c < chipCount; c++) {
        const idx = Math.max(1, Math.min(samples.length - 2, Math.floor(rand(c * 5 + 20) * (samples.length - 2)) + 1));
        const side = rand(c * 5 + 21) > 0.5 ? 1 : -1;
        const edge = side > 0 ? leftEdge[idx] : rightEdge[idx];
        const nx = leftEdge[idx].nx;
        const ny = leftEdge[idx].ny;
        const outDist = (dur <= 1 ? 6 : 3.5) + rand(c * 5 + 22) * 5;
        const cx = edge.x + nx * side * outDist;
        const cy = edge.y + ny * side * outDist;
        const chipSize = 2.2 + rand(c * 5 + 23) * 2.5;
        const rot = rand(c * 5 + 24) * Math.PI;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(92, 160, 212, 0.85)';
        ctx.strokeStyle = 'rgba(16, 42, 74, 0.8)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, -chipSize);
        ctx.lineTo(chipSize * 0.8, chipSize * 0.7);
        ctx.lineTo(-chipSize * 0.7, chipSize * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  });
}
