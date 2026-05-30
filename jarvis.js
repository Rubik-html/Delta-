let pogodaInfo;
let statsInfo;
let currentLat;
let currentLon;
let chatHistory = [];
let lastWeatherData = null;
const OFFLINE = location.protocol === 'file:';
const ONLINE = !OFFLINE;

const DEFAULT_LAT = 53.1325;
const DEFAULT_LON = 23.1688;

const weatherCodes = {
  0: 'Bezchmurnie',
  1: 'Głównie słonecznie',
  2: 'Częściowo pochmurnie',
  3: 'Pochmurnie',
  45: 'Mgła',
  48: 'Mżawka',
  51: 'Lekka mżawka',
  53: 'Umiarkowana mżawka',
  55: 'Silna mżawka',
  61: 'Lekki deszcz',
  63: 'Umiarkowany deszcz',
  65: 'Silny deszcz',
  71: 'Słaby śnieg',
  73: 'Umiarkowany śnieg',
  75: 'Silny śnieg',
  80: 'Przelotny deszcz',
  81: 'Umiarkowany przelotny deszcz',
  82: 'Silny przelotny deszcz',
  95: 'Burza',
  96: 'Burza z gradem',
  99: 'Burza z gradem'
};

document.addEventListener('DOMContentLoaded', () => {
  pogodaInfo = document.getElementById('pogoda-info');
  statsInfo = document.getElementById('stats-info');

  // If the page is opened via file://, some browsers treat this as a unique origin
  // and may block fetch/XHR or show security warnings. Inform the user.
  // Load delta.py source into header for quick view
  if (document.getElementById('delta-content') && location.protocol !== 'file:') {
    loadDeltaSource();
  }

  console.log('Fixed location: Białystok');

  // Bind manual location control
  const locInput = document.getElementById('loc-input');
  const locBtn = document.getElementById('loc-set');
  const locSuggestions = document.getElementById('loc-suggestions');
  if (locBtn) {
    locBtn.addEventListener('click', () => {
      const v = (locInput && locInput.value) ? locInput.value.trim() : '';
      if (!v) return alert('Wpisz współrzędne lub nazwę miasta.');
      setLocationFromInput(v);
    });
  }

  // autocomplete: fetch suggestions as user types (debounced)
  if (locInput) {
    let timer = null;
    locInput.addEventListener('input', (e) => {
      const val = e.target.value.trim();
      if (timer) clearTimeout(timer);
      if (!val) { if (locSuggestions) locSuggestions.style.display='none'; return; }
      timer = setTimeout(() => geocodeSuggest(val), 450);
    });
  }

  // Chat bindings
  const chatInput = document.getElementById('assistant-input');
  const chatSend = document.getElementById('assistant-send');
  const chatWindow = document.getElementById('chat-window');
  if (chatSend && chatInput) {
    chatSend.addEventListener('click', () => {
      const text = chatInput.value.trim();
      if (!text) return;
      appendMessage('user', text);
      chatInput.value = '';
      sendToAI(text).then(resp => appendMessage('bot', resp));
    });
  }

  createAssistant();
  setLocation(DEFAULT_LAT, DEFAULT_LON);
});

