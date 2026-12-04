const STORAGE_KEY = 'diario-humor-contexto-v1';
const APP_VERSION = '0.14.2';
const DATA_VERSION = 3;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const MOODS = {
  1: { label: 'Muito mal', face: '😣' },
  2: { label: 'Mal', face: '🙁' },
  3: { label: 'Neutro', face: '😐' },
  4: { label: 'Bem', face: '🙂' },
  5: { label: 'Muito bem', face: '😄' }
};
const SCALE_LABELS = { 1: 'Muito baixa', 2: 'Baixa', 3: 'Moderada', 4: 'Alta', 5: 'Muito alta' };
const INTENSITY_LABELS = { 1: 'Muito leve', 2: 'Leve', 3: 'Moderada', 4: 'Forte', 5: 'Muito forte' };
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

let records = loadRecords();
let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedCalendarDate = null;
let historyQuery = '';
let insightsDays = 30;
let dialogRecordDate = null;
let editingRecordDate = null;
let toastTimer;

function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function parseDate(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function formatDate(key, options = { day: '2-digit', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('pt-BR', options).format(parseDate(key));
}

function normalizeScale(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 5 ? number : null;
}

function normalizeTextList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .filter(item => typeof item === 'string')
    .map(item => item.trim().slice(0, 80))
    .filter(Boolean))].slice(0, 60);
}

function normalizeMoments(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const text = field => typeof item[field] === 'string' ? item[field].trim().slice(0, 600) : '';
    const urgeIntensity = normalizeScale(item.urgeIntensity);
    return {
      situation: text('situation'),
      thoughts: text('thoughts'),
      feelings: text('feelings'),
      urge: text('urge'),
      urgeIntensity,
      response: text('response'),
      after: text('after'),
      helpful: text('helpful')
    };
  }).filter(item => item && Object.values(item).some(value => value !== '' && value !== null));
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isValidDateKey(raw.date) || raw.date > localDateKey()) return null;
  const mood = Number(raw.mood);
  if (!Number.isInteger(mood) || mood < 1 || mood > 5) return null;

  return {
    date: raw.date,
    mood,
    energy: normalizeScale(raw.energy),
    tension: normalizeScale(raw.tension),
    intensity: normalizeScale(raw.intensity),
    emotions: normalizeTextList(raw.emotions),
    events: normalizeTextList(raw.events),
    contexts: normalizeTextList(raw.contexts),
    moments: normalizeMoments(raw.moments),
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 3000) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  };
}

function validRecord(raw) {
  return normalizeRecord(raw) !== null;
}

function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"version":1,"records":[]}');
    if (!parsed || !Array.isArray(parsed.records)) return [];
    return parsed.records.map(normalizeRecord).filter(Boolean);
  } catch {
    return [];
  }
}

function persist(nextRecords = records) {
  try {
    if (window.TramaSync?.canWriteLocal && !window.TramaSync.canWriteLocal()) {
      showToast('Aguarde a troca de conta terminar antes de alterar os registros.');
      return false;
    }
    const previousRecords = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"records":[]}').records || [];
    window.TramaSync?.localChanged(nextRecords, previousRecords);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: DATA_VERSION,
      appVersion: APP_VERSION,
      updatedAt: new Date().toISOString(),
      records: nextRecords
    }));
    return true;
  } catch {
    showToast('Não foi possível salvar. Verifique o espaço disponível no navegador.');
    return false;
  }
}

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function sortedRecords() {
  return [...records].sort((a, b) => b.date.localeCompare(a.date));
}

function getRecord(date) {
  return records.find(record => record.date === date);
}

function showToast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2800);
}

function navigate(view) {
  const target = $(`#view-${view}`);
  if (!target) return;

  $$('.view').forEach(element => {
    const isActive = element === target;
    element.classList.toggle('active', isActive);
    element.setAttribute('aria-hidden', String(!isActive));
  });
  $$('[data-view]').forEach(element => {
    const isActive = element.dataset.view === view;
    element.classList.toggle('active', isActive);
    if (element.matches('button')) element.setAttribute('aria-current', isActive ? 'page' : 'false');
  });

  if (view === 'home') renderHome();
  if (view === 'history') renderHistory();
  if (view === 'insights') renderInsights();
  if (view === 'entry' && !$('#entry-date').value) prepareEntry();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setTodayLabels() {
  const today = localDateKey();
  const now = new Date();
  $('#today-label').textContent = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short', day: 'numeric', month: 'short'
  }).format(now);
  $('#home-date').textContent = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long'
  }).format(now);
  $('#home-greeting').textContent = now.getHours() < 12
    ? 'UM BOM DIA PARA SE OBSERVAR'
    : now.getHours() < 18 ? 'UM ESPAÇO PARA SE OBSERVAR' : 'UM MOMENTO PARA SE OBSERVAR';
  $('#entry-date').max = today;
  if (!$('#entry-date').value) $('#entry-date').value = today;
}

function renderHome() {
  const today = localDateKey();
  const record = getRecord(today);
  const summary = $('#today-summary');
  const status = $('#today-status');
  const button = $('#home-entry-button');

  status.textContent = record ? 'Registro realizado' : 'Ainda não registrado';
  status.classList.toggle('done', Boolean(record));

  if (record) {
    const mood = MOODS[record.mood];
    const selectedEmotions = record.emotions.slice(0, 3).join(' · ');
    summary.innerHTML = `<div class="empty-mood">${mood.face}</div><div><strong>${mood.label}</strong><p>${escapeHTML(selectedEmotions || 'Você registrou seu dia.')}</p></div>`;
    button.innerHTML = 'Editar meu registro <span>→</span>';
  } else {
    summary.innerHTML = '<div class="empty-mood">—</div><div><strong>Um registro de cada vez.</strong><p>Marque seu humor e, se fizer sentido, acrescente outros detalhes.</p></div>';
    button.innerHTML = 'Fazer meu registro <span>→</span>';
  }

  $('#total-records').textContent = records.length;
  const now = new Date();
  const monthCount = records.filter(record => {
    const date = parseDate(record.date);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }).length;
  $('#month-records').textContent = monthCount;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  $('#month-progress-label').textContent = `${monthCount} ${monthCount === 1 ? 'dia registrado' : 'dias registrados'} neste mês. Não precisa ser consecutivo.`;
  renderWeekStrip();

  const recent = sortedRecords().slice(0, 4);
  $('#recent-list').innerHTML = recent.length
    ? recent.map(record => recordRow(record, 'recent')).join('')
    : '<div class="empty-state">Seus registros aparecerão aqui.<br>Comece com um check-in simples, sem pressão.</div>';
}

function renderWeekStrip() {
  const today = parseDate(localDateKey());
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(date.getDate() - offset);
    const key = localDateKey(date);
    const record = getRecord(key);
    days.push({ key, date, record });
  }

  const count = days.filter(day => day.record).length;
  $('#week-count').textContent = `${count} ${count === 1 ? 'registro' : 'registros'}`;
  $('#week-strip').innerHTML = days.map(({ key, date, record }) => {
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date).replace('.', '');
    const mood = record ? MOODS[record.mood] : null;
    const moodClass = record ? record.mood <= 2 ? 'week-low' : record.mood === 3 ? 'week-mid' : 'week-high' : 'week-empty';
    const label = record
      ? `${formatDate(key, { day: 'numeric', month: 'long' })}: ${mood.label}`
      : `${formatDate(key, { day: 'numeric', month: 'long' })}: sem registro`;
    return `<div class="week-day ${moodClass}" title="${escapeHTML(label)}" aria-label="${escapeHTML(label)}">
      <span class="week-weekday">${escapeHTML(weekday)}</span>
      <span class="week-face">${mood ? mood.face : '·'}</span>
      <span class="week-date">${date.getDate()}</span>
    </div>`;
  }).join('');
  $('#week-caption').textContent = count
    ? `${count} de 7 dias com registro. Os outros dias ficam simplesmente sem classificação.`
    : 'Ainda sem registros nesta semana. Você pode começar quando fizer sentido.';
}

