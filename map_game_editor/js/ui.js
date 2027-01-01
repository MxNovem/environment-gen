// ── Selection header ──────────────────────────────────────────────────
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

// ── Select ────────────────────────────────────────────────────────────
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
  document.getElementById('t-color').value = '#' + obj.color.toString(16).padStart(6, '0');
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

function syncPanelFromObj(obj) {
  document.getElementById('t-x').value  = obj.x;
  document.getElementById('t-y').value  = obj.y;
  document.getElementById('t-z').value  = obj.z;
  document.getElementById('t-sx').value = obj.sx;
  document.getElementById('t-sy').value = obj.sy;
  document.getElementById('t-sz').value = obj.sz;
}

// ── Apply color ───────────────────────────────────────────────────────
function applyColor() {
  if (!selected) return;
  const hex = parseInt(document.getElementById('t-color').value.replace('#', '0x'));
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
function renderList() {
  document.getElementById('count').textContent = objects.length;
  document.getElementById('obj-list').innerHTML = objects.map((o, i) => `
    <div class="obj-item ${selectedSet.has(o) ? 'active' : ''}" onclick="selectObj(objects[${i}])">
      <span class="obj-swatch" style="background:#${o.color.toString(16).padStart(6, '0')}"></span>
      <span>${SHAPE_ICON[o.shape] || '📦'} ${o.name}</span>
      <span class="obj-rename" onclick="startRename(objects[${i}], event)" title="Rename (F2)">✏️</span>
    </div>
  `).join('');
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
  const colorHex = parseInt(document.getElementById('i-color').value.replace('#', '0x'));
  const sx       = parseFloat(document.getElementById('i-sx').value) || 1;
  const sy       = parseFloat(document.getElementById('i-sy').value) || 1;
  const sz       = parseFloat(document.getElementById('i-sz').value) || 1;

  const mat = curLightMode !== 'flat'
    ? new THREE.MeshLambertMaterial({ color: colorHex })
    : new THREE.MeshBasicMaterial({ color: colorHex });
  const mesh = new THREE.Mesh(makeGeo(curShape, sx, sy, sz), mat);
  mesh.position.set(x, sy / 2, z);
  mesh.userData.shape = curShape;
  scene.add(mesh);

  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(name, 128, 38);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(sx * 1.4, sy * 0.35),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false })
  );
  label.position.set(0, sy / 2 + 0.25, 0);
  label.rotation.x = -0.3;
  mesh.add(label);

  const obj = { name, file, shape: curShape, color: colorHex, sx, sy, sz, rx: 0, ry: 0, rz: 0, x, y: z, z: 0, mesh };
  objects.push(obj);
  if (!showNames) { const lbl = mesh.children.find(ch => ch.material?.map); if (lbl) lbl.visible = false; }

  placing = false;
  ghost.visible = false;
  ghost.geometry.dispose();
  ghost.geometry = new THREE.BoxGeometry(1, 1, 1);
  document.getElementById('i-name').value = SHAPE_DEFAULT[curShape] || 'Object';
  setHint(DEFAULT_HINT);
  renderList();
  selectObj(obj);
}

// ── Add menu ──────────────────────────────────────────────────────────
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

// ── Rename ────────────────────────────────────────────────────────────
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

// ── Duplicate ─────────────────────────────────────────────────────────
function duplicateSelected(offset = true) {
  if (!selected) return;
  const src = selected;
  const name = autoName(src.name.replace(/\.\d+$/, ''));
  const mat = curLightMode !== 'flat'
    ? new THREE.MeshLambertMaterial({ color: src.color })
    : new THREE.MeshBasicMaterial({ color: src.color });
  const mesh = new THREE.Mesh(makeGeo(src.shape, src.sx, src.sy, src.sz), mat);
  const dx = offset ? 0.5 : 0;
  mesh.position.set(src.x + dx, src.z + src.sy / 2, src.y + dx);
  mesh.userData.shape = src.shape;
  scene.add(mesh);

  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(name, 128, 38);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(src.sx * 1.4, src.sy * 0.35),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false })
  );
  label.position.set(0, src.sy / 2 + 0.25, 0);
  label.rotation.x = -0.3;
  mesh.add(label);

  const obj = { name, file: src.file, shape: src.shape, color: src.color,
                sx: src.sx, sy: src.sy, sz: src.sz,
                rx: src.rx, ry: src.ry, rz: src.rz,
                x: src.x + dx, y: src.y + dx, z: src.z, mesh };
  objects.push(obj);
  if (!showNames) { const lbl = mesh.children.find(c => c.material?.map); if (lbl) lbl.visible = false; }
  renderList();
  selectObj(obj);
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
    parts.push(`color: 0x${o.color.toString(16).padStart(6, '0')}`);
    return `  { ${parts.join(', ')} },`;
  });
  const code = `const SCENE = [\n${lines.join('\n')}\n];`;
  navigator.clipboard.writeText(code).then(() => {
    const t = document.getElementById('copy-toast');
    t.style.opacity = '1';
    setTimeout(() => t.style.opacity = '0', 1800);
  });
}

// ── Command list ──────────────────────────────────────────────────────
function toggleCmdList() {
  document.getElementById('cmd-list').classList.toggle('show');
}
