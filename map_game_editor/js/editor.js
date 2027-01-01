// ── Scene setup ───────────────────────────────────────────────────────
const scene  = new THREE.Scene();
scene.background = new THREE.Color(0x2a2a35);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
camera.position.set(0, 8, 14);
camera.lookAt(0, 0, 0);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });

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
let curLightMode = 'flat';
const activeLights = [];

let snapGrid = true;
function snap(v) { return snapGrid ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100; }
function toggleSnap(el) {
  snapGrid = !snapGrid;
  el.textContent = snapGrid ? '0.5 grid ON' : 'Grid OFF';
  el.classList.toggle('on', snapGrid);
}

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

const groundPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
);
groundPlane.rotation.x = -Math.PI / 2;
scene.add(groundPlane);

const ghostMat = new THREE.MeshBasicMaterial({ color: 0x4488ff, transparent: true, opacity: 0.4 });
const ghost    = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), ghostMat);
ghost.visible  = false;
scene.add(ghost);

// ── Resize ────────────────────────────────────────────────────────────
function resize() {
  const lw = document.getElementById('panel').style.display === 'none' ? 0 : 240;
  const rw = document.getElementById('right-panel').style.display === 'none' ? 0 : 200;
  const w = innerWidth - lw - rw, h = innerHeight;
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ── Camera orbit ──────────────────────────────────────────────────────
let yaw = 0.3, pitch = 0.5, radius = 18;
let rmb = false, panning = false, lastX = 0, lastY = 0;
const target = new THREE.Vector3(0, 0, 0);

// ── Drag / selection state ────────────────────────────────────────────
let isDragging = false, dragObj = null, didDrag = false;
const dragPlane  = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const dragHit    = new THREE.Vector3();
const dragOffset = new THREE.Vector3();

// Box selection state
let boxSelMode = null;  // 'add' | 'subtract' | null
let boxStart   = null;  // {x, y}

// ── Blender-style edit modes ──────────────────────────────────────────
let editMode = null;   // 'grab' | 'scale' | null
let editAxis = null;   // 'x' | 'y' | 'z' | null
let editOrig = {};
let editStartDist = 1;
let lastMouseX = 0, lastMouseY = 0;

function setHint(txt) { document.getElementById('hint').textContent = txt; }
const DEFAULT_HINT = 'คลิกพื้น=วาง | ลาก=ย้าย | Shift+ลาก=เลือก | Ctrl+ลาก=ยกเลิก | G=Grab S=Scale | กลาง=หมุน Shift+กลาง=แพน | Ctrl+E=ช่วยเหลือ';

// ── Show/hide labels ─────────────────────────────────────────────────
let showNames = true;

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
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0,0,256,64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(obj.name, 128, 38);
  lbl.material.map.dispose();
  lbl.material.map = new THREE.CanvasTexture(cv);
  lbl.material.needsUpdate = true;
}

// ── Rename ────────────────────────────────────────────────────────────
let renamingObj = null;

function startRename(obj, evt) {
  if (evt) evt.stopPropagation();
  if (!obj) return;
  selectObj(obj);
  renamingObj = obj;
  const popup = document.getElementById('rename-popup');
  const input = document.getElementById('rename-input');
  input.value = obj.name;
  const mx = lastMouseX || innerWidth / 2;
  const my = lastMouseY || innerHeight / 2;
  popup.style.left = Math.min(mx, innerWidth - 300) + 'px';
  popup.style.top  = Math.max(my - 40, 8) + 'px';
  popup.classList.add('show');
  requestAnimationFrame(() => { input.focus(); input.select(); });
}

function confirmRename() {
  if (!renamingObj) return;
  const newName = document.getElementById('rename-input').value.trim();
  if (newName) {
    renamingObj.name = newName;
    updateLabel(renamingObj);
    if (selected === renamingObj) {
      document.getElementById('sel-name').textContent = newName;
      updateSelHeader(renamingObj);
    }
    renderList();
  }
  closeRename();
}

