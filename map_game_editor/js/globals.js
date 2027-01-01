// ── Editor state ──────────────────────────────────────────────────────
const objects = [];          // all placed objects: {name,file,shape,color,sx,sy,sz,rx,ry,rz,x,y,z,mesh}
let placing   = false;
let selected  = null;        // primary selected object (shown in transform panel)
const selectedSet = new Set(); // all selected objects (multi-select)
let curShape     = 'cube';
let curLightMode = 'flat';
let showNames    = true;
let snapGrid     = true;

// ── Camera state ──────────────────────────────────────────────────────
let yaw = 0.3, pitch = 0.5, radius = 18;
let rmb = false, panning = false, lastX = 0, lastY = 0;
const target = new THREE.Vector3(0, 0, 0);

// ── Blender-style edit mode ───────────────────────────────────────────
let editMode = null;   // 'grab' | 'scale' | null
let editAxis = null;   // 'x' | 'y' | 'z' | null
let editOrig = {};
let editStartDist = 1;
let lastMouseX = 0, lastMouseY = 0;

// ── Box selection ─────────────────────────────────────────────────────
let boxSelMode = null;  // 'add' | 'subtract' | null
let boxStart   = null;  // {x, y}

// ── UI state ──────────────────────────────────────────────────────────
let renamingObj    = null;
let awaitingDelete = false;

// ── Constants ─────────────────────────────────────────────────────────
const DEFAULT_HINT = 'LMB=เลือก | G=ย้าย  S=ขนาด  X=ลบ  Ctrl+D=ก๊อปปี้ | กลาง=หมุน  Shift+กลาง=แพน  Scroll=ซูม | Ctrl+E=ช่วยเหลือ';

const SHAPE_DEFAULT = {
  cube:'Cube', sphere:'Sphere', cylinder:'Cylinder', cone:'Cone',
  torus:'Torus', star:'Star', triangle:'Prism', circle:'Circle',
  quadsphere:'QuadSphere', glb:'Object'
};

const SHAPE_ICON = {
  cube:'⬛', sphere:'🔵', cylinder:'🥫', cone:'🔺', torus:'🍩',
  star:'⭐', triangle:'🔻', circle:'⭕', quadsphere:'🌐', glb:'📦'
};

// ── Utilities ─────────────────────────────────────────────────────────
function snap(v) { return snapGrid ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100; }
function setHint(txt) { document.getElementById('hint').textContent = txt; }

function autoName(base) {
  const names = objects.map(o => o.name);
  if (!names.includes(base)) return base;
  let i = 1;
  while (names.includes(`${base}.${String(i).padStart(3,'0')}`)) i++;
  return `${base}.${String(i).padStart(3,'0')}`;
}