function recordRow(record, kind = 'history') {
  const mood = MOODS[record.mood];
  const details = [];
  if (record.emotions.length) details.push(`Emoções: ${record.emotions.slice(0, 2).join(' · ')}`);
  if (record.events.length) details.push(`Acontecimentos: ${record.events.slice(0, 2).join(' · ')}`);
  if (record.contexts.length) details.push(`Fatores: ${record.contexts.slice(0, 2).join(' · ')}`);
  if (record.moments?.length) details.push(`${record.moments.length} momento(s) observado(s)`);
  const secondary = escapeHTML(details.join('  |  ') || record.notes || 'Registro sem marcadores adicionais');

  if (kind === 'recent') {
    return `<button class="recent-item" data-open-record="${record.date}">
      <span class="recent-face">${mood.face}</span>
      <span class="recent-copy"><strong>${escapeHTML(formatDate(record.date, { day: 'numeric', month: 'long' }))} · ${mood.label}</strong><span>${secondary}</span></span>
      <span class="recent-score">Ver →</span>
    </button>`;
  }

  return `<div class="history-item">
    <span class="history-face">${mood.face}</span>
    <span class="history-copy"><strong>${escapeHTML(formatDate(record.date, { day: '2-digit', month: 'long', year: 'numeric' }))} · ${mood.label}</strong><span>${secondary}</span></span>
    <span class="history-actions"><button data-open-record="${record.date}" aria-label="Visualizar registro de ${record.date}">Ver</button><button data-edit-record="${record.date}" aria-label="Editar registro de ${record.date}">Editar</button></span>
  </div>`;
}

function setOptionalScale(field, value) {
  const enabled = value !== null && value !== undefined;
  $(`#${field}-enabled`).checked = enabled;
  $(`#${field}`).disabled = !enabled;
  if (enabled) $(`#${field}`).value = value;
  const labels = field === 'intensity' ? INTENSITY_LABELS : SCALE_LABELS;
  $(`#${field}-output`).textContent = enabled ? labels[$(`#${field}`).value] : 'Não informado';
}

function momentCard(moment = {}, index = 0) {
  const fields = [
    ['situation', '01 · Situação', 'O que estava acontecendo? Onde você estava e com quem?'],
    ['thoughts', '02 · Pensamentos', 'O que passou pela sua cabeça ou como interpretou a situação?'],
    ['feelings', '03 · Emoções e sensações', 'O que sentiu? Se quiser, descreva mais de uma emoção.'],
    ['urge', '04 · Vontade ou impulso', 'Deu vontade de fazer, evitar ou buscar alguma coisa?'],
    ['response', '05 · Resposta', 'O que você fez, deixou de fazer ou tentou fazer?'],
    ['after', '06 · Depois', 'O que aconteceu em seguida? Como ficou?'],
    ['helpful', '07 · Apoio e necessidade', 'O que ajudou, poderia ajudar ou estava precisando?']
  ];
  const renderField = ([name, label, placeholder]) => `<label class="moment-field"><span>${label}</span><textarea data-moment-field="${name}" rows="2" maxlength="600" placeholder="${placeholder}">${escapeHTML(moment[name] || '')}</textarea></label>`;
  const extraFields = fields.slice(1).map(renderField).join('');
  const intensity = moment.urgeIntensity ? String(moment.urgeIntensity) : '';
  const hasExtra = fields.slice(1).some(([name]) => Boolean(moment[name])) || Boolean(moment.urgeIntensity);
  return `<details class="moment-card" ${index === 0 ? 'open' : ''}><summary><strong>Momento ${index + 1}</strong><span>Etapas opcionais · <span class="moment-summary-status">em branco</span></span></summary><div class="moment-card-body">${renderField(fields[0])}<details class="moment-more" ${hasExtra ? 'open' : ''}><summary>Completar outras etapas <span>(opcional)</span></summary><div class="moment-more-grid">${extraFields}<label class="moment-field moment-intensity"><span>Intensidade da vontade (opcional)</span><select data-moment-field="urgeIntensity"><option value="">Não informar</option>${[1,2,3,4,5].map(n => `<option value="${n}" ${intensity === String(n) ? 'selected' : ''}>${n} · ${['Muito baixa','Baixa','Moderada','Alta','Muito alta'][n-1]}</option>`).join('')}</select></label></div></details><button class="text-button remove-moment" type="button">Remover este momento</button></div></details>`;
}

function renderMoments(items = []) {
  $('#moments-list').innerHTML = items.map((item, index) => momentCard(item, index)).join('');
  $$('#moments-list .moment-card').forEach(updateMomentCardStatus);
  updateMomentCount();
}

function updateMomentCount() {
  const count = $$('#moments-list .moment-card').length;
  $('#moment-count').textContent = count ? `${count} ${count === 1 ? 'momento' : 'momentos'}` : 'Nenhum momento';
  $('#add-moment').disabled = count >= 5;
  $('#add-moment').textContent = count >= 5 ? 'Limite de 5 momentos atingido' : '＋ Adicionar momento';
}

function collectMoments() {
  return $$('#moments-list .moment-card').map(card => {
    const item = {};
    card.querySelectorAll('[data-moment-field]').forEach(field => {
      const key = field.dataset.momentField;
      item[key] = key === 'urgeIntensity' ? (field.value ? Number(field.value) : null) : field.value.trim();
    });
    return item;
  }).filter(item => Object.entries(item).some(([key, value]) => key === 'urgeIntensity' ? value !== null : Boolean(value)));
}

function updateMomentCardStatus(card) {
  const fields = [...card.querySelectorAll('[data-moment-field]')];
  const filled = fields.filter(field => field.value.trim()).length;
  const status = card.querySelector('.moment-summary-status');
  if (status) status.textContent = filled ? `${filled} campo(s) preenchido(s)` : 'em branco';
}

function prepareEntry(date = localDateKey()) {
  const record = getRecord(date);
  editingRecordDate = record ? record.date : null;
  $('#entry-form').reset();
  $('#entry-date').value = date;
  $('#entry-date').max = localDateKey();
  $('#notes-count').textContent = '0 / 3000';
  renderMoments([]);
  setOptionalScale('energy', null);
  setOptionalScale('tension', null);
  setOptionalScale('intensity', null);

  if (record) {
    const radio = $(`input[name="mood"][value="${record.mood}"]`);
    if (radio) radio.checked = true;
    setOptionalScale('energy', record.energy);
    setOptionalScale('tension', record.tension);
    setOptionalScale('intensity', record.intensity);
    $('#notes').value = record.notes;
    renderMoments(record.moments || []);
    $('#notes-count').textContent = `${record.notes.length} / 3000`;
    $$('input[name="emotions"]').forEach(element => {
      element.checked = record.emotions.includes(element.value);
    });
    $$('input[name="contexts"]').forEach(element => {
      element.checked = record.contexts.includes(element.value);
    });
    $$('input[name="events"]').forEach(element => {
      element.checked = record.events.includes(element.value);
    });
  }

  $('#emotions-panel').open = Boolean(record?.emotions.length || record?.intensity !== null && record?.intensity !== undefined);
  $('#events-panel').open = Boolean(record?.events.length);
  $('#contexts-panel').open = Boolean(record?.contexts.length);
  $('#notes-panel').open = Boolean(record?.notes);
  $('#moments-panel').open = Boolean(record?.moments?.length);
  updateOptionalCounts();
  $('#entry-title').textContent = record ? 'Editar registro' : 'Registrar meu dia';
  $('#save-entry').innerHTML = record ? 'Atualizar registro <span>→</span>' : 'Salvar registro <span>→</span>';
}

function updateRangeOutput(field) {
  const enabled = $(`#${field}-enabled`).checked;
  $(`#${field}`).disabled = !enabled;
  const labels = field === 'intensity' ? INTENSITY_LABELS : SCALE_LABELS;
  $(`#${field}-output`).textContent = enabled ? labels[$(`#${field}`).value] : 'Não informado';
}

function collectChecked(name) {
  return $$(`input[name="${name}"]:checked`).map(element => element.value);
}

function updateOptionalCounts() {
  const emotions = collectChecked('emotions').length;
  const contexts = collectChecked('contexts').length;
  const events = collectChecked('events').length;
  const notes = $('#notes').value.trim().length;
  $('#emotion-selection-count').textContent = emotions
    ? `${emotions} ${emotions === 1 ? 'selecionada' : 'selecionadas'}`
    : 'Nenhuma selecionada';
  $('#context-selection-count').textContent = contexts
    ? `${contexts} ${contexts === 1 ? 'fator selecionado' : 'fatores selecionados'}`
    : 'Nenhum fator selecionado';
  $('#event-selection-count').textContent = events
    ? `${events} ${events === 1 ? 'acontecimento' : 'acontecimentos'}`
    : 'Nenhum acontecimento';
  $('#notes-status').textContent = notes ? 'Observação adicionada' : 'Sem observação';
}

