// ── SKYE Weather App ─────────────────────────────────────────────
// Uses Open-Meteo (free, no API key) + Nominatim geocoding (free)

const WMO_CODES = {
  0:  { label: 'Clear Sky',           icon: '☀️',  bg: 'sunny'  },
  1:  { label: 'Mainly Clear',        icon: '🌤️',  bg: 'sunny'  },
  2:  { label: 'Partly Cloudy',       icon: '⛅',  bg: 'cloudy' },
  3:  { label: 'Overcast',            icon: '☁️',  bg: 'cloudy' },
  45: { label: 'Foggy',               icon: '🌫️',  bg: 'cloudy' },
  48: { label: 'Icy Fog',             icon: '🌫️',  bg: 'cloudy' },
  51: { label: 'Light Drizzle',       icon: '🌦️',  bg: 'rainy'  },
  53: { label: 'Drizzle',             icon: '🌦️',  bg: 'rainy'  },
  55: { label: 'Heavy Drizzle',       icon: '🌧️',  bg: 'rainy'  },
  61: { label: 'Slight Rain',         icon: '🌧️',  bg: 'rainy'  },
  63: { label: 'Rain',                icon: '🌧️',  bg: 'rainy'  },
  65: { label: 'Heavy Rain',          icon: '🌧️',  bg: 'rainy'  },
  66: { label: 'Freezing Rain',       icon: '🌨️',  bg: 'snowy'  },
  67: { label: 'Heavy Freezing Rain', icon: '🌨️',  bg: 'snowy'  },
  71: { label: 'Slight Snow',         icon: '🌨️',  bg: 'snowy'  },
  73: { label: 'Snow',                icon: '❄️',  bg: 'snowy'  },
  75: { label: 'Heavy Snow',          icon: '❄️',  bg: 'snowy'  },
  77: { label: 'Snow Grains',         icon: '🌨️',  bg: 'snowy'  },
  80: { label: 'Rain Showers',        icon: '🌦️',  bg: 'rainy'  },
  81: { label: 'Showers',             icon: '🌧️',  bg: 'rainy'  },
  82: { label: 'Heavy Showers',       icon: '⛈️',  bg: 'stormy' },
  85: { label: 'Snow Showers',        icon: '🌨️',  bg: 'snowy'  },
  86: { label: 'Heavy Snow Showers',  icon: '❄️',  bg: 'snowy'  },
  95: { label: 'Thunderstorm',        icon: '⛈️',  bg: 'stormy' },
  96: { label: 'Thunderstorm w/ Hail',icon: '⛈️',  bg: 'stormy' },
  99: { label: 'Heavy Thunderstorm',  icon: '🌩️',  bg: 'stormy' },
};

function getWeatherInfo(code) {
  return WMO_CODES[code] || { label: 'Unknown', icon: '🌡️', bg: '' };
}

// DOM refs
const searchInput = document.getElementById('searchInput');
const searchBtn   = document.getElementById('searchBtn');
const locateBtn   = document.getElementById('locateBtn');
const suggestionsEl = document.getElementById('suggestions');
const landing     = document.getElementById('landing');
const loadingEl   = document.getElementById('loading');
const errorState  = document.getElementById('errorState');
const errorMsg    = document.getElementById('errorMsg');
const weatherEl   = document.getElementById('weather');
const bgLayer     = document.getElementById('bgLayer');

// ── State ─────────────────────────────────────────────────────────
let searchTimeout = null;
let currentSuggestions = [];

