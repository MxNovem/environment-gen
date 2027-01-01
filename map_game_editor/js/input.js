// ── Box selection UI ─────────────────────────────────────────────────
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
  const dx = Math.abs(ex - boxStart.x), dy = Math.abs(ey - boxStart.y);
  const mode = boxSelMode;
  const bx = boxStart;
  boxSelMode = null; boxStart = null;

  if (dx < 4 && dy < 4) {
    // treat as click — raycast at the original mousedown position
    const fakeEv = { clientX: bx.x, clientY: bx.y };
    raycaster.setFromCamera(getNDC(fakeEv), camera);
    const hits = raycaster.intersectObjects(objects.map(o => o.mesh), true);
    if (hits.length) {
      const obj = objects.find(o => o.mesh === hits[0].object || o.mesh === hits[0].object.parent);
      if (obj) selectObj(obj);
    } else {
      selectObj(null);
    }
    return;
  }

  const x1 = Math.min(bx.x, ex), x2 = Math.max(bx.x, ex);
  const y1 = Math.min(bx.y, ey), y2 = Math.max(bx.y, ey);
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
    document.getElementById('t-color').value = '#' + selected.color.toString(16).padStart(6, '0');
    syncPanelFromObj(selected);
    tf.classList.add('show');
  } else {
    tf.classList.remove('show');
  }
  renderList();
}

// ── NDC helper ───────────────────────────────────────────────────────
function getNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width)  * 2 - 1,
    -((e.clientY - rect.top)  / rect.height) * 2 + 1
  );
}

// ── Blender edit mode ─────────────────────────────────────────────────
function startEdit(mode) {
  if (!selected) return;
  editMode = mode; editAxis = null;
  editOrig = { x: selected.x, y: selected.y, z: selected.z,
               sx: selected.sx, sy: selected.sy, sz: selected.sz };
  // snapshot every selected object for group moves / cancel
  editOrig._group = [...selectedSet].map(o => ({ obj: o, x: o.x, y: o.y, z: o.z, sx: o.sx, sy: o.sy, sz: o.sz }));
  if (mode === 'scale') {
    const rect = renderer.domElement.getBoundingClientRect();
    // project object's world position to screen as scale center
    const sp = selected.mesh.position.clone().project(camera);
    editOrig._scx = (sp.x + 1) / 2 * rect.width  + rect.left;
    editOrig._scy = (-sp.y + 1) / 2 * rect.height + rect.top;
    editStartDist = Math.max(30, Math.hypot(
      lastMouseX - editOrig._scx,
      lastMouseY - editOrig._scy
    ));
  }
  showEditHint();
}

function showEditHint() {
  const ax = editAxis ? ` [${editAxis.toUpperCase()}]` : '';
  const n  = selectedSet.size > 1 ? ` (${selectedSet.size} objects)` : '';
  setHint(`${editMode === 'grab' ? 'G Grab' : 'S Scale'}${n}${ax} — X/Y/Z lock — Ctrl=step — LMB/Enter confirm — Esc cancel`);
}

function confirmEdit() {
  if (editMode === 'scale') {
    selected.mesh.scale.set(1, 1, 1);
    selected.mesh.geometry.dispose();
    selected.mesh.geometry = makeGeo(selected.shape, selected.sx, selected.sy, selected.sz);
    refreshOutline(selected.mesh);
    const label = selected.mesh.children.find(c => c.material?.map);
    if (label) {
      label.geometry.dispose();
      label.geometry = new THREE.PlaneGeometry(selected.sx * 1.4, selected.sy * 0.35);
      label.position.set(0, selected.sy / 2 + 0.25, 0);
    }
  }
  editMode = null; editAxis = null;
  syncPanelFromObj(selected);
  setHint(DEFAULT_HINT);
}

function cancelEdit() {
  if (!selected) return;
  const wasScale = editMode === 'scale';
  if (wasScale) {
    // restore scale on primary
    Object.assign(selected, editOrig);
    selected.mesh.scale.set(1, 1, 1);
    selected.mesh.geometry.dispose();
    selected.mesh.geometry = makeGeo(selected.shape, selected.sx, selected.sy, selected.sz);
    refreshOutline(selected.mesh);
  } else {
    // restore grab on entire group
    (editOrig._group || []).forEach(({ obj, x, y, z }) => {
      obj.x = x; obj.y = y; obj.z = z;
      obj.mesh.position.set(x, z + obj.sy / 2, y);
    });
  }
  editMode = null; editAxis = null;
  syncPanelFromObj(selected);
  setHint(DEFAULT_HINT);
}

// ── Popup helpers ─────────────────────────────────────────────────────
function showAddMenu(px, py) {
  const m = document.getElementById('add-menu');
  m.style.left = px + 'px'; m.style.top = py + 'px';
  m.classList.add('show');
  const r = m.getBoundingClientRect();
  if (r.right  > innerWidth)  m.style.left = (px - r.width)  + 'px';
  if (r.bottom > innerHeight) m.style.top  = (py - r.height) + 'px';
}

