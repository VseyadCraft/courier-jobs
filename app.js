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

  const CALC_RATES = {
    foot: 480,
    bike: 660,
    auto: 980
  };

  const state = {
    site: {},
    partners: [],
    filters: {
      transport: 'all',
      schedule: 'all',
      city: 'Вся Россия',
      sort: 'featured',
      selfEmployedOnly: false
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
    selfEmployedToggle: document.getElementById('self-employed-toggle'),
    resultsCount: document.getElementById('results-count'),
    resetFilters: document.getElementById('reset-filters'),
    partnersGrid: document.getElementById('partners-grid'),
    compareTbody: document.getElementById('compare-tbody'),
    lastUpdated: document.getElementById('last-updated'),
    calcHours: document.getElementById('calc-hours'),
    calcDays: document.getElementById('calc-days'),
    calcHoursVal: document.getElementById('calc-hours-val'),
    calcDaysVal: document.getElementById('calc-days-val'),
    calcWeekly: document.getElementById('calc-weekly'),
    calcMonthly: document.getElementById('calc-monthly'),
    calcApplyBtn: document.getElementById('calc-apply-btn'),
    pwaModal: document.getElementById('pwa-modal'),
    placeholderModal: document.getElementById('placeholder-modal'),
    placeholderPartnerName: document.getElementById('placeholder-partner-name'),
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

  function buildReferralUrl(partner) {
    const raw = String(partner.referralUrl || '').trim();
    if (!raw || raw === '#') return '#';

    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      return raw;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '#';
    }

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

    const tgUrl = site.telegramUrl || 'https://t.me/your_telegram';
    const tgHandle = site.telegramHandle || '@your_telegram';
    document.querySelectorAll('[data-telegram-link="true"]').forEach((link) => {
      link.setAttribute('href', tgUrl);
    });
    document.querySelectorAll('[data-telegram-handle="true"]').forEach((node) => {
      node.textContent = tgHandle;
    });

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
    const { transport, schedule, city, sort, selfEmployedOnly } = state.filters;

    const list = state.partners.filter((partner) => {
      if (transport !== 'all' && !(partner.transport || []).includes(transport)) return false;
      if (schedule !== 'all' && !(partner.schedule || []).includes(schedule)) return false;
      if (selfEmployedOnly && !(partner.employment || []).includes('self_employed')) return false;
      if (city && city !== 'Вся Россия') {
        const cities = partner.cities || [];
        if (!cities.includes(city) && !cities.includes('Вся Россия')) return false;
      }
      return true;
    });

    const indexById = new Map(state.partners.map((p, idx) => [p.id, idx]));

    list.sort((a, b) => {
      if (sort === 'income_desc') {
        return (b.dailyIncomeMax || 0) - (a.dailyIncomeMax || 0);
      }
      if (sort === 'daily_first') {
        const aDaily = a.payoutFrequency === 'daily' ? 1 : 0;
        const bDaily = b.payoutFrequency === 'daily' ? 1 : 0;
        if (bDaily !== aDaily) return bDaily - aDaily;
        return (b.dailyIncomeMax || 0) - (a.dailyIncomeMax || 0);
      }
      const aFeat = a.featured ? 1 : 0;
      const bFeat = b.featured ? 1 : 0;
      if (bFeat !== aFeat) return bFeat - aFeat;
      return (indexById.get(a.id) ?? 999) - (indexById.get(b.id) ?? 999);
    });

    return list;
  }

  function hasActiveFilters() {
    const { transport, schedule, city, selfEmployedOnly } = state.filters;
    return (
      transport !== 'all' ||
      schedule !== 'all' ||
      selfEmployedOnly ||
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
        const url = buildReferralUrl(partner);
        const isPlaceholder = url === '#';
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
              <span class="card-badge">${escapeHtml(partner.badge || 'Актуально')}</span>
            </div>

            <div class="card-offer-block">
              <span class="card-offer">${escapeHtml(partner.offer)}</span>
              <span class="card-bonus">${escapeHtml(partner.bonus)}</span>
            </div>

            <div class="card-tags">
              <span class="tag tag-payout">Выплаты: ${escapeHtml(partner.payout)}</span>
              ${transportTags}
              ${employmentTag ? `<span class="tag">${escapeHtml(employmentTag)}</span>` : ''}
            </div>

            <ul class="card-pros">
              ${prosItems}
            </ul>

            <div class="card-req">
              <strong>Требования:</strong> ${escapeHtml(partner.requirements)}
            </div>

            <a
              href="${escapeHtml(url)}"
              class="btn card-cta"
              data-partner-cta="true"
              data-partner-id="${escapeHtml(partner.id)}"
              data-partner-name="${escapeHtml(partner.name)}"
              data-goal-id="${escapeHtml(partner.goalId || `click_${partner.id}`)}"
              data-placeholder="${isPlaceholder ? 'true' : 'false'}"
              ${isPlaceholder ? '' : 'target="_blank" rel="noopener noreferrer"'}
            >
              <span>Откликнуться</span>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M7 17L17 7M17 7H8M17 7V16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </a>
          </article>
        `;
      })
      .join('');
  }

  function renderComparisonTable() {
    if (!els.compareTbody) return;

    els.compareTbody.innerHTML = state.partners
      .map((partner) => {
        const url = buildReferralUrl(partner);
        const isPlaceholder = url === '#';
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
            <td>${escapeHtml(partner.medBook || 'По условиям')}</td>
            <td>
              <a
                href="${escapeHtml(url)}"
                class="btn btn-secondary btn-sm"
                data-partner-cta="true"
                data-partner-id="${escapeHtml(partner.id)}"
                data-partner-name="${escapeHtml(partner.name)}"
                data-goal-id="${escapeHtml(partner.goalId || `click_${partner.id}`)}"
                data-placeholder="${isPlaceholder ? 'true' : 'false'}"
                ${isPlaceholder ? '' : 'target="_blank" rel="noopener noreferrer"'}
              >
                Откликнуться
              </a>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function updateCalculator() {
    const rate = CALC_RATES[state.calc.transport] || CALC_RATES.bike;
    const weekly = rate * state.calc.hours * state.calc.days;
    const monthly = weekly * 4.33;

    if (els.calcHoursVal) els.calcHoursVal.textContent = `${state.calc.hours} ч`;
    if (els.calcDaysVal) els.calcDaysVal.textContent = `${state.calc.days} дн`;
    if (els.calcWeekly) els.calcWeekly.textContent = `до ${formatRub(weekly)}`;
    if (els.calcMonthly) els.calcMonthly.textContent = `до ${formatRub(monthly)}`;
  }

  function resetAllFilters() {
    state.filters.transport = 'all';
    state.filters.schedule = 'all';
    state.filters.selfEmployedOnly = false;
    state.filters.sort = 'featured';
    state.filters.city = state.site.defaultCity || 'Вся Россия';

    document.querySelectorAll('[data-filter="transport"]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.value === 'all');
    });
    document.querySelectorAll('[data-filter="schedule"]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.value === 'all');
    });
    if (els.cityFilter) els.cityFilter.value = state.filters.city;
    if (els.sortSelect) els.sortSelect.value = 'featured';
    if (els.selfEmployedToggle) els.selfEmployedToggle.checked = false;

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

  function setupEvents() {
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const group = btn.dataset.filter;
        const val = btn.dataset.value;
        state.filters[group] = val;
        document.querySelectorAll(`[data-filter="${group}"]`).forEach((el) => {
          el.classList.toggle('is-active', el === btn);
        });
        renderPartners();
        trackGoal('filter_change', { group, value: val });
      });
    });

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

    if (els.selfEmployedToggle) {
      els.selfEmployedToggle.addEventListener('change', (e) => {
        state.filters.selfEmployedOnly = Boolean(e.target.checked);
        renderPartners();
      });
    }

    if (els.resetFilters) {
      els.resetFilters.addEventListener('click', resetAllFilters);
    }

    document.querySelectorAll('[data-calc-transport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.calc.transport = btn.dataset.calcTransport;
        document.querySelectorAll('[data-calc-transport]').forEach((el) => {
          el.classList.toggle('is-active', el === btn);
        });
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
        state.filters.transport = state.calc.transport;
        document.querySelectorAll('[data-filter="transport"]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.value === state.calc.transport);
        });
        renderPartners();
        trackGoal('calculator_apply', { transport: state.calc.transport });
        document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
      });
    }

    document.addEventListener('click', (e) => {
      const cta = e.target.closest('[data-partner-cta="true"]');
      if (cta) {
        const partnerId = cta.dataset.partnerId;
        const partnerName = cta.dataset.partnerName;
        const goalId = cta.dataset.goalId;
        const isPlaceholder = cta.dataset.placeholder === 'true';

        trackGoal(goalId, { partner: partnerId });
        trackGoal('click_any_partner', { partner: partnerId });

        if (isPlaceholder) {
          e.preventDefault();
          if (els.placeholderPartnerName) {
            els.placeholderPartnerName.textContent = partnerName || 'Сервис';
          }
          openModal(els.placeholderModal);
        }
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

    [els.pwaModal, els.placeholderModal].forEach((dialog) => {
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
