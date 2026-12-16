(() => {
  'use strict';

  const TRANSPORT_LABELS = {
    foot: 'Пеший',
    bike: 'Вело',
    auto: 'Авто'
  };

  const SCHEDULE_LABELS = {
    free: 'Свободный',
    shifts: 'Смены',
    part_time: 'Подработка'
  };

  const EMPLOYMENT_LABELS = {
    self_employed: 'Самозанятость',
    partner: 'Партнёр',
    ip: 'ИП'
  };

  const state = {
    site: {},
    partners: [],
    filters: {
      transport: 'all',
      schedule: 'all',
      city: 'Вся Россия',
      sort: 'featured',
      parcelOnly: false
    },
    calc: {
      transport: 'bike',
      hours: 8,
      days: 5
    },
    deferredInstallPrompt: null,
    metrikaReady: false
  };

  const els = {
    brandName: document.getElementById('brand-name'),
    brandTagline: document.getElementById('brand-tagline'),
    cityFilter: document.getElementById('city-filter'),
    sortSelect: document.getElementById('sort-select'),
    parcelToggle: document.getElementById('parcel-toggle'),
    resultsCount: document.getElementById('results-count'),
    resetFilters: document.getElementById('reset-filters'),
    partnersGrid: document.getElementById('partners-grid'),
    compareTbody: document.getElementById('compare-tbody'),
    lastUpdated: document.getElementById('last-updated'),
    calcRate: document.getElementById('calc-rate'),
    calcHours: document.getElementById('calc-hours'),
    calcDays: document.getElementById('calc-days'),
    calcHoursVal: document.getElementById('calc-hours-val'),
    calcDaysVal: document.getElementById('calc-days-val'),
    calcWeekly: document.getElementById('calc-weekly'),
    calcMonthly: document.getElementById('calc-monthly'),
    calcApplyBtn: document.getElementById('calc-apply-btn'),
    pwaModal: document.getElementById('pwa-modal'),
    nativeInstallWrap: document.getElementById('native-install-wrap'),
    nativeInstallBtn: document.getElementById('native-install-btn')
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRub(amount) {
    return `${Math.round(amount).toLocaleString('ru-RU')} ₽`;
  }

  function pluralizeServices(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `${count} сервис`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} сервиса`;
    return `${count} сервисов`;
  }

  function initYandexMetrika(counterId) {
    const id = String(counterId || '').trim();
    if (!/^\d+$/.test(id) || state.metrikaReady) return;
    state.metrikaReady = true;

    window.ym = window.ym || function () {
      (window.ym.a = window.ym.a || []).push(arguments);
    };
    window.ym.l = Date.now();

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.appendChild(script);

    window.ym(Number(id), 'init', {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: true
    });
  }

  function trackGoal(goalName, params = {}) {
    const id = String(state.site.yandexMetrikaId || '').trim();
    if (!/^\d+$/.test(id) || typeof window.ym !== 'function') return;
    try {
      window.ym(Number(id), 'reachGoal', goalName, params);
    } catch {
      // Ignore analytics errors so navigation never breaks
    }
  }

  function externalUrl(value) {
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function buildReferralUrl(partner) {
    const parsed = externalUrl(partner.referralUrl);
    if (!parsed) return null;

    const utm = state.site.utm || {};
    if (utm.enabled && partner.allowUtm !== false && utm.params) {
      Object.entries(utm.params).forEach(([key, val]) => {
        if (val && !parsed.searchParams.has(key)) {
          parsed.searchParams.set(key, String(val));
        }
      });
      if (!parsed.searchParams.has('utm_content')) {
        parsed.searchParams.set('utm_content', partner.id);
      }
    }

    return parsed.toString();
  }

  function renderPartnerCta(partner, compact = false) {
    const referral = buildReferralUrl(partner);
    const url = referral || externalUrl(partner.officialUrl)?.href;
    if (!url) return '<span class="cta-unavailable">Ссылка пока недоступна</span>';
    const label = referral ? 'Откликнуться' : 'На сайт сервиса';
    const css = compact ? 'btn btn-secondary btn-sm' : 'btn card-cta';
    const arrow = compact ? '' : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 17L17 7M17 7H8M17 7V16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const goal = referral ? ' data-goal-id="' + escapeHtml(partner.goalId || ('click_' + partner.id)) + '"' : '';
    return '<a href="' + escapeHtml(url) + '" class="' + css + '" data-partner-cta="true" data-partner-id="' + escapeHtml(partner.id) + '"' + goal + ' aria-label="' + escapeHtml(label + ': ' + partner.name) + '" target="_blank" rel="noopener noreferrer"><span>' + label + '</span>' + arrow + '</a>';
  }

  function hydrateSiteMeta() {
    const site = state.site;
    if (site.brandName && els.brandName) {
      els.brandName.textContent = site.brandName;
    }
    if (site.tagline && els.brandTagline) {
      els.brandTagline.textContent = site.tagline;
    }
    if (site.lastUpdated && els.lastUpdated) {
      els.lastUpdated.setAttribute('datetime', site.lastUpdated);
      const parts = site.lastUpdated.split('-');
      if (parts.length === 3) {
        els.lastUpdated.textContent = `${parts[2]}.${parts[1]}.${parts[0]}`;
      }
    }

    const tgUrl = externalUrl(site.telegramUrl);
    const tgHandle = tgUrl?.pathname.match(/^\/([A-Za-z0-9_]{5,32})\/?$/)?.[1];
    if (tgUrl?.protocol === 'https:' && tgUrl.hostname === 't.me' && tgHandle && tgHandle.toLowerCase() !== 'your_telegram') {
      document.querySelectorAll('[data-telegram-link="true"]').forEach((link) => link.setAttribute('href', tgUrl.href));
      document.querySelectorAll('[data-telegram-handle="true"]').forEach((node) => { node.textContent = '@' + tgHandle; });
      document.querySelectorAll('[data-telegram-entry]').forEach((node) => { node.hidden = false; });
    }

    if (Array.isArray(site.cities) && els.cityFilter) {
      els.cityFilter.innerHTML = site.cities
        .map((city) => `<option value="${escapeHtml(city)}">${escapeHtml(city)}</option>`)
        .join('');
      const initialCity = site.defaultCity && site.cities.includes(site.defaultCity)
        ? site.defaultCity
        : site.cities[0];
      if (initialCity) {
        state.filters.city = initialCity;
        els.cityFilter.value = initialCity;
      }
    }
  }

  function getFilteredPartners() {
    const { transport, schedule, city, sort, parcelOnly } = state.filters;

    const list = state.partners.filter((partner) => {
      if (transport !== 'all' && !(partner.transport || []).includes(transport)) return false;
      if (schedule !== 'all' && !(partner.schedule || []).includes(schedule)) return false;
      if (parcelOnly && partner.parcelDelivery !== true) return false;
      if (city && city !== 'Вся Россия') {
        const cities = partner.cities || [];
        if (!cities.includes(city) && !cities.includes('Вся Россия')) return false;
      }
      return true;
    });

    const indexById = new Map(state.partners.map((p, idx) => [p.id, idx]));

    list.sort((a, b) => {
      if (sort === 'name_asc') return a.name.localeCompare(b.name, 'ru');
      if (sort === 'daily_first') {
        const aDaily = a.payoutFrequency === 'daily' ? 1 : 0;
        const bDaily = b.payoutFrequency === 'daily' ? 1 : 0;
        if (bDaily !== aDaily) return bDaily - aDaily;
        return a.name.localeCompare(b.name, 'ru');
      }
      const aFeat = a.featured ? 1 : 0;
      const bFeat = b.featured ? 1 : 0;
      if (bFeat !== aFeat) return bFeat - aFeat;
      return (indexById.get(a.id) ?? 999) - (indexById.get(b.id) ?? 999);
    });

    return list;
  }

  function hasActiveFilters() {
    const { transport, schedule, city, parcelOnly } = state.filters;
    return (
      transport !== 'all' ||
      schedule !== 'all' ||
      state.filters.sort !== 'featured' ||
      parcelOnly ||
      (city && city !== (state.site.defaultCity || 'Вся Россия'))
    );
  }

  function renderPartners() {
    const list = getFilteredPartners();
    if (els.resultsCount) {
      els.resultsCount.textContent = `Найдено: ${pluralizeServices(list.length)} из ${state.partners.length}`;
    }
    if (els.resetFilters) {
      els.resetFilters.hidden = !hasActiveFilters();
    }

    if (!els.partnersGrid) return;

    if (list.length === 0) {
      els.partnersGrid.innerHTML = `
        <div class="glass-panel empty-state">
          <p>По выбранным фильтрам предложений не найдено.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="inline-reset-btn">Сбросить фильтры</button>
        </div>
      `;
      const inlineReset = document.getElementById('inline-reset-btn');
      if (inlineReset) inlineReset.addEventListener('click', resetAllFilters);
      return;
    }

    els.partnersGrid.innerHTML = list
      .map((partner) => {
        const transportTags = (partner.transport || [])
          .map((key) => `<span class="tag">${escapeHtml(TRANSPORT_LABELS[key] || key)}</span>`)
          .join('');
        const employmentTag = (partner.employment || [])
          .map((key) => EMPLOYMENT_LABELS[key] || key)
          .slice(0, 2)
          .join(' / ');
        const prosItems = (partner.pros || [])
          .slice(0, 4)
          .map((pro) => `<li>${escapeHtml(pro)}</li>`)
          .join('');

        return `
          <article class="partner-card" style="--card-accent:${escapeHtml(partner.accent || '#10b981')};--card-accent-text:${escapeHtml(partner.accentText || '#ffffff')}">
            <div class="card-header">
              <div class="card-identity">
                <span class="monogram" aria-hidden="true">${escapeHtml(partner.monogram || partner.name.slice(0, 2))}</span>
                <h3 class="card-title">${escapeHtml(partner.name)}</h3>
              </div>
              <span class="card-badge">${escapeHtml(partner.badge || 'Доставка')}</span>
            </div>

            <div class="card-offer-block">
              <span class="card-offer">${escapeHtml(partner.offer)}</span>
              <span class="card-bonus">${escapeHtml(partner.bonus)}</span>
            </div>

            <div class="card-tags">
              ${partner.payoutFrequency && partner.payoutFrequency !== 'unknown' ? `<span class="tag tag-payout">Выплаты: ${escapeHtml(partner.payout)}</span>` : ''}
              ${transportTags}
              ${employmentTag ? `<span class="tag">${escapeHtml(employmentTag)}</span>` : ''}
            </div>

            <ul class="card-pros">
              ${prosItems}
            </ul>

            <div class="card-req">
              <strong>Условия:</strong> ${escapeHtml(partner.requirements)}
            </div>

            ${renderPartnerCta(partner)}
          </article>
        `;
      })
      .join('');
  }

  function renderComparisonTable() {
    if (!els.compareTbody) return;

    els.compareTbody.innerHTML = state.partners
      .map((partner) => {
        const transportText = (partner.transport || [])
          .map((key) => TRANSPORT_LABELS[key] || key)
          .join(', ');

        return `
          <tr>
            <td>
              <div class="table-service">
                <span class="table-dot" style="background:${escapeHtml(partner.accent || '#10b981')}"></span>
                <span>${escapeHtml(partner.name)}</span>
              </div>
            </td>
            <td><strong>${escapeHtml(partner.offer)}</strong></td>
            <td>${escapeHtml(partner.bonus)}</td>
            <td>${escapeHtml(partner.payout)}</td>
            <td>${escapeHtml(transportText)}</td>
            <td>
              ${renderPartnerCta(partner, true)}
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function updateCalculator() {
    const rate = els.calcRate?.valueAsNumber;
    const valid = Number.isFinite(rate) && rate >= 0 && rate <= 100000;
    const weekly = rate * state.calc.hours * state.calc.days;
    const monthly = weekly * 4.33;

    if (els.calcHoursVal) els.calcHoursVal.textContent = `${state.calc.hours} ч`;
    if (els.calcDaysVal) els.calcDaysVal.textContent = `${state.calc.days} дн`;
    if (els.calcWeekly) els.calcWeekly.textContent = valid ? formatRub(weekly) : '—';
    if (els.calcMonthly) els.calcMonthly.textContent = valid ? formatRub(monthly) : '—';
  }

  function resetAllFilters() {
    state.filters.transport = 'all';
    state.filters.schedule = 'all';
    state.filters.parcelOnly = false;
    state.filters.sort = 'featured';
    state.filters.city = state.site.defaultCity || 'Вся Россия';

    syncFilterButtons();
    if (els.cityFilter) els.cityFilter.value = state.filters.city;
    if (els.sortSelect) els.sortSelect.value = 'featured';
    if (els.parcelToggle) els.parcelToggle.checked = false;

    renderPartners();
  }

  function openModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  function syncFilterButtons() {
    document.querySelectorAll('[data-filter]').forEach((button) => {
      const selected = state.filters[button.dataset.filter] === button.dataset.value;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    document.querySelectorAll('[data-calc-transport]').forEach((button) => {
      const selected = state.calc.transport === button.dataset.calcTransport;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function goToCatalog() {
    const target = document.querySelector('#catalog .section-title');
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    target.focus({preventScroll: true});
    document.getElementById('catalog').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  }

  function selectFilter(group, val) {
    if (!['transport', 'schedule'].includes(group)) return;
    state.filters[group] = val;
    syncFilterButtons();
    renderPartners();
    trackGoal('filter_change', {group, value: val});
  }

  function renderQuickPaths() {
    const box = document.getElementById('hero-quick-paths');
    if (!box || state.partners.length === 0) return;
    const modes = [
      ['foot','Пешком', '<path d="M12 5h.01M7 21l3-6 2 2 1 4m-2-12 2 3 4 1M9 10l-2 4-2 1m5-5 1-2"/><circle cx="12" cy="5" r="1.5"/>'],
      ['bike','На велосипеде', '<circle cx="6" cy="17" r="4"/><circle cx="18" cy="17" r="4"/><path d="m6 17 4-8 4 8H6m8 0 3-9h-3M8 9h4"/>'],
      ['auto','На авто', '<path d="m5 11 2-5h10l2 5M3 16v-3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3m2 0v3m14-3v3M7 14h.01M17 14h.01"/>']
    ];
    box.innerHTML = modes.map(([key,label,icon]) =>
      `<button type="button" class="quick-path" data-quick-transport="${key}">
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
        <span>${label}</span>
      </button>`).join('');
    box.hidden = false;
    box.addEventListener('click', (event) => {
      const button = event.target.closest('[data-quick-transport]');
      if (!button) return;
      selectFilter('transport', button.dataset.quickTransport);
      goToCatalog();
    });
  }

  function setupEvents() {
    document.querySelectorAll('[data-filter]').forEach((button) => {
      button.addEventListener('click', () => selectFilter(button.dataset.filter, button.dataset.value));
    });
    syncFilterButtons();
    if (els.calcRate) els.calcRate.addEventListener('input', updateCalculator);

    if (els.cityFilter) {
      els.cityFilter.addEventListener('change', (e) => {
        state.filters.city = e.target.value;
        renderPartners();
        trackGoal('filter_city', { city: state.filters.city });
      });
    }

    if (els.sortSelect) {
      els.sortSelect.addEventListener('change', (e) => {
        state.filters.sort = e.target.value;
        renderPartners();
      });
    }

    if (els.parcelToggle) {
      els.parcelToggle.addEventListener('change', (e) => {
        state.filters.parcelOnly = Boolean(e.target.checked);
        renderPartners();
      });
    }

    if (els.resetFilters) {
      els.resetFilters.addEventListener('click', resetAllFilters);
    }

    document.querySelectorAll('[data-calc-transport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.calc.transport = btn.dataset.calcTransport;
        syncFilterButtons();
        updateCalculator();
      });
    });

    if (els.calcHours) {
      els.calcHours.addEventListener('input', (e) => {
        state.calc.hours = Number(e.target.value);
        updateCalculator();
      });
    }

    if (els.calcDays) {
      els.calcDays.addEventListener('input', (e) => {
        state.calc.days = Number(e.target.value);
        updateCalculator();
      });
    }

    if (els.calcApplyBtn) {
      els.calcApplyBtn.addEventListener('click', () => {
        selectFilter('transport', state.calc.transport);
        trackGoal('calculator_apply', { transport: state.calc.transport });
        goToCatalog();
      });
    }

    document.addEventListener('click', (e) => {
      const cta = e.target.closest('[data-partner-cta="true"]');
      if (cta) {
        const partnerId = cta.dataset.partnerId;
        const goalId = cta.dataset.goalId;
        if (goalId) trackGoal(goalId, { partner: partnerId });
        trackGoal('click_any_partner', { partner: partnerId });
        return;
      }

      const tgLink = e.target.closest('[data-telegram-link="true"]');
      if (tgLink) {
        trackGoal('click_telegram');
      }

      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        const modalId = closeBtn.getAttribute('data-close-modal');
        closeModal(document.getElementById(modalId));
      }
    });

    [els.pwaModal].forEach((dialog) => {
      if (!dialog) return;
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) closeModal(dialog);
      });
    });

    ['install-pwa-header', 'install-pwa-footer'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          openModal(els.pwaModal);
          trackGoal('open_pwa_guide');
        });
      }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (els.nativeInstallWrap) els.nativeInstallWrap.hidden = false;
    });

    if (els.nativeInstallBtn) {
      els.nativeInstallBtn.addEventListener('click', async () => {
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        if (els.nativeInstallWrap) els.nativeInstallWrap.hidden = true;
        closeModal(els.pwaModal);
      });
    }
  }

  function setupRevealAnimations() {
    const items = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    items.forEach((el) => observer.observe(el));
  }

  function setupMobileShortcut() {
    const bar = document.querySelector('.mobile-sticky-bar');
    if (!bar || !('IntersectionObserver' in window)) return;
    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.intersectionRatio >= 0.4) visible.add(entry.target);
        else visible.delete(entry.target);
      });
      bar.hidden = visible.size > 0;
    }, {threshold: [0, 0.4]});
    document.querySelectorAll('.hero-cta-row, .filters-panel').forEach((el) => observer.observe(el));
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Silent fallback if SW registration fails
      });
    }
  }

  async function init() {
    setupEvents();
    setupRevealAnimations();
    setupMobileShortcut();
    updateCalculator();
    registerServiceWorker();

    try {
      const response = await fetch('./partners.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      state.site = data.site || {};
      state.partners = Array.isArray(data.partners) ? data.partners : [];

      hydrateSiteMeta();
      initYandexMetrika(state.site.yandexMetrikaId);
      renderPartners();
      renderComparisonTable();
      renderQuickPaths();
    } catch (err) {
      if (els.resultsCount) {
        els.resultsCount.textContent = 'Не удалось загрузить данные';
      }
      if (els.partnersGrid) {
        els.partnersGrid.innerHTML = `
          <div class="glass-panel empty-state">
            <p>Не удалось загрузить список сервисов (<code>partners.json</code>). Проверьте подключение и обновите страницу.</p>
          </div>
        `;
      }
    }
  }

  init();
})();