function setLocation(lat, lon, updateInput = true) {
  currentLat = lat;
  currentLon = lon;
  if (updateInput) {
    const locInput = document.getElementById('loc-input');
    if (locInput) {
      locInput.value = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    }
  }
  const coordsDisplay = document.getElementById('coords-display');
  if (coordsDisplay) {
    coordsDisplay.textContent = `Współrzędne: ${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  }
  loadWeather(lat, lon);
  loadStats(lat, lon);
}

function getWeatherIcon(code) {
  if (code === 0) return '☀️';
  if ([1, 2, 3].includes(code)) return '⛅';
  if ([45, 48].includes(code)) return '🌫️';
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return '🌧️';
  if ([71, 73, 75].includes(code)) return '❄️';
  if ([95, 96, 99].includes(code)) return '⛈️';
  return '🌤️';
}

// Load and display the contents of delta.py into the header
function loadDeltaSource() {
  const container = document.getElementById('delta-content');
  if (!container) return;

  fetch('delta.py')
    .then(resp => {
      if (!resp.ok) throw new Error('Błąd pobierania pliku: ' + resp.status);
      return resp.text();
    })
    .then(text => {
      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      container.innerHTML = `<pre class="delta-source">${escaped}</pre>`;
    })
    .catch(err => {
      console.warn('Nie można załadować delta.py:', err);
      container.innerHTML = `<p class="muted">Nie można załadować pliku delta.py: ${err.message}</p>`;
    });
}

// Geocoding suggestions (open-meteo)
function geocodeSuggest(query) {
  const locSuggestions = document.getElementById('loc-suggestions');
  if (!locSuggestions) return;
  fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=pl`)
    .then(r => { if (!r.ok) throw new Error('Błąd geokodowania: ' + r.status); return r.json(); })
    .then(data => {
      locSuggestions.innerHTML = '';
      if (!data || !data.results || data.results.length === 0) { locSuggestions.style.display='none'; return; }
      data.results.forEach(item => {
        const div = document.createElement('div');
        div.className = 'loc-suggestion-item';
        div.textContent = `${item.name}${item.admin1 ? ', ' + item.admin1 : ''} — ${item.country}`;
        div.addEventListener('click', () => {
          setLocation(item.latitude, item.longitude);
          locSuggestions.style.display='none';
        });
        locSuggestions.appendChild(div);
      });
      locSuggestions.style.display='block';
    })
    .catch(err => { locSuggestions.style.display='none'; });
}

// Chat helpers
function appendMessage(who, text) {
  const chatWindow = document.getElementById('chat-window');
  if (!chatWindow) return;
  const div = document.createElement('div');
  div.className = 'chat-message ' + (who === 'user' ? 'user' : 'bot');
  div.textContent = text;
  chatWindow.appendChild(div);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

async function sendToAI(prompt) {
  // Try backend at /ai
  try {
    const res = await fetch('/ai', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({prompt}) , cache: 'no-store'});
    if (res.ok) {
      const j = await res.json();
      return j.reply || JSON.stringify(j);
    }
  } catch (e) {
    // ignore and fallback
  }
  return localAIResponse(prompt);
}

function localAIResponse(prompt) {
  const q = prompt.toLowerCase();
  if (q.includes('czas') || q.includes('godz')) return new Date().toLocaleTimeString();
  if (q.includes('data') || q.includes('dzień') || q.includes('rok')) return new Date().toLocaleDateString();
  if (q.includes('żart') || q.includes('zart')) return 'Żart: Co mówi księżyc do ziemi? — Nic, jest nieśmiały.';
  if (q.includes('jak masz na imię') || q.includes('twoje imię')) return 'Mam na imię Delta.';
  // arithmetic
  const mathMatch = q.match(/[-+()/*\d\.\s]+/);
  if (mathMatch && /\d/.test(mathMatch[0])) {
    const expr = mathMatch[0].replace(/[^0-9+\-*/(). ]/g,'');
    try { // safe-ish eval
      // eslint-disable-next-line no-new-func
      const val = Function('return ('+expr+')')();
      if (typeof val === 'number' && isFinite(val)) return 'Wynik: ' + val;
    } catch(e){}
  }
  return "Przykro mi — offline mogę tylko czas, datę, żart i proste obliczenia.";
}

const knowledgeBase = {
  'co to jest kot': 'Kot to małe zwierzę domowe z rodziny kotowatych, często trzymane jako przyjaciel w domu.',
  'co to jest pies': 'Pies to wierny towarzysz człowieka i zwierzę domowe z rodziny psowatych.',
  'co to jest delta': 'Delta to nazwa tego asystenta — prostego programu, który odpowiada na pytania.',
  'co to jest ai': 'AI to sztuczna inteligencja: system, który potrafi analizować informacje i odpowiadać na pytania.',
  'kim jesteś': 'Jestem Delta, wirtualny asystent tej strony.',
  'kim jest': 'To może być osoba, zwierzę lub rzecz — zapytaj wprost, wtedy postaram się odpowiedzieć.',
};