function saveEntry(event) {
  event.preventDefault();
  const date = $('#entry-date').value;
  const mood = $('input[name="mood"]:checked')?.value;
  if (!isValidDateKey(date) || date > localDateKey()) {
    showToast('Escolha uma data válida, até hoje.');
    return;
  }
  if (!mood) {
    showToast('Escolha seu humor para salvar o registro.');
    return;
  }

  const record = {
    date,
    mood: Number(mood),
    energy: $('#energy-enabled').checked ? Number($('#energy').value) : null,
    tension: $('#tension-enabled').checked ? Number($('#tension').value) : null,
    intensity: $('#intensity-enabled').checked ? Number($('#intensity').value) : null,
    emotions: collectChecked('emotions'),
    events: collectChecked('events'),
    contexts: collectChecked('contexts'),
    moments: collectMoments(),
    notes: $('#notes').value.trim().slice(0, 3000),
    updatedAt: new Date().toISOString()
  };
  const previousDate = editingRecordDate;
  const targetConflict = records.find(item => item.date === date && item.date !== previousDate);
  if (targetConflict && !confirm(`Já existe um registro em ${formatDate(date)}. Se continuar, ele será substituído${previousDate && previousDate !== date ? ` e o registro original de ${formatDate(previousDate)} será movido` : ''}. Deseja continuar?`)) {
    showToast('Nada foi substituído. Você pode escolher outra data ou cancelar.');
    return;
  }

  // Ao corrigir a data durante uma edição, move o registro em vez de deixar uma cópia.
  const nextRecords = records.filter(item => item.date !== date && (!previousDate || item.date !== previousDate)).concat(record);
  if (!persist(nextRecords)) return;
  records = nextRecords;
  editingRecordDate = null;
  showToast('Registro salvo neste dispositivo.');
  navigate('home');
}

function renderHistory() {
  renderCalendar();
  const base = selectedCalendarDate
    ? sortedRecords().filter(record => record.date === selectedCalendarDate)
    : sortedRecords();
  const query = historyQuery.trim().toLocaleLowerCase('pt-BR');
  const visible = query ? base.filter(record => {
    const searchable = [
      record.date,
      formatDate(record.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      MOODS[record.mood].label,
      ...record.emotions,
      ...record.events,
      ...record.contexts,
      record.notes,
      ...(record.moments || []).flatMap(moment => Object.values(moment).filter(value => typeof value === 'string'))
    ].join(' ').toLocaleLowerCase('pt-BR');
    return searchable.includes(query);
  }) : base;

  $('#history-search').value = historyQuery;
  $('#clear-history-search').hidden = !historyQuery;
  $('#history-list-title').textContent = selectedCalendarDate
    ? `Registro de ${formatDate(selectedCalendarDate, { day: 'numeric', month: 'long' })}`
    : query ? 'Resultados da busca' : 'Todos os registros';
  $('#history-count').textContent = query
    ? `${visible.length} de ${base.length} ${base.length === 1 ? 'registro' : 'registros'}`
    : `${visible.length} ${visible.length === 1 ? 'registro' : 'registros'}`;

  if (visible.length) {
    $('#history-list').innerHTML = visible.map(record => recordRow(record)).join('');
  } else {
    const message = query
      ? `Nenhum registro encontrado para “${escapeHTML(historyQuery)}”. Tente outra palavra.`
      : selectedCalendarDate
        ? 'Nenhum registro nesta data.'
        : 'Ainda não há registros. Seu histórico será construído aos poucos.';
    $('#history-list').innerHTML = `<div class="empty-state">${message}</div>`;
  }
}
function renderCalendar() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  $('#calendar-month').textContent = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(currentMonth);
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = localDateKey();
  const weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  let html = weekdays.map((day, index) => `<div class="calendar-weekday" aria-hidden="true">${day}</div>`).join('');

  for (let index = 0; index < firstWeekday; index += 1) html += '<div class="calendar-day empty" aria-hidden="true"></div>';
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const record = getRecord(key);
    const moodClass = record ? record.mood <= 2 ? 'has-mood-low' : record.mood === 3 ? 'has-mood-mid' : 'has-mood-high' : '';
    const moodDescription = record ? `, ${MOODS[record.mood].label}` : '';
    const classes = ['calendar-day', key === today ? 'today' : '', record ? 'has-record' : '', moodClass, key === selectedCalendarDate ? 'selected' : ''].filter(Boolean).join(' ');
    html += `<button type="button" class="${classes}" data-calendar-date="${key}" aria-label="${day}${moodDescription}" aria-pressed="${key === selectedCalendarDate}">${day}${record ? '<i class="day-dot" aria-hidden="true"></i>' : ''}</button>`;
  }
  $('#calendar-grid').innerHTML = html;
}

function openRecord(date) {
  const record = getRecord(date);
  if (!record) return;
  dialogRecordDate = date;
  const mood = MOODS[record.mood];
  const parts = [
    `<div class="dialog-top"><div class="dialog-face">${mood.face}</div><div><h2>${mood.label}</h2><p>${escapeHTML(formatDate(record.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p></div></div>`,
    `<div class="dialog-section"><h3>ENERGIA</h3><p>${record.energy === null ? 'Não informado' : SCALE_LABELS[record.energy]}</p></div>`,
    `<div class="dialog-section"><h3>TENSÃO PERCEBIDA</h3><p>${record.tension === null ? 'Não informado' : SCALE_LABELS[record.tension]}</p></div>`,
    `<div class="dialog-section"><h3>INTENSIDADE EMOCIONAL</h3><p>${record.intensity === null ? 'Não informado' : INTENSITY_LABELS[record.intensity]}</p></div>`
  ];
  if (record.emotions.length) parts.push(`<div class="dialog-section"><h3>EMOÇÕES</h3><p>${escapeHTML(record.emotions.join(' · '))}</p></div>`);
  if (record.events.length) parts.push(`<div class="dialog-section"><h3>ACONTECIMENTOS</h3><p>${escapeHTML(record.events.join(' · '))}</p></div>`);
  if (record.contexts.length) parts.push(`<div class="dialog-section"><h3>FATORES DO DIA</h3><p>${escapeHTML(record.contexts.join(' · '))}</p></div>`);
  if (record.notes) parts.push(`<div class="dialog-section"><h3>OBSERVAÇÕES</h3><p>${escapeHTML(record.notes)}</p></div>`);
  if (record.moments?.length) {
    const labels = { situation: 'Situação', thoughts: 'Pensamentos', feelings: 'Emoções e sensações', urge: 'Vontade ou impulso', response: 'Resposta', after: 'Depois', helpful: 'Apoio e necessidade' };
    const momentHtml = record.moments.map((moment, index) => `<div class="moment-read"><strong>Momento ${index + 1}</strong>${Object.entries(labels).filter(([key]) => moment[key]).map(([key, label]) => `<p><b>${label}:</b> ${escapeHTML(moment[key])}</p>`).join('')}${moment.urgeIntensity ? `<p><b>Intensidade da vontade:</b> ${moment.urgeIntensity}/5</p>` : ''}</div>`).join('');
    parts.push(`<div class="dialog-section"><h3>MOMENTOS OBSERVADOS</h3>${momentHtml}</div>`);
  }

  $('#record-dialog-content').innerHTML = parts.join('');
  const dialog = $('#record-dialog');
  if (!dialog.open) dialog.showModal();
}

function deleteDialogRecord() {
  if (!dialogRecordDate || !getRecord(dialogRecordDate)) return;
  if (!confirm(`Apagar o registro de ${formatDate(dialogRecordDate)}? Esta ação não pode ser desfeita.`)) return;
  const nextRecords = records.filter(record => record.date !== dialogRecordDate);
  if (!persist(nextRecords)) return;
  records = nextRecords;
  $('#record-dialog').close();
  dialogRecordDate = null;
  renderHome();
  renderHistory();
  renderInsights();
  showToast('Registro apagado.');
}

function editDialogRecord() {
  if (!dialogRecordDate) return;
  const date = dialogRecordDate;
  $('#record-dialog').close();
  prepareEntry(date);
  navigate('entry');
}

function getInsightPeriod() {
  const days = insightsDays;
  const end = parseDate(localDateKey());
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  const startKey = localDateKey(start);
  const endKey = localDateKey(end);
  const periodRecords = sortedRecords().filter(record => record.date >= startKey && record.date <= endKey);
  return { days, start, end, startKey, endKey, records: periodRecords };
}

