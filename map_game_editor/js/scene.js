// ── Scene / Camera / Renderer ─────────────────────────────────────────
const scene    = new THREE.Scene();
scene.background = new THREE.Color(0x2a2a35);
const camera   = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
camera.position.set(0, 8, 14);
camera.lookAt(0, 0, 0);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
const raycaster = new THREE.Raycaster();

scene.add(new THREE.GridHelper(60, 60, 0x444444, 0x333333));

// ── Lights ────────────────────────────────────────────────────────────
const LIGHTS = {
  flat: [],
  outdoor: (() => {
    const a = new THREE.AmbientLight(0x87ceeb, 0.55);
    const d = new THREE.DirectionalLight(0xfff4e0, 1.8); d.position.set(6, 10, 4);
    return [a, d];
  })(),
  indoor: (() => {
    const a = new THREE.AmbientLight(0xff8844, 0.35);
    const p1 = new THREE.PointLight(0xffcc66, 2.5, 35); p1.position.set(0, 9, 0);
    const p2 = new THREE.PointLight(0x4466ff, 1.2, 20); p2.position.set(-7, 3, -7);
    return [a, p1, p2];
  })(),
  dramatic: (() => {
    const a = new THREE.AmbientLight(0x111133, 0.12);
    const d = new THREE.DirectionalLight(0xffffff, 3.5); d.position.set(-4, 3, 2);
    return [a, d];
  })(),
};
const activeLights = [];

function setLightMode(el) {
  document.querySelectorAll('.light-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
  const mode = el.dataset.lm;
  activeLights.forEach(l => scene.remove(l));
  activeLights.length = 0;
  LIGHTS[mode].forEach(l => { scene.add(l); activeLights.push(l); });
  curLightMode = mode;
  const needsLambert = mode !== 'flat';
  objects.forEach(obj => {
    const col = obj.color;
    obj.mesh.material.dispose();
    obj.mesh.material = needsLambert
      ? new THREE.MeshLambertMaterial({ color: col })
      : new THREE.MeshBasicMaterial({ color: col });
  });
}

function toggleSnap(el) {
  snapGrid = !snapGrid;
  el.textContent = snapGrid ? '0.5 grid ON' : 'Grid OFF';
  el.classList.toggle('on', snapGrid);
}

// ── Ground plane (invisible raycasting target) ────────────────────────
const groundPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
);
groundPlane.rotation.x = -Math.PI / 2;
scene.add(groundPlane);

// ── Ghost preview ─────────────────────────────────────────────────────
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x4488ff, transparent: true, opacity: 0.4 });
const ghost    = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ghostMat);
ghost.visible  = false;
scene.add(ghost);

// ── Axis gizmo canvas (declared here so resize() can reference it) ────
const gizmoCanvas = document.getElementById('gizmo');
const gizmoCtx    = gizmoCanvas.getContext('2d');

// ── Resize ────────────────────────────────────────────────────────────
function resize() {
  const lw = document.getElementById('panel').style.display === 'none' ? 0 : 240;
  const rw = document.getElementById('right-panel').style.display === 'none' ? 0 : 200;
  const w  = innerWidth - lw - rw, h = innerHeight;
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  gizmoCanvas.style.right = (rw + 12) + 'px';
}
addEventListener('resize', resize); resize();

// ── Geometry factory ──────────────────────────────────────────────────
function makeStarShape(outer, inner, pts) {
  const s = new THREE.Shape();
  for (let i = 0; i < pts * 2; i++) {
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
            : s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

function makeGeo(shape, sx, sy, sz) {
  const rx = sx / 2, ry = sy / 2, rz = sz / 2;
  switch (shape) {
    case 'cube':     return new THREE.BoxGeometry(sx, sy, sz);
    case 'sphere':   return new THREE.SphereGeometry(Math.min(rx, ry, rz), 24, 16);
    case 'cylinder': return new THREE.CylinderGeometry(rx, rx, sy, 32);
    case 'cone':     return new THREE.ConeGeometry(rx, sy, 32);
    case 'torus':    return new THREE.TorusGeometry(rx, Math.min(ry, rz) * 0.4, 12, 48);
    case 'triangle': return new THREE.CylinderGeometry(0, rx, sy, 3);
    case 'star': {
      const g = new THREE.ExtrudeGeometry(makeStarShape(rx, rx * 0.4, 5), { depth: sy, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -sy / 2, 0);
      return g;
    }
    case 'circle':
      return new THREE.CylinderGeometry(Math.max(rx, rz), Math.max(rx, rz), sy, 48);
    case 'quadsphere': {
      const segs = 10;
      const g = new THREE.BoxGeometry(sx, sy, sz, segs, segs, segs);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i) / (sx / 2);
        const ny = pos.getY(i) / (sy / 2);
        const nz = pos.getZ(i) / (sz / 2);
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        pos.setXYZ(i, (nx / len) * (sx / 2), (ny / len) * (sy / 2), (nz / len) * (sz / 2));
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      return g;
    }
    default: return new THREE.BoxGeometry(sx, sy, sz);
  }
}

// ── Per-mesh selection outlines ───────────────────────────────────────
function addOutline(mesh) {
  if (mesh.userData.outline) return;
  const threshold = mesh.userData.shape === 'quadsphere' ? 1 : 15;
  const edges   = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const outline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x44aaff }));
  outline.userData.isOutline = true;
  mesh.add(outline);
  mesh.userData.outline = outline;
}