function closeRename() {
  document.getElementById('rename-popup').classList.remove('show');
  renamingObj = null;
}

function handleRenameKey(e) {
  e.stopPropagation();
  if (e.key === 'Enter')  confirmRename();
  if (e.key === 'Escape') closeRename();
}

// ── Popup menus ───────────────────────────────────────────────────────
let awaitingDelete = false;

function showAddMenu(px, py) {
  const m = document.getElementById('add-menu');
  m.style.left = px + 'px'; m.style.top = py + 'px';
  m.classList.add('show');
  const r = m.getBoundingClientRect();
  if (r.right  > innerWidth)  m.style.left = (px - r.width)  + 'px';
  if (r.bottom > innerHeight) m.style.top  = (py - r.height) + 'px';
}

function menuAdd(shape) {
  closeMenus();
  document.querySelectorAll('.shape-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.shape === shape);
  });
  curShape = shape;
  document.getElementById('glb-row').style.display = shape === 'glb' ? 'block' : 'none';
  document.getElementById('i-name').value = SHAPE_DEFAULT[shape] || 'Object';
  syncGhost();
  addObject();
}

function askDelete() {
  if (!selected) return;
  awaitingDelete = true;
  const d = document.getElementById('del-confirm');
  const n = selectedSet.size > 1 ? `${selectedSet.size} objects` : selected.name;
  document.getElementById('del-name').textContent = n;
  d.style.left = (lastMouseX + 12) + 'px';
  d.style.top  = (lastMouseY - 20) + 'px';
  d.classList.add('show');
  setHint(`Delete ${n}?  D / Enter = yes   Esc = no`);
}

function closeMenus() {
  document.getElementById('add-menu').classList.remove('show');
  document.getElementById('del-confirm').classList.remove('show');
  awaitingDelete = false;
  if (!editMode) setHint(DEFAULT_HINT);
}

// ── Ctrl+E command list ───────────────────────────────────────────────
function toggleCmdList() {
  document.getElementById('cmd-list').classList.toggle('show');
}

// ── Blender-style edit modes ──────────────────────────────────────────
function startEdit(mode) {
  if (!selected) return;
  editMode = mode; editAxis = null;
  editOrig = { x: selected.x, y: selected.y, z: selected.z,
               sx: selected.sx, sy: selected.sy, sz: selected.sz };
  if (mode === 'scale') {
    const rect = renderer.domElement.getBoundingClientRect();
    editStartDist = Math.max(30, Math.hypot(
      lastMouseX - (rect.left + rect.width / 2),
      lastMouseY - (rect.top  + rect.height / 2)
    ));
  }
  showEditHint();
}

function showEditHint() {
  const axisLabel = editAxis ? ` [${editAxis.toUpperCase()}]` : '';
  setHint(`${editMode === 'grab' ? 'G Grab' : 'S Scale'}${axisLabel} — X/Y/Z lock axis — LMB/Enter confirm — Esc cancel`);
}

function confirmEdit() {
  if (editMode === 'scale') {
    selected.mesh.scale.set(1,1,1);
    // rebuild geometry from final sx/sy/sz
    selected.mesh.geometry.dispose();
    selected.mesh.geometry = makeGeo(selected.shape, selected.sx, selected.sy, selected.sz);
    refreshOutline(selected.mesh);
  }
  editMode = null; editAxis = null;
  syncPanelFromObj(selected);
  setHint(DEFAULT_HINT);
}

function cancelEdit() {
  if (!selected) return;
  Object.assign(selected, editOrig);
  selected.mesh.position.set(selected.x, selected.z + selected.sy/2, selected.y);
  if (editMode === 'scale') {
    selected.mesh.scale.set(1,1,1);
    selected.mesh.geometry.dispose();
    selected.mesh.geometry = makeGeo(selected.shape, selected.sx, selected.sy, selected.sz);
    refreshOutline(selected.mesh);
  }
  editMode = null; editAxis = null;
  syncPanelFromObj(selected);
  setHint(DEFAULT_HINT);
}

