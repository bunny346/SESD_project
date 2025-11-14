const STORAGE_KEY = 'sw_demo_v1';
const users = [
  { username: 'admin', password: 'demo', role: 'admin', name: 'Administrator' },
  { username: 'driver', password: 'demo', role: 'driver', name: 'Driver Joe' }
];

let state = {
  currentUser: null,
  bins: [],          // {id, name, lat, lng, capacity, fill_pct, locked}
  routes: [],        // array of routes: [{vehicle:1, stops:[binId,...], polyline:Leaflet polyline}]
  mapData: { heatOn: false }
};

/* -----------------------
   DOM references
------------------------*/
const loginScreen = document.getElementById('login-screen');
const mainApp = document.getElementById('main-app');
const loginForm = document.getElementById('loginForm');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const rememberChk = document.getElementById('remember');
const userNameEl = document.getElementById('userName');
const roleSelect = document.getElementById('roleSelect');
const logoutBtn = document.getElementById('logoutBtn');

const loadSampleBtn = document.getElementById('loadSampleBtn');
const saveBtn = document.getElementById('saveBtn');
const fileInput = document.getElementById('fileInput');
const importBtn = document.getElementById('importBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const exportCsvBtn = document.getElementById('exportCsvBtn');

const generateRoutesBtn = document.getElementById('generateRoutesBtn');
const clearRoutesBtn = document.getElementById('clearRoutesBtn');
const vehicleCountSel = document.getElementById('vehicleCount');
const priorityThresholdSel = document.getElementById('priorityThreshold');

const binsListEl = document.getElementById('binsList');
const routesSummaryEl = document.getElementById('routesSummary');

const kpiOverflow = document.getElementById('kpiOverflowValue');
const kpiRoutes = document.getElementById('kpiRoutes');

const zoomToFitBtn = document.getElementById('zoomToFit');
const toggleHeatBtn = document.getElementById('toggleHeat');
const simulateBtn = document.getElementById('simulateBtn');

/* -----------------------
   Map init
------------------------*/
const map = L.map('map', { zoomControl: true }).setView([28.6139, 77.2090], 12); // default: New Delhi
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OSM'
}).addTo(map);

let markersLayer = L.layerGroup().addTo(map);
let routesLayer = L.layerGroup().addTo(map);

/* -----------------------
   Utils
------------------------*/
function saveState() {
  const payload = { bins: state.bins, routes: state.routes.map(r => ({ vehicle: r.vehicle, stops: r.stops })) };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  setStatus('Saved to localStorage');
}
function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    state.bins = data.bins || [];
    state.routes = (data.routes || []).map(r => ({ vehicle: r.vehicle, stops: r.stops }));
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}
function setStatus(s) {
  const el = document.getElementById('status');
  if (el) el.textContent = s;
  // small toast fallback
  console.log('[status]', s);
}
function uid(prefix='id') {
  return prefix + '_' + Math.random().toString(36).slice(2,9);
}
function clamp(v, a=0, b=100){ return Math.max(a, Math.min(b, v)); }

/* -----------------------
   Sample data
------------------------*/
function sampleBins() {
  return [
    { id: uid('b'), name: 'Bin A - Market', lat: 28.6170, lng: 77.2000, capacity: 1000, fill_pct: 85, locked:false },
    { id: uid('b'), name: 'Bin B - Park', lat: 28.6200, lng: 77.2100, capacity: 800, fill_pct: 30, locked:false },
    { id: uid('b'), name: 'Bin C - Hospital', lat: 28.6070, lng: 77.2150, capacity: 600, fill_pct: 78, locked:false },
    { id: uid('b'), name: 'Bin D - Station', lat: 28.6130, lng: 77.1950, capacity: 900, fill_pct: 93, locked:false },
    { id: uid('b'), name: 'Bin E - School', lat: 28.6255, lng: 77.220, capacity: 700, fill_pct: 46, locked:false },
    { id: uid('b'), name: 'Bin F - Market2', lat: 28.6120, lng: 77.225, capacity: 1000, fill_pct: 88, locked:false }
  ];
}