function averageOf(items, field) {
  const values = items.map(item => item[field]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function formatOneDecimal(value) {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

function renderPeriodSummary(period) {
  const midpoint = new Date(period.start);
  midpoint.setDate(midpoint.getDate() + Math.floor(period.days / 2));
  const midpointKey = localDateKey(midpoint);
  const earlier = period.records.filter(record => record.date < midpointKey);
  const later = period.records.filter(record => record.date >= midpointKey);
  const earlierAverage = averageOf(earlier, 'mood');
  const laterAverage = averageOf(later, 'mood');
  let comparison = 'Ainda não há registros suficientes para comparar as duas partes do período.';

  if (earlier.length >= 3 && later.length >= 3) {
    const difference = laterAverage - earlierAverage;
    if (difference >= 0.35) {
      comparison = `A média registrada de humor foi um pouco mais alta na parte recente (${laterAverage.toFixed(1)}) do que na parte anterior (${earlierAverage.toFixed(1)}).`;
    } else if (difference <= -0.35) {
      comparison = `A média registrada de humor foi um pouco mais baixa na parte recente (${laterAverage.toFixed(1)}) do que na parte anterior (${earlierAverage.toFixed(1)}).`;
    } else {
      comparison = `As médias de humor ficaram próximas nas duas partes do período (${earlierAverage.toFixed(1)} e ${laterAverage.toFixed(1)}).`;
    }
  }

  $('#period-summary').innerHTML = `<div class="period-summary-heading"><div><span class="section-kicker">LEITURA DESCRITIVA</span><h2>Resumo do período</h2></div><span class="period-dates">${formatDate(period.startKey, { day: '2-digit', month: 'short' })} – ${formatDate(period.endKey, { day: '2-digit', month: 'short' })}</span></div>
    <p class="period-comparison">${escapeHTML(comparison)}</p>
    <p class="period-footnote">A comparação considera somente dias registrados: ${earlier.length} na primeira parte e ${later.length} na segunda. É uma descrição dos dados, não uma explicação do motivo das variações.</p>`;
}

const ASSOCIATION_SOURCES = [
  { field: 'contexts', label: 'Fator do dia' },
  { field: 'events', label: 'Acontecimento' },
  { field: 'emotions', label: 'Emoção' }
];
const ASSOCIATION_METRICS = [
  { field: 'mood', label: 'Humor' },
  { field: 'energy', label: 'Energia' },
  { field: 'tension', label: 'Tensão' },
  { field: 'urgeIntensity', label: 'Intensidade da vontade' }
];

function recordMetricValue(record, field) {
  if (field === 'urgeIntensity') {
    const values = (record.moments || []).map(moment => moment.urgeIntensity).filter(Number.isInteger);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  }
  return Number.isFinite(record[field]) ? record[field] : null;
}

function averageMetric(recordsToAverage, field) {
  const values = recordsToAverage.map(record => recordMetricValue(record, field)).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function calculateAssociations(periodRecords) {
  const associations = [];
  ASSOCIATION_SOURCES.forEach(source => {
    const labels = [...new Set(periodRecords.flatMap(record => record[source.field] || []))];
    labels.forEach(label => {
      ASSOCIATION_METRICS.forEach(metric => {
        // Compara apenas dias em que algum item daquela dimensão foi informado.
        // Campos vazios não são tratados como ausência do marcador.
        const comparable = periodRecords.filter(record => record[source.field]?.length && Number.isFinite(recordMetricValue(record, metric.field)));
        const withMarker = comparable.filter(record => record[source.field].includes(label));
        const withoutMarker = comparable.filter(record => !record[source.field].includes(label));
        if (withMarker.length < 3 || withoutMarker.length < 3) return;
        const withAverage = averageMetric(withMarker, metric.field);
        const withoutAverage = averageMetric(withoutMarker, metric.field);
        const difference = withAverage - withoutAverage;
        if (Math.abs(difference) < 0.5) return;
        associations.push({
          source: source.label,
          metric: metric.label,
          label,
          withAverage,
          withoutAverage,
          difference,
          withCount: withMarker.length,
          withoutCount: withoutMarker.length
        });
      });
    });
  });
  return associations
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference) || (b.withCount + b.withoutCount) - (a.withCount + a.withoutCount))
    .slice(0, 8);
}

function renderAssociations(period) {
  const associations = calculateAssociations(period.records);
  const container = $('#association-list');
  if (!associations.length) {
    container.innerHTML = '<div class="empty-state">Ainda não há dados suficientes para destacar comparações. Elas aparecem quando um marcador está presente em pelo menos três dias e pode ser comparado a outros três dias com informações da mesma dimensão.</div>';
    return;
  }
  container.innerHTML = associations.map(item => {
    const direction = item.difference > 0 ? 'maior' : 'menor';
    const difference = formatOneDecimal(Math.abs(item.difference));
    const pointLabel = Math.abs(item.difference) === 1 ? 'ponto' : 'pontos';
    return `<article class="association-item">
      <div class="association-top"><span>${escapeHTML(item.source)} · ${escapeHTML(item.metric)}</span><strong>${escapeHTML(item.label)}</strong></div>
      <div class="association-values">
        <div><span>Com marcador</span><b>${formatOneDecimal(item.withAverage)}/5</b><small>${item.withCount} dias</small></div>
        <div><span>Outros dias informados</span><b>${formatOneDecimal(item.withoutAverage)}/5</b><small>${item.withoutCount} dias</small></div>
      </div>
      <p class="association-difference">Média ${difference} ${pointLabel} ${direction} nos dias com esse marcador.</p>
    </article>`;
  }).join('');
}

function renderMomentInsights(period) {
  const moments = period.records.flatMap(record => record.moments || []);
  const rated = moments.filter(moment => Number.isInteger(moment.urgeIntensity));
  const average = rated.length ? formatOneDecimal(rated.reduce((sum, moment) => sum + moment.urgeIntensity, 0) / rated.length) : '—';
  const stronger = rated.filter(moment => moment.urgeIntensity >= 4).length;
  $('#moment-insight-metrics').innerHTML = [
    ['Momentos registrados', moments.length],
    ['Com intensidade informada', rated.length],
    ['Média da intensidade', rated.length ? `${average}/5` : '—'],
    ['Intensidade 4 ou 5', stronger]
  ].map(([label, value]) => `<div class="moment-insight-metric"><span>${label}</span><strong>${value}</strong></div>`).join('');
}

function shiftDateKey(key, offset) {
  const date = parseDate(key);
  date.setDate(date.getDate() + offset);
  return localDateKey(date);
}

function getTemporalSequenceData(periodRecords) {
  const recordByDate = new Map(records.map(record => [record.date, record]));
  const eventDays = periodRecords.map(record => ({
    record,
    moments: (record.moments || []).filter(moment => Number.isInteger(moment.urgeIntensity) && moment.urgeIntensity >= 4)
  })).filter(day => day.moments.length).map(day => ({
    ...day,
    before: recordByDate.get(shiftDateKey(day.record.date, -1)) || null,
    after: recordByDate.get(shiftDateKey(day.record.date, 1)) || null
  })).sort((a, b) => b.record.date.localeCompare(a.record.date));

  const stages = [
    { key: 'before', label: 'Dia anterior' },
    { key: 'record', label: 'Dia do momento' },
    { key: 'after', label: 'Dia seguinte' }
  ];
  const metrics = [
    { field: 'mood', label: 'Humor' },
    { field: 'energy', label: 'Energia' },
    { field: 'tension', label: 'Tensão' }
  ];
  const averages = metrics.map(metric => ({
    ...metric,
    stages: stages.map(stage => {
      const values = eventDays.map(day => day[stage.key] || (stage.key === 'record' ? day.record : null))
        .filter(Boolean).map(record => recordMetricValue(record, metric.field)).filter(Number.isFinite);
      return {
        average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
        count: values.length
      };
    })
  }));

  return {
    eventDays,
    averages,
    daysWithBefore: eventDays.filter(day => day.before).length,
    daysWithAfter: eventDays.filter(day => day.after).length,
    daysWithBoth: eventDays.filter(day => day.before && day.after).length
  };
}

function temporalMetricLine(record) {
  const mood = record.mood ? `${MOODS[record.mood].face} Humor ${record.mood}/5` : 'Humor não informado';
  const energy = Number.isFinite(record.energy) ? `Energia ${record.energy}/5` : 'Energia não informada';
  const tension = Number.isFinite(record.tension) ? `Tensão ${record.tension}/5` : 'Tensão não informada';
  return `<p class="temporal-metrics-line">${mood} <span>·</span> ${energy} <span>·</span> ${tension}</p>`;
}

function temporalTagsHTML(record) {
  const groups = [
    ['emotions', 'Emoções'],
    ['events', 'Acontecimentos'],
    ['contexts', 'Fatores do dia']
  ];
  return groups.filter(([field]) => record[field]?.length).map(([field, label]) =>
    `<p class="temporal-tags"><b>${label}:</b> ${escapeHTML(record[field].join(', '))}</p>`
  ).join('');
}

function temporalMomentHTML(moment, index, options = {}) {
  const labels = [
    ['situation', 'Situação'],
    ['thoughts', 'Pensamentos'],
    ['feelings', 'Emoções e sensações'],
    ['urge', 'Vontade ou impulso'],
    ['response', 'Resposta'],
    ['after', 'Depois'],
    ['helpful', 'Apoio ou necessidade']
  ];
  const rows = labels.filter(([field]) => moment[field]).map(([field, label]) => {
    const matched = Boolean(options.highlight && options.field === field);
    return `<p${matched ? ' class="recurrence-match-field"' : ''}><b>${label}:</b> ${escapeHTML(moment[field])}${matched ? ' <span class="recurrence-match-badge">expressão recorrente</span>' : ''}</p>`;
  }).join('');
  const intensity = Number.isInteger(moment.urgeIntensity) ? `intensidade ${moment.urgeIntensity}/5` : 'intensidade não informada';
  return `<div class="temporal-moment${options.highlight ? ' recurrence-matched-moment' : ''}"><strong>Momento ${index + 1} · ${intensity}</strong>${rows || '<p>Sem descrição adicional.</p>'}</div>`;
}

function temporalStageHTML(record, title, moments = []) {
  if (!record) {
    return `<section class="temporal-stage"><h4>${title}</h4><p class="temporal-no-record">Não há registro nessa data.</p></section>`;
  }
  const momentHTML = moments.length
    ? `<div class="temporal-moments">${moments.map((moment, index) => temporalMomentHTML(moment, index)).join('')}</div>`
    : '';
  return `<section class="temporal-stage"><h4>${title}</h4><p class="temporal-stage-date">${formatDate(record.date, { day: '2-digit', month: 'short', year: 'numeric' })}</p>${temporalMetricLine(record)}${temporalTagsHTML(record)}${momentHTML}</section>`;
}

function temporalDayPanelsHTML(day) {
  return `<div class="temporal-stage-grid">
    ${temporalStageHTML(day.before, 'Antes · dia anterior')}
    ${temporalStageHTML(day.record, 'Momento · mesmo dia', day.moments)}
    ${temporalStageHTML(day.after, 'Depois · dia seguinte')}
  </div>`;
}

function temporalAverageTableHTML(data) {
  return `<div class="temporal-table-wrap"><table class="temporal-average-table"><thead><tr><th scope="col">Dimensão</th><th scope="col">Dia anterior</th><th scope="col">Dia do momento</th><th scope="col">Dia seguinte</th></tr></thead><tbody>${data.averages.map(metric =>
    `<tr><th scope="row">${metric.label}</th>${metric.stages.map(stage => `<td>${stage.average === null ? '—' : `${formatOneDecimal(stage.average)}/5`}<small>${stage.count} ${stage.count === 1 ? 'dia' : 'dias'}</small></td>`).join('')}</tr>`
  ).join('')}</tbody></table></div>`;
}

function temporalSequenceSummaryHTML(data) {
  const count = data.eventDays.length;
  if (!count) {
    return '<div class="empty-state">Ainda não há momentos com intensidade 4 ou 5 informada neste período. Essa leitura só considera momentos que receberam uma pontuação.</div>';
  }
  return `<div class="temporal-sequence-metrics">
    <div><span>Dias com momento intenso</span><strong>${count}</strong></div>
    <div><span>Com registro no dia anterior</span><strong>${data.daysWithBefore}/${count}</strong></div>
    <div><span>Com registro no dia seguinte</span><strong>${data.daysWithAfter}/${count}</strong></div>
    <div><span>Com os dois registros</span><strong>${data.daysWithBoth}/${count}</strong></div>
  </div>
  <h3 class="temporal-subtitle">Médias ao redor desses dias</h3>${temporalAverageTableHTML(data)}
  <p class="association-footnote">Cada dia com momento intenso entra uma vez. O registro de um dia pode aparecer como contexto em mais de uma sequência quando os momentos ocorreram em dias próximos. O dia adjacente pode estar fora do período selecionado. As médias descrevem coincidências temporais, não causas.</p>`;
}

function renderTemporalInsights(period) {
  const data = getTemporalSequenceData(period.records);
  $('#temporal-sequence-summary').innerHTML = temporalSequenceSummaryHTML(data);
  const container = $('#temporal-sequence-list');
  if (!data.eventDays.length) {
    container.innerHTML = '';
    return;
  }
  const visibleDays = data.eventDays.slice(0, 8);
  container.innerHTML = visibleDays.map((day, index) =>
    `<details class="temporal-event-day" data-temporal-event-day="${day.record.date}" ${index === 0 ? 'open' : ''}><summary><strong>${formatDate(day.record.date, { day: '2-digit', month: 'long', year: 'numeric' })}</strong><span>${day.moments.length} ${day.moments.length === 1 ? 'momento intenso' : 'momentos intensos'}</span></summary>${temporalDayPanelsHTML(day)}</details>`
  ).join('') + (data.eventDays.length > visibleDays.length
    ? `<p class="association-footnote">Mostrando os ${visibleDays.length} dias mais recentes de ${data.eventDays.length} dias com momentos intensos.</p>` : '');
}

function temporalSequenceReportHTML(periodRecords) {
  const data = getTemporalSequenceData(periodRecords);
  if (!data.eventDays.length) return '<section class="print-temporal"><h2>Sequência ao redor de momentos intensos</h2><p>Não há momentos com intensidade 4 ou 5 informada neste período.</p></section>';
  const visibleDays = data.eventDays.slice(0, 15);
  return `<section class="print-temporal"><h2>Sequência ao redor de momentos intensos</h2><p>${data.eventDays.length} dias tiveram ao menos um momento com intensidade 4 ou 5. As médias abaixo comparam o dia anterior, o dia do momento e o dia seguinte.</p>${temporalSequenceSummaryHTML(data)}${visibleDays.map(day => `<article class="print-temporal-event"><h3>${formatDate(day.record.date, { day: '2-digit', month: 'long', year: 'numeric' })} · ${day.moments.length} ${day.moments.length === 1 ? 'momento intenso' : 'momentos intensos'}</h3>${temporalDayPanelsHTML(day)}</article>`).join('')}${data.eventDays.length > visibleDays.length ? `<p>O relatório mostra os ${visibleDays.length} dias mais recentes de ${data.eventDays.length} dias identificados.</p>` : ''}</section>`;
}

const REPEATED_TEXT_FIELDS = [
  { field: 'situation', label: 'Situação' },
  { field: 'thoughts', label: 'Pensamentos' },
  { field: 'feelings', label: 'Emoções e sensações' },
  { field: 'urge', label: 'Vontade ou impulso' },
  { field: 'response', label: 'Resposta' },
  { field: 'after', label: 'Depois' },
  { field: 'helpful', label: 'Apoio ou necessidade' }
];

function normalizeRepeatedExpression(value) {
  // Comparação literal: só ignora diferenças de maiúsculas/minúsculas e espaços.
  // Pontuação, acentos e palavras diferentes continuam sendo tratados como textos distintos.
  return String(value || '').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
}

function calculateRepeatedExpressions(periodRecords) {
  const groups = new Map();
  const orderedRecords = [...periodRecords].sort((a, b) => a.date.localeCompare(b.date));
  orderedRecords.forEach(record => {
    (record.moments || []).forEach((moment, momentIndex) => {
      REPEATED_TEXT_FIELDS.forEach(field => {
        const original = typeof moment[field.field] === 'string' ? moment[field.field].trim() : '';
        const normalized = normalizeRepeatedExpression(original);
        if (!normalized) return;
        const key = `${field.field}\u0000${normalized}`;
        if (!groups.has(key)) {
          groups.set(key, {
            field: field.field,
            label: field.label,
            phrase: original,
            entries: []
          });
        }
        groups.get(key).entries.push({ date: record.date, momentIndex: momentIndex + 1, moment });
      });
    });
  });

  return [...groups.values()].map(group => {
    const dates = [...new Set(group.entries.map(entry => entry.date))];
    return { ...group, dates, dayCount: dates.length, occurrenceCount: group.entries.length };
  }).filter(group => group.dayCount >= 2)
    .sort((a, b) => b.dayCount - a.dayCount || b.occurrenceCount - a.occurrenceCount ||
      REPEATED_TEXT_FIELDS.findIndex(item => item.field === a.field) - REPEATED_TEXT_FIELDS.findIndex(item => item.field === b.field) ||
      a.phrase.localeCompare(b.phrase, 'pt-BR'));
}

function repeatedExpressionContextHTML(moment, repeatedField) {
  const labels = REPEATED_TEXT_FIELDS.filter(field => field.field !== repeatedField && moment[field.field]);
  if (!labels.length) return '<p class="repeated-expression-context-empty">Nenhum outro campo preenchido neste momento.</p>';
  return `<div class="repeated-expression-context">${labels.map(field =>
    `<p><b>${field.label}:</b> ${escapeHTML(moment[field.field])}</p>`
  ).join('')}</div>`;
}

function recurrenceStageHTML(record, title, moments = [], matchedIndex = -1, group = null) {
  if (!record) {
    return `<section class="temporal-stage"><h4>${title}</h4><p class="temporal-no-record">Não há registro nessa data.</p></section>`;
  }
  const momentHTML = moments.length
    ? `<div class="temporal-moments">${moments.map((moment, index) => temporalMomentHTML(moment, index, {
      highlight: index === matchedIndex,
      field: group?.field
    })).join('')}</div>`
    : '<p class="temporal-no-record">Nenhum momento específico foi registrado nessa data.</p>';
  const notesHTML = record.notes ? `<p class="temporal-tags temporal-day-note"><b>Observação do dia:</b> ${escapeHTML(record.notes)}</p>` : '';
  return `<section class="temporal-stage"><h4>${title}</h4><p class="temporal-stage-date">${formatDate(record.date, { day: '2-digit', month: 'short', year: 'numeric' })}</p>${temporalMetricLine(record)}${temporalTagsHTML(record)}${notesHTML}${momentHTML}</section>`;
}

function recurrenceSequenceHTML(entry, group, expanded = false) {
  const record = getRecord(entry.date);
  const before = getRecord(shiftDateKey(entry.date, -1));
  const after = getRecord(shiftDateKey(entry.date, 1));
  const moments = record?.moments || [];
  const matchedIndex = entry.momentIndex - 1;
  const summary = `Explorar sequência · antes, durante e depois`;
  return `<details class="repeated-sequence-details"${expanded ? ' open' : ''}>
    <summary>${summary}</summary>
    <div class="temporal-stage-grid recurrence-sequence-grid">
      ${recurrenceStageHTML(before, 'Antes · dia anterior', before?.moments || [])}
      ${recurrenceStageHTML(record, 'Durante · dia do registro', moments, matchedIndex, group)}
      ${recurrenceStageHTML(after, 'Depois · dia seguinte', after?.moments || [])}
    </div>
    <p class="recurrence-sequence-note">A expressão destacada é a que se repetiu neste campo. Os outros momentos e dados diários foram mantidos como contexto. As datas adjacentes são dias do calendário, não horários exatos.</p>
  </details>`;
}

function repeatedExpressionEntriesHTML(group, limit = 12, expandSequences = false) {
  const entries = [...group.entries].sort((a, b) => b.date.localeCompare(a.date) || a.momentIndex - b.momentIndex);
  const visible = entries.slice(0, limit);
  return `${visible.map(entry => `<article class="repeated-expression-entry">
    <strong>${formatDate(entry.date, { day: '2-digit', month: 'long', year: 'numeric' })} · Momento ${entry.momentIndex}</strong>
    ${repeatedExpressionContextHTML(entry.moment, group.field)}
    ${recurrenceSequenceHTML(entry, group, expandSequences)}
  </article>`).join('')}${entries.length > visible.length ? `<p class="repeated-expression-more">Mostrando ${visible.length} de ${entries.length} ocorrências. O total considera todo o período.</p>` : ''}`;
}

function repeatedExpressionCardHTML(group, index) {
  return `<details class="repeated-expression-item" ${index === 0 ? 'open' : ''}>
    <summary><span class="repeated-expression-field">${escapeHTML(group.label)}</span><strong>${escapeHTML(group.phrase)}</strong><span class="repeated-expression-count">${group.dayCount} dias · ${group.occurrenceCount} ${group.occurrenceCount === 1 ? 'ocorrência' : 'ocorrências'}</span></summary>
    <div class="repeated-expression-entries">${repeatedExpressionEntriesHTML(group)}</div>
  </details>`;
}

function renderRepeatedExpressions(period) {
  const groups = calculateRepeatedExpressions(period.records);
  const summary = $('#repeated-expression-summary');
  const container = $('#repeated-expression-list');
  if (!groups.length) {
    summary.innerHTML = '<div class="empty-state">Ainda não há frases idênticas registradas em pelo menos dois dias diferentes neste período. Conforme você registrar novos momentos, as repetições literais poderão aparecer aqui.</div>';
    container.innerHTML = '';
    return;
  }
  const totalOccurrences = groups.reduce((sum, group) => sum + group.occurrenceCount, 0);
  const daysCovered = new Set(groups.flatMap(group => group.dates)).size;
  summary.innerHTML = `<div class="repeated-expression-metrics">
    <div><span>Expressões recorrentes</span><strong>${groups.length}</strong></div>
    <div><span>Ocorrências nessas expressões</span><strong>${totalOccurrences}</strong></div>
    <div><span>Dias envolvidos</span><strong>${daysCovered}</strong></div>
  </div>`;
  const visibleGroups = groups.slice(0, 12);
  container.innerHTML = visibleGroups.map(repeatedExpressionCardHTML).join('') +
    (groups.length > visibleGroups.length ? `<p class="association-footnote">Mostrando as ${visibleGroups.length} expressões mais recorrentes de ${groups.length} identificadas no período.</p>` : '');
}

function repeatedExpressionReportHTML(periodRecords) {
  const groups = calculateRepeatedExpressions(periodRecords);
  if (!groups.length) {
    return '<section class="print-recurrences"><h2>Expressões que se repetem</h2><p>Não foram encontradas frases idênticas registradas em pelo menos dois dias diferentes neste período.</p></section>';
  }
  const visibleGroups = groups.slice(0, 8);
  return `<section class="print-recurrences"><h2>Expressões que se repetem</h2>
    <p>Foram identificadas ${groups.length} expressões literais recorrentes em ${new Set(groups.flatMap(group => group.dates)).size} dias. A comparação ignora apenas maiúsculas/minúsculas e diferenças de espaços; não agrupa frases semanticamente parecidas. Para cada ocorrência exibida, a sequência inclui o registro do dia anterior, todos os momentos do dia correspondente e o registro do dia seguinte, quando existem.</p>
    ${visibleGroups.map(group => `<article class="print-recurrence-item"><h3>${escapeHTML(group.label)} · ${escapeHTML(group.phrase)}</h3><p>${group.dayCount} dias · ${group.occurrenceCount} ocorrências</p>${repeatedExpressionEntriesHTML(group, 3, true)}</article>`).join('')}
    ${groups.length > visibleGroups.length ? `<p>O relatório mostra até ${visibleGroups.length} expressões mais recorrentes de ${groups.length} identificadas, com até três ocorrências por expressão.</p>` : ''}
  </section>`;
}

function renderInsights() {
  const period = getInsightPeriod();
  const moodAverage = averageOf(period.records, 'mood');
  const energyRecords = period.records.filter(record => record.energy !== null);
  const tensionRecords = period.records.filter(record => record.tension !== null);
  const energyAverage = averageOf(energyRecords, 'energy');
  const tensionAverage = averageOf(tensionRecords, 'tension');
  const intensityRecords = period.records.filter(record => record.intensity !== null);
  const intensityAverage = averageOf(intensityRecords, 'intensity');
  const metrics = [
    ['Dias registrados', `${period.records.length}/${period.days}`],
    ['Média de humor', moodAverage === null ? '—' : `${moodAverage.toFixed(1)}/5`],
    [`Energia · ${energyRecords.length} dias`, energyAverage === null ? '—' : `${energyAverage.toFixed(1)}/5`],
    [`Intensidade · ${intensityRecords.length} dias`, intensityAverage === null ? '—' : `${intensityAverage.toFixed(1)}/5`],
    [`Tensão · ${tensionRecords.length} dias`, tensionAverage === null ? '—' : `${tensionAverage.toFixed(1)}/5`]
  ];
  $('#insight-metrics').innerHTML = metrics.map(([label, value]) =>
    `<div class="insight-metric"><span>${label}</span><strong>${value}</strong></div>`
  ).join('');

  renderPeriodSummary(period);
  $('#mood-chart-period').textContent = `ÚLTIMOS ${period.days} DIAS`;
  renderLineChart('#mood-chart', 'mood', period.days);
  renderLineChart('#energy-chart', 'energy', period.days);
  renderLineChart('#intensity-chart', 'intensity', period.days);
  renderLineChart('#tension-chart', 'tension', period.days);

  renderRanking('#emotion-ranking', period.records, 'emotions', 'As emoções escolhidas aparecerão aqui.');
  renderRanking('#event-ranking', period.records, 'events', 'Os acontecimentos registrados aparecerão aqui.');
  renderRanking('#context-ranking', period.records, 'contexts', 'Os fatores do dia aparecerão aqui.');
  renderAssociations(period);
  renderMomentInsights(period);
  renderTemporalInsights(period);
  renderRepeatedExpressions(period);
}

function renderRanking(selector, periodRecords, field, emptyMessage) {
  const counts = {};
  periodRecords.forEach(record => record[field].forEach(item => {
    counts[item] = (counts[item] || 0) + 1;
  }));
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).slice(0, 6);
  const maxCount = ranked[0]?.[1] || 1;
  const denominator = periodRecords.filter(record => Array.isArray(record[field]) && record[field].length > 0).length;
  $(selector).innerHTML = ranked.length
    ? ranked.map(([name, count]) => {
      const percent = Math.round(count / Math.max(denominator, 1) * 100);
      return `<div class="ranking-row"><span>${escapeHTML(name)}</span><div class="ranking-track"><div class="ranking-fill" style="width:${count / maxCount * 100}%"></div></div><span class="ranking-count" title="${percent}% dos dias com este campo preenchido">${count}/${denominator}</span></div>`;
    }).join('')
    : `<div class="empty-state">${emptyMessage}</div>`;
}

function renderLineChart(selector, field, days = insightsDays) {
  const element = $(selector);
  const fieldLabels = { mood: 'humor', energy: 'energia', intensity: 'intensidade emocional', tension: 'tensão percebida' };
  const fieldLabel = fieldLabels[field] || field;
  const today = parseDate(localDateKey());
  const points = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(date.getDate() - offset);
    const key = localDateKey(date);
    const record = getRecord(key);
    const value = record ? record[field] : null;
    points.push({ key, value: Number.isInteger(value) ? value : null });
  }

  if (!points.some(point => point.value !== null)) {
    element.innerHTML = '<div class="empty-state">Registre alguns dias para visualizar a evolução.</div>';
    return;
  }

  const width = 640;
  const height = 190;
  const left = 30;
  const right = 12;
  const top = 14;
  const bottom = 27;
  const innerWidth = width - left - right;
  const innerHeight = height - top - bottom;
  const coords = points.map((point, index) => ({
    ...point,
    x: left + index / (days - 1) * innerWidth,
    y: point.value === null ? null : top + (5 - point.value) / 4 * innerHeight
  }));

  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico de ${fieldLabel} nos últimos ${days} dias">`;
  for (let value = 1; value <= 5; value += 1) {
    const y = top + (5 - value) / 4 * innerHeight;
    svg += `<line class="chart-gridline" x1="${left}" y1="${y}" x2="${width - right}" y2="${y}"/><text class="chart-label" x="${left - 12}" y="${y + 3}" text-anchor="end">${value}</text>`;
  }

  let segment = [];
  const segments = [];
  coords.forEach(point => {
    if (point.y === null) {
      if (segment.length) segments.push(segment);
      segment = [];
    } else {
      segment.push(point);
    }
  });
  if (segment.length) segments.push(segment);

  segments.forEach(group => {
    if (group.length > 1) svg += `<polyline class="chart-line" points="${group.map(point => `${point.x},${point.y}`).join(' ')}"/>`;
    group.forEach(point => {
      svg += `<circle class="chart-point" cx="${point.x}" cy="${point.y}" r="4"><title>${formatDate(point.key, { day: 'numeric', month: 'short' })}: ${point.value}</title></circle>`;
    });
  });

  const labelInterval = Math.max(1, Math.ceil(days / 7));
  coords.forEach((point, index) => {
    if (index % labelInterval === 0 || index === days - 1) {
      const labelDate = parseDate(point.key);
      const axisLabel = `${String(labelDate.getDate()).padStart(2, '0')}/${String(labelDate.getMonth() + 1).padStart(2, '0')}`;
      svg += `<text class="chart-label" x="${point.x}" y="${height - 7}" text-anchor="middle">${axisLabel}</text>`;
    }
  });
  svg += '</svg>';
  element.innerHTML = svg;
}