// ── Search / Geocoding ────────────────────────────────────────────
async function geocodeSearch(query) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5&addressdetails=1`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error('Geocoding failed');
  return res.json();
}

async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error('Reverse geocoding failed');
  return res.json();
}

function formatPlace(item) {
  const a = item.address || {};
  const city = a.city || a.town || a.village || a.county || item.display_name.split(',')[0];
  const region = [a.state, a.country].filter(Boolean).join(', ');
  return { city, region, lat: parseFloat(item.lat), lon: parseFloat(item.lon) };
}

// ── Input handling ────────────────────────────────────────────────
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  const q = searchInput.value.trim();
  if (q.length < 2) { hideSuggestions(); return; }
  searchTimeout = setTimeout(() => fetchSuggestions(q), 350);
});

searchInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    hideSuggestions();
    const q = searchInput.value.trim();
    if (q) triggerSearchByName(q);
  }
  if (e.key === 'Escape') hideSuggestions();
});

searchBtn.addEventListener('click', () => {
  const q = searchInput.value.trim();
  if (q) { hideSuggestions(); triggerSearchByName(q); }
});

locateBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showError('Geolocation is not supported by your browser.');
    return;
  }
  showLoading();
  navigator.geolocation.getCurrentPosition(
    async pos => {
      try {
        const { latitude: lat, longitude: lon } = pos.coords;
        const geo = await reverseGeocode(lat, lon);
        const place = formatPlace(geo);
        searchInput.value = place.city;
        await loadWeather(lat, lon, place.city, place.region);
      } catch (err) {
        showError('Could not get location weather. Please try searching manually.');
      }
    },
    err => {
      showError('Location access denied. Please search for a city manually.');
    }
  );
});

async function fetchSuggestions(query) {
  try {
    const results = await geocodeSearch(query);
    currentSuggestions = results.map(formatPlace);
    renderSuggestions(currentSuggestions);
  } catch { hideSuggestions(); }
}

function renderSuggestions(places) {
  if (!places.length) { hideSuggestions(); return; }
  const list = document.createElement('div');
  list.className = 'suggestion-list';
  places.forEach(p => {
    const item = document.createElement('div');
    item.className = 'suggestion-item';
    item.innerHTML = `<span class="pin">📍</span><span class="place">${p.city}</span><span class="region">${p.region}</span>`;
    item.addEventListener('click', () => {
      searchInput.value = p.city;
      hideSuggestions();
      loadWeather(p.lat, p.lon, p.city, p.region);
    });
    list.appendChild(item);
  });
  suggestionsEl.innerHTML = '';
  suggestionsEl.appendChild(list);
}

function hideSuggestions() {
  suggestionsEl.innerHTML = '';
  currentSuggestions = [];
}

async function triggerSearchByName(query) {
  try {
    showLoading();
    const results = await geocodeSearch(query);
    if (!results.length) { showError(`No results found for "${query}"`); return; }
    const p = formatPlace(results[0]);
    await loadWeather(p.lat, p.lon, p.city, p.region);
  } catch {
    showError('Search failed. Please check your connection.');
  }
}

// Close suggestions on outside click
document.addEventListener('click', e => {
  if (!e.target.closest('.search-wrap') && !e.target.closest('.suggestions')) {
    hideSuggestions();
  }
});

// ── Weather API ───────────────────────────────────────────────────
async function fetchWeather(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat);
  url.searchParams.set('longitude', lon);
  url.searchParams.set('current', [
    'temperature_2m','relative_humidity_2m','apparent_temperature',
    'weather_code','wind_speed_10m','surface_pressure',
    'precipitation','visibility','uv_index','is_day'
  ].join(','));
  url.searchParams.set('hourly', [
    'temperature_2m','weather_code','precipitation_probability'
  ].join(','));
  url.searchParams.set('daily', [
    'weather_code','temperature_2m_max','temperature_2m_min',
    'sunrise','sunset','precipitation_sum'
  ].join(','));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '7');
  url.searchParams.set('wind_speed_unit', 'kmh');

  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather fetch failed');
  return res.json();
}

// ── Main load ─────────────────────────────────────────────────────
async function loadWeather(lat, lon, city, region) {
  showLoading();
  try {
    const data = await fetchWeather(lat, lon);
    renderWeather(data, city, region);
  } catch (err) {
    showError('Failed to load weather data. Please try again.');
  }
}

// ── Render ────────────────────────────────────────────────────────
function renderWeather(data, city, region) {
  const c = data.current;
  const daily = data.daily;
  const hourly = data.hourly;
  const info = getWeatherInfo(c.weather_code);

  // Background theme
  bgLayer.className = 'bg-layer ' + info.bg;

  // Hero
  document.getElementById('cityName').textContent = city;
  document.getElementById('country').textContent = region || '';
  document.getElementById('conditionLabel').textContent = info.label;
  document.getElementById('tempMain').textContent = Math.round(c.temperature_2m) + '°';
  document.getElementById('feelsLike').textContent = `Feels like ${Math.round(c.apparent_temperature)}°`;

  // Icon & range
  document.getElementById('bigIcon').textContent = info.icon;
  document.getElementById('tempHigh').textContent = Math.round(daily.temperature_2m_max[0]) + '° ↑';
  document.getElementById('tempLow').textContent  = Math.round(daily.temperature_2m_min[0]) + '° ↓';

  // Stats
  document.getElementById('humidity').textContent    = c.relative_humidity_2m + '%';
  document.getElementById('windSpeed').textContent   = Math.round(c.wind_speed_10m) + ' km/h';
  document.getElementById('visibility').textContent  = c.visibility != null ? (c.visibility / 1000).toFixed(1) + ' km' : 'N/A';
  document.getElementById('pressure').textContent    = Math.round(c.surface_pressure) + ' hPa';
  document.getElementById('uvIndex').textContent     = c.uv_index != null ? c.uv_index.toFixed(1) : 'N/A';
  document.getElementById('precipitation').textContent = (c.precipitation || 0).toFixed(1) + ' mm';

  // Sunrise / Sunset
  const todaySunrise = daily.sunrise[0];
  const todaySunset  = daily.sunset[0];
  document.getElementById('sunrise').textContent = formatTime(todaySunrise);
  document.getElementById('sunset').textContent  = formatTime(todaySunset);
  renderSunProgress(todaySunrise, todaySunset);

  // 7-day forecast
  renderForecast(daily);

  // Hourly
  renderHourly(hourly, data.current_units);

  showWeather();
}

function formatTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderSunProgress(sunriseStr, sunsetStr) {
  const now = Date.now();
  const rise = new Date(sunriseStr).getTime();
  const set  = new Date(sunsetStr).getTime();

  let pct = 0;
  if (now >= rise && now <= set) {
    pct = ((now - rise) / (set - rise)) * 100;
  } else if (now > set) {
    pct = 100;
  }

  pct = Math.max(0, Math.min(100, pct));
  document.getElementById('sunFill').style.width = pct + '%';
  document.getElementById('sunDot').style.left   = pct + '%';
}

function renderForecast(daily) {
  const row = document.getElementById('forecastRow');
  row.innerHTML = '';
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const today = new Date().getDay();

  daily.time.forEach((dateStr, i) => {
    const d = new Date(dateStr + 'T12:00:00');
    const dayName = i === 0 ? 'Today' : days[d.getDay()];
    const info = getWeatherInfo(daily.weather_code[i]);
    const isToday = i === 0;

    const el = document.createElement('div');
    el.className = 'forecast-day' + (isToday ? ' today' : '');
    el.innerHTML = `
      <div class="fd-day ${isToday ? 'today-label' : ''}">${dayName}</div>
      <div class="fd-icon">${info.icon}</div>
      <div class="fd-hi">${Math.round(daily.temperature_2m_max[i])}°</div>
      <div class="fd-lo">${Math.round(daily.temperature_2m_min[i])}°</div>
    `;
    row.appendChild(el);
  });
}

function renderHourly(hourly, units) {
  const row = document.getElementById('hourlyRow');
  row.innerHTML = '';
  const now = new Date();
  const currentHour = now.getHours();

  // Show next 24 hours from current hour
  const startIdx = hourly.time.findIndex(t => new Date(t).getHours() === currentHour && new Date(t).toDateString() === now.toDateString());
  const from = startIdx >= 0 ? startIdx : 0;
  const slice = hourly.time.slice(from, from + 24);

  slice.forEach((timeStr, i) => {
    const idx = from + i;
    const d = new Date(timeStr);
    const hStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const info = getWeatherInfo(hourly.weather_code[idx]);
    const rain = hourly.precipitation_probability ? hourly.precipitation_probability[idx] : null;
    const isCurrent = i === 0;

    const el = document.createElement('div');
    el.className = 'hourly-item' + (isCurrent ? ' current-hour' : '');
    el.innerHTML = `
      <div class="hi-time">${isCurrent ? 'Now' : hStr}</div>
      <div class="hi-icon">${info.icon}</div>
      <div class="hi-temp">${Math.round(hourly.temperature_2m[idx])}°</div>
      ${rain != null ? `<div class="hi-rain">${rain}%</div>` : ''}
    `;
    row.appendChild(el);
  });
}

// ── UI state helpers ──────────────────────────────────────────────
function showLoading() {
  landing.classList.add('hidden');
  errorState.classList.add('hidden');
  weatherEl.classList.add('hidden');
  loadingEl.classList.remove('hidden');
}

function showWeather() {
  loadingEl.classList.add('hidden');
  errorState.classList.add('hidden');
  landing.classList.add('hidden');
  weatherEl.classList.remove('hidden');
}

function showError(msg) {
  loadingEl.classList.add('hidden');
  weatherEl.classList.add('hidden');
  landing.classList.add('hidden');
  errorMsg.textContent = msg;
  errorState.classList.remove('hidden');
}

// ── Auto-load with geolocation on page load ────────────────────────
window.addEventListener('load', () => {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      async pos => {
        try {
          const { latitude: lat, longitude: lon } = pos.coords;
          const geo = await reverseGeocode(lat, lon);
          const place = formatPlace(geo);
          searchInput.value = place.city;
          await loadWeather(lat, lon, place.city, place.region);
        } catch { /* silently fail, user can search */ }
      },
      () => { /* permission denied, show landing */ }
    );
  }
});
