/* ============================================================
   БАШҠОРТ ТЕЛЕ ОНЛАЙН-МӘКТӘБЕ — ЛЕНДИНГ
   ------------------------------------------------------------
   1. Мобильное меню (бургер)
   2. Плавная прокрутка по якорям (запасной вариант)
   3. Анимация появления блоков при скролле
   4. Форма записи на тәүге дәрес
============================================================ */

(function () {
  'use strict';

  /* ---------- 1. Мобильное меню ---------- */
  const toggle = document.querySelector('.nav__toggle');
  const menu = document.querySelector('.nav__list');

  function openMenu() {
    menu.classList.add('open');
    toggle.classList.add('is-open');
    toggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add('menu-open');
  }

  function closeMenu() {
    if (!menu) return;
    menu.classList.remove('open');
    toggle.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
  }

  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      menu.classList.contains('open') ? closeMenu() : openMenu();
    });

    // Закрываем меню после клика по любой ссылке
    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMenu);
    });

    // Esc — закрыть меню
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });

    // При возврате на широкий экран сбрасываем мобильное меню
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1180) closeMenu();
    });
  }

  /* ---------- 2. Плавная прокрутка по якорям ---------- */
  // Основную работу делает CSS (scroll-behavior: smooth),
  // здесь только страховка для старых браузеров.
  const supportsCssSmooth = 'scrollBehavior' in document.documentElement.style;
  if (!supportsCssSmooth) {
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener('click', (event) => {
        const href = anchor.getAttribute('href');
        if (href.length <= 1) return;

        const target = document.querySelector(href);
        if (target) {
          event.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  /* ---------- 3. Появление блоков при скролле ---------- */
  const revealItems = document.querySelectorAll('.reveal');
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

    revealItems.forEach((item) => observer.observe(item));
  } else {
    // Нет наблюдения или включено «уменьшить движение» — показываем сразу
    revealItems.forEach((item) => item.classList.add('is-in'));
  }

  /* ---------- 4. Форма записи ---------- */
  const form = document.querySelector('.cta__form');
  const status = document.querySelector('.form__status');

  function setStatus(text, isError = false) {
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('form__status--error', isError);
  }

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();

      const data = Object.fromEntries(new FormData(form).entries());
      const name = String(data.name || '').trim();
      const phone = String(data.phone || '').trim();

      if (!name || !phone) {
        setStatus('Зинһар, исемегеҙҙе һәм телефонды тултырығыҙ.', true);
        return;
      }

      // TODO: здесь отправка на сервер, например:
      // fetch('/api/booking', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify(data),
      // });
      console.log('Яҙылыу ғаризаһы:', data);

      setStatus(`Рәхмәт, ${name}! Ғариза ҡабул ителде — тиҙҙән бәйләнешәбеҙ.`);
      form.reset();
    });
  }
})();