function syncPanelFromObj(obj) {
  document.getElementById('t-x').value  = obj.x;
  document.getElementById('t-y').value  = obj.y;
  document.getElementById('t-z').value  = obj.z;
  document.getElementById('t-sx').value = obj.sx;
  document.getElementById('t-sy').value = obj.sy;
  document.getElementById('t-sz').value = obj.sz;
}

// ── Mouse events ──────────────────────────────────────────────────────
renderer.domElement.addEventListener('mousedown', e => {
  if (e.button === 1) {
    if (e.shiftKey) { panning = true; }
    else            { rmb = true;     }
    lastX = e.clientX; lastY = e.clientY;
    e.preventDefault(); return;
  }
  if (e.button === 0 && !placing && !editMode) {
    // Box selection start
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      boxSelMode = (e.ctrlKey || e.metaKey) ? 'subtract' : 'add';
      boxStart   = { x: e.clientX, y: e.clientY };
      updateSelBox(e.clientX, e.clientY, e.clientX, e.clientY);
      e.preventDefault(); return;
    }
    // Regular drag / single click
    raycaster.setFromCamera(getMouseNDC(e), camera);
    const hits = raycaster.intersectObjects(objects.map(o => o.mesh), true);
    if (hits.length) {
      const obj = objects.find(o => o.mesh === hits[0].object || o.mesh === hits[0].object.parent);
      if (obj) {
        isDragging = true; dragObj = obj; didDrag = false;
        dragPlane.constant = 0;
        if (raycaster.ray.intersectPlane(dragPlane, dragHit))
          dragOffset.set(obj.x - dragHit.x, 0, obj.y - dragHit.z);
        renderer.domElement.style.cursor = 'grabbing';
        e.preventDefault();
      }
    }
  }
});

addEventListener('mouseup', e => {
  if (e.button === 1) { rmb = false; panning = false; return; }
  if (e.button === 0) {
    // Finish box selection
    if (boxSelMode) {
      finishBoxSelection(e.clientX, e.clientY);
      return;
    }
    if (isDragging) {
      if (!didDrag && dragObj) selectObj(dragObj);
      isDragging = false; dragObj = null;
      renderer.domElement.style.cursor = '';
    }
  }
});

