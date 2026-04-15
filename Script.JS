// ------------------- КОНФИГУРАЦИЯ -------------------
const SUPPORTED_CURRENCIES = ['RUB', 'USD', 'EUR', 'MDL', 'KZT', 'CNY', 'JPY', 'GBP'];
const CURRENCY_NAMES = {
  RUB: 'Рубль',
  USD: 'Доллар США',
  EUR: 'Евро',
  MDL: 'Молдавский лей',
  KZT: 'Казахский тенге',
  CNY: 'Китайский юань',
  JPY: 'Японская йена',
  GBP: 'Британский фунт'
};
const CURRENCY_FLAGS = {
  RUB: '🇷🇺',
  USD: '🇺🇸',
  EUR: '🇪🇺',
  MDL: '🇲🇩',
  KZT: '🇰🇿',
  CNY: '🇨🇳',
  JPY: '🇯🇵',
  GBP: '🇬🇧'
};

// Резервные курсы (1 RUB = X валюты) – примерные значения
const FALLBACK_RATES = {
  RUB: 1,
  USD: 1 / 81.29,    // 0.01230
  EUR: 1 / 93.85,    // 0.01066
  MDL: 1 / 4.63,     // 0.2160
  KZT: 5.94,
  CNY: 1 / 11.5,     // ~0.0870
  JPY: 1 / 0.55,     // ~1.818
  GBP: 1 / 102.5     // ~0.00976
};

const CACHE_KEY = 'currencyRatesCache';
const HISTORY_KEY = 'conversionHistory';
const CACHE_EXPIRY_HOURS = 1;

let currentRates = { ...FALLBACK_RATES };

// ------------------- DOM элементы -------------------
const amountInput = document.getElementById('amount');
const fromSelect = document.getElementById('fromCurrency');
const toSelect = document.getElementById('toCurrency');
const convertBtn = document.getElementById('convertBtn');
const resultSpan = document.getElementById('conversionResult');
const rateHint = document.getElementById('rateHint');
const exchangeRatesDiv = document.getElementById('exchangeRates');
const toggleHistoryBtn = document.getElementById('toggleHistoryBtn');
const historyBlock = document.getElementById('historyBlock');
const historyDiv = document.getElementById('historyList');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');

// ------------------- Утилиты -------------------
function formatMoney(value, decimals = 2) {
  return Number(value).toLocaleString('ru-RU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatRate(value, decimals = 4) {
  return Number(value).toLocaleString('ru-RU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.toLocaleDateString('ru-RU')} ${d.toLocaleTimeString('ru-RU')}`;
}

// ------------------- История -------------------
function loadHistory() {
  const stored = localStorage.getItem(HISTORY_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch(e) { return []; }
  }
  return [];
}

function saveHistory(history) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-10)));
}

function addToHistory(from, to, amount, result) {
  const history = loadHistory();
  const newEntry = {
    from, to,
    amount: Number(amount),
    result: Number(result),
    timestamp: Date.now()
  };
  history.unshift(newEntry);
  saveHistory(history);
  renderHistory();
}

function renderHistory() {
  const history = loadHistory();
  if (!history.length) {
    historyDiv.innerHTML = '<div class="empty-history">Нет операций</div>';
    return;
  }
  historyDiv.innerHTML = history.map(item => `
    <div class="history-item">
      <div class="history-details">
        ${formatMoney(item.amount)} ${item.from} → ${formatMoney(item.result)} ${item.to}
      </div>
      <div class="history-time">${formatDate(item.timestamp)}</div>
    </div>
  `).join('');
}

function clearHistory() {
  if (confirm('Удалить всю историю конвертаций?')) {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  }
}

// ------------------- Таблица курсов покупки/продажи к рублю -------------------
function renderExchangeRates() {
  // Для каждой валюты (кроме рубля) вычисляем средний курс: сколько RUB стоит 1 единица валюты
  // currentRates[code] = количество единиц code за 1 RUB.
  // Значит, 1 единица code = 1 / currentRates[code] RUB.
  const rubPerUnit = {};
  for (let code of SUPPORTED_CURRENCIES) {
    rubPerUnit[code] = 1 / currentRates[code];
  }
  
  // Для рубля курс к рублю = 1
  rubPerUnit.RUB = 1;
  
  // Спред 2%: покупка = курс * 0.98, продажа = курс * 1.02 (если смотреть со стороны банка: покупка — банк покупает валюту у клиента, продажа — банк продаёт клиенту)
  // Для отображения: покупка (банк покупает у вас) — ниже рынка, продажа (банк продаёт вам) — выше рынка.
  let html = '';
  for (let code of SUPPORTED_CURRENCIES) {
    if (code === 'RUB') continue; // рубль не показываем в таблице обмена, так как он база
    const midRate = rubPerUnit[code];
    const buyRate = midRate * 0.98;   // банк покупает валюту (вы получаете меньше рублей)
    const sellRate = midRate * 1.02;  // банк продаёт валюту (вы платите больше рублей)
    html += `
      <div class="rate-row">
        <div class="rate-currency">
          ${CURRENCY_FLAGS[code]} ${CURRENCY_NAMES[code]} (${code})
        </div>
        <div class="rate-buy">
          <span class="rate-label">Покупка ▼</span>
          <span class="rate-value">${formatRate(buyRate, 4)} ₽</span>
        </div>
        <div class="rate-sell">
          <span class="rate-label">Продажа ▲</span>
          <span class="rate-value">${formatRate(sellRate, 4)} ₽</span>
        </div>
      </div>
    `;
  }
  exchangeRatesDiv.innerHTML = html;
}