function askDelete() {
  if (!selected) return;
  awaitingDelete = true;
  const d = document.getElementById('del-confirm');
  const label = selectedSet.size > 1 ? `${selectedSet.size} objects` : selected.name;
  document.getElementById('del-name').textContent = label;
  d.style.left = (lastMouseX + 12) + 'px';
  d.style.top  = (lastMouseY - 20) + 'px';
  d.classList.add('show');
  setHint(`Delete ${label}?  D / Enter = yes   Esc = no`);
}

function closeMenus() {
  document.getElementById('add-menu').classList.remove('show');
  document.getElementById('del-confirm').classList.remove('show');
  awaitingDelete = false;
  if (!editMode) setHint(DEFAULT_HINT);
}

// ── Mouse: mousedown ──────────────────────────────────────────────────
renderer.domElement.addEventListener('mousedown', e => {
  if (e.button === 1) {
    e.shiftKey ? (panning = true) : (rmb = true);
    lastX = e.clientX; lastY = e.clientY;
    e.preventDefault(); return;
  }
  if (e.button === 0 && !placing && !editMode) {
    // LMB always starts box selection — no object drag
    boxSelMode = (e.ctrlKey || e.metaKey) ? 'subtract' : 'add';
    boxStart   = { x: e.clientX, y: e.clientY };
    updateSelBox(e.clientX, e.clientY, e.clientX, e.clientY);
    e.preventDefault();
  }
});

// ── Mouse: mouseup ────────────────────────────────────────────────────
addEventListener('mouseup', e => {
  if (e.button === 1) { rmb = false; panning = false; return; }
  if (e.button === 0 && boxSelMode) {
    finishBoxSelection(e.clientX, e.clientY);
  }
});