addEventListener('mousemove', e => {
  lastMouseX = e.clientX; lastMouseY = e.clientY;

  if (rmb) {
    yaw   -= (e.clientX - lastX) * 0.005;
    pitch += (e.clientY - lastY) * 0.004;
    lastX = e.clientX; lastY = e.clientY;
  }
  if (panning) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    const panScale = radius * 0.002;
    const cRX = Math.cos(yaw), cRZ = -Math.sin(yaw);
    const cUX = -Math.sin(yaw) * Math.sin(pitch), cUY = Math.cos(pitch), cUZ = -Math.cos(yaw) * Math.sin(pitch);
    target.x += (-dx * cRX + dy * cUX) * panScale;
    target.y +=               dy * cUY  * panScale;
    target.z += (-dx * cRZ + dy * cUZ) * panScale;
    lastX = e.clientX; lastY = e.clientY;
  }

  // Box selection drag
  if (boxSelMode && boxStart) {
    updateSelBox(boxStart.x, boxStart.y, e.clientX, e.clientY);
    return;
  }

  // ── Blender edit mode live update ─────────────────────────────────
  if (editMode && selected) {
    const rect = renderer.domElement.getBoundingClientRect();
    const mdx = e.clientX - rect.left - rect.width/2;
    const mdy = e.clientY - rect.top  - rect.height/2;

    if (editMode === 'grab') {
      const rawDx = e.clientX - editOrig._mx;
      const rawDy = e.clientY - editOrig._my;
      // correct perspective scale: world units per pixel at this camera distance
      const canvasH = renderer.domElement.clientHeight || 600;
      const scale = (radius * 2 * Math.tan(Math.PI / 6)) / canvasH;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);

      if (!editAxis || editAxis === 'x' || editAxis === 'y') {
        selected.x = editOrig.x + (rawDx * rx + rawDy * fx) * scale;
        selected.y = editOrig.y + (rawDx * rz + rawDy * fz) * scale;
        selected.z = editOrig.z;
      }
      if (editAxis === 'x') { selected.y = editOrig.y; }
      if (editAxis === 'y') { selected.x = editOrig.x; }
      if (editAxis === 'z') {
        selected.x = editOrig.x; selected.y = editOrig.y;
        selected.z = editOrig.z - rawDy * scale;
      }
      selected.mesh.position.set(selected.x, selected.z + selected.sy/2, selected.y);
      syncPanelFromObj(selected);

    } else if (editMode === 'scale') {
      const dist = Math.hypot(mdx, mdy) || 0.01;
      const ratio = Math.max(0.01, dist / editStartDist);
      if (!editAxis || editAxis === 'x') selected.sx = Math.max(0.01, editOrig.sx * ratio);
      if (!editAxis || editAxis === 'y') selected.sy = Math.max(0.01, editOrig.sy * ratio);
      if (!editAxis || editAxis === 'z') selected.sz = Math.max(0.01, editOrig.sz * ratio);
      selected.mesh.scale.set(
        selected.sx / editOrig.sx,
        selected.sy / editOrig.sy,
        selected.sz / editOrig.sz
      );
      syncPanelFromObj(selected);
    }
    return;
  }

  if (isDragging && dragObj) {
    raycaster.setFromCamera(getMouseNDC(e), camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragHit)) {
      dragObj.x = snap(dragHit.x + dragOffset.x);
      dragObj.y = snap(dragHit.z + dragOffset.z);
      dragObj.mesh.position.set(dragObj.x, dragObj.z + dragObj.sy / 2, dragObj.y);
      if (selected === dragObj) {
        document.getElementById('t-x').value = dragObj.x;
        document.getElementById('t-y').value = dragObj.y;
      }
      didDrag = true;
    }
  } else {
    if (!placing && !isDragging) {
      raycaster.setFromCamera(getMouseNDC(e), camera);
      const hits = raycaster.intersectObjects(objects.map(o => o.mesh), true);
      renderer.domElement.style.cursor = hits.length ? 'grab' : '';
    }
  }
  updateGhost(e);
});

renderer.domElement.addEventListener('wheel', e => {
  radius = Math.max(3, Math.min(60, radius + e.deltaY * 0.03));
}, { passive: true });

// ── Data ──────────────────────────────────────────────────────────────
const objects   = [];
let   placing   = false;
let   selected  = null;
const selectedSet = new Set();
let   curShape  = 'cube';
const raycaster = new THREE.Raycaster();

function getMouseNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width)  * 2 - 1,
    -((e.clientY - rect.top)  / rect.height) * 2 + 1
  );
}

// ── Box selection helpers ─────────────────────────────────────────────
function updateSelBox(x1, y1, x2, y2) {
  const box = document.getElementById('sel-box');
  box.style.left   = Math.min(x1, x2) + 'px';
  box.style.top    = Math.min(y1, y2) + 'px';
  box.style.width  = Math.abs(x2 - x1) + 'px';
  box.style.height = Math.abs(y2 - y1) + 'px';
  box.style.display = 'block';
}

function hideSelBox() { document.getElementById('sel-box').style.display = 'none'; }