function parseWeatherCity(query) {
  const cityPattern = /[a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ0-9\.\'\-\s]+/;
  // Try several patterns: "pogoda w CITY", "pogoda CITY", or "... w CITY jest"
  const patterns = [
    new RegExp(`pogoda\\s+(?:w|dla)\\s+(${cityPattern.source})$`, 'i'),
    new RegExp(`pogoda\\s+(${cityPattern.source})$`, 'i'),
    new RegExp(`(?:w|dla)\\s+(${cityPattern.source})\\s*(?:jest|będzie|temperatura|pogoda)`, 'i'),
    new RegExp(`${cityPattern.source}`, 'i')
  ];

  for (const p of patterns) {
    const m = query.match(p);
    if (m && m[1]) {
      return m[1].trim().replace(/\s+$/, '');
    }
  }
  return null;
}

function fetchWeatherForCity(city) {
  if (OFFLINE) {
    return Promise.resolve(`Nie mogę teraz pobrać pogody dla ${city} bez połączenia internetowego. Mogę podać tylko przykładową pogodę dla Białegostoku: 19°C, bezchmurnie.`);
  }

  const normalizeCandidates = (s) => {
    const c = s.trim();
    const candidates = [c];
    if (c.length > 3) {
      if (c.endsWith('ie')) {
        candidates.push(c.slice(0, -2) + 'a'); // Warszawie -> Warszawa
        candidates.push(c.slice(0, -2));
      }
      if (c.endsWith('u')) {
        candidates.push(c.slice(0, -1));
      }
      // fallback shorter forms
      candidates.push(c.slice(0, -1));
      candidates.push(c.slice(0, -2));
    }
    // remove blanks and duplicates
    return [...new Set(candidates.map(x => x.trim()).filter(Boolean))];
  };

  const candidates = normalizeCandidates(city);

  const tryGeocode = (name) => {
    const q = encodeURIComponent(name);
    return fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${q}&count=1&language=pl`)
      .then(r => { if (!r.ok) throw new Error('Błąd geokodowania: ' + r.status); return r.json(); })
      .then(result => {
        if (result && result.results && result.results.length > 0) {
          const res = result.results[0];
          const lat = parseFloat(res.latitude);
          const lon = parseFloat(res.longitude);
          const cityName = res.name || name;
          return fetchWeatherData(lat, lon, cityName);
        }
        throw new Error('Brak wyników');
      });
  };

  // try candidates sequentially
  let chain = Promise.reject();
  for (const cand of candidates) {
    chain = chain.catch(() => tryGeocode(cand));
  }
  return chain.catch(() => {
    throw new Error(`Nie mogę znaleźć lokalizacji: ${city}`);
  });
}

function fetchWeatherData(latitude, longitude, cityName = 'Białystok') {
  if (OFFLINE) {
    return Promise.resolve(`Nie mam teraz dostępu do internetu. Mogę podać tylko przykładową pogodę offline dla ${cityName}: 19°C, bezchmurnie.`);
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'auto';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=${tz}&forecast_days=1`;
  return fetch(url)
    .then(r => { if (!r.ok) throw new Error('Błąd sieci: ' + r.status); return r.json(); })
    .then(data => {
      const current = data.current;
      if (!current) throw new Error('Brak danych pogodowych');
      const description = weatherCodes[current.weather_code] || 'Nieznana pogoda';
      const temp = Math.round(current.temperature_2m);
      const wind = Math.round(current.wind_speed_10m);
      const humidity = current.relative_humidity_2m;
      return `Aktualnie w ${cityName} jest ${temp}°C, ${description}. Wiatr ${wind} km/h, wilgotność ${humidity}%.`;
    });
}

function searchWikipedia(query) {
  if (!ONLINE) {
    return Promise.resolve('Jestem offline, nie mogę teraz sprawdzić informacji online.');
  }
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=1&format=json&origin=*`;
  return fetch(searchUrl)
    .then(r => { if (!r.ok) throw new Error('Błąd sieci przy wyszukiwaniu informacji'); return r.json(); })
    .then(data => {
      const results = data.query?.search;
      if (!results || results.length === 0) {
        throw new Error('Nie znalazłem informacji w Wikipedii.');
      }
      const title = results[0].title;
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      return fetch(summaryUrl);
    })
    .then(r => { if (!r.ok) throw new Error('Błąd sieci przy pobieraniu streszczenia'); return r.json(); })
    .then(summary => {
      if (summary.extract) {
        return summary.extract;
      }
      throw new Error('Nie udało się odczytać streszczenia artykułu.');
    })
    .catch(err => {
      console.warn('Wikipedia lookup failed:', err);
      return 'Przepraszam, nie mogę teraz znaleźć informacji online.';
    });
}

function loadWeather(latitude, longitude) {
  console.log('Loading weather for:', latitude, longitude, 'offline=', OFFLINE);
  const cityName = 'Białystok';
  const countryCode = 'PL';
  if (OFFLINE) {
    lastWeatherData = {
      cityName,
      countryCode,
      temp: 19,
      feelsLike: 18,
      wind: 9,
      humidity: 34,
      pressure: 1012.1,
      description: 'Bezchmurnie',
      icon: '☀️',
    };
    if (!pogodaInfo) pogodaInfo = document.getElementById('pogoda-info');
    pogodaInfo.innerHTML = `
      <div class="weather-main">
        <div class="weather-current">
          <h3>${cityName}, ${countryCode}</h3>
          <div class="temp">${lastWeatherData.temp}°</div>
          <p class="desc">${lastWeatherData.description} (offline)</p>
        </div>
        <div class="weather-icon">${lastWeatherData.icon}</div>
      </div>
      <div class="weather-details">
        <div class="detail-item">Odzuwalna: <strong>${lastWeatherData.feelsLike}°C</strong></div>
        <div class="detail-item">Wiatr: <strong>${lastWeatherData.wind} km/h</strong></div>
        <div class="detail-item">Wilgotność: <strong>${lastWeatherData.humidity}%</strong></div>
        <div class="detail-item">Ciśnienie: <strong>${lastWeatherData.pressure} hPa</strong></div>
      </div>
      <div class="forecast">
        <div class="forecast-day"><span class="day-label">Offline</span><span class="icon">☀️</span><strong>19° / 18°</strong></div>
      </div>
    `;
    return;
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'auto';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=${tz}&forecast_days=5`;
  
  console.log('Weather API URL:', url);

  // Get city name from coordinates
  fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`)
    .then(r => r.json())
    .then(geoData => {
      console.log('Geo data:', geoData);
      const cityName = geoData.address?.city || geoData.address?.town || geoData.address?.village || 'Twoja lokalizacja';
      const countryCode = geoData.address?.country_code?.toUpperCase() || '';
      console.log('City:', cityName);
      
      return fetch(url)
        .then(r => { if (!r.ok) throw new Error('Błąd sieci: ' + r.status); return r.json(); })
        .then(data => {
          console.log('Weather data:', data);
          if (!pogodaInfo) pogodaInfo = document.getElementById('pogoda-info');
          
          const current = data.current;
          if (!current) throw new Error('Brak danych pogodowych w current');
          
          const description = weatherCodes[current.weather_code] || 'Nieznana pogoda';
          const temp = Math.round(current.temperature_2m);
          const feelsLike = Math.round(current.apparent_temperature);
          const wind = Math.round(current.wind_speed_10m);
          const humidity = current.relative_humidity_2m;
          const pressure = current.pressure_msl;
          const icon = getWeatherIcon(current.weather_code);
          lastWeatherData = {
            cityName,
            countryCode,
            temp,
            feelsLike,
            wind,
            humidity,
            pressure,
            description,
            icon,
          };
          
          console.log('Current:', { temp, feelsLike, wind, humidity, pressure });
          
          // Generate forecast HTML
          let forecastHTML = '';
          const dayLabels = ['Niedz.', 'Pon.', 'Wt.', 'Śr.', 'Czw.'];
          if (data.daily && data.daily.weather_code) {
            for (let i = 0; i < Math.min(5, data.daily.weather_code.length); i++) {
              const dayIcon = getWeatherIcon(data.daily.weather_code[i]);
              const maxTemp = Math.round(data.daily.temperature_2m_max[i]);
              const minTemp = Math.round(data.daily.temperature_2m_min[i]);
              forecastHTML += `
                <div class="forecast-day">
                  <span class="day-label">${dayLabels[i]}</span>
                  <span class="icon">${dayIcon}</span>
                  <strong>${maxTemp}° / ${minTemp}°</strong>
                </div>
              `;
            }
          }

          pogodaInfo.innerHTML = `
            <div class="weather-main">
              <div class="weather-current">
                <h3>${cityName}, ${countryCode}</h3>
                <div class="temp">${temp}°</div>
                <p class="desc">${description}</p>
              </div>
              <div class="weather-icon">${icon}</div>
            </div>
            <div class="weather-details">
              <div class="detail-item">Odzuwalna: <strong>${feelsLike}°C</strong></div>
              <div class="detail-item">Wiatr: <strong>${wind} km/h</strong></div>
              <div class="detail-item">Wilgotność: <strong>${humidity}%</strong></div>
              <div class="detail-item">Ciśnienie: <strong>${pressure} hPa</strong></div>
            </div>
            <div class="forecast">
              ${forecastHTML}
            </div>
          `;
        });
    })
    .catch(err => {
      console.error('Error:', err);
      if (!pogodaInfo) pogodaInfo = document.getElementById('pogoda-info');
      pogodaInfo.textContent = 'Błąd: ' + err.message;
    });
}

// Accepts either 'lat,lon' or city name. If running under file://, only coords supported.
function setLocationFromInput(input) {
  // try parse coords
  const coordMatch = input.match(/(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/);
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1]);
    const lon = parseFloat(coordMatch[2]);
    setLocation(lat, lon);
    return;
  }

  // Try to geocode city name via Open-Meteo
  const q = encodeURIComponent(input);
  if (OFFLINE) {
    alert('Brak dostępu do internetu. Ustawiam tylko współrzędne, bez pobierania pogody.');
    const cityMatch = input.match(/([a-ząćęłńóśźż\s]+)$/i);
    if (cityMatch) {
      setLocation(DEFAULT_LAT, DEFAULT_LON);
    }
    return;
  }

  fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${q}&count=1&language=pl`)
    .then(r => { if (!r.ok) throw new Error('Błąd geokodowania: ' + r.status); return r.json(); })
    .then(result => {
      if (!result || !result.results || result.results.length === 0) throw new Error('Brak wyników geokodowania');
      const res = result.results[0];
      const lat = parseFloat(res.latitude);
      const lon = parseFloat(res.longitude);
      setLocation(lat, lon);
    })
    .catch(err => {
      console.warn('Geokodowanie nie powiodło się:', err);
      alert('Nie mogłem znaleźć tej lokalizacji. Spróbuj wpisać współrzędne lat,lon.');
    });
}

function loadStats(lat, lon) {
  const updateStatsDisplay = (lat, lon) => {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const diff = now - start;
    const oneDay = 1000 * 60 * 60 * 24;
    const dayOfYear = Math.floor(diff / oneDay);
    const daysLeftInYear = 365 - dayOfYear;
    const timeStr = now.toLocaleString('pl-PL');
    
    const statsInfo = document.getElementById('stats-info');
    statsInfo.innerHTML = `
      <p><strong>Aktualny czas:</strong> ${timeStr}</p>
      <p><strong>Dzień roku:</strong> ${dayOfYear} / 365</p>
      <p><strong>Dni do końca roku:</strong> ${daysLeftInYear}</p>
      <p><strong>Współrzędne:</strong> ${lat.toFixed(4)}°, ${lon.toFixed(4)}°</p>
    `;
  };

  updateStatsDisplay(lat, lon);
  setInterval(() => updateStatsDisplay(lat, lon), 1000);
}

function createAssistant() {
  const input = document.getElementById('assistant-input');
  const button = document.getElementById('assistant-send');
  if (!input || !button) return;

  const sendMessage = () => {
    const value = input.value.trim();
    if (!value) return;
    appendChatMessage('user', value);
    chatHistory.push({ role: 'user', content: value });
    input.value = '';
    showTypingIndicator(() => {
      const answer = processAssistantQuery(value);
      if (answer instanceof Promise) {
        answer.then(text => {
          appendChatMessage('bot', text);
          chatHistory.push({ role: 'bot', content: text });
        }).catch(err => {
          appendChatMessage('bot', 'Przepraszam, wystąpił błąd. Spróbuj jeszcze raz.');
          console.error(err);
        });
      } else {
        appendChatMessage('bot', answer);
        chatHistory.push({ role: 'bot', content: answer });
      }
    });
  };

  button.addEventListener('click', sendMessage);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      sendMessage();
    }
  });
}

