import { data } from './state.js';
import { escapeHtml, normalizeKey } from './utils.js';

const pickers = new Map();

/**
 * Lightweight searchable dropdown wrapping a hidden native <select>.
 * Keeps existing select.value / onchange / form validation behavior intact
 * while rendering lighter address text and substring search across name + address.
 */
export function initCineplexPicker(selectId, opts = {}) {
    const select = document.getElementById(selectId);
    if (!select || pickers.has(selectId)) return;

    const {
        placeholder = 'Select a Cineplex...',
        includeAllOption = false,
        includeAddNew = false,
        compact = false
    } = opts;

    const wrapper = document.createElement('div');
    wrapper.className = 'relative';
    wrapper.setAttribute('data-cineplex-picker', selectId);

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = `w-full flex items-center justify-between gap-2 text-left rounded-lg border border-line-strong bg-input text-ink ${compact ? 'p-2' : 'p-2.5'} focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent text-sm shadow-sm transition-colors duration-200`;

    const triggerLabel = document.createElement('span');
    triggerLabel.className = 'truncate min-w-0 flex-1';
    trigger.appendChild(triggerLabel);

    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('class', 'w-4 h-4 text-ink-subtle shrink-0');
    chevron.setAttribute('fill', 'none');
    chevron.setAttribute('stroke', 'currentColor');
    chevron.setAttribute('viewBox', '0 0 24 24');
    chevron.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>';
    trigger.appendChild(chevron);

    const panel = document.createElement('div');
    panel.className = 'hidden absolute left-0 right-0 mt-1 rounded-xl shadow-2xl bg-input border border-line z-40 overflow-hidden';

    const searchWrap = document.createElement('div');
    searchWrap.className = 'p-2 border-b border-line';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Search cineplex or address...';
    searchInput.className = 'w-full rounded-lg border border-line-strong bg-page text-ink placeholder-ink-subtle px-2.5 py-1.5 text-sm focus:outline-none focus:border-accent';
    searchWrap.appendChild(searchInput);

    const listEl = document.createElement('div');
    listEl.className = 'max-h-64 overflow-y-auto py-1';

    panel.appendChild(searchWrap);
    panel.appendChild(listEl);

    select.parentNode.insertBefore(wrapper, select);
    select.classList.add('sr-only');
    select.tabIndex = -1;
    wrapper.appendChild(select);
    wrapper.appendChild(trigger);
    wrapper.appendChild(panel);

    let activeIndex = -1;

    const getVisibleItems = () => [...listEl.querySelectorAll('[data-picker-value]')];

    const highlightIndex = (idx) => {
        const items = getVisibleItems();
        if (!items.length) {
            activeIndex = -1;
            return;
        }
        activeIndex = (idx + items.length) % items.length;
        items.forEach((el, i) => {
            el.classList.toggle('bg-accent-soft', i === activeIndex);
        });
        items[activeIndex].scrollIntoView({ block: 'nearest' });
    };

    const close = () => {
        panel.classList.add('hidden');
        searchInput.value = '';
        activeIndex = -1;
    };

    const choose = (value) => {
        close();
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        syncLabel();
    };

    const renderList = () => {
        const q = normalizeKey(searchInput.value);
        const sorted = [...data.cineplexes].sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );
        const filtered = q
            ? sorted.filter(c =>
                normalizeKey(c.name).includes(q) ||
                normalizeKey(c.address).includes(q)
            )
            : sorted;

        let html = '';
        if (includeAddNew) {
            html += `
                <button type="button" data-picker-value="__add_new__" class="w-full text-left px-3 py-2 text-sm font-semibold text-accent-text hover:bg-accent-soft border-b border-line-subtle transition-colors">
                    + Add new Cineplex
                </button>`;
        }
        if (includeAllOption && (!q || 'all cineplexes'.includes(q))) {
            const isSel = select.value === 'all';
            html += `
                <button type="button" data-picker-value="all" class="w-full text-left px-3 py-2 text-sm ${isSel ? 'font-bold text-accent-text bg-accent-soft' : 'font-medium text-ink'} hover:bg-surface-alt transition-colors">
                    All Cineplexes
                </button>`;
        }

        if (filtered.length === 0) {
            html += `<div class="px-3 py-3 text-xs text-ink-subtle text-center">No matching cineplexes</div>`;
        } else {
            html += filtered.map(c => {
                const isSel = select.value === c.id;
                return `
                    <button type="button" data-picker-value="${escapeHtml(c.id)}" class="w-full text-left px-3 py-2 hover:bg-surface-alt transition-colors ${isSel ? 'bg-accent-soft' : ''}">
                        <div class="text-sm ${isSel ? 'font-bold text-accent-text' : 'font-medium text-ink'}">${escapeHtml(c.name)}</div>
                        ${c.address ? `<div class="text-xs text-ink-muted mt-0.5">${escapeHtml(c.address)}</div>` : ''}
                    </button>`;
            }).join('');
        }

        listEl.innerHTML = html;
        activeIndex = -1;
    };

    const syncLabel = () => {
        const val = select.value;
        if (val === 'all' && includeAllOption) {
            triggerLabel.innerHTML = `<span class="text-ink">All Cineplexes</span>`;
            return;
        }
        const c = data.cineplexes.find(item => item.id === val);
        if (!c) {
            triggerLabel.innerHTML = `<span class="text-ink-subtle">${escapeHtml(placeholder)}</span>`;
            return;
        }
        triggerLabel.innerHTML = c.address
            ? `<span class="text-ink font-medium">${escapeHtml(c.name)}</span> <span class="text-ink-subtle text-xs font-normal ml-1">${escapeHtml(c.address)}</span>`
            : `<span class="text-ink font-medium">${escapeHtml(c.name)}</span>`;
    };

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = panel.classList.contains('hidden');
        closeAllCineplexPickers();
        if (willOpen) {
            renderList();
            panel.classList.remove('hidden');
            setTimeout(() => searchInput.focus(), 0);
        }
    });

    searchInput.addEventListener('input', renderList);
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            highlightIndex(activeIndex + 1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            highlightIndex(activeIndex - 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const items = getVisibleItems();
            if (activeIndex >= 0 && items[activeIndex]) {
                choose(items[activeIndex].dataset.pickerValue);
            } else if (items.length === 1) {
                choose(items[0].dataset.pickerValue);
            }
        } else if (e.key === 'Escape') {
            e.stopPropagation();
            close();
            trigger.focus();
        }
    });

    listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-picker-value]');
        if (!btn) return;
        choose(btn.dataset.pickerValue);
    });

    pickers.set(selectId, { syncLabel, close, panel });
    syncLabel();
}

export function syncAllCineplexPickers() {
    pickers.forEach(p => p.syncLabel());
}

export function closeAllCineplexPickers() {
    pickers.forEach(p => p.close());
}

export function hasOpenCineplexPicker() {
    for (const p of pickers.values()) {
        if (!p.panel.classList.contains('hidden')) return true;
    }
    return false;
}