function finishBoxSelection(ex, ey) {
  hideSelBox();
  const x1 = Math.min(boxStart.x, ex), x2 = Math.max(boxStart.x, ex);
  const y1 = Math.min(boxStart.y, ey), y2 = Math.max(boxStart.y, ey);
  const mode = boxSelMode;
  boxSelMode = null; boxStart = null;

  if (x2 - x1 < 4 && y2 - y1 < 4) return; // too small — ignore accidental click

  const rect = renderer.domElement.getBoundingClientRect();
  const tmp  = new THREE.Vector3();

  objects.forEach(obj => {
    obj.mesh.getWorldPosition(tmp);
    const sv = tmp.clone().project(camera);
    const sx = (sv.x + 1) / 2 * rect.width + rect.left;
    const sy = (-sv.y + 1) / 2 * rect.height + rect.top;
    if (sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) {
      if (mode === 'add') {
        selectedSet.add(obj);
        addOutline(obj.mesh);
        selected = obj;
      } else {
        selectedSet.delete(obj);
        removeOutlineFromMesh(obj.mesh);
      }
    }
  });

  if (selectedSet.size === 0) { selected = null; }
  else if (!selectedSet.has(selected)) { selected = [...selectedSet].at(-1); }

  updateSelHeader(selected);
  const tf = document.getElementById('transform');
  if (selected) {
    document.getElementById('sel-name').textContent = selected.name;
    document.getElementById('t-color').value = '#' + selected.color.toString(16).padStart(6,'0');
    syncPanelFromObj(selected);
    tf.classList.add('show');
  } else {
    tf.classList.remove('show');
  }
  renderList();
}