function removeOutlineFromMesh(mesh) {
  if (mesh.userData.outline) {
    mesh.remove(mesh.userData.outline);
    mesh.userData.outline.geometry.dispose();
    mesh.userData.outline = null;
  }
}

function refreshOutline(mesh) {
  if (!mesh.userData.outline) return;
  removeOutlineFromMesh(mesh);
  addOutline(mesh);
}

function clearAllOutlines() {
  objects.forEach(o => removeOutlineFromMesh(o.mesh));
}

// ── Ghost sync / update ───────────────────────────────────────────────
function syncGhost() {
  const sx = parseFloat(document.getElementById('i-sx').value) || 1;
  const sy = parseFloat(document.getElementById('i-sy').value) || 1;
  const sz = parseFloat(document.getElementById('i-sz').value) || 1;
  ghost.geometry.dispose();
  ghost.geometry = makeGeo(curShape, sx, sy, sz);
}

function updateGhost(e) {
  if (!placing) { ghost.visible = false; return; }
  raycaster.setFromCamera(getNDC(e), camera);
  const hits = raycaster.intersectObject(groundPlane);
  if (hits.length) {
    const p  = hits[0].point;
    const sy = parseFloat(document.getElementById('i-sy').value) || 1;
    ghost.position.set(snap(p.x), sy / 2, snap(p.z));
    ghost.visible = true;
  }
}

// ── Label helpers ─────────────────────────────────────────────────────
function toggleNames(el) {
  showNames = !showNames;
  el.textContent = showNames ? 'Show Names' : 'Names OFF';
  el.classList.toggle('on', showNames);
  objects.forEach(obj => {
    const lbl = obj.mesh.children.find(c => c.material?.map);
    if (lbl) lbl.visible = showNames;
  });
}

function updateLabel(obj) {
  const lbl = obj.mesh.children.find(c => c.material?.map);
  if (!lbl) return;
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(obj.name, 128, 38);
  lbl.material.map.dispose();
  lbl.material.map = new THREE.CanvasTexture(cv);
  lbl.material.needsUpdate = true;
}

// ── Axis gizmo draw ───────────────────────────────────────────────────
function drawGizmo() {
  const c = gizmoCtx, w = 90, h = 90, cx = 45, cy = 45, len = 30;
  c.clearRect(0, 0, w, h);

  // Use the camera's actual view matrix — guaranteed to match the rendered scene
  const m = camera.matrixWorldInverse.elements;
  function proj(vx, vy, vz) {
    return {
      x: m[0]*vx + m[4]*vy + m[8]*vz,   // camera right
      y: m[1]*vx + m[5]*vy + m[9]*vz    // camera up
    };
  }

  // axes: [world vector, label, positive color, negative color]
  const axes = [
    [[ 1, 0, 0], 'X', '#ff4444', '#882222'],
    [[ 0, 0, 1], 'Y', '#44ff44', '#226622'],  // display Y = Three.js Z
    [[ 0, 1, 0], 'Z', '#4488ff', '#224488'],  // display Z = Three.js Y (height)
  ];

  // sort: far axes (pointing away) first, near axes (toward camera) last/on top
  const sorted = axes.map(([v, lbl, col, dim]) => {
    const p = proj(v[0], v[1], v[2]);
    const depth = -(m[2]*v[0] + m[6]*v[1] + m[10]*v[2]); // positive = toward camera
    return { p, lbl, col, dim, depth };
  }).sort((a, b) => a.depth - b.depth);

  sorted.forEach(({ p, lbl, col, dim }) => {
    const ex =  cx + p.x * len;
    const ey =  cy - p.y * len;  // canvas Y is flipped
    const nx =  cx - p.x * len * 0.5;
    const ny =  cy + p.y * len * 0.5;

    // negative arm (dimmed, no label)
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(nx, ny);
    c.strokeStyle = dim; c.lineWidth = 1.5; c.stroke();

    // positive arm
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(ex, ey);
    c.strokeStyle = col; c.lineWidth = 2.5; c.stroke();

    // dot at tip
    c.beginPath(); c.arc(ex, ey, 4, 0, Math.PI * 2);
    c.fillStyle = col; c.fill();

    // label
    c.fillStyle = col; c.font = 'bold 11px system-ui';
    c.textAlign = p.x > 0 ? 'left' : p.x < -0.1 ? 'right' : 'center';
    c.textBaseline = p.y > 0.1 ? 'bottom' : p.y < -0.1 ? 'top' : 'middle';
    c.fillText(lbl, ex + (p.x > 0 ? 5 : p.x < -0.1 ? -5 : 0), ey + (p.y > 0.1 ? -5 : p.y < -0.1 ? 5 : 0));
  });

  // center dot
  c.beginPath(); c.arc(cx, cy, 3, 0, Math.PI * 2);
  c.fillStyle = '#888'; c.fill();
}

// ── Animate loop ──────────────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);
  camera.position.x = target.x + Math.sin(yaw) * Math.cos(pitch) * radius;
  camera.position.y = target.y + Math.sin(pitch) * radius;
  camera.position.z = target.z + Math.cos(yaw) * Math.cos(pitch) * radius;
  camera.lookAt(target);
  renderer.render(scene, camera);
  drawGizmo();
}
animate();