function csvCell(value) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv() {
  if (!records.length) {
    showToast('Ainda não há registros para exportar.');
    return;
  }
  const headers = ['Data', 'Humor (1-5)', 'Energia (1-5)', 'Tensão (1-5)', 'Intensidade emocional (1-5)', 'Emoções', 'Acontecimentos', 'Fatores do dia', 'Momentos observados', 'Observações', 'Atualizado em'];
  const rows = sortedRecords().map(record => [
    record.date, record.mood, record.energy ?? '', record.tension ?? '', record.intensity ?? '',
    record.emotions.join(' | '), record.events.join(' | '), record.contexts.join(' | '), (record.moments || []).map((m, i) => `Momento ${i+1}: ${m.situation || ''} / ${m.thoughts || ''} / ${m.feelings || ''} / ${m.urge || ''} (intensidade ${m.urgeIntensity ?? 'não informada'}) / ${m.response || ''} / ${m.after || ''} / ${m.helpful || ''}`).join(' || '), record.notes, record.updatedAt
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `trama-registros-${localDateKey()}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Planilha CSV exportada.');
}

function printProfessionalReport() {
  const period = getInsightPeriod();
  const items = period.records;
  if (!items.length) {
    showToast('Não há registros neste período para incluir no relatório.');
    return;
  }
  const avg = field => {
    const values = items.map(record => record[field]).filter(Number.isFinite);
    return values.length ? `${(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)}/5 (${values.length} dias)` : 'Sem dados';
  };
  const emotionCounts = {};
  items.forEach(record => record.emotions.forEach(value => emotionCounts[value] = (emotionCounts[value] || 0) + 1));
  const topEmotions = Object.entries(emotionCounts).sort((a,b) => b[1]-a[1]).slice(0,8);
  const totalMoments = items.reduce((sum, record) => sum + (record.moments || []).length, 0);
  const associations = calculateAssociations(items);
  const temporalReport = temporalSequenceReportHTML(items);
  const repeatedReport = repeatedExpressionReportHTML(items);
  const associationReport = associations.length
    ? `<section class="print-associations"><h2>Comparações exploratórias</h2><p>Comparações entre dias com o marcador e outros dias em que a mesma dimensão foi informada. Os valores são médias descritivas.</p>${associations.map(item => `<p><b>${escapeHTML(item.source)} · ${escapeHTML(item.label)} — ${escapeHTML(item.metric)}:</b> ${formatOneDecimal(item.withAverage)}/5 em ${item.withCount} dias com marcador; ${formatOneDecimal(item.withoutAverage)}/5 em ${item.withoutCount} outros dias informados (${formatOneDecimal(Math.abs(item.difference))} ${Math.abs(item.difference) === 1 ? 'ponto' : 'pontos'} ${item.difference > 0 ? 'maior' : 'menor'}).</p>`).join('')}</section>`
    : '<section class="print-associations"><h2>Comparações exploratórias</h2><p>Não houve comparações que atingissem o mínimo de dados definido para este período.</p></section>';
  const daily = items.map(record => {
    const mood = MOODS[record.mood];
    const moments = (record.moments || []).map((moment, index) => {
      const labels = [['situation','Situação'],['thoughts','Pensamentos'],['feelings','Emoções e sensações'],['urge','Vontade ou impulso'],['response','Resposta'],['after','Depois'],['helpful','Apoio e necessidade']];
      const rows = labels.filter(([key]) => moment[key]).map(([key,label]) => `<p><b>${label}:</b> ${escapeHTML(moment[key])}</p>`).join('');
      return `<div class="print-moment"><h4>Momento ${index+1}</h4>${rows}${moment.urgeIntensity ? `<p><b>Intensidade da vontade:</b> ${moment.urgeIntensity}/5</p>` : ''}</div>`;
    }).join('');
    return `<article class="print-day"><header><h3>${escapeHTML(formatDate(record.date, { weekday:'long', day:'2-digit', month:'long', year:'numeric' }))}</h3><strong>${mood.face} ${mood.label}</strong></header><p><b>Energia:</b> ${record.energy ?? 'Não informado'}${record.energy ? '/5' : ''} · <b>Tensão:</b> ${record.tension ?? 'Não informado'}${record.tension ? '/5' : ''} · <b>Intensidade emocional:</b> ${record.intensity ?? 'Não informado'}${record.intensity ? '/5' : ''}</p>${record.emotions.length ? `<p><b>Emoções:</b> ${escapeHTML(record.emotions.join(', '))}</p>` : ''}${record.events.length ? `<p><b>Acontecimentos:</b> ${escapeHTML(record.events.join(', '))}</p>` : ''}${record.contexts.length ? `<p><b>Fatores do dia:</b> ${escapeHTML(record.contexts.join(', '))}</p>` : ''}${moments}${record.notes ? `<p><b>Observações:</b> ${escapeHTML(record.notes)}</p>` : ''}</article>`;
  }).join('');
  const report = document.createElement('section');
  report.id = 'print-report';
  report.className = 'print-report';
  report.innerHTML = `<header class="print-header"><p>TRAMA · HUMOR E CONTEXTO</p><h1>Relatório de acompanhamento</h1><p>Período: ${formatDate(period.startKey)} a ${formatDate(period.endKey)}</p><p>Gerado em ${formatDate(localDateKey())}</p></header><section class="print-summary"><h2>Resumo dos registros</h2><div><p><b>Registros:</b> ${items.length} de ${period.days} dias do período</p><p><b>Momentos observados:</b> ${totalMoments}</p><p><b>Média de humor:</b> ${avg('mood')}</p><p><b>Média de energia:</b> ${avg('energy')}</p><p><b>Média de tensão:</b> ${avg('tension')}</p><p><b>Média de intensidade emocional:</b> ${avg('intensity')}</p></div>${topEmotions.length ? `<p><b>Emoções mais registradas:</b> ${topEmotions.map(([name,count]) => `${escapeHTML(name)} (${count} dias)`).join(' · ')}</p>` : ''}</section>${associationReport}${temporalReport}${repeatedReport}<h2>Registros por dia</h2>${daily}<footer class="print-footnote">Documento descritivo gerado a partir dos registros pessoais. Não constitui avaliação, diagnóstico ou interpretação clínica. As comparações não demonstram causa ou efeito; grupos pequenos podem variar bastante. A sequência usa os registros do dia anterior e do dia seguinte, não horários exatos do acontecimento. Dias sem registro não foram classificados. Leve este material ao profissional para contextualização, se desejar.</footer>`;
  document.querySelector('#print-report')?.remove();
  document.body.append(report);
  document.body.classList.add('print-mode');
  const cleanup = () => {
    document.body.classList.remove('print-mode');
    report.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

function exportData() {
  const payload = {
    app: 'Trama — Humor e contexto',
    version: DATA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    records: sortedRecords()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `trama-backup-${localDateKey()}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Cópia de segurança exportada.');
}

async function importData(file) {
  if (!file) return;
  try {
    if (file.size > MAX_IMPORT_BYTES) throw new Error('Arquivo muito grande');
    const payload = JSON.parse(await file.text());
    if (!payload || !Array.isArray(payload.records)) throw new Error('Formato inválido');
    if (Number(payload.version) > DATA_VERSION) throw new Error('Backup criado por uma versão mais recente');
    const incoming = payload.records.map(normalizeRecord).filter(Boolean);
    const rejected = payload.records.length - incoming.length;
    if (!incoming.length) throw new Error('Nenhum registro válido');

    const merged = new Map(records.map(record => [record.date, record]));
    let replacements = 0;
    incoming.forEach(record => {
      if (merged.has(record.date)) replacements += 1;
      merged.set(record.date, record);
    });
    const nextRecords = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
    const message = `${incoming.length} registro(s) válido(s) encontrado(s).${rejected ? `\n${rejected} item(ns) inválido(s) serão ignorados.` : ''}${replacements ? `\n${replacements} data(s) já existem e serão substituídas.` : ''}\n\nDeseja combinar os dados?`;
    if (!confirm(message)) return;
    if (!persist(nextRecords)) return;
    records = nextRecords;
    renderHome();
    renderHistory();
    renderInsights();
    showToast(`${incoming.length} registro(s) importado(s).`);
  } catch {
    showToast('Não foi possível importar. Verifique se o arquivo é uma cópia válida do Trama.');
  } finally {
    $('#import-file').value = '';
  }
}

function clearAllRecords() {
  if (!records.length) {
    showToast('Não há registros para apagar.');
    return;
  }
  if (!confirm('Apagar todos os registros deste dispositivo? Esta ação não pode ser desfeita.')) return;
  if (!persist([])) return;
  records = [];
  selectedCalendarDate = null;
  renderHome();
  renderHistory();
  renderInsights();
  showToast('Todos os registros foram apagados.');
}

function bindEvents() {
  $$('[data-view]').forEach(element => element.addEventListener('click', () => {
    if (element.dataset.view === 'entry') prepareEntry(localDateKey());
    navigate(element.dataset.view);
  }));

  $('#entry-form').addEventListener('submit', saveEntry);
  $('#add-moment').addEventListener('click', () => {
    if ($$('#moments-list .moment-card').length >= 5) return;
    const container = $('#moments-list');
    container.insertAdjacentHTML('beforeend', momentCard({}, container.children.length));
    const last = container.lastElementChild;
    last.open = true;
    $('#moments-panel').open = true;
    updateMomentCount();
    last.querySelector('textarea')?.focus();
  });
  $('#moments-list').addEventListener('click', event => {
    const button = event.target.closest('.remove-moment');
    if (!button) return;
    button.closest('.moment-card').remove();
    $$('#moments-list .moment-card').forEach((card, index) => {
      card.querySelector('summary strong').textContent = `Momento ${index + 1}`;
    });
    updateMomentCount();
  });
  $('#moments-list').addEventListener('input', event => {
    const card = event.target.closest('.moment-card');
    if (card) updateMomentCardStatus(card);
  });
  $('#moments-list').addEventListener('change', event => {
    const card = event.target.closest('.moment-card');
    if (card) updateMomentCardStatus(card);
  });
  $('#cancel-entry').addEventListener('click', () => navigate('home'));
  ['energy', 'tension', 'intensity'].forEach(field => {
    $(`#${field}`).addEventListener('input', () => updateRangeOutput(field));
    $(`#${field}-enabled`).addEventListener('change', () => updateRangeOutput(field));
  });
  $('#notes').addEventListener('input', () => {
    $('#notes-count').textContent = `${$('#notes').value.length} / 3000`;
    updateOptionalCounts();
  });
  $('#entry-form').addEventListener('change', event => {
    if (event.target.matches('input[name="emotions"], input[name="contexts"], input[name="events"]')) updateOptionalCounts();
  });

  $('#history-search').addEventListener('input', event => {
    historyQuery = event.target.value;
    renderHistory();
    const search = $('#history-search');
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  });
  $('#clear-history-search').addEventListener('click', () => {
    historyQuery = '';
    renderHistory();
    $('#history-search').focus();
  });

  $('#prev-month').addEventListener('click', () => {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    renderCalendar();
  });
  $('#next-month').addEventListener('click', () => {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
    renderCalendar();
  });
  $('#calendar-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-calendar-date]');
    if (!button) return;
    selectedCalendarDate = selectedCalendarDate === button.dataset.calendarDate ? null : button.dataset.calendarDate;
    renderHistory();
  });
  document.addEventListener('click', event => {
    const openButton = event.target.closest('[data-open-record]');
    const editButton = event.target.closest('[data-edit-record]');
    if (openButton) openRecord(openButton.dataset.openRecord);
    if (editButton) {
      prepareEntry(editButton.dataset.editRecord);
      navigate('entry');
    }
  });

  $('#dialog-edit').addEventListener('click', editDialogRecord);
  $('#dialog-delete').addEventListener('click', deleteDialogRecord);
  $('#insights-range').value = String(insightsDays);
  $('#insights-range').addEventListener('change', event => {
    const value = Number(event.target.value);
    insightsDays = [14, 30, 90].includes(value) ? value : 30;
    renderInsights();
  });
  $('#prepare-report').addEventListener('click', printProfessionalReport);
  $('#app-version').textContent = APP_VERSION;
  $('#export-data').addEventListener('click', exportData);
  $('#export-csv').addEventListener('click', exportCsv);
  $('#import-file').addEventListener('change', event => importData(event.target.files?.[0]));
  $('#clear-data').addEventListener('click', clearAllRecords);

  const simpleMode = $('#simple-mode');
  try {
    simpleMode.checked = localStorage.getItem('diario-simple-mode') === 'true';
  } catch {
    simpleMode.checked = false;
  }
  document.body.classList.toggle('simple-mode', simpleMode.checked);
  simpleMode.addEventListener('change', () => {
    document.body.classList.toggle('simple-mode', simpleMode.checked);
    try { localStorage.setItem('diario-simple-mode', String(simpleMode.checked)); } catch { /* preferência apenas de sessão */ }
  });
}

function init() {
  bindEvents();
  window.addEventListener('trama:records-updated', () => {
    records = loadRecords();
    renderHome();
    renderHistory();
    renderInsights();
  });
  setTodayLabels();
  prepareEntry();
  renderHome();
  renderHistory();
  renderInsights();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