// ── Geometry factory ──────────────────────────────────────────────────
function makeStarShape(outer, inner, pts) {
  const s = new THREE.Shape();
  for (let i = 0; i < pts * 2; i++) {
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    i === 0 ? s.moveTo(Math.cos(a)*r, Math.sin(a)*r)
            : s.lineTo(Math.cos(a)*r, Math.sin(a)*r);
  }
  s.closePath(); return s;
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
    case 'circle': return new THREE.CylinderGeometry(Math.max(rx, rz), Math.max(rx, rz), sy, 48);
    case 'quadsphere': {
      // Subdivided cube projected to sphere surface (like Blender "to sphere")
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

// ── Selection outlines (per-mesh) ─────────────────────────────────────
function addOutline(mesh) {
  if (mesh.userData.outline) return;
  const edges   = new THREE.EdgesGeometry(mesh.geometry);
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

// ── Auto-naming ───────────────────────────────────────────────────────
const SHAPE_DEFAULT = {
  cube:'Cube', sphere:'Sphere', cylinder:'Cylinder', cone:'Cone',
  torus:'Torus', star:'Star', triangle:'Prism', circle:'Circle', quadsphere:'QuadSphere', glb:'Object'
};
function autoName(base) {
  const names = objects.map(o => o.name);
  if (!names.includes(base)) return base;
  let i = 1;
  while (names.includes(`${base}.${String(i).padStart(3,'0')}`)) i++;
  return `${base}.${String(i).padStart(3,'0')}`;
}

// ── Shape picker ──────────────────────────────────────────────────────
function pickShape(el) {
  document.querySelectorAll('.shape-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
  curShape = el.dataset.shape;
  document.getElementById('glb-row').style.display = curShape === 'glb' ? 'block' : 'none';
  document.getElementById('i-name').value = SHAPE_DEFAULT[curShape] || 'Object';
  syncGhost();
}

// ── Ghost ─────────────────────────────────────────────────────────────
function syncGhost() {
  const sx = parseFloat(document.getElementById('i-sx').value) || 1;
  const sy = parseFloat(document.getElementById('i-sy').value) || 1;
  const sz = parseFloat(document.getElementById('i-sz').value) || 1;
  ghost.geometry.dispose();
  ghost.geometry = makeGeo(curShape, sx, sy, sz);
}

function updateGhost(e) {
  if (!placing) { ghost.visible = false; return; }
  raycaster.setFromCamera(getMouseNDC(e), camera);
  const hits = raycaster.intersectObject(groundPlane);
  if (hits.length) {
    const p  = hits[0].point;
    const sy = parseFloat(document.getElementById('i-sy').value) || 1;
    ghost.position.set(snap(p.x), sy/2, snap(p.z));
    ghost.visible = true;
  }
}

// ── Add / Spawn ───────────────────────────────────────────────────────
function addObject() {
  syncGhost();
  placing = true;
  setHint('คลิกพื้นเพื่อวางของ — กด Escape เพื่อยกเลิก');
}

function spawnAt(x, z) {
  const rawName  = document.getElementById('i-name').value.trim() || SHAPE_DEFAULT[curShape] || 'Object';
  const name     = autoName(rawName);
  const file     = document.getElementById('i-file').value || 'models/cube.glb';
  const colorHex = parseInt(document.getElementById('i-color').value.replace('#','0x'));
  const sx       = parseFloat(document.getElementById('i-sx').value) || 1;
  const sy       = parseFloat(document.getElementById('i-sy').value) || 1;
  const sz       = parseFloat(document.getElementById('i-sz').value) || 1;

  const mat = curLightMode !== 'flat'
    ? new THREE.MeshLambertMaterial({ color: colorHex })
    : new THREE.MeshBasicMaterial({ color: colorHex });
  const mesh = new THREE.Mesh(makeGeo(curShape, sx, sy, sz), mat);
  mesh.position.set(x, sy / 2, z);
  scene.add(mesh);

  // Label
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0,0,256,64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(name, 128, 38);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(sx * 1.4, sy * 0.35),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent:true, depthTest:false })
  );
  label.position.set(0, sy / 2 + 0.25, 0);
  label.rotation.x = -0.3;
  mesh.add(label);

  const obj = { name, file, shape: curShape, color: colorHex, sx, sy, sz, rx:0, ry:0, rz:0, x, y: z, z: 0, mesh };
  objects.push(obj);
  if (!showNames) { const lbl = mesh.children.find(ch => ch.material?.map); if (lbl) lbl.visible = false; }
  placing = false; ghost.visible = false;
  ghost.geometry.dispose(); ghost.geometry = new THREE.BoxGeometry(1,1,1);
  document.getElementById('i-name').value = SHAPE_DEFAULT[curShape] || 'Object';
  setHint(DEFAULT_HINT);
  renderList();
  selectObj(obj);
}

// ── Click handler ─────────────────────────────────────────────────────
renderer.domElement.addEventListener('click', e => {
  if (e.button !== 0 || rmb || boxSelMode) return;
  if (editMode) { confirmEdit(); return; }
  if (placing) {
    raycaster.setFromCamera(getMouseNDC(e), camera);
    const hits = raycaster.intersectObject(groundPlane);
    if (hits.length) { const p = hits[0].point; spawnAt(snap(p.x), snap(p.z)); }
    return;
  }
  if (!didDrag) {
    raycaster.setFromCamera(getMouseNDC(e), camera);
    const hits = raycaster.intersectObjects(objects.map(o => o.mesh), true);
    if (!hits.length) selectObj(null);
  }
});

// ── Keyboard shortcuts ────────────────────────────────────────────────
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();

  // axis lock in edit mode
  if (editMode && (k === 'x' || k === 'y' || k === 'z')) {
    editAxis = editAxis === k ? null : k;
    if (editMode === 'grab') Object.assign(selected, { x: editOrig.x, y: editOrig.y, z: editOrig.z });
    showEditHint(); return;
  }
  if (editMode && (e.key === 'Enter' || e.key === ' ')) { confirmEdit(); return; }
  if (editMode && e.key === 'Escape') { cancelEdit(); return; }

  // delete confirm
  if (awaitingDelete && (k === 'd' || e.key === 'Enter')) { closeMenus(); deleteSelected(); return; }
  if (awaitingDelete && e.key === 'Escape') { closeMenus(); return; }

  // Esc = close everything
  if (e.key === 'Escape') {
    closeMenus();
    placing = false; ghost.visible = false; selectObj(null); setHint(DEFAULT_HINT);
    document.getElementById('cmd-list').classList.remove('show');
    return;
  }

  // Ctrl+E = command list
  if (k === 'e' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggleCmdList(); return; }

  // N = toggle left panel, M = toggle right panel
  if (k === 'n' && !e.ctrlKey && !e.metaKey && !editMode) {
    const p = document.getElementById('panel');
    p.style.display = p.style.display === 'none' ? 'flex' : 'none';
    resize(); return;
  }
  if (k === 'm' && !e.ctrlKey && !e.metaKey && !editMode) {
    const p = document.getElementById('right-panel');
    p.style.display = p.style.display === 'none' ? 'flex' : 'none';
    resize(); return;
  }

  // C = copy SCENE code
  if (k === 'c' && !e.ctrlKey && !e.metaKey) copyCode();

  // X = delete (with confirmation)
  if (k === 'x' && selected && !editMode) { askDelete(); return; }

  // Delete = instant delete
  if (e.key === 'Delete' && selected && !editMode) deleteSelected();

  // Shift+A = add menu
  if (k === 'a' && e.shiftKey && !editMode) {
    e.preventDefault();
    showAddMenu(lastMouseX, lastMouseY); return;
  }

  // F2 = rename
  if (e.key === 'F2' && selected && !editMode) { startRename(selected); return; }

  // G = grab
  if (k === 'g' && selected && !editMode && !placing) {
    closeMenus();
    startEdit('grab');
    editOrig._mx = lastMouseX; editOrig._my = lastMouseY;
    return;
  }
  // S = scale
  if (k === 's' && selected && !editMode && !placing) {
    closeMenus();
    startEdit('scale'); return;
  }
});