/* -----------------------
   Authentication (very simple demo)
------------------------*/
function tryAutoLogin() {
  // no real auth; demo uses local users array
  const session = sessionStorage.getItem('sw_user');
  if (session) {
    const user = JSON.parse(session);
    loginSuccess(user, false);
    return true;
  }
  return false;
}
function loginSuccess(user, persist) {
  state.currentUser = user;
  userNameEl.textContent = user.name || user.username;
  roleSelect.value = user.role || 'admin';
  loginScreen.classList.add('hidden');
  mainApp.classList.remove('hidden');
  renderAll();
  if (persist) sessionStorage.setItem('sw_user', JSON.stringify(user));
}
loginForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const u = usernameInput.value.trim();
  const p = passwordInput.value;
  const found = users.find(x => x.username === u && x.password === p);
  if (!found) {
    alert('Invalid credentials for demo. Try admin/demo or driver/demo');
    return;
  }
  loginSuccess(found, rememberChk.checked);
});

/* logout */
logoutBtn.addEventListener('click', () => {
  sessionStorage.removeItem('sw_user');
  state.currentUser = null;
  loginScreen.classList.remove('hidden');
  mainApp.classList.add('hidden');
});

/* role select */
roleSelect.addEventListener('change', () => {
  const role = roleSelect.value;
  state.currentUser.role = role;
  renderAll();
});

/* -----------------------
   Rendering: bins list & map
------------------------*/
function renderBinsList() {
  binsListEl.innerHTML = '';
  state.bins.forEach(bin => {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = `
      <div>
        <div style="font-weight:700">${bin.name}</div>
        <div class="meta">${bin.lat.toFixed(4)}, ${bin.lng.toFixed(4)} • Fill: ${bin.fill_pct}%</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
        <div class="badge">${bin.fill_pct}%</div>
        <div style="display:flex;gap:6px">
          <button class="btn small-btn" data-action="inspect" data-id="${bin.id}"><i class="fa fa-map-pin"></i></button>
          <button class="btn small-btn" data-action="lock" data-id="${bin.id}">${bin.locked ? 'Unlock' : 'Lock'}</button>
        </div>
      </div>
    `;
    binsListEl.appendChild(div);
  });

  // attach handlers
  binsListEl.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      const id = ev.currentTarget.dataset.id;
      const action = ev.currentTarget.dataset.action;
      const bin = state.bins.find(b => b.id === id);
      if (!bin) return;
      if (action === 'inspect') {
        map.setView([bin.lat, bin.lng], 16, { animate: true });
        // open marker popup if exists
        markersLayer.eachLayer(m => {
          if (m.options && m.options._binId === id) {
            m.openPopup();
          }
        });
      } else if (action === 'lock') {
        bin.locked = !bin.locked;
        renderBinsList(); renderMarkers();
      }
    });
  });
}

function renderMarkers() {
  markersLayer.clearLayers();
  state.bins.forEach(bin => {
    const color = bin.fill_pct >= 90 ? '#ef4444' : (bin.fill_pct >= 75 ? '#f59e0b' : '#10b981');
    const marker = L.circleMarker([bin.lat, bin.lng], {
      radius: 10,
      color: '#062024',
      fillColor: color,
      fillOpacity: 0.95,
      weight: 1
    }).addTo(markersLayer);
    marker.options._binId = bin.id;
    marker.bindPopup(`
      <div style="min-width:200px">
        <div style="font-weight:700">${bin.name}</div>
        <div class="small-muted">${bin.lat.toFixed(5)}, ${bin.lng.toFixed(5)}</div>
        <div style="margin-top:6px">Fill: <strong>${bin.fill_pct}%</strong> • Capacity: ${bin.capacity}</div>
        <div style="margin-top:8px">
          <button class="btn" data-action="lock" data-id="${bin.id}">${bin.locked ? 'Unlock' : 'Lock'}</button>
        </div>
      </div>
    `);

    // click event to handle popup buttons (delegated)
    marker.on('popupopen', () => {
      const btn = document.querySelector('.leaflet-popup-content button[data-action]');
      if (btn) {
        btn.addEventListener('click', (ev) => {
          const action = btn.dataset.action;
          const id = btn.dataset.id;
          const b = state.bins.find(x => x.id === id);
          if (!b) return;
          if (action === 'lock') b.locked = !b.locked;
          renderBinsList(); renderMarkers();
        });
      }
    });
  });

  // update KPIs
  const threshold = parseInt(priorityThresholdSel.value,10);
  const atRisk = state.bins.filter(b => b.fill_pct >= threshold).length;
  kpiOverflow.textContent = atRisk;
}