function appendChatMessage(author, text) {
  const chatWindow = document.getElementById('chat-window');
  if (!chatWindow) return;
  const message = document.createElement('div');
  message.className = `chat-message ${author}`;
  message.textContent = text;
  chatWindow.appendChild(message);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

function showTypingIndicator(callback) {
  const chatWindow = document.getElementById('chat-window');
  if (!chatWindow) return callback();
  const typing = document.createElement('div');
  typing.className = 'chat-message bot typing';
  typing.textContent = 'Delta pisze...';
  chatWindow.appendChild(typing);
  chatWindow.scrollTop = chatWindow.scrollHeight;
  setTimeout(() => {
    typing.remove();
    callback();
  }, 700);
}

function processAssistantQuery(query) {
  const q = query.trim();
  if (!q) {
    return 'Proszę, wpisz krótkie pytanie.';
  }
  const qLower = q.toLowerCase().replace(/[?.!]/g, '');

  const matchesAny = (words) => words.some(word => qLower.includes(word));

  if (qLower in knowledgeBase) {
    return knowledgeBase[qLower];
  }

  if (matchesAny(['co potrafisz', 'co umiesz', 'jak możesz pomóc', 'pomoc', 'help'])) {
    return 'Potrafię podać czas i datę, opowiedzieć żart, policzyć proste obliczenia, sprawdzić pogodę dla dowolnego miasta oraz wyszukać informacje online, jeśli masz połączenie internetowe.';
  }

  if (matchesAny(['co to jest', 'kim jest', 'kim była', 'kim był'])) {
    if (qLower in knowledgeBase) {
      return knowledgeBase[qLower];
    }
    if (qLower.includes('co to jest')) {
      const subject = qLower.replace('co to jest', '').trim();
      if (subject) {
        return `To jest ${subject}. Nie znam szczegółów, ale mogę spróbować odpowiedzieć na inne pytanie.`;
      }
    }
    return 'To pytanie jest interesujące. Postaram się odpowiedzieć najlepiej jak potrafię.';
  }

  if (matchesAny(['pogoda', 'czy pada', 'deszcz', 'słońce', 'wiatr', 'temperatura'])) {
    const city = parseWeatherCity(qLower);
    if (city) {
      return fetchWeatherForCity(city);
    }
    if (lastWeatherData) {
      return `Aktualnie w ${lastWeatherData.cityName || 'Białymstoku'} jest ${lastWeatherData.temp}°C, ${lastWeatherData.description}. Wiatr ${lastWeatherData.wind} km/h, wilgotność ${lastWeatherData.humidity}%.`;
    }
    return fetchWeatherData(DEFAULT_LAT, DEFAULT_LON, 'Białystok');
  }

  if (matchesAny(['co to jest', 'kim jest', 'kim była', 'kim był', 'jak działa', 'dlaczego', 'co oznacza', 'czym jest'])) {
    return searchWikipedia(q);
  }

  if (ONLINE && qLower.length > 10 && !matchesAny(['oblicz', 'czas', 'data', 'żart', 'zart', 'help', 'pomoc', 'pogoda'])) {
    return searchWikipedia(q);
  }

  if (qLower.startsWith('oblicz') || qLower.startsWith('policz') || (/[0-9]/.test(qLower) && /[\+\-\*\/\%\^]/.test(qLower))) {
    const expr = qLower
      .replace(/^(oblicz|policz)\s*/, '')
      .replace(/\^/g, '**')
      .replace(/[^0-9\.\+\-\*\/\%\(\)\s\*\*]/g, '');
    try {
      const result = safeEvalExpression(expr);
      return `Wynik: ${result}`;
    } catch (error) {
      return 'Nie mogę obliczyć tego wyrażenia. Upewnij się, że używasz liczb i znaków +, -, *, /, %, ^.';
    }
  }

  if (matchesAny(['czas', 'godz'])) {
    return `Aktualny czas: ${new Date().toLocaleTimeString('pl-PL')}`;
  }

  if (matchesAny(['data', 'dzień', 'rok'])) {
    return `Dzisiaj: ${new Date().toLocaleDateString('pl-PL')}`;
  }

  if (matchesAny(['żart', 'zart', 'dowcip'])) {
    return 'Żart: Co mówi księżyc do ziemi? — Nic, jest nieśmiały.';
  }

  if (matchesAny(['dziękuję', 'thanks', 'dzieki'])) {
    return 'Proszę bardzo! Jeśli chcesz, mogę pomóc jeszcze w czymś.';
  }

  if (ONLINE) {
    return searchWikipedia(q);
  }

  return 'Przykro mi, nie rozumiem dokładnie. Spróbuj zapytać o pogodę, czas, datę, obliczenia lub poprosić o żart.';
}

function safeEvalExpression(expr) {
  const allowed = /^[0-9+\-*/%().\s\*\*]+$/;
  if (!allowed.test(expr)) {
    throw new Error('Nieobsługiwany wyraz');
  }
  return Function(`"use strict"; return (${expr});`)();
}
