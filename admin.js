/* ============================================================
   ИДАРА ПАНЕЛЕ — ЛОГИКА
   ------------------------------------------------------------
   Панель не имеет своего сервера. Она входит в GitHub по личному
   токену, читает data/*.js через GitHub API и сохраняет изменения
   коммитом в ветку main. После коммита GitHub Pages обновляет
   сайт автоматически (обычно 1–2 минуты).

   Токен хранится только в браузере: в localStorage (если отмечено
   «Запомнить») или в sessionStorage.
   ============================================================ */

(function () {
  'use strict';

  const CONFIG = {
    owner: 'arua2002',
    repo: 'arua2002.github.io',
    branch: 'main',
    api: 'https://api.github.com',
    tokenKey: 'olympiad-admin-token',
  };

  const FILES = {
    olympiads: { path: 'data/olympiads.js', varName: 'OLYMPIADS' },
    news: { path: 'data/news.js', varName: 'NEWS' },
  };

  const CATEGORY_LABELS = {
    vsosh: 'Федераль',
    republic: 'Республика',
    school: 'Мәктәп',
    online: 'Онлайн',
  };

  const STAGES = [
    { key: 'school', label: 'Школьный' },
    { key: 'municipal', label: 'Муниципальный' },
    { key: 'regional', label: 'Региональный' },
    { key: 'final', label: 'Заключительный' },
    { key: 'online', label: 'Онлайн' },
  ];

  const state = {
    token: '',
    user: null,
    tab: 'olympiads',
    editing: null,
    saving: false,
    formDirty: false,
    files: {
      olympiads: { path: FILES.olympiads.path, varName: FILES.olympiads.varName, sha: '', prefix: '', source: '', data: [] },
      news: { path: FILES.news.path, varName: FILES.news.varName, sha: '', prefix: '', source: '', data: [] },
    },
  };

  /* ---------- DOM ---------- */
  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const editorView = document.getElementById('editor-view');
  const loginForm = document.getElementById('login-form');
  const tokenInput = document.getElementById('token');
  const rememberInput = document.getElementById('remember');
  const loginBtn = document.getElementById('login-btn');
  const loginStatus = document.getElementById('login-status');
  const adminUser = document.getElementById('admin-user');
  const logoutBtn = document.getElementById('logout');
  const addBtn = document.getElementById('add-btn');
  const reloadBtn = document.getElementById('reload-btn');
  const statusEl = document.getElementById('status');
  const listEl = document.getElementById('list');
  const tabButtons = Array.from(document.querySelectorAll('[data-tab]'));
  const backBtn = document.getElementById('back-btn');
  const cancelBtn = document.getElementById('cancel-btn');
  const editorTitle = document.getElementById('editor-title');
  const editorForm = document.getElementById('editor-form');
  const editorStatus = document.getElementById('editor-status');
  const saveBtn = document.getElementById('save-btn');

  /* ---------- Утилиты ---------- */
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function formatDate(value) {
    if (!value) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return match ? match[3] + '.' + match[2] + '.' + match[1] : value;
  }

  function formatRegistration(item) {
    const reg = item && item.registration;
    if (!reg || !reg.from) return 'без дат';
    return reg.to
      ? formatDate(reg.from) + ' — ' + formatDate(reg.to)
      : 'с ' + formatDate(reg.from);
  }

  function setStatus(element, message, kind) {
    if (!element) return;
    element.textContent = message || '';
    element.className = 'admin__status' + (kind ? ' admin__status--' + kind : '');
  }

  function getToken() {
    return localStorage.getItem(CONFIG.tokenKey) || sessionStorage.getItem(CONFIG.tokenKey) || '';
  }

  function saveToken(token, remember) {
    localStorage.removeItem(CONFIG.tokenKey);
    sessionStorage.removeItem(CONFIG.tokenKey);
    if (remember) localStorage.setItem(CONFIG.tokenKey, token);
    else sessionStorage.setItem(CONFIG.tokenKey, token);
  }

  function clearToken() {
    localStorage.removeItem(CONFIG.tokenKey);
    sessionStorage.removeItem(CONFIG.tokenKey);
  }

  function isAuthError(error) {
    return error && (error.status === 401 || error.status === 404);
  }

  function friendlyError(error) {
    if (!error) return 'Неизвестная ошибка.';
    if (error.name === 'TypeError') {
      return 'Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.';
    }
    if (error.status === 401) {
      return 'Токен неверный или просрочен. Создайте новый токен и войдите снова.';
    }
    if (error.status === 403) {
      return 'GitHub отклонил запрос. Проверьте права токена (Contents: Read and write) или попробуйте позже.';
    }
    if (error.status === 404) {
      return 'Нет доступа к репозиторию. Убедитесь, что токен выдан для arua2002/arua2002.github.io и имеет право Contents: Read and write.';
    }
    if (error.status === 409 || error.status === 422) {
      return 'Файл на GitHub уже изменился. Нажмите «Обновить» и повторите правку.';
    }
    return error.message || String(error);
  }

  /* ---------- GitHub API ---------- */
  async function api(path, options) {
    options = options || {};
    const headers = Object.assign(
      {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      options.headers || {}
    );
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    if (options.body) headers['Content-Type'] = 'application/json';

    const res = await fetch(CONFIG.api + path, Object.assign({}, options, {
      headers: headers,
      cache: options.cache || 'no-store',
    }));

    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch (error) {
      payload = { message: text || 'Пустой ответ GitHub.' };
    }

    if (!res.ok) {
      const err = new Error((payload && payload.message) || 'GitHub вернул ошибку ' + res.status);
      err.status = res.status;
      throw err;
    }

    return payload;
  }

  function repoPath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
  }

  function b64ToUtf8(value) {
    const binary = atob(String(value || '').replace(/\s+/g, ''));
    const bytes = Uint8Array.from(binary, function (ch) {
      return ch.charCodeAt(0);
    });
    return new TextDecoder('utf-8').decode(bytes);
  }

  function utf8ToB64(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  /* ---------- Чтение/запись data/*.js ---------- */
  function findArrayEnd(source, start) {
    let depth = 0;
    let mode = null;

    for (let i = start; i < source.length; i++) {
      const ch = source[i];
      const next = source[i + 1];

      if (mode === 'line') {
        if (ch === '\n') mode = null;
        continue;
      }
      if (mode === 'block') {
        if (ch === '*' && next === '/') {
          mode = null;
          i++;
        }
        continue;
      }
      if (mode === 'single' || mode === 'double' || mode === 'template') {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (mode === 'single' && ch === "'") mode = null;
        else if (mode === 'double' && ch === '"') mode = null;
        else if (mode === 'template' && ch === '`') mode = null;
        continue;
      }

      if (ch === '/' && next === '/') {
        mode = 'line';
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        mode = 'block';
        i++;
        continue;
      }
      if (ch === "'") {
        mode = 'single';
        continue;
      }
      if (ch === '"') {
        mode = 'double';
        continue;
      }
      if (ch === '`') {
        mode = 'template';
        continue;
      }

      if (ch === '[' || ch === '{' || ch === '(') depth++;
      else if (ch === ']' || ch === '}' || ch === ')') {
        depth--;
        if (depth === 0 && ch === ']') return i;
      }
    }

    throw new Error('Не удалось найти конец массива в файле данных.');
  }

  function parseDataFile(source, varName) {
    const assignment = new RegExp('window\\.' + varName + '\\s*=').exec(source);
    if (!assignment) {
      throw new Error('В файле нет присваивания window.' + varName + '.');
    }

    const arrayStart = source.indexOf('[', assignment.index + assignment[0].length);
    if (arrayStart < 0) {
      throw new Error('В файле нет массива данных window.' + varName + '.');
    }

    const arrayEnd = findArrayEnd(source, arrayStart);
    const literal = source.slice(arrayStart, arrayEnd + 1);
    let data;

    try {
      data = new Function('"use strict"; return (' + literal + ');')();
    } catch (error) {
      throw new Error('Не удалось разобрать ' + varName + ': ' + error.message);
    }

    if (!Array.isArray(data)) {
      throw new Error('window.' + varName + ' должен быть массивом.');
    }

    return {
      data: data,
      prefix: source.slice(0, arrayStart),
    };
  }

  function serializeData(file) {
    return file.prefix + JSON.stringify(file.data, null, 2) + ';\n';
  }

  async function loadFile(key) {
    const file = state.files[key];
    const meta = await api(
      '/repos/' + CONFIG.owner + '/' + CONFIG.repo + '/contents/' + repoPath(file.path) + '?ref=' + CONFIG.branch
    );

    if (!meta || !meta.sha) {
      throw new Error('GitHub не вернул данные файла ' + file.path + '.');
    }

    let source = '';
    if (meta.content) {
      source = b64ToUtf8(meta.content);
    } else if (meta.download_url) {
      const res = await fetch(meta.download_url, { cache: 'no-store' });
      if (!res.ok) throw new Error('Не удалось скачать ' + file.path + '.');
      source = await res.text();
    } else {
      throw new Error('GitHub не вернул содержимое ' + file.path + '.');
    }

    const parsed = parseDataFile(source, file.varName);
    file.sha = meta.sha;
    file.source = source;
    file.prefix = parsed.prefix;
    file.data = parsed.data;
  }

  async function loadAll() {
    await Promise.all([loadFile('olympiads'), loadFile('news')]);
  }

  async function connect() {
    const repoInfo = await api('/repos/' + CONFIG.owner + '/' + CONFIG.repo);
    let user = null;

    // /user не нужен для записи файлов. Если fine-grained токен его не разрешает,
    // просто показываем владельца репозитория.
    try {
      user = await api('/user');
    } catch (error) {
      if (error.status === 401) throw error;
    }

    state.user = user || { login: (repoInfo && repoInfo.owner && repoInfo.owner.login) || CONFIG.owner };
    await loadAll();
  }

  async function saveFile(key, message) {
    const file = state.files[key];
    const remote = await api(
      '/repos/' + CONFIG.owner + '/' + CONFIG.repo + '/contents/' + repoPath(file.path) + '?ref=' + CONFIG.branch
    );

    if (!remote || remote.sha !== file.sha) {
      const err = new Error('Файл ' + file.path + ' изменился на GitHub.');
      err.status = 409;
      throw err;
    }

    const source = serializeData(file);
    const body = {
      message: message,
      content: utf8ToB64(source),
      sha: file.sha,
      branch: CONFIG.branch,
    };

    const result = await api(
      '/repos/' + CONFIG.owner + '/' + CONFIG.repo + '/contents/' + repoPath(file.path),
      { method: 'PUT', body: JSON.stringify(body) }
    );

    if (result && result.content && result.content.sha) {
      file.sha = result.content.sha;
    } else {
      const meta = await api(
        '/repos/' + CONFIG.owner + '/' + CONFIG.repo + '/contents/' + repoPath(file.path) + '?ref=' + CONFIG.branch
      );
      file.sha = meta.sha;
    }

    file.source = source;
  }

  /* ---------- Вход ---------- */
  function showLogin() {
    loginView.hidden = false;
    appView.hidden = true;
    editorView.hidden = true;
    adminUser.hidden = true;
    logoutBtn.hidden = true;
  }

  function showApp() {
    loginView.hidden = true;
    editorView.hidden = true;
    appView.hidden = false;
    adminUser.hidden = false;
    logoutBtn.hidden = false;
    adminUser.textContent = '@' + (state.user && state.user.login ? state.user.login : 'github');
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showEditor() {
    loginView.hidden = true;
    appView.hidden = true;
    editorView.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showList() {
    state.editing = null;
    state.formDirty = false;
    loginView.hidden = true;
    editorView.hidden = true;
    appView.hidden = false;
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleLogin(event) {
    event.preventDefault();
    const token = tokenInput.value.trim();

    if (!token) {
      setStatus(loginStatus, 'Вставьте GitHub-токен.', 'error');
      tokenInput.focus();
      return;
    }

    state.token = token;
    loginBtn.disabled = true;
    loginBtn.textContent = 'Проверяем…';
    setStatus(loginStatus, 'Проверяем токен и читаем файлы из GitHub…', 'busy');

    try {
      await connect();
      saveToken(token, rememberInput.checked);
      tokenInput.value = '';
      setStatus(loginStatus, '');
      showApp();
      setStatus(statusEl, 'Данные загружены. Можно редактировать.', 'ok');
    } catch (error) {
      state.token = '';
      if (isAuthError(error)) clearToken();
      setStatus(loginStatus, friendlyError(error), 'error');
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Войти';
    }
  }

  function handleLogout() {
    clearToken();
    state.token = '';
    state.user = null;
    state.files.olympiads.data = [];
    state.files.news.data = [];
    tokenInput.value = '';
    rememberInput.checked = false;
    setStatus(loginStatus, 'Вы вышли. Токен удалён из браузера.', '');
    showLogin();
    tokenInput.focus();
  }

  async function autoConnect() {
    state.token = getToken();
    if (!state.token) {
      showLogin();
      return;
    }

    rememberInput.checked = !!localStorage.getItem(CONFIG.tokenKey);
    loginView.hidden = false;
    setStatus(loginStatus, 'Проверяем сохранённый токен…', 'busy');

    try {
      await connect();
      setStatus(loginStatus, '');
      showApp();
    } catch (error) {
      state.token = '';
      if (isAuthError(error)) clearToken();
      setStatus(loginStatus, friendlyError(error) + ' Введите токен заново.', 'error');
      showLogin();
    }
  }

  /* ---------- Список ---------- */
  function renderList() {
    const file = state.files[state.tab];
    const items = file ? file.data : [];

    tabButtons.forEach(function (button) {
      const active = button.dataset.tab === state.tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (!items.length) {
      listEl.innerHTML = '<p class="admin__empty">Здесь пока пусто. Нажмите «Добавить», чтобы создать первую запись.</p>';
      return;
    }

    listEl.innerHTML = state.tab === 'olympiads'
      ? items.map(renderOlympiadItem).join('')
      : items.map(renderNewsItem).join('');
  }

  function renderOlympiadItem(item, index) {
    const category = CATEGORY_LABELS[item.category] || item.category || 'Без категории';
    const meta = [];
    if (item.subject) meta.push(esc(item.subject));
    if (item.classes) meta.push(esc(item.classes) + ' класс');
    meta.push('Теркәлеү: ' + esc(formatRegistration(item)));

    return '' +
      '<article class="admin-item">' +
        '<div class="admin-item__main">' +
          '<div class="admin-item__top">' +
            '<h3 class="admin-item__title">' + esc(item.name_ba || 'Без названия') + '</h3>' +
            '<span class="admin-badge">' + esc(category) + '</span>' +
          '</div>' +
          (item.name_ru ? '<p class="admin-item__sub">' + esc(item.name_ru) + '</p>' : '') +
          '<p class="admin-item__meta">' + meta.map(function (part) { return '<span>' + part + '</span>'; }).join('') + '</p>' +
        '</div>' +
        '<div class="admin-item__actions">' +
          '<button class="btn btn--ghost btn--sm" type="button" data-action="edit" data-index="' + index + '"' + (state.saving ? ' disabled' : '') + '>Изменить</button>' +
          '<button class="btn btn--danger btn--sm" type="button" data-action="delete" data-index="' + index + '"' + (state.saving ? ' disabled' : '') + '>Удалить</button>' +
        '</div>' +
      '</article>';
  }

  function renderNewsItem(item, index) {
    return '' +
      '<article class="admin-item">' +
        '<div class="admin-item__main">' +
          '<div class="admin-item__top">' +
            '<h3 class="admin-item__title">' + esc(item.title || 'Без заголовка') + '</h3>' +
            '<span class="admin-badge admin-badge--gold">' + esc(formatDate(item.date) || 'без даты') + '</span>' +
          '</div>' +
          '<p class="admin-item__sub">' + esc(item.text || '') + '</p>' +
          '<p class="admin-item__meta"><span>' + (item.link ? 'есть ссылка' : 'без ссылки') + '</span></p>' +
        '</div>' +
        '<div class="admin-item__actions">' +
          '<button class="btn btn--ghost btn--sm" type="button" data-action="edit" data-index="' + index + '"' + (state.saving ? ' disabled' : '') + '>Изменить</button>' +
          '<button class="btn btn--danger btn--sm" type="button" data-action="delete" data-index="' + index + '"' + (state.saving ? ' disabled' : '') + '>Удалить</button>' +
        '</div>' +
      '</article>';
  }

  /* ---------- Формы ---------- */
  function fieldHTML(name, label, value, options) {
    options = options || {};
    const type = options.type || 'text';
    const full = options.full ? ' field--full' : '';
    const required = options.required ? ' <em>*</em>' : '';
    const hint = options.hint ? '<span class="field__hint">' + esc(options.hint) + '</span>' : '';
    const placeholder = options.placeholder ? ' placeholder="' + esc(options.placeholder) + '"' : '';
    const attrs = options.attrs ? ' ' + options.attrs : '';

    const control = type === 'textarea'
      ? '<textarea class="input textarea" name="' + name + '" rows="4"' + placeholder + attrs + '>' + esc(value) + '</textarea>'
      : '<input class="input" type="' + type + '" name="' + name + '" value="' + esc(value) + '"' + placeholder + attrs + '>';

    return '<label class="field' + full + '">' +
      '<span class="field__label">' + label + required + '</span>' +
      control + hint +
    '</label>';
  }

  function selectHTML(name, label, value, items) {
    const options = Object.keys(items).map(function (key) {
      return '<option value="' + esc(key) + '"' + (key === value ? ' selected' : '') + '>' + esc(items[key]) + '</option>';
    }).join('');

    return '<label class="field">' +
      '<span class="field__label">' + label + '</span>' +
      '<select class="input" name="' + name + '">' + options + '</select>' +
    '</label>';
  }

  function dateRowHTML(stage, label, value) {
    value = value || {};
    return '' +
      '<div class="date-row" data-stage="' + esc(stage) + '">' +
        '<span class="date-row__label">' + esc(label) + '</span>' +
        '<label class="date-row__field"><span>с</span><input class="input" type="date" data-from value="' + esc(value.from || '') + '"></label>' +
        '<label class="date-row__field"><span>по</span><input class="input" type="date" data-to value="' + esc(value.to || '') + '"></label>' +
      '</div>';
  }

  function dateRowsHTML(dates) {
    dates = dates || {};
    return STAGES.map(function (stage) {
      return dateRowHTML(stage.key, stage.label, dates[stage.key]);
    }).join('');
  }

  function docRowHTML(doc) {
    doc = doc || {};
    return '' +
      '<div class="doc-row" data-row>' +
        '<input class="input" data-doc="title" value="' + esc(doc.title || '') + '" placeholder="Название">' +
        '<input class="input" data-doc="url" value="' + esc(doc.url || '') + '" placeholder="docs/file.pdf">' +
        '<input class="input" data-doc="note" value="' + esc(doc.note || '') + '" placeholder="PDF">' +
        '<button class="icon-btn" type="button" data-remove aria-label="Удалить строку">×</button>' +
      '</div>';
  }

  function repeaterHTML(key, title, items, hint) {
    const source = items && items.length ? items : [{}];
    return '' +
      '<div class="form-section">' +
        '<h2 class="form-section__title">' + esc(title) + '</h2>' +
        (hint ? '<p class="form__inline-note">' + esc(hint) + '</p>' : '') +
        '<div class="repeater__head"><span>Название</span><span>Ссылка</span><span>Тип</span><span></span></div>' +
        '<div class="repeater" data-repeater="' + esc(key) + '">' +
          '<div class="repeater__items">' + source.map(docRowHTML).join('') + '</div>' +
          '<button class="btn btn--ghost btn--sm repeater__add" type="button" data-add="' + esc(key) + '">+ Добавить строку</button>' +
        '</div>' +
      '</div>';
  }

  function olympiadForm(item) {
    return '' +
      '<div class="form-section">' +
        '<h2 class="form-section__title">Основное</h2>' +
        '<div class="form-grid">' +
          fieldHTML('id', 'ID (латиница)', item.id || '', {
            required: true,
            hint: 'Уникальный идентификатор: a-z, 0-9, дефис. На сайте не виден.',
            attrs: 'pattern="[a-z0-9]+(?:-[a-z0-9]+)*" spellcheck="false"',
          }) +
          selectHTML('category', 'Категория', item.category || 'republic', CATEGORY_LABELS) +
          fieldHTML('name_ba', 'Название (башкирский)', item.name_ba || '', { required: true, full: true }) +
          fieldHTML('name_ru', 'Название (русский)', item.name_ru || '', { full: true }) +
          fieldHTML('subject', 'Предмет', item.subject || '') +
          fieldHTML('classes', 'Классы', item.classes || '') +
          fieldHTML('level_ba', 'Уровень (башкирский)', item.level_ba || '') +
          fieldHTML('project', 'Проект (плашка)', item.project || '', { hint: 'Необязательно.' }) +
          fieldHTML('official_link', 'Официальный сайт', item.official_link || '', {
            type: 'url',
            full: true,
            placeholder: 'https://…',
          }) +
          fieldHTML('description_ba', 'Краткое описание', item.description_ba || '', {
            type: 'textarea',
            full: true,
          }) +
          fieldHTML('requirements', 'Требования (каждая с новой строки)', (item.requirements || []).join('\n'), {
            type: 'textarea',
            full: true,
          }) +
        '</div>' +
      '</div>' +
      '<div class="form-section">' +
        '<h2 class="form-section__title">Этапы и регистрация</h2>' +
        '<p class="form__inline-note">Пустые этапы не показываются на сайте. Если этап заполняется — укажите обе даты. Статус карточки считается по датам регистрации.</p>' +
        '<div class="date-rows">' +
          dateRowsHTML(item.dates) +
          '<div class="date-row" data-registration>' +
            '<span class="date-row__label">Теркәлеү</span>' +
            '<label class="date-row__field"><span>с</span><input class="input" type="date" data-from value="' + esc((item.registration && item.registration.from) || '') + '"></label>' +
            '<label class="date-row__field"><span>по</span><input class="input" type="date" data-to value="' + esc((item.registration && item.registration.to) || '') + '"></label>' +
          '</div>' +
        '</div>' +
      '</div>' +
      repeaterHTML('documents', 'Документы', item.documents, 'Например: положение, демоверсия. Ссылка может быть относительной: docs/position.pdf.') +
      repeaterHTML('past_tasks', 'Прошлые задания', item.past_tasks, 'Например: задания прошлых лет или архив. Ссылка может быть относительной: tasks/2026.zip.');
  }

  function newsForm(item) {
    return '' +
      '<div class="form-section">' +
        '<h2 class="form-section__title">Новость</h2>' +
        '<div class="form-grid">' +
          fieldHTML('date', 'Дата', item.date || todayISO(), { type: 'date', required: true }) +
          fieldHTML('title', 'Заголовок', item.title || '', { required: true }) +
          fieldHTML('text', 'Текст', item.text || '', { type: 'textarea', full: true, required: true }) +
          fieldHTML('link', 'Ссылка', item.link || '', { type: 'url', full: true, placeholder: 'https://…' }) +
        '</div>' +
      '</div>';
  }

  function emptyOlympiad() {
    return {
      id: 'olimpiada-' + new Date().getFullYear() + '-' + Math.random().toString(36).slice(2, 6),
      name_ba: '',
      name_ru: '',
      subject: 'Башҡорт теле',
      classes: '',
      level_ba: '',
      category: 'republic',
      description_ba: '',
      requirements: [],
      dates: {},
      registration: { from: '', to: '' },
      documents: [],
      past_tasks: [],
      official_link: '',
      project: '',
    };
  }

  function emptyNews() {
    return { date: todayISO(), title: '', text: '', link: '' };
  }

  function openEditor(type, index, item) {
    state.editing = { type: type, index: index };
    state.formDirty = false;
    setStatus(editorStatus, '');

    const isNew = index === null || index === undefined;
    editorTitle.textContent = type === 'olympiads'
      ? (isNew ? 'Новая олимпиада' : 'Редактирование олимпиады')
      : (isNew ? 'Новая новость' : 'Редактирование новости');

    editorForm.dataset.type = type;
    editorForm.innerHTML = type === 'olympiads' ? olympiadForm(item) : newsForm(item);

    showEditor();
    setTimeout(function () {
      const first = editorForm.querySelector('input, textarea, select');
      if (first) first.focus({ preventScroll: true });
    }, 0);
  }

  function addRepeaterRow(key) {
    const items = editorForm.querySelector('[data-repeater="' + key + '"] .repeater__items');
    if (!items) return;
    items.insertAdjacentHTML('beforeend', docRowHTML({}));
    const row = items.lastElementChild;
    const input = row && row.querySelector('input');
    if (input) input.focus();
    state.formDirty = true;
  }

  function collectRepeater(key) {
    const rows = editorForm.querySelectorAll('[data-repeater="' + key + '"] [data-row]');
    return Array.from(rows).map(function (row) {
      const read = function (field) {
        const input = row.querySelector('[data-doc="' + field + '"]');
        return input ? input.value.trim() : '';
      };
      return { title: read('title'), url: read('url'), note: read('note') };
    }).filter(function (doc) {
      return doc.title || doc.url || doc.note;
    });
  }

  function readValue(name) {
    const field = editorForm.elements.namedItem(name);
    return field ? String(field.value || '').trim() : '';
  }

  function collectOlympiad(base) {
    const item = Object.assign({}, base || {});
    item.id = readValue('id').toLowerCase();
    item.name_ba = readValue('name_ba');
    item.name_ru = readValue('name_ru');
    item.subject = readValue('subject');
    item.classes = readValue('classes');
    item.level_ba = readValue('level_ba');
    item.category = readValue('category') || 'republic';
    item.description_ba = readValue('description_ba');
    item.requirements = readValue('requirements').split(/\r?\n/).map(function (line) {
      return line.trim();
    }).filter(Boolean);
    item.official_link = readValue('official_link');
    item.project = readValue('project');

    const dates = {};
    editorForm.querySelectorAll('[data-stage]').forEach(function (row) {
      const stage = row.dataset.stage;
      const from = row.querySelector('[data-from]').value;
      const to = row.querySelector('[data-to]').value;
      if (from || to) dates[stage] = { from: from, to: to };
    });
    item.dates = dates;

    const regRow = editorForm.querySelector('[data-registration]');
    if (regRow) {
      const from = regRow.querySelector('[data-from]').value;
      const to = regRow.querySelector('[data-to]').value;
      if (from || to) item.registration = { from: from, to: to };
      else delete item.registration;
    }

    item.documents = collectRepeater('documents');
    item.past_tasks = collectRepeater('past_tasks');

    if (!item.official_link) delete item.official_link;
    if (!item.project) delete item.project;

    return item;
  }

  function collectNews(base) {
    const item = Object.assign({}, base || {});
    item.date = readValue('date');
    item.title = readValue('title');
    item.text = readValue('text');
    item.link = readValue('link');
    if (!item.link) delete item.link;
    return item;
  }

  function validateOlympiad(item, index) {
    const errors = [];

    if (!item.id) {
      errors.push('Укажите ID олимпиады.');
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) {
      errors.push('ID может содержать только строчные латинские буквы, цифры и дефис.');
    } else if (state.files.olympiads.data.some(function (other, otherIndex) {
      return otherIndex !== index && other.id === item.id;
    })) {
      errors.push('Такой ID уже есть у другой олимпиады.');
    }

    if (!item.name_ba) errors.push('Укажите название на башкирском.');

    Object.keys(item.dates).forEach(function (stage) {
      const dates = item.dates[stage];
      const stageInfo = STAGES.filter(function (itemStage) { return itemStage.key === stage; })[0];
      const label = stageInfo ? stageInfo.label : stage;
      if (!dates.from || !dates.to) {
        errors.push('У этапа «' + label + '» должны быть обе даты.');
      } else if (dates.from > dates.to) {
        errors.push('У этапа «' + label + '» дата начала позже даты окончания.');
      }
    });

    if (item.registration) {
      if (!item.registration.from || !item.registration.to) {
        errors.push('У регистрации должны быть обе даты.');
      } else if (item.registration.from > item.registration.to) {
        errors.push('Дата начала регистрации позже даты окончания.');
      }
    }

    if (item.official_link && !/^https?:\/\//i.test(item.official_link)) {
      errors.push('Ссылка на официальный сайт должна начинаться с http:// или https://.');
    }

    ['documents', 'past_tasks'].forEach(function (key) {
      item[key].forEach(function (doc) {
        if (!doc.title) errors.push('У каждой строки в разделе «' + (key === 'documents' ? 'Документы' : 'Прошлые задания') + '» должно быть название.');
      });
    });

    if (errors.length) throw new Error(errors[0] + (errors.length > 1 ? ' И ещё ' + (errors.length - 1) + ' ошибк(и).' : ''));
  }

  function validateNews(item) {
    const errors = [];
    if (!item.date || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) errors.push('Укажите дату новости.');
    if (!item.title) errors.push('Укажите заголовок новости.');
    if (!item.text) errors.push('Напишите текст новости.');
    if (item.link && !/^https?:\/\//i.test(item.link)) {
      errors.push('Ссылка должна начинаться с http:// или https://.');
    }
    if (errors.length) throw new Error(errors.join(' '));
  }

  /* ---------- Сохранение ---------- */
  function setSaving(value) {
    state.saving = value;
    saveBtn.disabled = value;
    cancelBtn.disabled = value;
    saveBtn.textContent = value ? 'Сохраняем…' : 'Сохранить в GitHub';
  }

  function commitMessage(type, index, item) {
    const action = index === null || index === undefined ? 'Добавлена' : 'Изменена';
    const name = type === 'olympiads'
      ? (item.name_ba || item.name_ru || item.id)
      : (item.title || item.date);
    return action + (type === 'olympiads' ? ' олимпиада: ' : ' новость: ') + name;
  }

  async function handleSave(event) {
    event.preventDefault();
    if (state.saving || !state.editing) return;

    const type = state.editing.type;
    const index = state.editing.index;
    const file = state.files[type];
    let item;

    try {
      if (type === 'olympiads') {
        item = collectOlympiad(index === null ? {} : file.data[index]);
        validateOlympiad(item, index);
      } else {
        item = collectNews(index === null ? {} : file.data[index]);
        validateNews(item);
      }
    } catch (error) {
      setStatus(editorStatus, error.message, 'error');
      return;
    }

    const backup = clone(file.data);
    if (index === null) {
      // Новости на сайте выводятся в порядке массива, поэтому новые — в начало.
      if (type === 'news') file.data.unshift(item);
      else file.data.push(item);
    } else {
      file.data[index] = item;
    }

    setSaving(true);
    setStatus(editorStatus, 'Сохраняем изменения в GitHub…', 'busy');

    try {
      await saveFile(type, commitMessage(type, index, item));
      state.formDirty = false;
      showList();
      setStatus(statusEl, 'Сохранено. GitHub Pages обновит сайт через 1–2 минуты.', 'ok');
    } catch (error) {
      file.data = backup;
      setStatus(editorStatus, friendlyError(error), 'error');
    } finally {
      setSaving(false);
      if (!appView.hidden) renderList();
    }
  }

  async function handleDelete(index) {
    if (state.saving) return;
    const type = state.tab;
    const file = state.files[type];
    const item = file.data[index];
    if (!item) return;

    const name = type === 'olympiads' ? (item.name_ba || item.name_ru || item.id) : (item.title || item.date);
    if (!window.confirm('Удалить «' + name + '»? Изменение сразу будет сохранено в GitHub.')) return;

    const backup = clone(file.data);
    file.data.splice(index, 1);
    state.saving = true;
    renderList();
    setStatus(statusEl, 'Удаляем запись из GitHub…', 'busy');

    try {
      await saveFile(type, 'Удалено' + (type === 'olympiads' ? ' олимпиада: ' : ' новость: ') + name);
      renderList();
      setStatus(statusEl, 'Удалено. GitHub Pages обновит сайт через 1–2 минуты.', 'ok');
    } catch (error) {
      file.data = backup;
      renderList();
      setStatus(statusEl, friendlyError(error), 'error');
    } finally {
      state.saving = false;
      renderList();
    }
  }

  async function handleReload() {
    if (state.saving) return;
    setStatus(statusEl, 'Читаем файлы из GitHub…', 'busy');
    try {
      await loadAll();
      renderList();
      setStatus(statusEl, 'Данные обновлены из GitHub.', 'ok');
    } catch (error) {
      setStatus(statusEl, friendlyError(error), 'error');
    }
  }

  /* ---------- События ---------- */
  function bindEvents() {
    loginForm.addEventListener('submit', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);

    tabButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        state.tab = button.dataset.tab;
        setStatus(statusEl, '');
        renderList();
      });
    });

    addBtn.addEventListener('click', function () {
      if (state.tab === 'olympiads') openEditor('olympiads', null, emptyOlympiad());
      else openEditor('news', null, emptyNews());
    });

    reloadBtn.addEventListener('click', handleReload);

    listEl.addEventListener('click', function (event) {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const index = Number(button.dataset.index);

      if (button.dataset.action === 'edit') {
        const item = state.files[state.tab].data[index];
        if (item) openEditor(state.tab, index, item);
      } else if (button.dataset.action === 'delete') {
        handleDelete(index);
      }
    });

    editorForm.addEventListener('submit', handleSave);

    editorForm.addEventListener('input', function () {
      state.formDirty = true;
    });

    editorForm.addEventListener('click', function (event) {
      const add = event.target.closest('[data-add]');
      if (add) {
        addRepeaterRow(add.dataset.add);
        return;
      }

      const remove = event.target.closest('[data-remove]');
      if (remove) {
        const row = remove.closest('.doc-row');
        if (row) {
          row.remove();
          state.formDirty = true;
        }
      }
    });

    function leaveEditor() {
      if (state.saving) return;
      if (state.formDirty && !window.confirm('Несохранённые изменения будут потеряны. Выйти?')) return;
      state.formDirty = false;
      showList();
    }

    backBtn.addEventListener('click', leaveEditor);
    cancelBtn.addEventListener('click', leaveEditor);

    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !editorView.hidden) {
        event.preventDefault();
        if (!state.saving) editorForm.requestSubmit();
      }
    });

    window.addEventListener('beforeunload', function (event) {
      if (!editorView.hidden && state.formDirty && !state.saving) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  /* ---------- Старт ---------- */
  function init() {
    bindEvents();
    autoConnect();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
