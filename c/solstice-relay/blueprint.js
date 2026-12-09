import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

function same3(a, b) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if ((a[r][c] ? 1 : 0) !== (b[r][c] ? 1 : 0)) return false;
    }
  }
  return true;
}

const ctx = await createMissionContext({
  slug: 'solstice-relay',
  node: 'blueprint',
  entryLabel: 'Solar Map',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), '3D Isometric Core Blueprint Vault', 360);

  const spec = ctx.data.spec || {};
  const targetFront = spec.frontXZ || [[0,0,0],[0,0,0],[0,0,0]];
  const targetRight = spec.rightYZ || [[0,0,0],[0,0,0],[0,0,0]];

  // voxels[z][y][x] in {0, 1}
  const voxels = Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => [0, 0, 0])
  );

  let yawDeg = 38;
  let pitchDeg = 30;

  const isoCanvas = document.getElementById('iso-canvas');
  const ig = isoCanvas.getContext('2d');
  const slYaw = document.getElementById('sl-yaw');
  const slPitch = document.getElementById('sl-pitch');
  const hudYaw = document.getElementById('hud-yaw');
  const hudPitch = document.getElementById('hud-pitch');
  const hudTotal = document.getElementById('hud-total-voxels');
  const hudMasses = document.getElementById('hud-layer-masses');
  const layersMount = document.getElementById('voxel-layers-mount');

  // Render static target Front XZ & Right YZ mini grids (top visual row = z=2, bottom = z=0)
  function fillStaticMiniGrid(elId, mat) {
    const el = document.getElementById(elId);
    el.innerHTML = '';
    for (let z = 2; z >= 0; z--) {
      for (let c = 0; c < 3; c++) {
        const cell = document.createElement('div');
        cell.className = `sr-mini-cell${mat[z][c] ? ' is-on' : ''}`;
        el.appendChild(cell);
      }
    }
  }
  fillStaticMiniGrid('target-front-grid', targetFront);
  fillStaticMiniGrid('target-right-grid', targetRight);

  // Build live top mini grid cells (y=0..2 top-to-bottom, x=0..2 left-to-right)
  const liveTopCells = [];
  const liveTopEl = document.getElementById('live-top-grid');
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) {
      const cell = document.createElement('div');
      cell.className = 'sr-mini-cell';
      liveTopEl.appendChild(cell);
      liveTopCells.push({ y, x, el: cell });
    }
  }

  // Build interactive Z0, Z1, Z2 layer editors
  const layerBtns = Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => [null, null, null])
  );
  const layerCountEls = [];

  for (let z = 0; z < 3; z++) {
    const box = document.createElement('div');
    box.className = 'sr-layer-box';
    const title = document.createElement('div');
    title.className = 'font-mono ice';
    title.style.fontSize = '0.72rem';
    title.innerHTML = `LAYER Z${z} · <span id="lbl-z-${z}" class="amber">0</span>`;
    box.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'sr-voxel-grid';
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sr-voxel-btn';
        btn.textContent = `${x},${y}`;
        btn.addEventListener('click', () => {
          voxels[z][y][x] ^= 1;
          soundFX.click?.();
          syncAll();
        });
        grid.appendChild(btn);
        layerBtns[z][y][x] = btn;
      }
    }
    box.appendChild(grid);
    layersMount.appendChild(box);
    layerCountEls.push(title.querySelector('span'));
  }

  function project3D(px, py, pz) {
    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;
    // Center around (1.5, 1.5, 1.5)
    const x = px - 1.5;
    const y = py - 1.5;
    const z = pz - 1.5;

    const rx = x * Math.cos(yaw) - y * Math.sin(yaw);
    const ry = x * Math.sin(yaw) + y * Math.cos(yaw);
    const rz = z;

    const sx = rx;
    const sy = ry * Math.sin(pitch) - rz * Math.cos(pitch);
    const depth = ry * Math.cos(pitch) + rz * Math.sin(pitch);

    const scale = 54;
    return {
      x: isoCanvas.width * 0.5 + sx * scale,
      y: isoCanvas.height * 0.52 + sy * scale,
      depth,
    };
  }

  function drawCube(cx, cy, cz) {
    const pad = 0.06;
    const x0 = cx + pad, x1 = cx + 1 - pad;
    const y0 = cy + pad, y1 = cy + 1 - pad;
    const z0 = cz + pad, z1 = cz + 1 - pad;

    const verts = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ].map(([vx, vy, vz]) => project3D(vx, vy, vz));

    const faces = [
      { idx: [4, 5, 6, 7], color: '#8BE8D0', shade: 1.0 }, // Top (+Z)
      { idx: [0, 3, 2, 1], color: '#244052', shade: 0.4 }, // Bottom (-Z)
      { idx: [3, 2, 6, 7], color: '#58A8BE', shade: 0.8 }, // +Y
      { idx: [0, 1, 5, 4], color: '#468BA3', shade: 0.7 }, // -Y
      { idx: [1, 2, 6, 5], color: '#39748A', shade: 0.65 }, // +X
      { idx: [0, 4, 7, 3], color: '#2D5E72', shade: 0.55 }, // -X
    ];

    const sortedFaces = faces
      .map((f) => ({
        ...f,
        avgDepth: f.idx.reduce((s, vi) => s + verts[vi].depth, 0) / 4,
      }))
      .sort((a, b) => a.avgDepth - b.avgDepth);

    // Draw the 3 front-most visible faces
    for (let i = 3; i < 6; i++) {
      const f = sortedFaces[i];
      ig.beginPath();
      f.idx.forEach((vi, k) => {
        if (k === 0) ig.moveTo(verts[vi].x, verts[vi].y);
        else ig.lineTo(verts[vi].x, verts[vi].y);
      });
      ig.closePath();
      ig.fillStyle = f.color;
      ig.fill();
      ig.strokeStyle = 'rgba(6, 10, 15, 0.78)';
      ig.lineWidth = 1;
      ig.stroke();
    }
  }

  function renderIso() {
    hudYaw.textContent = `${yawDeg}°`;
    hudPitch.textContent = `${pitchDeg}°`;

    ig.fillStyle = '#03060a';
    ig.fillRect(0, 0, isoCanvas.width, isoCanvas.height);

    // Subtle 3x3x3 containment cage wireframe
    const cageVerts = [
      [0,0,0],[3,0,0],[3,3,0],[0,3,0],
      [0,0,3],[3,0,3],[3,3,3],[0,3,3],
    ].map(([vx, vy, vz]) => project3D(vx, vy, vz));
    const cageEdges = [
      [0,1],[1,2],[2,3],[3,0],
      [4,5],[5,6],[6,7],[7,4],
      [0,4],[1,5],[2,6],[3,7],
    ];
    ig.strokeStyle = 'rgba(134, 190, 206, 0.22)';
    ig.lineWidth = 1;
    for (const [a, b] of cageEdges) {
      ig.beginPath();
      ig.moveTo(cageVerts[a].x, cageVerts[a].y);
      ig.lineTo(cageVerts[b].x, cageVerts[b].y);
      ig.stroke();
    }

    // Collect filled cubes and painter-sort back-to-front by center depth
    const filled = [];
    for (let z = 0; z < 3; z++) {
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          if (voxels[z][y][x]) {
            const p = project3D(x + 0.5, y + 0.5, z + 0.5);
            filled.push({ x, y, z, depth: p.depth });
          }
        }
      }
    }
    filled.sort((a, b) => a.depth - b.depth);
    for (const c of filled) drawCube(c.x, c.y, c.z);

    // Axis labels
    ig.font = '600 10px "IBM Plex Mono", monospace';
    ig.fillStyle = '#F0B45A';
    const pxLabel = project3D(3.35, 0, 0);
    const pyLabel = project3D(0, 3.35, 0);
    const pzLabel = project3D(0, 0, 3.35);
    ig.fillText('+X', pxLabel.x, pxLabel.y);
    ig.fillText('+Y', pyLabel.x, pyLabel.y);
    ig.fillText('+Z', pzLabel.x, pzLabel.y);
  }

  function syncAll() {
    const front = Array.from({ length: 3 }, () => [0, 0, 0]);
    const right = Array.from({ length: 3 }, () => [0, 0, 0]);
    const top = Array.from({ length: 3 }, () => [0, 0, 0]);
    const masses = [0, 0, 0];
    let total = 0;

    for (let z = 0; z < 3; z++) {
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          const on = voxels[z][y][x] === 1;
          layerBtns[z][y][x].classList.toggle('is-filled', on);
          if (on) {
            front[z][x] = 1;
            right[z][y] = 1;
            top[y][x] = 1;
            masses[z] += 1;
            total += 1;
          }
        }
      }
      layerCountEls[z].textContent = String(masses[z]);
    }

    hudTotal.textContent = String(total);
    hudMasses.textContent = masses.join(' / ');

    const frontMatch = same3(front, targetFront);
    const rightMatch = same3(right, targetRight);
    document.getElementById('card-proj-front').classList.toggle('is-match', frontMatch);
    document.getElementById('status-front').textContent = frontMatch ? 'MATCHED ✓' : 'MISMATCH';
    document.getElementById('card-proj-right').classList.toggle('is-match', rightMatch);
    document.getElementById('status-right').textContent = rightMatch ? 'MATCHED ✓' : 'MISMATCH';

    for (const item of liveTopCells) {
      item.el.classList.toggle('is-on', top[item.y][item.x] === 1);
    }

    renderIso();
  }

  slYaw.addEventListener('input', () => {
    yawDeg = Number(slYaw.value);
    renderIso();
  });

  slPitch.addEventListener('input', () => {
    pitchDeg = Number(slPitch.value);
    renderIso();
  });

  document.getElementById('btn-clear-voxels').addEventListener('click', () => {
    for (let z = 0; z < 3; z++) {
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) voxels[z][y][x] = 0;
      }
    }
    soundFX.click?.();
    syncAll();
  });

  syncAll();

  document.getElementById('blueprint-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/solstice-relay?node=blueprint', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { voxels },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }

      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      soundFX.flagCorrect();
      triggerFlagBurst(btn, true);
      document.getElementById('direct-flag-input').value = res.flag;

      document.getElementById('flag-reveal-mount').innerHTML = `
        <div class="flag-reveal-box">
          <div class="font-mono gold" style="font-size:0.78rem;letter-spacing:0.18em">UNIQUE TEAM-BOUND FLAG</div>
          <div class="flag-reveal-code">${escapeHtml(res.flag)}</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button type="button" id="btn-instant-submit" class="cf-btn cf-ice-btn">Submit Flag Now →</button>
            <button type="button" id="btn-copy-flag" class="cf-btn cf-solid">Copy Flag</button>
          </div>
        </div>
      `;

      document.getElementById('btn-copy-flag').addEventListener('click', () => {
        navigator.clipboard?.writeText(res.flag);
        showToast({ title: 'COPIED', message: res.flag, severity: 'info' });
      });
      document.getElementById('btn-instant-submit').addEventListener('click', (e2) => {
        ctx.submitFlag(res.flag, e2.currentTarget);
      });
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