// ------------------- Валютные списки с флагами -------------------
function populateCurrencySelects() {
  const options = SUPPORTED_CURRENCIES.map(code => 
    `<option value="${code}">${CURRENCY_FLAGS[code]} ${CURRENCY_NAMES[code]} (${code})</option>`
  ).join('');
  fromSelect.innerHTML = options;
  toSelect.innerHTML = options;
  fromSelect.value = 'RUB';
  toSelect.value = 'USD';
}

// ------------------- Работа с API и кэшем -------------------
async function fetchLiveRates() {
  try {
    const response = await fetch('https://api.exchangerate-api.com/v4/latest/RUB');
    if (!response.ok) throw new Error('API error');
    const data = await response.json();
    const rates = data.rates;
    const newRates = {};
    for (let code of SUPPORTED_CURRENCIES) {
      if (rates[code] && typeof rates[code] === 'number') {
        newRates[code] = rates[code];
      } else {
        console.warn(`Валюта ${code} не найдена, используем fallback`);
        newRates[code] = FALLBACK_RATES[code];
      }
    }
    return newRates;
  } catch (error) {
    console.error('Ошибка загрузки курсов:', error);
    return null;
  }
}

function cacheRates(rates, timestamp) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({ rates, timestamp }));
}

function loadCachedRates() {
  const cached = localStorage.getItem(CACHE_KEY);
  if (!cached) return null;
  try {
    const { rates, timestamp } = JSON.parse(cached);
    const hoursDiff = (Date.now() - timestamp) / (1000 * 60 * 60);
    if (hoursDiff < CACHE_EXPIRY_HOURS) {
      return { rates, timestamp };
    }
    return null;
  } catch(e) {
    return null;
  }
}

async function updateRates() {
  const cached = loadCachedRates();
  if (cached) {
    currentRates = cached.rates;
    renderExchangeRates();
    return true;
  }
  
  const freshRates = await fetchLiveRates();
  if (freshRates) {
    currentRates = freshRates;
    cacheRates(currentRates, Date.now());
    renderExchangeRates();
    return true;
  } else {
    currentRates = { ...FALLBACK_RATES };
    renderExchangeRates();
    alert('Не удалось загрузить актуальные курсы. Используются резервные данные.');
    return false;
  }
}

// ------------------- Конвертация (основная) -------------------
function convertCurrency() {
  let amount = parseFloat(amountInput.value);
  if (isNaN(amount) || amount <= 0) {
    resultSpan.textContent = '❌ Введите положительную сумму';
    rateHint.textContent = '';
    return;
  }
  
  const fromCurr = fromSelect.value;
  const toCurr = toSelect.value;
  
  if (!currentRates[fromCurr] || !currentRates[toCurr]) {
    resultSpan.textContent = '❌ Курс недоступен';
    rateHint.textContent = '';
    return;
  }
  
  // Формула: amount * (rate[to] / rate[from])
  const rate = currentRates[toCurr] / currentRates[fromCurr];
  const result = amount * rate;
  
  resultSpan.innerHTML = `${formatMoney(result)} ${toCurr}`;
  rateHint.innerHTML = `1 ${fromCurr} = ${formatRate(rate)} ${toCurr}  •  1 ${toCurr} = ${formatRate(1/rate)} ${fromCurr}`;
  
  addToHistory(fromCurr, toCurr, amount, result);
}

// ------------------- Показать/скрыть историю -------------------
function toggleHistory() {
  historyBlock.classList.toggle('hidden');
}

// ------------------- Инициализация -------------------
async function init() {
  populateCurrencySelects();
  renderHistory();
  await updateRates();
  
  convertBtn.addEventListener('click', convertCurrency);
  clearHistoryBtn.addEventListener('click', clearHistory);
  amountInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') convertCurrency();
  });
  
  toggleHistoryBtn.addEventListener('click', toggleHistory);
  historyBlock.classList.add('hidden');
}

init();