// close menus on outside click
addEventListener('mousedown', e => {
  const addMenu = document.getElementById('add-menu');
  const delConf = document.getElementById('del-confirm');
  if (!addMenu.contains(e.target) && !delConf.contains(e.target)) closeMenus();
});

// ── Selection ─────────────────────────────────────────────────────────
function updateSelHeader(obj) {
  const hdr = document.getElementById('sel-header');
  const n = selectedSet.size;
  if (n === 0) {
    hdr.innerHTML = '<span style="color:#555">Nothing selected</span>';
  } else if (n === 1 && obj) {
    hdr.innerHTML = `<span class="sh-name">${obj.name}</span><span style="color:#444;font-size:10px;margin-left:auto">F2 rename</span>`;
  } else {
    hdr.innerHTML = `<span class="sh-name">${n} objects selected</span>`;
  }
}

function selectObj(obj) {
  clearAllOutlines();
  selectedSet.clear();
  selected = obj;
  const tf = document.getElementById('transform');
  updateSelHeader(obj);
  if (!obj) { tf.classList.remove('show'); renderList(); return; }
  selectedSet.add(obj);
  addOutline(obj.mesh);
  document.getElementById('sel-name').textContent = obj.name;
  document.getElementById('t-color').value = '#' + obj.color.toString(16).padStart(6,'0');
  document.getElementById('t-x').value  = obj.x;
  document.getElementById('t-y').value  = obj.y;
  document.getElementById('t-z').value  = obj.z;
  document.getElementById('t-rx').value = obj.rx;
  document.getElementById('t-ry').value = obj.ry;
  document.getElementById('t-rz').value = obj.rz;
  document.getElementById('t-sx').value = obj.sx;
  document.getElementById('t-sy').value = obj.sy;
  document.getElementById('t-sz').value = obj.sz;
  tf.classList.add('show');
  renderList();
}

// ── Apply color ───────────────────────────────────────────────────────
function applyColor() {
  if (!selected) return;
  const hex = parseInt(document.getElementById('t-color').value.replace('#','0x'));
  selected.color = hex;
  selected.mesh.material.color.setHex(hex);
  renderList();
}

