/* ============================================================
   ОЛИМПИАДАЛАР БЕЛЕШМӘҺЕ — САЙТ ЛОГИКАҺЫ
   ------------------------------------------------------------
   1. Мәғлүмәт менән эшләү (даталар, статус)
   2. Каталог: карточкалар, фильтр, эҙләү
   3. Олимпиада тураһында модаль тәҙрә
   4. «Әҙерлек» бүлеге
   5. «Яңылыҡтар» бүлеге
   6. Мобиль меню
   7. Скролл ваҡытында барлыҡҡа килеү
   ============================================================ */

(function () {
  'use strict';

  /* ---------- Дөйөм ярҙамсылар ---------- */

  const MONTHS = [
    'ғинуар', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
  ];

  const STAGE_LABELS = {
    school: 'Мәктәп этабы',
    municipal: 'Муниципаль этап',
    regional: 'Төбәк этабы',
    final: 'Һуңғы этап',
    online: 'Онлайн тур',
  };

  const CATEGORY_LABELS = {
    vsosh: 'Федераль',
    republic: 'Республика',
    school: 'Мәктәп',
    online: 'Онлайн',
  };

  const STATUS_ORDER = { open: 0, soon: 1, unknown: 2, done: 3 };

  const DATA = Array.isArray(window.OLYMPIADS) ? window.OLYMPIADS : [];
  const NEWS = Array.isArray(window.NEWS) ? window.NEWS : [];

  const cardsEl = document.getElementById('cards');
  const emptyEl = document.getElementById('empty');
  const filtersEl = document.getElementById('filters');
  const searchEl = document.getElementById('search');
  const modal = document.getElementById('olympiad-modal');
  const modalBody = document.getElementById('modal-body');

  let activeFilter = 'all';
  let query = '';
  let lastFocused = null;

  function parseISO(value) {
    const parts = String(value).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function today() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function formatDate(value) {
    const d = parseISO(value);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatRange(range) {
    if (!range || !range.from || !range.to) return 'Асыҡлана';
    const a = parseISO(range.from);
    const b = parseISO(range.to);

    if (a.getFullYear() !== b.getFullYear()) {
      return `${formatDate(range.from)} — ${formatDate(range.to)}`;
    }
    if (a.getMonth() !== b.getMonth()) {
      return `${a.getDate()} ${MONTHS[a.getMonth()]} — ${b.getDate()} ${MONTHS[b.getMonth()]} ${a.getFullYear()}`;
    }
    return `${a.getDate()}–${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  }

  function getStatus(olympiad) {
    const reg = olympiad.registration;
    if (!reg || !reg.from || !reg.to) {
      return { key: 'unknown', label: 'Даталар асыҡлана' };
    }

    const now = today();
    const from = parseISO(reg.from);
    const to = parseISO(reg.to);

    if (now < from) return { key: 'soon', label: 'Тиҙҙән' };
    if (now > to) return { key: 'done', label: 'Тамамланды' };
    return { key: 'open', label: 'Теркәлеү бара' };
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const FILE_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

  /* ---------- 2. Каталог ---------- */

  function sortOlympiads(list) {
    return list.slice().sort((a, b) => {
      const sa = STATUS_ORDER[getStatus(a).key];
      const sb = STATUS_ORDER[getStatus(b).key];
      if (sa !== sb) return sa - sb;
      return a.name_ba.localeCompare(b.name_ba, 'ba');
    });
  }

  function cardHtml(olympiad) {
    const status = getStatus(olympiad);
    const category = CATEGORY_LABELS[olympiad.category] || olympiad.level_ba;

    return `
      <article class="card reveal is-in">
        <div class="card__top">
          <span class="tag">${escapeHtml(category)}</span>
          <span class="status status--${status.key}"><span class="dot"></span>${escapeHtml(status.label)}</span>
        </div>
        <h3 class="card__title">${escapeHtml(olympiad.name_ba)}</h3>
        <p class="card__ru">${escapeHtml(olympiad.name_ru)}</p>

        <dl class="card__meta">
          <div><dt>Предмет</dt><dd>${escapeHtml(olympiad.subject)}</dd></div>
          <div><dt>Класс</dt><dd>${escapeHtml(olympiad.classes)}</dd></div>
          <div><dt>Теркәлеү</dt><dd>${escapeHtml(formatRange(olympiad.registration))}</dd></div>
        </dl>

        ${olympiad.project ? `<p class="card__note">${escapeHtml(olympiad.project)}</p>` : ''}

        <button class="btn btn--ghost card__btn" type="button" data-id="${escapeHtml(olympiad.id)}">
          Ентекләберәк
        </button>
      </article>`;
  }

  function renderCards() {
    if (!cardsEl) return;

    const normalized = query.trim().toLowerCase();
    const visible = sortOlympiads(DATA).filter((olympiad) => {
      const categoryOk = activeFilter === 'all' || olympiad.category === activeFilter;
      if (!categoryOk) return false;
      if (!normalized) return true;

      const haystack = [
        olympiad.name_ba,
        olympiad.name_ru,
        olympiad.subject,
        olympiad.level_ba,
        olympiad.classes,
      ].join(' ').toLowerCase();

      return haystack.indexOf(normalized) !== -1;
    });

    cardsEl.innerHTML = visible.map(cardHtml).join('');

    if (emptyEl) {
      emptyEl.hidden = visible.length !== 0;
    }
  }

  function initCatalog() {
    if (filtersEl) {
      filtersEl.addEventListener('click', (event) => {
        const button = event.target.closest('.filter');
        if (!button) return;

        activeFilter = button.dataset.filter || 'all';
        filtersEl.querySelectorAll('.filter').forEach((item) => {
          item.classList.toggle('is-active', item === button);
        });
        renderCards();
      });
    }

    if (searchEl) {
      searchEl.addEventListener('input', () => {
        query = searchEl.value;
        renderCards();
      });
    }

    if (cardsEl) {
      cardsEl.addEventListener('click', (event) => {
        const button = event.target.closest('[data-id]');
        if (!button) return;
        openOlympiad(button.dataset.id);
      });
    }
  }

  /* ---------- 3. Модаль тәҙрә ---------- */

  function docListHtml(items, emptyNote) {
    if (!Array.isArray(items) || items.length === 0) {
      return `<p class="modal__note">${escapeHtml(emptyNote)}</p>`;
    }

    return `<ul class="docs">${items.map((item) => {
      const title = escapeHtml(item.title);
      const note = item.note ? `<span class="doc__note">${escapeHtml(item.note)}</span>` : '';

      if (item.url) {
        return `<li class="doc">
          ${FILE_ICON}
          <a class="doc__link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${title}</a>
          ${note}
        </li>`;
      }

      return `<li class="doc doc--pending">
        ${FILE_ICON}
        <span class="doc__link">${title}</span>
        <span class="doc__note doc__note--pending">әҙерләнә</span>
      </li>`;
    }).join('')}</ul>`;
  }

  function stagesHtml(dates) {
    if (!dates) return '';
    const rows = Object.keys(STAGE_LABELS)
      .filter((key) => dates[key])
      .map((key) => {
        const label = STAGE_LABELS[key];
        const value = formatRange(dates[key]);
        return `<li class="stage"><span class="stage__label">${escapeHtml(label)}</span><span class="stage__date">${escapeHtml(value)}</span></li>`;
      });

    if (rows.length === 0) return '';
    return `<ul class="stages">${rows.join('')}</ul>`;
  }

  function modalHtml(olympiad) {
    const status = getStatus(olympiad);
    const requirements = Array.isArray(olympiad.requirements) && olympiad.requirements.length
      ? `<ul class="req">${olympiad.requirements.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '<p class="modal__note">Талаптар асыҡлана.</p>';

    return `
      <div class="modal__top">
        <span class="status status--${status.key}"><span class="dot"></span>${escapeHtml(status.label)}</span>
        <span class="tag">${escapeHtml(olympiad.level_ba)}</span>
        <span class="tag tag--soft">${escapeHtml(olympiad.classes)} класс</span>
      </div>

      <h2 class="modal__title" id="modal-title">${escapeHtml(olympiad.name_ba)}</h2>
      <p class="modal__ru">${escapeHtml(olympiad.name_ru)}</p>

      ${olympiad.project ? `<p class="modal__project">${escapeHtml(olympiad.project)}</p>` : ''}

      <p class="modal__desc">${escapeHtml(olympiad.description_ba)}</p>

      <section class="modal__section">
        <h3 class="modal__subtitle">Этаптар һәм сроктар</h3>
        ${stagesHtml(olympiad.dates)}
      </section>

      <section class="modal__section">
        <h3 class="modal__subtitle">Талаптар</h3>
        ${requirements}
      </section>

      <section class="modal__section">
        <h3 class="modal__subtitle">Документтар</h3>
        ${docListHtml(olympiad.documents, 'Документтар әҙерләнә.')}
      </section>

      <section class="modal__section">
        <h3 class="modal__subtitle">Үткән йылдарҙың эштәре</h3>
        ${docListHtml(olympiad.past_tasks, 'Материалдар әҙерләнә.')}
      </section>

      <div class="modal__actions">
        ${olympiad.official_link
          ? `<a class="btn btn--primary" href="${escapeHtml(olympiad.official_link)}" target="_blank" rel="noopener">Рәсми сайт</a>`
          : ''}
        <button class="btn btn--ghost modal__dismiss" type="button">Ябырға</button>
      </div>`;
  }

  function openOlympiad(id) {
    if (!modal || !modalBody) return;

    const olympiad = DATA.find((item) => item.id === id);
    if (!olympiad) return;

    lastFocused = document.activeElement;
    modalBody.innerHTML = modalHtml(olympiad);

    if (typeof modal.showModal === 'function') {
      modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }

    const closeButton = modal.querySelector('.modal__close');
    if (closeButton) closeButton.focus();
  }

  function closeModal() {
    if (!modal) return;
    if (typeof modal.close === 'function') {
      modal.close();
    } else {
      modal.removeAttribute('open');
    }
  }

  function initModal() {
    if (!modal) return;

    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal();
    });

    modal.addEventListener('click', (event) => {
      if (event.target.closest('.modal__close, .modal__dismiss')) closeModal();
    });

    modal.addEventListener('close', () => {
      if (modalBody) modalBody.innerHTML = '';
      if (lastFocused && typeof lastFocused.focus === 'function') {
        lastFocused.focus();
      }
    });
  }

  /* ---------- 4. Әҙерлек ---------- */

  function resItem(url, title, subtitle) {
    const label = `<span class="res__label">${escapeHtml(title)}${subtitle ? `<small>${escapeHtml(subtitle)}</small>` : ''}</span>`;

    if (url) {
      return `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener"><span class="res__arrow">→</span>${label}</a></li>`;
    }
    return `<li><span class="res__item is-pending"><span class="res__arrow">→</span>${label}<span class="res__note">әҙерләнә</span></span></li>`;
  }

  function initPrep() {
    const tasksEl = document.getElementById('prep-tasks');
    const demosEl = document.getElementById('prep-demos');

    if (tasksEl) {
      const tasks = [];
      DATA.forEach((olympiad) => {
        (olympiad.past_tasks || []).forEach((task) => {
          tasks.push(resItem(task.url, task.title, olympiad.name_ba));
        });
      });
      tasksEl.innerHTML = tasks.length ? tasks.join('') : '<li><span class="res__item">Материалдар әҙерләнә.</span></li>';
    }

    if (demosEl) {
      const demos = [];
      DATA.forEach((olympiad) => {
        (olympiad.documents || [])
          .filter((doc) => /демоверс/i.test(doc.title))
          .forEach((doc) => {
            demos.push(resItem(doc.url, doc.title, olympiad.name_ba));
          });
      });
      demosEl.innerHTML = demos.length ? demos.join('') : '<li><span class="res__item">Демоверсиялар әҙерләнә.</span></li>';
    }
  }

  /* ---------- 5. Яңылыҡтар ---------- */

  function initNews() {
    const list = document.getElementById('news-list');
    if (!list) return;

    list.innerHTML = NEWS
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map((item) => `
        <article class="news__item reveal is-in">
          <time class="news__date" datetime="${escapeHtml(item.date)}">${escapeHtml(formatDate(item.date))}</time>
          <div class="news__body">
            <h3 class="news__title">${escapeHtml(item.title)}</h3>
            <p class="news__text">${escapeHtml(item.text)}</p>
            ${item.link ? `<a class="news__link" href="${escapeHtml(item.link)}" target="_blank" rel="noopener">Тулыраҡ →</a>` : ''}
          </div>
        </article>`)
      .join('');
  }

  /* ---------- 6. Мобиль меню ---------- */

  function initMenu() {
    const toggle = document.querySelector('.nav__toggle');
    const menu = document.querySelector('.nav__list');
    if (!toggle || !menu) return;

    function openMenu() {
      menu.classList.add('open');
      toggle.classList.add('is-open');
      toggle.setAttribute('aria-expanded', 'true');
      document.body.classList.add('menu-open');
    }

    function closeMenu() {
      menu.classList.remove('open');
      toggle.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('menu-open');
    }

    toggle.addEventListener('click', () => {
      menu.classList.contains('open') ? closeMenu() : openMenu();
    });

    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1180) closeMenu();
    });
  }

  /* ---------- 7. Скролл анимацияһы ---------- */

  function initReveal() {
    const items = document.querySelectorAll('.reveal');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if ('IntersectionObserver' in window && !reduceMotion) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-in');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
      );

      items.forEach((item) => observer.observe(item));
    } else {
      items.forEach((item) => item.classList.add('is-in'));
    }
  }

  /* ---------- Инициализация ---------- */

  function setStat(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function init() {
    if (DATA.length) {
      setStat('stat-count', String(DATA.length));
      setStat('stat-count-mini', String(DATA.length));
      setStat('stat-chip', `${DATA.length} ярыш`);
    }

    renderCards();
    initCatalog();
    initModal();
    initPrep();
    initNews();
    initMenu();
    initReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