/* -----------------------
   Routes: simple greedy nearest-neighbour
   This is a demo-only heuristic
------------------------*/
function haversine(a, b) {
  const toRad = v => v * Math.PI / 180;
  const R = 6371; // km
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat), lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat/2);
  const sinDLon = Math.sin(dLon/2);
  const aa = sinDLat*sinDLat + Math.cos(lat1)*Math.cos(lat2)*sinDLon*sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1-aa));
  return R * c;
}

function generateRoutes() {
  // clear previous
  routesLayer.clearLayers();
  state.routes = [];

  // select bins that are not collected and are prioritized
  const threshold = parseInt(priorityThresholdSel.value, 10);
  const prioritized = state.bins.filter(b => b.fill_pct >= threshold);
  if (prioritized.length === 0) {
    alert('No prioritized bins above threshold. Try lowering threshold or increase fill values.');
    return;
  }

  const vehicleCount = parseInt(vehicleCountSel.value, 10);
  // simple clustering: split prioritized list into approx equal groups by nearest neighbor assignment
  const binsCopy = prioritized.slice();
  const depot = { lat: state.bins.length ? state.bins[0].lat : 28.6139, lng: state.bins.length ? state.bins[0].lng : 77.2090 };

  // create vehicle routes
  for (let v = 1; v <= vehicleCount; v++) {
    state.routes.push({ vehicle: v, stops: [] });
  }

  // greedy assign: for each vehicle, pick nearest remaining bin starting from depot; iterate round-robin
  let vehicleIndex = 0;
  while (binsCopy.length) {
    const vehicle = state.routes[vehicleIndex];
    // start location
    const last = vehicle.stops.length ? state.bins.find(b => b.id === vehicle.stops[vehicle.stops.length-1]) : depot;
    // find nearest in binsCopy
    let bestIdx = -1, bestDist = Infinity;
    binsCopy.forEach((b, i) => {
      const dist = haversine(last, b);
      if (dist < bestDist) { bestDist = dist; bestIdx = i; }
    });
    if (bestIdx >= 0) {
      const chosen = binsCopy.splice(bestIdx, 1)[0];
      vehicle.stops.push(chosen.id);
    } else break;
    vehicleIndex = (vehicleIndex + 1) % state.routes.length;
  }

  // draw routes (straight polyline between stops with small stub to depot)
  const colors = ['#6366f1','#0ea5a4','#f59e0b','#ef4444','#8b5cf6'];
  state.routes.forEach((r, idx) => {
    const coords = [];
    // depot as start (use first bin or center)
    const depotCoord = state.bins.length ? [state.bins[0].lat, state.bins[0].lng] : [28.6139,77.2090];
    coords.push(depotCoord);
    r.stops.forEach(id => {
      const b = state.bins.find(bb => bb.id === id);
      if (b) coords.push([b.lat, b.lng]);
    });
    coords.push(depotCoord); // return
    const poly = L.polyline(coords, { color: colors[idx % colors.length], weight: 4, opacity: 0.85 }).addTo(routesLayer);
    poly.bindPopup(`<strong>Vehicle ${r.vehicle}</strong><br/>Stops: ${r.stops.length}`);
    r.polyline = poly;
  });

  // update summary panel
  renderRoutesSummary();
  kpiRoutes.textContent = state.routes.length;
  setStatus('Routes generated');
}