// ── Apply transform ───────────────────────────────────────────────────
function applyTransform() {
  if (!selected) return;
  const prevSx = selected.sx, prevSy = selected.sy, prevSz = selected.sz;
  selected.x  = parseFloat(document.getElementById('t-x').value)  || 0;
  selected.y  = parseFloat(document.getElementById('t-y').value)  || 0;
  selected.z  = parseFloat(document.getElementById('t-z').value)  || 0;
  selected.rx = parseFloat(document.getElementById('t-rx').value) || 0;
  selected.ry = parseFloat(document.getElementById('t-ry').value) || 0;
  selected.rz = parseFloat(document.getElementById('t-rz').value) || 0;
  selected.sx = parseFloat(document.getElementById('t-sx').value) || 1;
  selected.sy = parseFloat(document.getElementById('t-sy').value) || 1;
  selected.sz = parseFloat(document.getElementById('t-sz').value) || 1;

  if (selected.sx !== prevSx || selected.sy !== prevSy || selected.sz !== prevSz) {
    selected.mesh.geometry.dispose();
    selected.mesh.geometry = makeGeo(selected.shape, selected.sx, selected.sy, selected.sz);
    const label = selected.mesh.children.find(c => c.material?.map);
    if (label) {
      label.geometry.dispose();
      label.geometry = new THREE.PlaneGeometry(selected.sx * 1.4, selected.sy * 0.35);
      label.position.set(0, selected.sy / 2 + 0.25, 0);
    }
    refreshOutline(selected.mesh);
  }
  selected.mesh.position.set(selected.x, selected.z + selected.sy / 2, selected.y);
  selected.mesh.rotation.set(
    selected.rx * Math.PI / 180,
    selected.ry * Math.PI / 180,
    selected.rz * Math.PI / 180
  );
}

// ── Delete ────────────────────────────────────────────────────────────
function deleteSelected() {
  if (selectedSet.size === 0) return;
  clearAllOutlines();
  selectedSet.forEach(obj => {
    scene.remove(obj.mesh);
    objects.splice(objects.indexOf(obj), 1);
  });
  selectedSet.clear();
  selected = null;
  document.getElementById('transform').classList.remove('show');
  updateSelHeader(null);
  renderList();
}

// ── Object list ───────────────────────────────────────────────────────
const SHAPE_ICON = { cube:'⬛', sphere:'🔵', cylinder:'🥫', cone:'🔺', torus:'🍩', star:'⭐', triangle:'🔻', circle:'⭕', quadsphere:'🌐', glb:'📦' };

function renderList() {
  document.getElementById('count').textContent = objects.length;
  document.getElementById('obj-list').innerHTML = objects.map((o, i) => `
    <div class="obj-item ${selectedSet.has(o) ? 'active' : ''}" onclick="selectObj(objects[${i}])">
      <span class="obj-swatch" style="background:#${o.color.toString(16).padStart(6,'0')}"></span>
      <span>${SHAPE_ICON[o.shape]||'📦'} ${o.name}</span>
      <span class="obj-rename" onclick="startRename(objects[${i}], event)" title="Rename (F2)">✏️</span>
    </div>
  `).join('');
}

// ── Copy SCENE code ───────────────────────────────────────────────────
function copyCode() {
  const lines = objects.map(o => {
    const parts = [`name: '${o.name}'`, `shape: '${o.shape}'`];
    if (o.shape === 'glb') parts.push(`file: '${o.file}'`);
    parts.push(`x: ${o.x}, y: ${o.y}, z: ${o.z}`);
    if (o.rx) parts.push(`rx: ${o.rx}`);
    if (o.ry) parts.push(`ry: ${o.ry}`);
    if (o.rz) parts.push(`rz: ${o.rz}`);
    parts.push(`sx: ${o.sx}, sy: ${o.sy}, sz: ${o.sz}`);
    parts.push(`color: 0x${o.color.toString(16).padStart(6,'0')}`);
    return `  { ${parts.join(', ')} },`;
  });
  const code = `const SCENE = [\n${lines.join('\n')}\n];`;
  navigator.clipboard.writeText(code).then(() => {
    const t = document.getElementById('copy-toast');
    t.style.opacity = '1';
    setTimeout(() => t.style.opacity = '0', 1800);
  });
}

// ── Animate ───────────────────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);
  camera.position.x = target.x + Math.sin(yaw) * Math.cos(pitch) * radius;
  camera.position.y = target.y + Math.sin(pitch) * radius;
  camera.position.z = target.z + Math.cos(yaw) * Math.cos(pitch) * radius;
  camera.lookAt(target);
  renderer.render(scene, camera);
}
animate();
