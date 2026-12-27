// =========================================================================
// CCMM.JS — Interfaz 2: 7 Factores ME 1-132 + Mapa de Calor + Animaciones + Dashboard
// =========================================================================

function initCCMMMap() {
  if (state.ccmmMap) { refreshMapSize(state.ccmmMap); return; }
  const c = getAOCenter(), layers = createBaseLayers();
  const map = L.map('ccmmMap', { center: [c.lat, c.lng], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  state.ccmmLayers = L.layerGroup().addTo(map);
  state.ccmmMap = map;
  attachResizeObserver('ccmmMap', () => state.ccmmMap);
  renderCCMMMap();
  renderCcmmHourlyStrips();
  refreshMapSize(map);
}

// --- CLASIFICADORES DOCTRINALES ---
function getBeaufortInfo(kmh) {
  const v = Number(kmh) || 0;
  const table = [
    [1,   0,  'Calma'],
    [5,   1,  'Ventolina'],
    [11,  2,  'Brisa muy débil'],
    [19,  3,  'Brisa suave'],
    [28,  4,  'Brisa moderada'],
    [38,  5,  'Brisa fresca'],
    [49,  6,  'Brisa fuerte'],
    [61,  7,  'Viento fuerte'],
    [74,  8,  'Temporal'],
    [88,  9,  'Temporal fuerte'],
    [102, 10, 'Temporal muy fuerte'],
    [117, 11, 'Borrasca'],
    [999, 12, 'Huracán']
  ];
  for (const [maxV, force, name] of table) {
    if (v <= maxV) return { force, name, text: `Beaufort ${force} — ${name}` };
  }
  return { force: 12, name: 'Huracán', text: 'Beaufort 12 — Huracán' };
}

function classifyRain(mmh) {
  if (mmh <= 0.05) return { label: 'Sin lluvia', icon: '☁️', short: 'Seco' };
  if (mmh < 0.5)   return { label: 'Llovizna', icon: '🌦️', short: 'Llovizna' };
  if (mmh < 2.5)   return { label: 'Lluvia ligera', icon: '🌧️', short: 'Ligera' };
  if (mmh < 7.5)   return { label: 'Lluvia moderada', icon: '🌧️', short: 'Moderada' };
  if (mmh < 15)    return { label: 'Lluvia fuerte', icon: '⛈️', short: 'Fuerte' };
  return { label: 'Tormenta intensa', icon: '⛈️', short: 'Tormenta' };
}

function classifyCloudType(total, low, mid, high, rain) {
  if (total < 12) return { type: 'Despejado', short: 'Desp.', icon: '☀️' };
  if (rain >= 2.5) return { type: 'Nimbostratos / Cumulonimbos', short: 'Nimbo', icon: '⛈️' };
  if (low >= mid && low >= high && low >= 25) return { type: 'Estratos / Estratocúmulos', short: 'Estratos', icon: '☁️' };
  if (mid >= low && mid >= high && mid >= 25) return { type: 'Altostratos / Altocúmulos', short: 'Altostr.', icon: '⛅' };
  if (high >= 25) return { type: 'Cirros / Cirrostratos', short: 'Cirros', icon: '🌤️' };
  return { type: 'Cúmulos dispersos', short: 'Cúmulos', icon: '⛅' };
}

function classifyFog(visM) {
  if (visM < 200)  return { label: 'Niebla espesa', short: 'N. Espesa', icon: '🌫️', level: 3 };
  if (visM < 1000) return { label: 'Niebla moderada', short: 'Niebla', icon: '🌫️', level: 2 };
  if (visM < 4000) return { label: 'Neblina', short: 'Neblina', icon: '🌁', level: 1 };
  if (visM < 9000) return { label: 'Bruma ligera', short: 'Bruma', icon: '🌤️', level: 0.5 };
  return { label: 'Despejado', short: 'Clara', icon: '👁️', level: 0 };
}

function getHourlySlice24() {
  const h = state.ccmmHourly;
  const fogOn = document.getElementById('tbFogActive')?.checked;
  const fogS = timeToHourFloat(document.getElementById('tbFogStart')?.value || '04:00');
  const fogE = timeToHourFloat(document.getElementById('tbFogEnd')?.value || '07:00');
  const inR = (hr, s, e) => s <= e ? (hr >= s && hr < e) : (hr >= s || hr < e);

  const out = [];
  for (let i = 0; i < 24; i++) {
    const hr = i;
    let rain = state.ccmmData.rain, rainProb = rain > 0.2 ? 45 : 5;
    let cloud = state.ccmmData.cloud, cLow = cloud * 0.5, cMid = cloud * 0.3, cHigh = cloud * 0.2;
    let temp = state.ccmmData.temp, hum = state.ccmmData.hum, vis = state.ccmmData.vis;
    let wind = state.ccmmData.wind, windDir = state.ccmmData.windDir;

    if (state.ccmmSourceMode === 'real' && h && h.temperature_2m) {
      const baseIdx = Math.max(0, h.temperature_2m.length - 48);
      const pos = Math.min(h.temperature_2m.length - 1, baseIdx + i);
      temp = h.temperature_2m[pos] ?? temp;
      hum = h.relative_humidity_2m?.[pos] ?? hum;
      rain = h.precipitation?.[pos] ?? 0;
      rainProb = h.precipitation_probability?.[pos] ?? (rain > 0 ? 60 : 5);
      cloud = h.cloud_cover?.[pos] ?? cloud;
      cLow = h.cloud_cover_low?.[pos] ?? (cloud * 0.5);
      cMid = h.cloud_cover_mid?.[pos] ?? (cloud * 0.3);
      cHigh = h.cloud_cover_high?.[pos] ?? (cloud * 0.2);
      vis = h.visibility?.[pos] ?? vis;
      wind = h.wind_speed_10m?.[pos] ?? wind;
      windDir = h.wind_direction_10m?.[pos] ?? windDir;
    } else {
      // Perfil diurno suave en modo académico
      const wave = Math.sin(((hr - 9) / 24) * Math.PI * 2);
      temp = Number(((state.ccmmData.tMin + state.ccmmData.tMax) / 2 + wave * ((state.ccmmData.tMax - state.ccmmData.tMin) / 2)).toFixed(1));
      if (fogOn && inR(hr + 0.5, fogS, fogE)) vis = 180;
    }
    out.push({ idx: i, hr, label: `${String(hr).padStart(2, '0')}00`, rain, rainProb, cloud, cLow, cMid, cHigh, temp, hum, vis, wind, windDir });
  }
  return out;
}

function renderCcmmHourlyStrips() {
  const hours = getHourlySlice24();
  const rainEl = document.getElementById('ccmmRainStrip');
  const cloudEl = document.getElementById('ccmmCloudStrip');
  const fogEl = document.getElementById('ccmmFogStrip');

  if (rainEl) {
    rainEl.innerHTML = hours.map(h => {
      const rc = classifyRain(h.rain);
      const act = h.idx === state.ccmmHourIdx ? 'active-hr' : '';
      return `<div onclick="jumpCcmmHour(${h.idx})" class="ccmm-hour-card ${act}" title="${h.label} · ${rc.label} (${h.rain.toFixed(1)} mm/h · Prob ${h.rainProb}%)">
        <span class="font-mono-tac text-[9px] text-slate-400">${h.label}</span>
        <span class="text-sm leading-none">${rc.icon}</span>
        <span class="font-mono-tac text-[9px] text-sky-300 font-bold">${Math.round(h.rainProb)}%</span>
        <span class="text-[8.5px] text-slate-300 truncate w-full">${h.rain > 0 ? h.rain.toFixed(1) + 'mm' : rc.short}</span>
      </div>`;
    }).join('');
    const wetHrs = hours.filter(h => h.rain >= 0.1);
    const sumEl = document.getElementById('ccmmRainClassSummary');
    if (sumEl) {
      sumEl.textContent = wetHrs.length
        ? `${classifyRain(Math.max(...wetHrs.map(x => x.rain))).label} · ${wetHrs[0].label}–${wetHrs[wetHrs.length - 1].label} hrs`
        : 'Sin precipitaciones significativas en las próximas 24h';
    }
  }

  if (cloudEl) {
    cloudEl.innerHTML = hours.map(h => {
      const cc = classifyCloudType(h.cloud, h.cLow, h.cMid, h.cHigh, h.rain);
      const act = h.idx === state.ccmmHourIdx ? 'active-hr' : '';
      return `<div onclick="jumpCcmmHour(${h.idx})" class="ccmm-hour-card ${act}" title="${h.label} · ${cc.type} (${Math.round(h.cloud)}%)">
        <span class="font-mono-tac text-[9px] text-slate-400">${h.label}</span>
        <span class="text-sm leading-none">${cc.icon}</span>
        <span class="font-mono-tac text-[9px] text-amber-300 font-bold">${Math.round(h.cloud)}%</span>
        <span class="text-[8.5px] text-slate-300 truncate w-full">${cc.short}</span>
      </div>`;
    }).join('');
    const cur = hours[state.ccmmHourIdx] || hours[0];
    const ct = classifyCloudType(cur.cloud, cur.cLow, cur.cMid, cur.cHigh, cur.rain);
    const ctEl = document.getElementById('ccmmCloudTypeSummary');
    if (ctEl) ctEl.textContent = ct.type;
  }

  if (fogEl) {
    fogEl.innerHTML = hours.map(h => {
      const fc = classifyFog(h.vis);
      const act = h.idx === state.ccmmHourIdx ? 'active-hr' : '';
      const visKm = h.vis >= 1000 ? `${(h.vis / 1000).toFixed(0)}km` : `${Math.round(h.vis)}m`;
      return `<div onclick="jumpCcmmHour(${h.idx})" class="ccmm-hour-card ${act}" title="${h.label} · ${fc.label} (Visib: ${visKm})">
        <span class="font-mono-tac text-[9px] text-slate-400">${h.label}</span>
        <span class="text-sm leading-none">${fc.icon}</span>
        <span class="font-mono-tac text-[9px] text-cyan-300 font-bold">${visKm}</span>
        <span class="text-[8.5px] text-slate-300 truncate w-full">${fc.short}</span>
      </div>`;
    }).join('');
    const fogHrs = hours.filter(h => h.vis < 4000);
    const fSum = document.getElementById('ccmmFogClassSummary');
    if (fSum) {
      fSum.textContent = fogHrs.length
        ? `${classifyFog(Math.min(...fogHrs.map(x => x.vis))).label} · ${fogHrs[0].label}–${fogHrs[fogHrs.length - 1].label} hrs`
        : 'Visibilidad despejada sin niebla prevista';
    }
  }

  // Desplazar suavemente los carruseles para mostrar la hora actual/activa primero
  [rainEl, cloudEl, fogEl].forEach(strip => {
    if (!strip) return;
    const activeCard = strip.querySelector('.active-hr');
    if (activeCard) {
      const targetLeft = Math.max(0, activeCard.offsetLeft - 8);
      strip.scrollLeft = targetLeft;
    }
  });
}

window.jumpCcmmHour = function(idx) {
  const rng = document.getElementById('rngCcmmHour');
  if (rng) rng.value = idx;
  applyCcmmTimelineHour(idx);
};

async function fetchCCMMData() {
  const c = getAOCenter();
  showToast('Consultando Open-Meteo (horario) y GloFAS...', 'info');
  try {
    const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset&past_days=7&forecast_days=2&timezone=auto`;
    const fUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&daily=river_discharge&forecast_days=3`;
    const [wRes, fRes] = await Promise.all([fetch(wUrl).then(r => r.json()), fetch(fUrl).then(r => r.json()).catch(() => null)]);

    if (wRes && wRes.hourly) { state.ccmmHourly = wRes.hourly; }
    if (wRes && wRes.daily?.sunrise?.[7]) {
      // Calcular ICNV (~25 min antes del amanecer) y FCNV (~25 min después del atardecer)
      const sr = wRes.daily.sunrise[7].split('T')[1];
      const ss = wRes.daily.sunset[7].split('T')[1];
      if (sr && ss) {
        const shiftMin = (tStr, delta) => {
          const [hh, mm] = tStr.split(':').map(Number);
          let tot = (hh * 60 + mm + delta + 1440) % 1440;
          return `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
        };
        document.getElementById('tbICNM').value = shiftMin(sr, -25);
        document.getElementById('tbFCNV').value = shiftMin(ss, 25);
      }
    }
    if (wRes && wRes.current) {
      const cur = wRes.current;
      const rain7 = (wRes.daily?.precipitation_sum || []).slice(0, 7).reduce((a, b) => a + (b || 0), 0);
      state.ccmmData.cloud = cur.cloud_cover ?? 20;
      state.ccmmData.temp = cur.temperature_2m ?? 22;
      state.ccmmData.feelsLike = cur.apparent_temperature ?? state.ccmmData.temp;
      state.ccmmData.tMin = wRes.daily?.temperature_2m_min?.[7] ?? (state.ccmmData.temp - 4);
      state.ccmmData.tMax = wRes.daily?.temperature_2m_max?.[7] ?? (state.ccmmData.temp + 4);
      state.ccmmData.hum = cur.relative_humidity_2m ?? 65;
      state.ccmmData.press = Math.round(cur.surface_pressure ?? 1012);
      state.ccmmData.rain = cur.precipitation ?? 0;
      state.ccmmData.rain7 = Number(rain7.toFixed(1));
      state.ccmmData.wind = cur.wind_speed_10m ?? 12;
      state.ccmmData.windDir = cur.wind_direction_10m ?? 220;
      const curVis = wRes.hourly?.visibility?.[Math.max(0, (wRes.hourly?.visibility?.length || 1) - 48)];
      state.ccmmData.vis = curVis != null ? Math.round(curVis) : (state.ccmmData.rain > 5 ? 3500 : 20000);
    }
    if (fRes && fRes.daily?.river_discharge) {
      const arr = fRes.daily.river_discharge;
      state.ccmmData.discharge = Number((arr[0] ?? 32).toFixed(1));
      state.ccmmData.trend = (arr[1] > arr[0] * 1.1) ? 'En aumento ↑' : ((arr[1] < arr[0] * 0.9) ? 'En descenso ↓' : 'Estable →');
    }
    if (state.hydroData.length > 0 && state.hydroData[0].coords.length > 0) {
      const mid = state.hydroData[0].coords[Math.floor(state.hydroData[0].coords.length / 2)];
      state.riverPinPos = { lat: mid.lat, lng: mid.lng, name: state.hydroData[0].name };
    } else {
      state.riverPinPos = { lat: c.lat, lng: c.lng, name: 'Cauce cercano al AO' };
    }
    renderCCMMCards(); renderCCMMMatrix(); renderCCMMMap(); renderCcmmHourlyStrips(); rebuildVisibilityTable();
    showToast('Datos CCMM y pronóstico horario actualizados.', 'success');
  } catch (err) { showToast('Error al consultar clima: ' + err.message, 'error'); }
}

function syncCCMMInputsFromState() {
  const d = state.ccmmData;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; };
  setVal('inCcmmCloud', Math.round(d.cloud));
  setVal('inCcmmVis', Math.round(d.vis));
  setVal('inCcmmTemp', Number(d.temp).toFixed(1));
  setVal('inCcmmTMin', Number(d.tMin).toFixed(1));
  setVal('inCcmmTMax', Number(d.tMax).toFixed(1));
  setVal('inCcmmHum', Math.round(d.hum));
  setVal('inCcmmPress', Math.round(d.press));
  setVal('inCcmmRain', Number(d.rain).toFixed(1));
  setVal('inCcmmRain7', Number(d.rain7).toFixed(1));
  setVal('inCcmmWind', Number(d.wind).toFixed(1));
  setVal('inCcmmWindDir', Math.round(d.windDir));
  setVal('inCcmmDischarge', Number(d.discharge).toFixed(1));
  setVal('inCcmmTrend', d.trend);
}

function readCCMMFromInputs() {
  const d = state.ccmmData;
  const num = (id, fb) => { const v = Number(document.getElementById(id)?.value); return isNaN(v) ? fb : v; };
  d.cloud     = Math.max(0, Math.min(100, num('inCcmmCloud', d.cloud)));
  d.vis       = Math.max(50, num('inCcmmVis', d.vis));
  d.temp      = num('inCcmmTemp', d.temp);
  d.tMin      = num('inCcmmTMin', d.tMin);
  d.tMax      = num('inCcmmTMax', d.tMax);
  d.hum       = Math.max(0, Math.min(100, num('inCcmmHum', d.hum)));
  d.press     = num('inCcmmPress', d.press);
  d.rain      = Math.max(0, num('inCcmmRain', d.rain));
  d.rain7     = Math.max(0, num('inCcmmRain7', d.rain7));
  d.wind      = Math.max(0, num('inCcmmWind', d.wind));
  d.windDir   = ((num('inCcmmWindDir', d.windDir) % 360) + 360) % 360;
  d.discharge = Math.max(0, num('inCcmmDischarge', d.discharge));
  d.trend     = document.getElementById('inCcmmTrend')?.value || d.trend;
  renderCCMMCards(false);
  renderCCMMMatrix();
  renderCCMMMap();
  renderCcmmHourlyStrips();
}

function renderCCMMCards(syncInputs = true) {
  const d = state.ccmmData;
  if (syncInputs) syncCCMMInputsFromState();
  const oct = Math.round(d.cloud / 12.5);
  const code = oct === 0 ? 'SKC' : (oct <= 2 ? 'FEW' : (oct <= 4 ? 'SCT' : (oct <= 7 ? 'BKN' : 'OVC')));
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const card = dirs[Math.round(d.windDir / 45) % 8];
  const bf = getBeaufortInfo(d.wind);

  const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  setTxt('ccmmCloudOct', `(${oct}/8)`);
  setTxt('ccmmCode', code);
  setTxt('ccmmVisTag', classifyFog(d.vis).label);
  setTxt('ccmmWindCard', card);
  setTxt('ccmmBeaufort', `${bf.text} · Dir ${card} (${Math.round(d.windDir)}°)`);

  const feels = d.feelsLike != null ? d.feelsLike : (d.temp + (d.hum > 70 ? 1.5 : 0));
  setTxt('ccmmFeelsLike', `Sensación: ${Number(feels).toFixed(1)}°C`);
  setTxt('ccmmPressState', d.press < 1008 ? 'Baja (Inestable)' : (d.press > 1018 ? 'Alta (Despejado)' : 'Normal (Estable)'));

  const phase = document.getElementById('tbMoonPhase')?.value || 'Cuarto Creciente (50%)';
  const pctMatch = phase.match(/(\d+%)/);
  const mRise = document.getElementById('tbMoonRise')?.value || '13:00';
  const mSet = document.getElementById('tbMoonSet')?.value || '01:00';
  setTxt('badgeCcmmLight', pctMatch ? `${pctMatch[1]} Luna` : 'Luna');
  setTxt('ccmmMoonSummary', `Luz lunar: ${mRise} – ${mSet} · ${phase}`);

  setTxt('badgeCcmmRain', `${Number(d.rain).toFixed(1)} mm`);
  setTxt('badgeCcmmWind', `${Number(d.wind).toFixed(1)} km/h`);
  setTxt('badgeCcmmCloud', `${Math.round(d.cloud)}% ${code}`);
  setTxt('badgeCcmmTemp', `${Number(d.temp).toFixed(1)}°C`);
  setTxt('badgeCcmmPress', `${Math.round(d.press)} hPa`);
  setTxt('badgeCcmmFog', d.vis >= 1000 ? `${(d.vis / 1000).toFixed(0)} km` : `${Math.round(d.vis)} m`);

  const u = latLngToUTM(state.riverPinPos.lat, state.riverPinPos.lng);
  setTxt('ccmmRiverCoords', `${state.riverPinPos.name} | UTM ${u.zone}${u.hemi} ${u.e}E ${u.n}N`);
}

// --- MAPA DE CALOR TÉRMICO VARIABLE (DEM + TEMPERATURA HORARIA) ---
function tempToHeatRGB(t) {
  // Escala térmica: <=0 azul, 10 celeste, 18 verde, 25 amarillo, 32 naranja, >=38 rojo
  const stops = [
    [0,  [37, 99, 235]],
    [10, [6, 182, 212]],
    [18, [34, 197, 94]],
    [25, [250, 204, 21]],
    [32, [249, 115, 22]],
    [38, [220, 38, 38]]
  ];
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
    if (t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f)
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function renderThermalHeatMap() {
  if (!state.ccmmMap) return;
  if (state.ccmmHeatOverlay) { state.ccmmMap.removeLayer(state.ccmmHeatOverlay); state.ccmmHeatOverlay = null; }
  if (!state.ccmmActiveLayers.heat || state.vertices.length < 3) return;

  const b = L.polygon(state.vertices.map(v => [v.lat, v.lng])).getBounds();
  const north = b.getNorth(), south = b.getSouth(), east = b.getEast(), west = b.getWest();
  const c = getAOCenter();
  const baseTemp = Number(state.ccmmData.temp) || 22;
  const sCenter = sampleDEMAt(c.lat, c.lng);
  const refElev = sCenter ? sCenter.elev : 0;

  const W = 180, H = 140;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;

  for (let py = 0; py < H; py++) {
    const lat = north - (py / (H - 1)) * (north - south);
    for (let px = 0; px < W; px++) {
      const lng = west + (px / (W - 1)) * (east - west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;
      let tLocal = baseTemp;
      if (state.dem) {
        const s = sampleDEMAt(lat, lng);
        if (s) tLocal = baseTemp - ((s.elev - refElev) / 1000) * 6.5;
      } else {
        // Variación térmica orgánica suave cuando no hay DEM
        tLocal = baseTemp + Math.sin(px * 0.06 + state.ccmmHourIdx * 0.4) * 1.8 + Math.cos(py * 0.07) * 1.4;
      }
      const rgb = tempToHeatRGB(tLocal);
      const p = (py * W + px) * 4;
      d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2]; d[p + 3] = 105;
    }
  }
  ctx.putImageData(img, 0, 0);
  state.ccmmHeatOverlay = L.imageOverlay(canvas.toDataURL('image/png'), [[south, west], [north, east]], { opacity: 0.65, interactive: false }).addTo(state.ccmmMap);
}

function renderCCMMMap() {
  if (!state.ccmmMap || !state.ccmmLayers) return;
  state.ccmmLayers.clearLayers();
  const c = getAOCenter();
  const Lyr = state.ccmmActiveLayers;

  renderThermalHeatMap();

  if (state.vertices.length >= 3) {
    L.polygon(state.vertices.map(v => [v.lat, v.lng]), {
      color: '#f59e0b', weight: 2, dashArray: '6,4', fillOpacity: 0.02
    }).addTo(state.ccmmLayers);
  }

  if (Lyr.wind) {
    const rad = (state.ccmmData.windDir * Math.PI) / 180;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const card = dirs[Math.round(state.ccmmData.windDir / 45) % 8];
    const tipLat = c.lat + Math.cos(rad) * 0.015;
    const tipLng = c.lng + Math.sin(rad) * 0.015;
    const headLen = 0.0036;
    const wingL = [tipLat + Math.cos(rad + 2.58) * headLen, tipLng + Math.sin(rad + 2.58) * headLen];
    const wingR = [tipLat + Math.cos(rad - 2.58) * headLen, tipLng + Math.sin(rad - 2.58) * headLen];
    const windTip = `Viento: ${state.ccmmData.wind} km/h · Dir ${Math.round(state.ccmmData.windDir)}° (${card}) · ${getBeaufortInfo(state.ccmmData.wind).name}`;
    L.polyline([[c.lat, c.lng], [tipLat, tipLng]], { color: '#fbbf24', weight: 3.5, opacity: 0.95 }).bindTooltip(windTip).addTo(state.ccmmLayers);
    L.polygon([[tipLat, tipLng], wingL, wingR], { color: '#fbbf24', weight: 1.8, fillColor: '#fde047', fillOpacity: 0.95 }).bindTooltip(windTip).addTo(state.ccmmLayers);
  }

  if (Lyr.river) {
    const icon = L.divIcon({ className: '', html: `<div class="glofas-pin">${state.ccmmData.discharge} m³/s</div>`, iconSize: [96, 26], iconAnchor: [48, 13] });
    const pin = L.marker([state.riverPinPos.lat, state.riverPinPos.lng], { icon, draggable: true }).addTo(state.ccmmLayers);
    pin.on('dragend', (ev) => { const pos = ev.target.getLatLng(); state.riverPinPos.lat = pos.lat; state.riverPinPos.lng = pos.lng; renderCCMMCards(); showToast('Pin GloFAS reubicado.', 'info'); });
  }
}

function renderCCMMMatrix() {
  const d = state.ccmmData, fogOn = document.getElementById('tbFogActive').checked;
  const rows = [
    { factor: 'Visibilidad', level: (d.vis < 2000 || fogOn) ? 'yellow' : 'green', val: fogOn ? `${d.vis} m + ${document.getElementById('tbFogLabel').value}` : `${d.vis} m`, desc: fogOn ? 'Visibilidad reducida en horas críticas; requiere medios ópticos/térmicos.' : 'Buena observación terrestre y aérea.' },
    { factor: 'Transitabilidad', level: d.rain7 > 25 ? 'red' : (d.rain7 > 8 ? 'yellow' : 'green'), val: `Acum. 7d: ${d.rain7} mm`, desc: d.rain7 > 25 ? 'Suelos saturados y enlodamiento; restringe vehículos a rueda.' : 'Suelo firme apto para maniobra.' },
    { factor: 'Personal', level: (d.temp > 34 || d.temp < 4) ? 'red' : ((d.temp > 29 || d.hum > 85) ? 'yellow' : 'green'), val: `${d.temp}°C / ${d.hum}% HR`, desc: 'Condiciones térmicas manejables con hidratación estándar.' },
    { factor: 'Equipos y Armamento', level: d.wind > 35 ? 'red' : (d.rain > 5 ? 'yellow' : 'green'), val: `Viento ${d.wind} km/h (${getBeaufortInfo(d.wind).name})`, desc: d.wind > 35 ? 'Afecta trayectoria balística y drones ligeros.' : 'Sin restricciones críticas para equipos.' },
    { factor: 'Comunicaciones', level: d.cloud > 90 && d.rain > 10 ? 'yellow' : 'green', val: `Nubosidad ${d.cloud}%`, desc: 'Propagación VHF/UHF y enlaces satelitales estables.' }
  ];
  const badge = {
    green: '<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 text-[10.5px] font-semibold">FAVORABLE</span>',
    yellow: '<span class="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10.5px] font-semibold">MARGINAL</span>',
    red: '<span class="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35 text-[10.5px] font-semibold">DESFAVORABLE</span>'
  };
  document.getElementById('ccmmMatrixBody').innerHTML = rows.map(r => `<tr class="hover:bg-slate-800/30"><td class="p-2.5 font-semibold text-white">${r.factor}</td><td class="p-2.5">${badge[r.level]}</td><td class="p-2.5 font-mono-tac text-slate-300">${r.val}</td><td class="p-2.5 text-slate-400">${r.desc}</td></tr>`).join('');
}

function timeToHourFloat(str) { const [h, m] = (str || '00:00').split(':').map(Number); return (h || 0) + (m || 0) / 60; }

function rebuildVisibilityTable() {
  const dateVal = document.getElementById('tbDate').value || dStr();
  const icnmStr = document.getElementById('tbICNM').value || '05:35';
  const fcnvStr = document.getElementById('tbFCNV').value || '18:30';
  const icnm = timeToHourFloat(icnmStr);
  const fcnv = timeToHourFloat(fcnvStr);
  const phase = document.getElementById('tbMoonPhase').value;
  const dayRange = document.getElementById('tbDayRange').value || 'D AL D+4';
  const mRiseStr = document.getElementById('tbMoonRise').value || '13:00';
  const mSetStr = document.getElementById('tbMoonSet').value || '01:00';
  const mRise = timeToHourFloat(mRiseStr);
  const mSet = timeToHourFloat(mSetStr);
  const fogOn = document.getElementById('tbFogActive').checked;
  const showWin = document.getElementById('tbShowWindows')?.checked ?? true;
  const fogLabel = document.getElementById('tbFogLabel').value || 'Neblina Espesa';
  const fogStartStr = document.getElementById('tbFogStart').value || '04:00';
  const fogEndStr = document.getElementById('tbFogEnd').value || '07:00';
  const fogStart = timeToHourFloat(fogStartStr);
  const fogEnd = timeToHourFloat(fogEndStr);

  const hoursOrder = [];
  for (let i = 0; i < 24; i++) hoursOrder.push(i);
  const inRange = (h, s, e) => s <= e ? (h >= s && h < e) : (h >= s || h < e);
  const hasMoonLight = !phase.startsWith('Luna Nueva');
  const phaseUpper = phase.replace(/\s*\([^)]*\)/, '').toUpperCase();
  const fmtMil = (t) => (t || '00:00').replace(':', '');

  const totalW = 980;
  const totalH = showWin ? 515 : 465;
  const stripX = 28, stripY = 178, stripW = totalW - 56, stripH = 112;
  const padX = 14, gap = 4;
  const cellW = (stripW - padX * 2 - gap * 23) / 24;
  const barY = stripY + 34, barH = 62;

  let rects = '', labels = '', markers = '';
  const goodHrs = [], covertHrs = [];

  hoursOrder.forEach((hr, idx) => {
    const x = stripX + padX + idx * (cellW + gap);
    const hMid = hr + 0.5;
    const isDay = inRange(hMid, icnm, fcnv);
    const isMoon = hasMoonLight && inRange(hMid, mRise, mSet);
    const isFog = fogOn && inRange(hMid, fogStart, fogEnd);

    let fill = '#0b132b', visName = 'VISIBILIDAD NULA', reason = 'Oscuridad total (sin luz solar ni iluminación lunar efectiva)';
    if (isFog) {
      fill = '#0b132b'; visName = 'VISIBILIDAD NULA'; reason = `${fogLabel} activa (${fmtMil(fogStartStr)}–${fmtMil(fogEndStr)})`; covertHrs.push(hr);
    } else if (isDay) {
      fill = '#fde047'; visName = 'BUENA VISIBILIDAD'; reason = `Luz solar diurna (ICNV ${icnmStr} – FCNV ${fcnvStr})`; goodHrs.push(hr);
    } else if (isMoon) {
      fill = '#94a3b8'; visName = 'VISIBILIDAD LIMITADA'; reason = `Horario nocturno con iluminación lunar (${phase}, ${mRiseStr}–${mSetStr})`;
    } else {
      covertHrs.push(hr);
    }
    const hrSpan = `${String(hr).padStart(2, '0')}00–${String((hr + 1) % 24).padStart(2, '0')}00`;
    const safeTip = `${hrSpan} · ${visName}: ${reason}`.replace(/'/g, '').replace(/"/g, '');

    rects += `<rect x="${x.toFixed(1)}" y="${barY}" width="${cellW.toFixed(1)}" height="${barH}" fill="${fill}" stroke="#64748b" stroke-width="1" style="cursor:pointer;" onmouseenter="showVisHourReason('${safeTip}')"><title>${safeTip}</title></rect>`;
    labels += `<text x="${(x + cellW / 2).toFixed(1)}" y="${barY - 9}" fill="#0f172a" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${String(hr).padStart(2, '0')}00</text>`;

    if (Math.floor(icnm) === hr) {
      const mx = x + (icnm - hr) * cellW;
      markers += `<line x1="${mx.toFixed(1)}" y1="${barY - 3}" x2="${mx.toFixed(1)}" y2="${barY + barH + 3}" stroke="#ef4444" stroke-width="2" stroke-dasharray="3,2"/>`;
      markers += `<text x="${mx.toFixed(1)}" y="${barY + barH + 13}" fill="#dc2626" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">ICNV</text>`;
    }
    if (Math.floor(fcnv) === hr) {
      const mx = x + (fcnv - hr) * cellW;
      markers += `<line x1="${mx.toFixed(1)}" y1="${barY - 3}" x2="${mx.toFixed(1)}" y2="${barY + barH + 3}" stroke="#2563eb" stroke-width="2" stroke-dasharray="3,2"/>`;
      markers += `<text x="${mx.toFixed(1)}" y="${barY + barH + 13}" fill="#1d4ed8" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">FCNV</text>`;
    }
  });

  const fmtSpan = (arr) => arr.length ? `${String(arr[0]).padStart(2, '0')}00 – ${String((arr[arr.length - 1] + 1) % 24).padStart(2, '0')}00` : 'Ninguna';
  const winSvg = showWin ? `
    <rect x="${stripX}" y="446" width="${stripW}" height="46" rx="8" fill="#1e293b" stroke="#475569" stroke-width="1"/>
    <text x="${stripX + 16}" y="465" fill="#fde047" font-size="11" font-weight="700" font-family="Inter, sans-serif">VENTANAS TÁCTICAS (ME 1-132):</text>
    <text x="${stripX + 215}" y="465" fill="#e2e8f0" font-size="11" font-family="JetBrains Mono, monospace">Observación / Apoyo Aéreo: ${fmtSpan(goodHrs)}</text>
    <text x="${stripX + 16}" y="483" fill="#38bdf8" font-size="11" font-family="JetBrains Mono, monospace">Infiltración / Movimiento Encubierto (Visib. Nula): ${fmtSpan(covertHrs)}</text>
  ` : '';

  const cardY = 312;
  const fogText = fogOn ? `${fogLabel}: ${fmtMil(fogStartStr)} A ${fmtMil(fogEndStr)}` : 'Sin factores restrictivos activos';

  document.getElementById('visTableContainer').innerHTML = `
    <svg id="visTableSVG" xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="background:#3b4859;border-radius:12px;max-width:100%;height:auto;">
      <rect x="220" y="18" width="540" height="38" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.5"/>
      <text x="490" y="42" fill="#0f172a" font-size="16" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">Condiciones Meteorológicas: Tabla de Visibilidad del Día "D"</text>
      <rect x="385" y="66" width="210" height="22" fill="#fde047" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="81" fill="#0f172a" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">BUENA VISIBILIDAD</text>
      <rect x="385" y="88" width="210" height="22" fill="#94a3b8" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="103" fill="#0f172a" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">VISIBILIDAD LIMITADA</text>
      <rect x="385" y="110" width="210" height="22" fill="#0b132b" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="125" fill="#ffffff" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">VISIBILIDAD NULA</text>
      <text x="490" y="160" fill="#ef4444" font-size="17" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">DÍA "D" — ${dateVal}</text>
      <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" fill="#ffffff"/>
      ${labels}${rects}${markers}
      <rect x="${stripX + 18}" y="${cardY}" width="245" height="30" fill="#0f172a"/>
      <text x="${stripX + 140}" y="${cardY + 20}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">ILUMINACIÓN SOLAR</text>
      <rect x="${stripX + 18}" y="${cardY + 30}" width="245" height="32" fill="#fde047" stroke="#0f172a" stroke-width="1"/>
      <text x="${stripX + 140}" y="${cardY + 51}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">ICNV: ${icnmStr}</text>
      <rect x="${stripX + 18}" y="${cardY + 62}" width="245" height="32" fill="#fde047" stroke="#0f172a" stroke-width="1"/>
      <text x="${stripX + 140}" y="${cardY + 83}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">FCNV: ${fcnvStr}</text>
      <rect x="330" y="${cardY}" width="320" height="44" fill="#0f172a"/>
      <text x="490" y="${cardY + 19}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">ILUMINACIÓN LUNAR</text>
      <text x="490" y="${cardY + 36}" fill="#38bdf8" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${phaseUpper} DESDE ${dayRange}</text>
      <rect x="330" y="${cardY + 44}" width="320" height="32" fill="#bfdbfe" stroke="#0f172a" stroke-width="1"/>
      <text x="490" y="${cardY + 65}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">SALIDA: ${mRiseStr}</text>
      <rect x="330" y="${cardY + 76}" width="320" height="32" fill="#bfdbfe" stroke="#0f172a" stroke-width="1"/>
      <text x="490" y="${cardY + 97}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">PUESTA: ${mSetStr}</text>
      <rect x="690" y="${cardY}" width="245" height="30" fill="#0f172a"/>
      <text x="812" y="${cardY + 20}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">Otros factores meteorológicos</text>
      <rect x="690" y="${cardY + 30}" width="245" height="36" fill="#1d4ed8" stroke="#0f172a" stroke-width="1"/>
      <text x="812" y="${cardY + 52}" fill="#ffffff" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${fogText}</text>
      ${winSvg}
    </svg>`;
}

function exportVisibilitySVG() {
  const svgEl = document.getElementById('visTableSVG'); if (!svgEl) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' }));
  a.download = `Tabla_Visibilidad_${dStr()}.svg`; a.click(); showToast('SVG exportado.', 'success');
}

function exportVisibilityPNG() {
  const svgEl = document.getElementById('visTableSVG'); if (!svgEl) return;
  const img = new Image(), url = URL.createObjectURL(new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' }));
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = svgEl.getAttribute('width') * 2; c.height = svgEl.getAttribute('height') * 2;
    const ctx = c.getContext('2d'); ctx.scale(2, 2); ctx.drawImage(img, 0, 0); URL.revokeObjectURL(url);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `Tabla_Visibilidad_${dStr()}.png`; a.click(); showToast('PNG exportado.', 'success');
  };
  img.src = url;
}

window.showVisHourReason = function(txt) {
  const el = document.getElementById('visHoverInfo');
  if (el) el.textContent = txt;
};

function copyCcmmDoctrinalReport() {
  const d = state.ccmmData;
  const dateVal = document.getElementById('tbDate').value || dStr();
  const icnm = document.getElementById('tbICNM').value || '05:35';
  const fcnv = document.getElementById('tbFCNV').value || '18:30';
  const phase = document.getElementById('tbMoonPhase').value;
  const fogOn = document.getElementById('tbFogActive').checked;
  const fogLabel = document.getElementById('tbFogLabel').value || 'Neblina Espesa';
  const fogStart = document.getElementById('tbFogStart').value || '04:00';
  const fogEnd = document.getElementById('tbFogEnd').value || '07:00';
  const dirs = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
  const card = dirs[Math.round(d.windDir / 45) % 8];
  const bf = getBeaufortInfo(d.wind);

  const text = `EFECTOS DE LAS CONDICIONES METEOROLÓGICAS (ME 1-132) — DÍA "D" (${dateVal})\n` +
    `1. Visibilidad e Iluminación: ICNV ${icnm}, FCNV ${fcnv}, ${phase}. Visibilidad base ${d.vis} m${fogOn ? `, reducida por ${fogLabel} (${fogStart}–${fogEnd})` : ''}.\n` +
    `2. Transitabilidad: Lluvia acumulada 7d de ${d.rain7} mm y caudal fluvial ${d.discharge} m³/s (${d.trend}).\n` +
    `3. Personal: Temp ${d.temp}°C (Mín ${Number(d.tMin).toFixed(1)}°C / Máx ${Number(d.tMax).toFixed(1)}°C), Humedad ${d.hum}%.\n` +
    `4. Equipos y Armamento: Viento ${d.wind} km/h dirección ${card} (${bf.text}).\n` +
    `5. Comunicaciones: Nubosidad ${d.cloud}%, Presión ${d.press} hPa.`;

  const box = document.getElementById('ccmmReportBox');
  if (box) { box.textContent = text; box.classList.remove('hidden'); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Redacción doctrinal copiada.', 'success')).catch(() => showToast('Redacción generada debajo.', 'info'));
  }
}

// =========================================================================
// MOTOR DE EFECTOS ATMOSFÉRICOS SUAVES (VIENTO + LLUVIA + NUBES + NIEBLA)
// =========================================================================
function setCcmmSourceMode(mode) {
  state.ccmmSourceMode = mode;
  const bReal = document.getElementById('btnCcmmModeReal');
  const bAcad = document.getElementById('btnCcmmModeAcad');
  if (bReal && bAcad) {
    bReal.className = mode === 'real' ? 'px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300 border border-sky-500/50 cursor-pointer' : 'px-1.5 py-0.5 rounded text-slate-400 hover:text-white border border-transparent cursor-pointer';
    bAcad.className = mode === 'academic' ? 'px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300 border border-sky-500/50 cursor-pointer' : 'px-1.5 py-0.5 rounded text-slate-400 hover:text-white border border-transparent cursor-pointer';
  }
  applyCcmmTimelineHour(state.ccmmHourIdx);
  if (mode === 'real' && !state.ccmmHourly) fetchCCMMData();
}

function toggleCcmmLayer(key) {
  state.ccmmActiveLayers[key] = !state.ccmmActiveLayers[key];
  const mapBtn = { heat: 'btnLayerHeat', wind: 'btnLayerWind', rain: 'btnLayerRain', clouds: 'btnLayerClouds', fog: 'btnLayerFog', radar: 'btnLayerRadar', river: 'btnLayerRiver' };
  document.getElementById(mapBtn[key])?.classList.toggle('active', state.ccmmActiveLayers[key]);
  if (key === 'heat') {
    const chk = document.getElementById('chkShowHeatMap');
    if (chk) chk.checked = state.ccmmActiveLayers.heat;
  }
  if (key === 'radar') toggleRainViewerRadar(state.ccmmActiveLayers.radar);
  renderCCMMMap();
}

async function toggleRainViewerRadar(enable) {
  if (!state.ccmmMap) return;
  if (state.rainViewerLayer) { state.ccmmMap.removeLayer(state.rainViewerLayer); state.rainViewerLayer = null; }
  if (!enable) return;
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json').then(r => r.json());
    const past = res?.radar?.past || [];
    const latest = past[past.length - 1];
    if (!latest) return showToast('Sin imágenes de radar disponibles.', 'warn');
    state.rainViewerLayer = L.tileLayer(`${res.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: 0.58, zIndex: 410, attribution: 'RainViewer' }).addTo(state.ccmmMap);
    showToast('Radar satelital RainViewer activado.', 'success');
  } catch (_) { showToast('No se pudo conectar con RainViewer.', 'warn'); }
}

const windParticles = [], rainDrops = [], cloudPuffs = [], fogBanks = [];

function startWindAnimation() {
  stopWindAnimation();
  if (state.activeTab !== 'ccmm') return;
  const canvas = document.getElementById('ccmmWindCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const resize = () => {
    const p = canvas.parentElement;
    if (!p) return;
    canvas.width = p.clientWidth || 800;
    canvas.height = p.clientHeight || 500;
  };
  resize();

  if (!windParticles.length) {
    for (let i = 0; i < 60; i++) windParticles.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, life: Math.random() * 80 });
    for (let i = 0; i < 95; i++) rainDrops.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, len: 10 + Math.random() * 14, spd: 8 + Math.random() * 6 });
    for (let i = 0; i < 14; i++) cloudPuffs.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, r: 70 + Math.random() * 90 });
    for (let i = 0; i < 10; i++) fogBanks.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, w: 220 + Math.random() * 240, h: 70 + Math.random() * 70, ph: Math.random() * 6.28 });
  }

  const loop = () => {
    if (state.activeTab !== 'ccmm') { stopWindAnimation(); return; }
    if (canvas.width !== canvas.parentElement.clientWidth || canvas.height !== canvas.parentElement.clientHeight) resize();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const Lyr = state.ccmmActiveLayers;
    const d = state.ccmmData;
    const rad = ((d.windDir || 225) * Math.PI) / 180;
    const speed = Math.max(0.6, Math.min(4.2, (d.wind || 12) / 10));
    const vx = Math.sin(rad) * speed * 1.4;
    const vy = -Math.cos(rad) * speed * 1.4;

    // Transiciones suaves (fade in / fade out)
    const targetRain = (Lyr.rain && d.rain > 0.05) ? Math.min(1, 0.25 + d.rain / 6) : 0;
    const targetCloud = (Lyr.clouds && d.cloud > 15) ? Math.min(0.85, (d.cloud / 100) * 0.85) : 0;
    const targetFog = (Lyr.fog && d.vis < 4000) ? Math.min(0.9, 1 - d.vis / 4200) : 0;

    state.ccmmAnimState.rainOp  += (targetRain  - state.ccmmAnimState.rainOp)  * 0.06;
    state.ccmmAnimState.cloudOp += (targetCloud - state.ccmmAnimState.cloudOp) * 0.05;
    state.ccmmAnimState.fogOp   += (targetFog   - state.ccmmAnimState.fogOp)   * 0.05;

    // 1. Nubes deslizándose suavemente
    if (state.ccmmAnimState.cloudOp > 0.02) {
      cloudPuffs.forEach(cp => {
        cp.x += vx * 0.35; cp.y += vy * 0.35;
        if (cp.x < -cp.r) cp.x = canvas.width + cp.r;
        if (cp.x > canvas.width + cp.r) cp.x = -cp.r;
        if (cp.y < -cp.r) cp.y = canvas.height + cp.r;
        if (cp.y > canvas.height + cp.r) cp.y = -cp.r;
        const grad = ctx.createRadialGradient(cp.x, cp.y, 10, cp.x, cp.y, cp.r);
        grad.addColorStop(0, `rgba(226, 232, 240, ${(0.22 * state.ccmmAnimState.cloudOp).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(226, 232, 240, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(cp.x, cp.y, cp.r, 0, Math.PI * 2); ctx.fill();
      });
    }

    // 2. Niebla / Neblina en movimiento translúcido
    if (state.ccmmAnimState.fogOp > 0.02) {
      fogBanks.forEach(fb => {
        fb.x += 0.45 + vx * 0.2; fb.ph += 0.01;
        if (fb.x > canvas.width + fb.w) fb.x = -fb.w;
        if (fb.x < -fb.w) fb.x = canvas.width + fb.w;
        const grad = ctx.createRadialGradient(fb.x, fb.y + Math.sin(fb.ph) * 10, 15, fb.x, fb.y, fb.w * 0.6);
        grad.addColorStop(0, `rgba(203, 213, 225, ${(0.34 * state.ccmmAnimState.fogOp).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(203, 213, 225, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.ellipse(fb.x, fb.y, fb.w * 0.6, fb.h, 0, 0, Math.PI * 2); ctx.fill();
      });
    }

    // 3. Flujo de viento animado
    if (Lyr.wind) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      windParticles.forEach(pt => {
        const ox = pt.x, oy = pt.y;
        pt.x += vx; pt.y += vy; pt.life += 1;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(pt.x + vx * 5, pt.y + vy * 5); ctx.stroke();
        if (pt.life > 90 || pt.x < -20 || pt.x > canvas.width + 20 || pt.y < -20 || pt.y > canvas.height + 20) {
          pt.x = Math.random() * canvas.width; pt.y = Math.random() * canvas.height; pt.life = 0;
        }
      });
    }

    // 4. Lluvia animada (inclinada por el viento)
    if (state.ccmmAnimState.rainOp > 0.02) {
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.65 * state.ccmmAnimState.rainOp).toFixed(3)})`;
      ctx.lineWidth = d.rain > 7 ? 1.7 : 1.1;
      const count = Math.floor(rainDrops.length * Math.min(1, 0.35 + state.ccmmAnimState.rainOp));
      for (let i = 0; i < count; i++) {
        const rd = rainDrops[i];
        rd.x += vx * 0.9; rd.y += rd.spd;
        if (rd.y > canvas.height) { rd.y = -15; rd.x = Math.random() * canvas.width; }
        if (rd.x > canvas.width) rd.x = 0; if (rd.x < 0) rd.x = canvas.width;
        ctx.beginPath(); ctx.moveTo(rd.x, rd.y); ctx.lineTo(rd.x + vx * 1.4, rd.y + rd.len); ctx.stroke();
      }
      // Destello sutil en tormenta fuerte
      if (d.rain >= 12 && Math.random() < 0.012) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }

    state.ccmmWindAnimId = requestAnimationFrame(loop);
  };
  state.ccmmWindAnimId = requestAnimationFrame(loop);
}

function stopWindAnimation() {
  if (state.ccmmWindAnimId) { cancelAnimationFrame(state.ccmmWindAnimId); state.ccmmWindAnimId = null; }
  const canvas = document.getElementById('ccmmWindCanvas');
  if (canvas) { const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
}

// Timeline 24h (0..23 -> 1800..1700)
function applyCcmmTimelineHour(idx) {
  state.ccmmHourIdx = Number(idx) || 0;
  const hours = getHourlySlice24();
  const hCur = hours[state.ccmmHourIdx] || hours[0];

  const lbl = document.getElementById('ccmmTimelineHour');
  if (lbl) lbl.textContent = `${hCur.label} hrs`;

  state.ccmmData.temp = hCur.temp;
  state.ccmmData.hum = hCur.hum;
  state.ccmmData.rain = hCur.rain;
  state.ccmmData.cloud = hCur.cloud;
  state.ccmmData.vis = hCur.vis;
  state.ccmmData.wind = hCur.wind;
  state.ccmmData.windDir = hCur.windDir;

  renderCCMMCards(true);
  renderCCMMMatrix();
  renderCCMMMap();
  renderCcmmHourlyStrips();

  const icnm = timeToHourFloat(document.getElementById('tbICNM')?.value || '05:35');
  const fcnv = timeToHourFloat(document.getElementById('tbFCNV')?.value || '18:30');
  const mRise = timeToHourFloat(document.getElementById('tbMoonRise')?.value || '13:00');
  const mSet = timeToHourFloat(document.getElementById('tbMoonSet')?.value || '01:00');
  const phase = document.getElementById('tbMoonPhase')?.value || '';
  const inR = (h, s, e) => s <= e ? (h >= s && h < e) : (h >= s || h < e);
  const hMid = hCur.hr + 0.5;

  const isFog = hCur.vis < 2500;
  const isDay = inR(hMid, icnm, fcnv);
  const isMoon = !phase.startsWith('Luna Nueva') && inR(hMid, mRise, mSet);

  const tint = document.getElementById('ccmmLightTint');
  const badge = document.getElementById('ccmmTimelineBadge');
  const det = document.getElementById('ccmmTimelineDetail');

  if (isFog) {
    if (tint) tint.style.backgroundColor = 'rgba(148, 163, 184, 0.28)';
    if (badge) { badge.textContent = classifyFog(hCur.vis).label.toUpperCase(); badge.className = 'px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold'; }
  } else if (isDay) {
    if (tint) tint.style.backgroundColor = 'rgba(0, 0, 0, 0)';
    if (badge) { badge.textContent = 'BUENA VISIB.'; badge.className = 'px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold'; }
  } else if (isMoon) {
    if (tint) tint.style.backgroundColor = 'rgba(15, 23, 42, 0.24)';
    if (badge) { badge.textContent = 'VISIB. LIMITADA (LUNA)'; badge.className = 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold'; }
  } else {
    if (tint) tint.style.backgroundColor = 'rgba(5, 8, 15, 0.42)';
    if (badge) { badge.textContent = 'VISIB. NULA (NOCHE)'; badge.className = 'px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold'; }
  }
  if (det) det.textContent = `${Number(hCur.temp).toFixed(1)}°C · ${classifyRain(hCur.rain).label} · ${Math.round(hCur.cloud)}% nubes · ${getBeaufortInfo(hCur.wind).name}`;
}

function toggleCcmmPlay() {
  state.ccmmPlaying = !state.ccmmPlaying;
  const btn = document.getElementById('btnCcmmPlay');
  if (btn) btn.textContent = state.ccmmPlaying ? '⏸' : '▶';
  if (state.ccmmPlayTimer) { clearInterval(state.ccmmPlayTimer); state.ccmmPlayTimer = null; }
  if (state.ccmmPlaying) {
    state.ccmmPlayTimer = setInterval(() => {
      const next = (state.ccmmHourIdx + 1) % 24;
      const rng = document.getElementById('rngCcmmHour');
      if (rng) rng.value = next;
      applyCcmmTimelineHour(next);
    }, 950);
  }
}

function openCcmmDrawer(tab) {
  const dr = document.getElementById('ccmmDrawer');
  const tl = document.getElementById('ccmmTimelineBar');
  if (!state.sidebarCollapsed && typeof setSidebarCollapsed === 'function') {
    state.ccmmDrawerCollapsedSidebar = true;
    setSidebarCollapsed(true);
  }
  if (dr) dr.classList.remove('hidden');
  if (tl) tl.classList.add('hidden');
  ['ccmmTabVis', 'ccmmTabMatrix'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
  if (tab === 'vis') { document.getElementById('ccmmTabVis')?.classList.remove('hidden'); rebuildVisibilityTable(); }
  if (tab === 'matrix') { document.getElementById('ccmmTabMatrix')?.classList.remove('hidden'); renderCCMMMatrix(); }
  document.querySelectorAll('.ccmm-drawer-tab').forEach(b => {
    const active = b.dataset.ccmmTab === tab;
    b.className = `ccmm-drawer-tab px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${active ? 'bg-sky-500/20 text-sky-300 border border-sky-500/45' : 'text-slate-400 hover:text-white border border-transparent'}`;
  });
}

function closeCcmmDrawer() {
  document.getElementById('ccmmDrawer')?.classList.add('hidden');
  document.getElementById('ccmmTimelineBar')?.classList.remove('hidden');
  if (state.ccmmDrawerCollapsedSidebar && typeof setSidebarCollapsed === 'function') {
    state.ccmmDrawerCollapsedSidebar = false;
    setSidebarCollapsed(false);
  }
}

// =========================================================================
// DASHBOARD DOCTRINAL DETALLADO ("MÁS DETALLES") + EXPORTACIÓN HTML / PNG
// =========================================================================
function buildCcmmDashboardData() {
  const d = state.ccmmData;
  const bf = getBeaufortInfo(d.wind);
  const dirs = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
  const card = dirs[Math.round(d.windDir / 45) % 8];
  const fogOn = document.getElementById('tbFogActive')?.checked;
  const phase = document.getElementById('tbMoonPhase')?.value || 'Cuarto Creciente (50%)';
  const icnm = document.getElementById('tbICNM')?.value || '05:35';
  const fcnv = document.getElementById('tbFCNV')?.value || '18:30';

  const kpis = [
    { icon: '🌡️', label: 'Temperatura', val: `${Number(d.temp).toFixed(1)}°C`, sub: `Mín ${Number(d.tMin).toFixed(0)}° / Máx ${Number(d.tMax).toFixed(0)}°` },
    { icon: '💨', label: 'Viento', val: `${Number(d.wind).toFixed(1)} km/h`, sub: `${card} · ${bf.name}` },
    { icon: '🌧️', label: 'Lluvia 7d', val: `${Number(d.rain7).toFixed(1)} mm`, sub: `Hoy: ${Number(d.rain).toFixed(1)} mm` },
    { icon: '🌊', label: 'Caudal GloFAS', val: `${Number(d.discharge).toFixed(1)} m³/s`, sub: d.trend },
    { icon: '👁️', label: 'Visibilidad', val: d.vis >= 1000 ? `${(d.vis/1000).toFixed(1)} km` : `${Math.round(d.vis)} m`, sub: classifyFog(d.vis).label },
    { icon: '🌙', label: 'Iluminación', val: `${icnm}–${fcnv}`, sub: phase }
  ];

  const cards = [
    {
      icon: '🪖',
      title: '1. Personal y Salud Operacional',
      status: (d.temp > 34 || d.temp < 4) ? 'DESFAVORABLE' : ((d.temp > 29 || d.hum > 85) ? 'MARGINAL' : 'FAVORABLE'),
      score: (d.temp > 34 || d.temp < 4) ? 35 : ((d.temp > 29 || d.hum > 85) ? 68 : 92),
      summary: `Temp ${d.temp}°C (Mín ${Number(d.tMin).toFixed(1)}° / Máx ${Number(d.tMax).toFixed(1)}°) · Humedad ${d.hum}%`,
      details: d.temp > 29
        ? 'Riesgo de fatiga térmica y deshidratación. Incrementar ciclos de descanso en sombra, dotación de agua y vigilancia de golpe de calor en marchas con equipo completo.'
        : (d.temp < 8
          ? 'Bajas temperaturas con riesgo de hipotermia nocturna y rigidez muscular. Prever vestuario térmico, sacos de dormir y protección en puestos de vigilancia.'
          : 'Rango térmico óptimo para operaciones sostenidas a pie y maniobras prolongadas sin sobrecarga fisiológica.')
    },
    {
      icon: '🎯',
      title: '2. Equipos, Armamento y Balística',
      status: d.wind > 35 ? 'DESFAVORABLE' : (d.rain > 5 || d.hum > 85 ? 'MARGINAL' : 'FAVORABLE'),
      score: d.wind > 35 ? 40 : (d.rain > 5 ? 70 : 90),
      summary: `Viento ${d.wind} km/h (${bf.text}) · Lluvia ${d.rain} mm`,
      details: `Vientos de ${d.wind} km/h dirección ${card} ${d.wind > 25 ? 'exigen corrección balística lateral en tiros de mortero, artillería y francotiradores.' : 'permiten tiro preciso con correcciones mínimas.'} Humedad de ${d.hum}% ${d.hum > 80 ? 'acelera corrosión y requiere limpieza frecuente de cerrojos y ópticas.' : 'sin impacto crítico en mantenimiento.'}`
    },
    {
      icon: '📡',
      title: '3. Comunicaciones y Guerra Electrónica',
      status: (d.cloud > 90 && d.rain > 10) ? 'MARGINAL' : 'FAVORABLE',
      score: (d.cloud > 90 && d.rain > 10) ? 72 : 94,
      summary: `Nubosidad ${d.cloud}% · Presión ${d.press} hPa`,
      details: `Enlaces VHF/UHF tácticos estables. ${d.rain > 8 ? 'Lluvia intensa puede atenuar enlaces satelitales de alta frecuencia (bandas Ku/Ka) y microondas.' : 'Sin atenuación atmosférica relevante para enlaces satelitales ni radioenlaces.'} Proteger conectores y baterías ante humedad (${d.hum}%).`
    },
    {
      icon: '🚙',
      title: '4. Transitabilidad y Obstáculos Fluviales',
      status: d.rain7 > 25 ? 'DESFAVORABLE' : (d.rain7 > 8 || d.discharge > 50 ? 'MARGINAL' : 'FAVORABLE'),
      score: d.rain7 > 25 ? 30 : (d.rain7 > 8 ? 65 : 92),
      summary: `Lluvia 7d: ${d.rain7} mm · Caudal GloFAS: ${d.discharge} m³/s (${d.trend})`,
      details: d.rain7 > 25
        ? 'Suelos arcillosos y trochas saturadas; alto riesgo de atascamiento para vehículos a rueda y reducción de velocidad de columnas mecanizadas. Evaluar crecidas en vados.'
        : 'Suelo firme apto para desplazamiento a pie, ruedas y orugas. Mantener monitoreo del caudal fluvial en puntos de pasaje.'
    },
    {
      icon: '🌙',
      title: '5. Visibilidad, Óptica y Sensores (NVG)',
      status: (d.vis < 2000 || fogOn) ? 'MARGINAL' : 'FAVORABLE',
      score: (d.vis < 2000 || fogOn) ? 60 : 90,
      summary: `Visib. ${d.vis} m · ICNV ${icnm} / FCNV ${fcnv} · ${phase}`,
      details: `Iluminación lunar (${phase}) ${phase.startsWith('Luna Nueva') ? 'muy baja: reduce rendimiento de visores nocturnos pasivos (NVG) y favorece infiltración.' : 'suficiente para empleo eficaz de visores nocturnos (NVG).'}${fogOn ? ' La presencia de neblina degrada la observación visual y atenúa parcialmente sensores infrarrojos/láser.' : ''}`
    },
    {
      icon: '🚁',
      title: '6. Drones (UAV) y Apoyo Aéreo',
      status: (d.wind > 32 || d.vis < 1500) ? 'DESFAVORABLE' : (d.cloud > 75 || d.wind > 20 ? 'MARGINAL' : 'FAVORABLE'),
      score: (d.wind > 32 || d.vis < 1500) ? 32 : (d.cloud > 75 ? 68 : 92),
      summary: `Viento ${d.wind} km/h · Nubes ${d.cloud}% · Visib. ${d.vis} m`,
      details: d.wind > 28
        ? 'Ráfagas peligrosas para drones tácticos ligeros (reducción de autonomía de batería y estabilidad de cámara). Techo nuboso puede restringir apoyo aéreo cercano.'
        : 'Condiciones favorables para operaciones de reconocimiento con drones (UAV) y observación aérea.'
    },
    {
      icon: '💨',
      title: '7. Empleo de Humo y Agentes QBRN',
      status: (d.wind < 5 || d.wind > 30) ? 'MARGINAL' : 'FAVORABLE',
      score: (d.wind < 5 || d.wind > 30) ? 62 : 88,
      summary: `Dirección del viento: ${card} (${Math.round(d.windDir)}°) · ${d.wind} km/h`,
      details: `El humo táctico y aerosoles se desplazarán desde el ${card}. ${d.wind > 25 ? 'Viento fuerte dispersa rápidamente las cortinas de humo.' : (d.wind < 6 ? 'Viento muy débil hace que el humo se estanque sobre la posición propia.' : 'Velocidad ideal para mantener cortinas de humo estables y predecibles.')}`
    }
  ];
  return { date: document.getElementById('tbDate')?.value || dStr(), kpis, cards };
}

function openCcmmDashboard() {
  const data = buildCcmmDashboardData();
  document.getElementById('ccmmDashSubtitle').textContent = `Día "D" (${data.date}) · Evaluación táctica integral ME 1-132 (PICB)`;
  const colMap = {
    FAVORABLE: { badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', bar: '#10b981' },
    MARGINAL:  { badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40', bar: '#f59e0b' },
    DESFAVORABLE: { badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40', bar: '#ef4444' }
  };
  document.getElementById('ccmmDashBody').innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      ${data.kpis.map(k => `
        <div class="bg-obsidian-950/85 border border-slate-800 rounded-xl p-3 flex flex-col gap-0.5">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5"><span>${k.icon}</span><span>${k.label}</span></div>
          <div class="text-sm font-extrabold font-mono-tac text-white">${k.val}</div>
          <div class="text-[10px] text-sky-300 truncate">${k.sub}</div>
        </div>`).join('')}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      ${data.cards.map(c => {
        const st = colMap[c.status];
        return `<div class="bg-obsidian-950/80 border border-slate-800 rounded-xl p-4 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <h4 class="text-xs font-bold text-white flex items-center gap-2"><span class="text-base">${c.icon}</span><span>${c.title}</span></h4>
            <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${st.badge}">${c.status}</span>
          </div>
          <div class="text-[11px] font-mono-tac text-sky-300">${c.summary}</div>
          <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div style="width:${c.score}%;background:${st.bar};height:100%;transition:width 0.5s ease;"></div>
          </div>
          <p class="text-[11.5px] text-slate-300 leading-relaxed">${c.details}</p>
        </div>`;
      }).join('')}
    </div>`;
  document.getElementById('modalCcmmDashboard').classList.remove('hidden');
}

function exportDashboardHTML() {
  const data = buildCcmmDashboardData();
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Dashboard CCMM — ${data.date}</title>
  <style>
    body{margin:0;padding:28px;font-family:'Segoe UI',system-ui,sans-serif;background:#0b1120;color:#e2e8f0;}
    h1{margin:0 0 6px;font-size:22px;color:#38bdf8;} .sub{color:#94a3b8;font-size:13px;margin-bottom:18px;}
    .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:18px;}
    .kpi{background:#111827;border:1px solid #1f2937;border-radius:10px;padding:12px;}
    .kpi-l{font-size:11px;color:#94a3b8;text-transform:uppercase;} .kpi-v{font-size:18px;font-weight:800;font-family:Consolas,monospace;color:#fff;margin:2px 0;} .kpi-s{font-size:11px;color:#7dd3fc;}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;}
    .card{background:#111827;border:1px solid #1f2937;border-radius:12px;padding:16px;animation:fadeUp .5s ease both;}
    .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;}
    .badge{padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;}
    .FAVORABLE{background:#064e3b;color:#6ee7b7;} .MARGINAL{background:#78350f;color:#fde68a;} .DESFAVORABLE{background:#7f1d1d;color:#fecaca;}
    .bar-bg{height:6px;background:#1f2937;border-radius:999px;overflow:hidden;margin:8px 0;}
    .bar{height:100%;animation:grow 1s ease forwards;}
    .sum{font-family:Consolas,monospace;font-size:12px;color:#7dd3fc;} p{font-size:13px;line-height:1.5;color:#cbd5e1;margin:8px 0 0;}
    @keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
    @keyframes grow{from{width:0}}
  </style></head><body>
  <h1>DASHBOARD DOCTRINAL DE EFECTOS CCMM — ME 1-132 (PICB)</h1>
  <div class="sub">Día "D": ${data.date} · Generado por Variables de la Misión</div>
  <div class="kpis">${data.kpis.map(k => `<div class="kpi"><div class="kpi-l">${k.icon} ${k.label}</div><div class="kpi-v">${k.val}</div><div class="kpi-s">${k.sub}</div></div>`).join('')}</div>
  <div class="grid">${data.cards.map(c => {
    const col = c.status === 'FAVORABLE' ? '#10b981' : (c.status === 'MARGINAL' ? '#f59e0b' : '#ef4444');
    return `<div class="card"><div class="head"><strong>${c.icon} ${c.title}</strong><span class="badge ${c.status}">${c.status}</span></div><div class="sum">${c.summary}</div><div class="bar-bg"><div class="bar" style="width:${c.score}%;background:${col}"></div></div><p>${c.details}</p></div>`;
  }).join('')}</div></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  a.download = `Dashboard_CCMM_${data.date}.html`;
  a.click();
  showToast('Dashboard HTML interactivo descargado.', 'success');
}

// Exportación PNG 16:9 Horizontal (1920 x 1080) lista para PowerPoint
function exportDashboardPNG() {
  const data = buildCcmmDashboardData();
  const W = 1920, H = 1080;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // Fondo panorámico limpio
  ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, 102);
  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 102); ctx.lineTo(W, 102); ctx.stroke();

  ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 34px Segoe UI, sans-serif';
  ctx.fillText('DASHBOARD DOCTRINAL DE EFECTOS CCMM — ME 1-132 (PICB)', 48, 52);
  ctx.fillStyle = '#94a3b8'; ctx.font = '18px Consolas, monospace';
  ctx.fillText(`DÍA "D": ${data.date}  ·  EVALUACIÓN OPERACIONAL PARA PERSONAL, ARMAMENTO, COMUNICACIONES, SENSORES, UAV Y QBRN`, 48, 84);

  // Franja de 6 KPIs superiores
  const kpiW = (W - 96 - 5 * 18) / 6;
  data.kpis.forEach((k, i) => {
    const kx = 48 + i * (kpiW + 18), ky = 122, kh = 106;
    ctx.fillStyle = '#111827'; ctx.fillRect(kx, ky, kpiW, kh);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.5; ctx.strokeRect(kx, ky, kpiW, kh);
    ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Segoe UI, sans-serif';
    ctx.fillText(`${k.icon} ${k.label.toUpperCase()}`, kx + 16, ky + 28);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px Consolas, monospace';
    ctx.fillText(k.val, kx + 16, ky + 64);
    ctx.fillStyle = '#7dd3fc'; ctx.font = '14px Segoe UI, sans-serif';
    ctx.fillText(k.sub.slice(0, 26), kx + 16, ky + 90);
  });

  const wrap = (text, maxW) => {
    const words = text.split(' '), lines = []; let cur = '';
    words.forEach(w => {
      if (ctx.measureText(cur + ' ' + w).width > maxW) { lines.push(cur.trim()); cur = w; }
      else cur += ' ' + w;
    });
    if (cur.trim()) lines.push(cur.trim());
    return lines;
  };

  // Fila 1: 4 tarjetas | Fila 2: 3 tarjetas (distribución panorámica 16:9)
  const drawCard = (card, x, y, w, h) => {
    ctx.fillStyle = '#111827'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);

    const stCol = card.status === 'FAVORABLE' ? '#10b981' : (card.status === 'MARGINAL' ? '#f59e0b' : '#ef4444');
    ctx.fillStyle = stCol; ctx.fillRect(x, y, w, 5);

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px Segoe UI, sans-serif';
    ctx.fillText(`${card.icon} ${card.title}`, x + 18, y + 38);

    ctx.fillStyle = stCol; ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillText(card.status, x + w - 125, y + 38);

    ctx.fillStyle = '#7dd3fc'; ctx.font = '14px Consolas, monospace';
    ctx.fillText(card.summary.slice(0, 56), x + 18, y + 68);

    ctx.fillStyle = '#1e293b'; ctx.fillRect(x + 18, y + 84, w - 36, 8);
    ctx.fillStyle = stCol; ctx.fillRect(x + 18, y + 84, (w - 36) * (card.score / 100), 8);

    ctx.fillStyle = '#cbd5e1'; ctx.font = '16px Segoe UI, sans-serif';
    wrap(card.details, w - 36).slice(0, 8).forEach((ln, li) => ctx.fillText(ln, x + 18, y + 124 + li * 25));
  };

  const gap = 22;
  const r1W = (W - 96 - 3 * gap) / 4;
  for (let i = 0; i < 4; i++) drawCard(data.cards[i], 48 + i * (r1W + gap), 252, r1W, 386);

  const r2W = (W - 96 - 2 * gap) / 3;
  for (let i = 0; i < 3; i++) drawCard(data.cards[4 + i], 48 + i * (r2W + gap), 662, r2W, 376);

  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `Dashboard_CCMM_16x9_${data.date}.png`;
  a.click();
  showToast('Dashboard PNG 16:9 (1920×1080) descargado para PowerPoint.', 'success');
}