// ── Mouse: mousemove ──────────────────────────────────────────────────
addEventListener('mousemove', e => {
  lastMouseX = e.clientX; lastMouseY = e.clientY;

  if (rmb) {
    yaw   -= (e.clientX - lastX) * 0.005;
    pitch -= (e.clientY - lastY) * 0.004;
    lastX = e.clientX; lastY = e.clientY;
  }

  if (panning) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    const ps = radius * 0.002;
    const cRX = Math.cos(yaw), cRZ = -Math.sin(yaw);
    const cUX = -Math.sin(yaw) * Math.sin(pitch);
    const cUY =  Math.cos(pitch);
    const cUZ = -Math.cos(yaw) * Math.sin(pitch);
    target.x += (-dx * cRX + dy * cUX) * ps;
    target.y +=               dy * cUY  * ps;
    target.z += (-dx * cRZ + dy * cUZ) * ps;
    lastX = e.clientX; lastY = e.clientY;
  }

  if (boxSelMode && boxStart) {
    updateSelBox(boxStart.x, boxStart.y, e.clientX, e.clientY);
    return;
  }

  if (editMode && selected) {
    const rect = renderer.domElement.getBoundingClientRect();

    if (editMode === 'grab') {
      const canvasH = rect.height || 600;
      const heightScale = (radius * 2 * Math.tan(Math.PI / 6)) / canvasH;

      const rawDy = e.clientY - editOrig._my;

      if (editAxis === 'z') {
        // Z only: height from vertical drag
        editOrig._group.forEach(({ obj, x, y, z }) => {
          obj.x = x; obj.y = y;
          obj.z = z - rawDy * heightScale;
          if (e.ctrlKey) obj.z = Math.round(obj.z * 2) / 2;
          obj.mesh.position.set(obj.x, obj.z + obj.sy / 2, obj.y);
        });
      } else {
        raycaster.setFromCamera(getNDC(e), camera);
        const ghits = raycaster.intersectObject(groundPlane);
        if (ghits.length) {
          const p = ghits[0].point;
          const gdx = p.x - editOrig._gx;
          const gdz = p.z - editOrig._gz;
          editOrig._group.forEach(({ obj, x, y, z }) => {
            if (editAxis === 'x') {
              // X only: X from ground, Y frozen, height frozen
              obj.x = x + gdx; obj.y = y; obj.z = z;
            } else if (editAxis === 'y') {
              // Y only: Y from ground, X frozen, height frozen
              obj.x = x; obj.y = y + gdz; obj.z = z;
            } else {
              // No lock: full 3D — XY from ground, height from vertical drag
              obj.x = x + gdx;
              obj.y = y + gdz;
              obj.z = z - rawDy * heightScale;
            }
            if (e.ctrlKey) {
              obj.x = Math.round(obj.x * 2) / 2;
              obj.y = Math.round(obj.y * 2) / 2;
              obj.z = Math.round(obj.z * 2) / 2;
            }
            obj.mesh.position.set(obj.x, obj.z + obj.sy / 2, obj.y);
          });
        }
      }
      syncPanelFromObj(selected);

    } else if (editMode === 'scale') {
      const mdx = e.clientX - editOrig._scx;
      const mdy = e.clientY - editOrig._scy;
      const dist  = Math.hypot(mdx, mdy) || 0.01;
      let ratio = Math.max(0.01, dist / editStartDist);
      // Ctrl = snap ratio to 0.25 steps
      if (e.ctrlKey) ratio = Math.round(ratio * 4) / 4;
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

  // hover cursor
  if (!placing) {
    raycaster.setFromCamera(getNDC(e), camera);
    const hits = raycaster.intersectObjects(objects.map(o => o.mesh), true);
    renderer.domElement.style.cursor = hits.length ? 'pointer' : '';
  }

  updateGhost(e);
});

// ── Scroll zoom (canvas only) ─────────────────────────────────────────
renderer.domElement.addEventListener('wheel', e => {
  radius = Math.max(3, Math.min(60, radius + e.deltaY * 0.03));
}, { passive: true });

// ── Click ─────────────────────────────────────────────────────────────
renderer.domElement.addEventListener('click', e => {
  if (e.button !== 0) return;
  if (editMode) { confirmEdit(); return; }
  if (placing) {
    raycaster.setFromCamera(getNDC(e), camera);
    const hits = raycaster.intersectObject(groundPlane);
    if (hits.length) { const p = hits[0].point; spawnAt(snap(p.x), snap(p.z)); }
  }
  // single-click selection is handled in finishBoxSelection (small box = click)
});

// ── Keyboard ──────────────────────────────────────────────────────────
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();

  if (editMode) {
    if (k === 'x' || k === 'y' || k === 'z') {
      editAxis = editAxis === k ? null : k;
      if (editMode === 'grab') {
        (editOrig._group || []).forEach(({ obj, x, y, z }) => {
          obj.x = x; obj.y = y; obj.z = z;
          obj.mesh.position.set(x, z + obj.sy / 2, y);
        });
      }
      showEditHint(); return;
    }
    if (e.key === 'Enter' || e.key === ' ') { confirmEdit(); return; }
    if (e.key === 'Escape') { cancelEdit(); return; }
    return;
  }

  if (awaitingDelete) {
    if (k === 'd' || e.key === 'Enter') { closeMenus(); deleteSelected(); return; }
    if (e.key === 'Escape') { closeMenus(); return; }
    return;
  }

  if (e.key === 'Escape') {
    closeMenus();
    placing = false; ghost.visible = false;
    selectObj(null);
    document.getElementById('cmd-list').classList.remove('show');
    setHint(DEFAULT_HINT);
    return;
  }

  if (k === 'e' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggleCmdList(); return; }

  if (k === 'n' && !e.ctrlKey && !e.metaKey) {
    const p = document.getElementById('panel');
    p.style.display = p.style.display === 'none' ? 'flex' : 'none';
    resize(); return;
  }
  if (k === 'm' && !e.ctrlKey && !e.metaKey) {
    const p = document.getElementById('right-panel');
    p.style.display = p.style.display === 'none' ? 'flex' : 'none';
    resize(); return;
  }

  if (k === 'd' && e.shiftKey && selected && !placing) {
    e.preventDefault();
    duplicateSelected(false);  // duplicate at same position, no offset
    closeMenus();
    startEdit('grab');
    editOrig._mx = lastMouseX; editOrig._my = lastMouseY;
    const fakeEv = { clientX: lastMouseX, clientY: lastMouseY };
    raycaster.setFromCamera(getNDC(fakeEv), camera);
    const ghits = raycaster.intersectObject(groundPlane);
    editOrig._gx = ghits.length ? ghits[0].point.x : selected.x;
    editOrig._gz = ghits.length ? ghits[0].point.z : selected.y;
    return;
  }
  if (k === 'd' && (e.ctrlKey || e.metaKey) && selected) { e.preventDefault(); duplicateSelected(); return; }
  if (k === 'c' && !e.ctrlKey && !e.metaKey) { copyCode(); return; }
  if (k === 'x' && selected) { askDelete(); return; }
  if (e.key === 'Delete' && selected) { deleteSelected(); return; }

  if (k === 'a' && e.shiftKey) { e.preventDefault(); showAddMenu(lastMouseX, lastMouseY); return; }
  if (e.key === 'F2' && selected) { startRename(selected); return; }

  if (k === 'g' && selected && !placing) {
    closeMenus();
    startEdit('grab');
    editOrig._mx = lastMouseX; editOrig._my = lastMouseY;
    // store ground-plane hit so raycasting grab can compute delta
    const fakeEv = { clientX: lastMouseX, clientY: lastMouseY };
    raycaster.setFromCamera(getNDC(fakeEv), camera);
    const ghits = raycaster.intersectObject(groundPlane);
    editOrig._gx = ghits.length ? ghits[0].point.x : selected.x;
    editOrig._gz = ghits.length ? ghits[0].point.z : selected.y;
    return;
  }
  if (k === 's' && selected && !placing) {
    closeMenus();
    startEdit('scale');
    return;
  }
});

// ── Close menus on outside click ──────────────────────────────────────
addEventListener('mousedown', e => {
  const addMenu = document.getElementById('add-menu');
  const delConf = document.getElementById('del-confirm');
  if (!addMenu.contains(e.target) && !delConf.contains(e.target)) closeMenus();
});