function renderRoutesSummary() {
  routesSummaryEl.innerHTML = '';
  state.routes.forEach(r => {
    const div = document.createElement('div');
    div.className = 'item';
    const stops = r.stops.map(id => state.bins.find(b => b.id === id)?.name || id).join(', ');
    div.innerHTML = `<div><div style="font-weight:700">Vehicle ${r.vehicle}</div><div class="meta">${r.stops.length} stops</div></div>
      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end">
        <div class="badge">${r.stops.length}</div>
        <div style="display:flex;gap:6px">
          <button class="btn" data-action="zoom" data-vehicle="${r.vehicle}">Zoom</button>
          <button class="btn" data-action="export" data-vehicle="${r.vehicle}">Export</button>
        </div>
      </div>`;
    routesSummaryEl.appendChild(div);

    // button hooks
    div.querySelector('[data-action="zoom"]').addEventListener('click', () => {
      const px = r.polyline.getBounds();
      map.fitBounds(px, { padding: [40,40] });
    });
    div.querySelector('[data-action="export"]').addEventListener('click', () => {
      // export stops as CSV
      const rows = [['vehicle','stop_index','binName','lat','lng','fill_pct']];
      r.stops.forEach((id, idx) => {
        const b = state.bins.find(bb => bb.id === id);
        rows.push([r.vehicle, idx+1, b.name, b.lat, b.lng, b.fill_pct]);
      });
      const csv = rows.map(r=>r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], {type:'text/csv'}); const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `route_v${r.vehicle}.csv`; a.click(); URL.revokeObjectURL(url);
    });
  });
}

/* -----------------------
   Event wiring
------------------------*/
loadSampleBtn.addEventListener('click', () => {
  state.bins = sampleBins();
  state.routes = [];
  renderAll();
  setStatus('Sample bins loaded');
});

saveBtn.addEventListener('click', () => saveState());

importBtn.addEventListener('click', () => {
  const f = fileInput.files[0];
  if (!f) return alert('Select a JSON file first');
  const r = new FileReader();
  r.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!Array.isArray(data)) return alert('Invalid format: expected JSON array of bins');
      state.bins = data.map(b => ({ ...b, id: b.id || uid('b'), locked: !!b.locked }));
      renderAll();
      setStatus('Imported bins');
    } catch (e) {
      alert('Invalid JSON file');
      console.error(e);
    }
  };
  r.readAsText(f);
});

exportJsonBtn.addEventListener('click', () => {
  const out = JSON.stringify(state.bins, null, 2);
  const blob = new Blob([out], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'bins.json'; a.click(); URL.revokeObjectURL(url);
});

exportCsvBtn.addEventListener('click', () => {
  const rows = [['id','name','lat','lng','capacity','fill_pct','locked']];
  state.bins.forEach(b => rows.push([b.id,b.name,b.lat,b.lng,b.capacity,b.fill_pct,b.locked]));
  const csv = rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv'}); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'bins.csv'; a.click(); URL.revokeObjectURL(url);
});

generateRoutesBtn.addEventListener('click', () => {
  generateRoutes();
});

clearRoutesBtn.addEventListener('click', () => {
  state.routes = [];
  routesLayer.clearLayers();
  renderRoutesSummary();
  kpiRoutes.textContent = 0;
});

zoomToFitBtn.addEventListener('click', () => {
  const group = L.featureGroup();
  state.bins.forEach(b => group.addLayer(L.marker([b.lat,b.lng])));
  if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [40,40] });
});

toggleHeatBtn.addEventListener('click', () => {
  state.mapData.heatOn = !state.mapData.heatOn;
  alert('Heat toggle demo (not implemented). Use fill color markers for priority');
});

simulateBtn.addEventListener('click', () => {
  // small simulation: increase fill of random bins
  state.bins.forEach(b => {
    const delta = Math.round((Math.random()*10) - 2);
    b.fill_pct = clamp(b.fill_pct + delta, 0, 100);
  });
  renderAll();
});

/* -----------------------
   Rendering orchestrator
------------------------*/
function renderAll() {
  renderBinsList();
  renderMarkers();
  renderRoutesSummary();
  kpiRoutes.textContent = state.routes.length;
}

/* -----------------------
   Init: restore or load sample
------------------------*/
(function init() {
  tryAutoLogin();
  const had = loadState();
  if (!had) {
    state.bins = sampleBins();
  } else {
    // loaded bins; recreate route polylines later if needed
  }
  // render only if logged in now
  if (state.currentUser) renderAll();
})();

/* -----------------------
   Small helper: keyboard "L" to toggle login (dev)
------------------------*/
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'l' && (e.ctrlKey || e.metaKey)) {
    // quick simulate logout/login for demo
    if (state.currentUser) logoutBtn.click();
    else {
      usernameInput.value='admin'; passwordInput.value='demo';
      loginForm.dispatchEvent(new Event('submit', {cancelable:true}));
    }
  }
});
