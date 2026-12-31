import { SORT_OPTIONS, STAR_PATH, STORAGE_KEYS } from './constants.js';
import { data, state } from './state.js';
import { syncAllCineplexPickers } from './cineplex-picker.js';
import { renderGearMenu, showNotification } from './ui.js';
import {
    computeCategoryStats,
    escapeHtml,
    formatTheaterLabel,
    getAllFeatureTags,
    getRowsForTheater,
    getScreenDetails,
    getStaticStars,
    getTheatersForCineplex,
    matchesDateFilter,
    normalizeKey,
    renderFeatureBadges,
    screenHasFeature,
    sortTheaterRows
} from './utils.js';

export function readUrlHash() {
    const raw = window.location.hash ? window.location.hash.slice(1) : '';
    if (!raw) return null;
    const params = new URLSearchParams(raw);
    const result = {};
    ['view', 'cineplex', 'screen', 'row', 'author', 'feature', 'date', 'from', 'to', 'sort'].forEach(k => {
        const v = params.get(k);
        if (v) result[k] = v;
    });
    return Object.keys(result).length > 0 ? result : null;
}

export function applyUrlFilterState() {
    const s = state.urlFilterState;
    if (!s) return;

    if (s.cineplex) {
        if (s.view === 'screens' && data.cineplexes.some(c => c.id === s.cineplex)) {
            document.getElementById('screens-cineplex').value = s.cineplex;
            state.lastScreensCineplex = s.cineplex;
            if (s.screen) state.lastScreensTheater = s.screen;
            syncAllCineplexPickers();
            delete s.cineplex;
            delete s.screen;
        } else if (data.cineplexes.some(c => c.id === s.cineplex)) {
            document.getElementById('browse-cineplex').value = s.cineplex;
            if (s.screen) state.pendingBrowseTheater = s.screen;
            syncAllCineplexPickers();
            delete s.cineplex;
            delete s.screen;
        }
    }
    if (s.author) {
        const sel = document.getElementById('browse-author');
        if (sel && [...sel.options].some(o => o.value === s.author)) {
            sel.value = s.author;
            delete s.author;
        }
    }
    if (s.feature) {
        const sel = document.getElementById('browse-feature');
        if (sel && [...sel.options].some(o => o.value === s.feature)) {
            sel.value = s.feature;
            delete s.feature;
        }
    }
    if (s.date && ['day', 'week', 'month', 'year', 'custom'].includes(s.date)) {
        document.getElementById('browse-date').value = s.date;
        if (s.from) document.getElementById('browse-date-from').value = s.from;
        if (s.to) document.getElementById('browse-date-to').value = s.to;
        onBrowseDateChange(false);
        delete s.date;
        delete s.from;
        delete s.to;
    }
    if (s.row) {
        state.pendingBrowseRow = s.row;
        delete s.row;
    }
}

export function syncUrlHash({ push = false } = {}) {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    if (state.urlFilterState && Object.keys(state.urlFilterState).length > 0 && !(state.cineplexesLoaded && state.reviewsLoaded)) return;

    const shouldPush = Boolean(push || state.pendingHashPush);
    state.pendingHashPush = false;

    const params = new URLSearchParams();
    if (state.currentTab && state.currentTab !== 'rate') {
        params.set('view', state.currentTab);
    }
    if (state.currentTab === 'browse') {
        const cineplex = document.getElementById('browse-cineplex').value;
        const theater = document.getElementById('browse-theater').value;
        const row = document.getElementById('browse-row').value;
        const author = state.advancedBrowse ? document.getElementById('browse-author').value : 'all';
        const feature = state.advancedBrowse ? document.getElementById('browse-feature').value : 'all';
        const date = state.advancedBrowse ? document.getElementById('browse-date').value : 'all';
        const from = state.advancedBrowse ? document.getElementById('browse-date-from').value : '';
        const to = state.advancedBrowse ? document.getElementById('browse-date-to').value : '';

        if (cineplex && cineplex !== 'all') params.set('cineplex', cineplex);
        if (theater && theater !== 'all') params.set('screen', theater);
        if (row && row !== 'all') params.set('row', row);
        if (author && author !== 'all') params.set('author', author);
        if (feature && feature !== 'all') params.set('feature', feature);
        if (date && date !== 'all') params.set('date', date);
        if (date === 'custom' && from) params.set('from', from);
        if (date === 'custom' && to) params.set('to', to);
        if (state.theaterSort && state.theaterSort !== 'default') params.set('sort', state.theaterSort);
    } else if (state.currentTab === 'screens') {
        const cineplex = document.getElementById('screens-cineplex').value;
        const theater = document.getElementById('screens-theater').value;
        if (cineplex && cineplex !== '__add_new__') params.set('cineplex', cineplex);
        if (theater && theater !== 'all' && theater !== '__add_new__') params.set('screen', theater);
    }
    const str = params.toString();
    const nextHash = str ? `#${str}` : '';
    const currentHash = window.location.hash || '';
    if (nextHash === currentHash) return;

    const nextUrl = nextHash || (window.location.pathname + window.location.search);
    if (shouldPush && window.history?.pushState) {
        window.history.pushState(null, '', nextUrl);
    } else {
        window.history.replaceState(null, '', nextUrl);
    }
}

export async function copyShareLink() {
    syncUrlHash();
    const url = window.location.href;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            showNotification('Link copied!', 'success');
            return;
        }
    } catch (_) { /* fall back to prompt */ }
    window.prompt('Copy this link:', url);
}

export function toggleAdvancedBrowse() {
    state.advancedBrowse = document.getElementById('browse-advanced-toggle').checked;
    localStorage.setItem(STORAGE_KEYS.advancedBrowse, String(state.advancedBrowse));
    applyAdvancedBrowseUI();
    if (!state.advancedBrowse) {
        document.getElementById('browse-author').value = 'all';
        document.getElementById('browse-feature').value = 'all';
        document.getElementById('browse-date').value = 'all';
        document.getElementById('browse-date-from').value = '';
        document.getElementById('browse-date-to').value = '';
        onBrowseDateChange(false);
    }
    renderBrowseList();
}

export function applyAdvancedBrowseUI() {
    const advRow = document.getElementById('browse-advanced-row');
    if (advRow) advRow.classList.toggle('hidden', !state.advancedBrowse);
    onBrowseDateChange(false);
}

export function onBrowseDateChange(rerender = true) {
    const dateSelect = document.getElementById('browse-date');
    const customWrap = document.getElementById('browse-date-custom-wrap');
    if (customWrap && dateSelect) {
        customWrap.classList.toggle('hidden', !(state.advancedBrowse && dateSelect.value === 'custom'));
    }
    if (rerender) renderBrowseList();
}

export function populateAuthorDropdown() {
    const select = document.getElementById('browse-author');
    if (!select) return;
    const currentVal = select.value;
    const authors = [...new Set(data.reviews.map(r => r.author).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    let html = '<option value="all">All Authors</option>';
    authors.forEach(a => {
        html += `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`;
    });
    select.innerHTML = html;
    if (authors.includes(currentVal)) select.value = currentVal;
}

export function populateFeatureDropdown() {
    const select = document.getElementById('browse-feature');
    if (!select) return;
    const currentVal = select.value;
    const tags = getAllFeatureTags();
    let html = '<option value="all">All Features</option>';
    tags.forEach(t => {
        html += `<option value="${escapeHtml(normalizeKey(t))}">${escapeHtml(t)}</option>`;
    });
    select.innerHTML = html;
    if (tags.some(t => normalizeKey(t) === currentVal)) select.value = currentVal;
    else select.value = 'all';
}

export function onBrowseCineplexChange() {
    const cineplexId = document.getElementById('browse-cineplex').value;
    const theaterSelect = document.getElementById('browse-theater');

    if (!cineplexId || cineplexId === 'all') {
        theaterSelect.innerHTML = '<option value="all">All Theaters</option>';
        theaterSelect.disabled = true;
    } else {
        const theaters = getTheatersForCineplex(cineplexId);
        const prevVal = state.pendingBrowseTheater ?? theaterSelect.value;

        let options = '<option value="all">All Theaters</option>';
        theaters.forEach(t => {
            options += `<option value="${escapeHtml(t)}">${escapeHtml(formatTheaterLabel(t))}</option>`;
        });
        theaterSelect.innerHTML = options;

        if (prevVal && theaters.includes(prevVal)) theaterSelect.value = prevVal;
        else theaterSelect.value = 'all';

        if (state.pendingBrowseTheater !== null) state.pendingBrowseTheater = null;
        theaterSelect.disabled = false;
    }

    onBrowseTheaterChange(true);
}

export function onBrowseTheaterChange(preserveRow = false) {
    const cineplexId = document.getElementById('browse-cineplex').value;
    const theaterNumber = document.getElementById('browse-theater').value;
    const rowSelect = document.getElementById('browse-row');

    if (!cineplexId || cineplexId === 'all' || !theaterNumber || theaterNumber === 'all') {
        rowSelect.innerHTML = '<option value="all">All Rows</option>';
        rowSelect.disabled = true;
    } else {
        const rows = getRowsForTheater(cineplexId, theaterNumber);
        const prevVal = state.pendingBrowseRow ?? (preserveRow ? rowSelect.value : 'all');
        let options = '<option value="all">All Rows</option>';
        rows.forEach(r => {
            options += `<option value="${escapeHtml(r.key)}">Row ${escapeHtml(r.label)}</option>`;
        });
        rowSelect.innerHTML = options;
        if ((preserveRow || state.pendingBrowseRow) && rows.some(r => r.key === prevVal)) rowSelect.value = prevVal;
        else rowSelect.value = 'all';
        if (state.pendingBrowseRow) state.pendingBrowseRow = null;
        rowSelect.disabled = rows.length === 0;
    }

    renderBrowseList();
}

export function updateResetButton() {
    const btn = document.getElementById('browse-reset-btn');
    if (!btn) return;
    const hasFilter =
        document.getElementById('browse-cineplex').value !== 'all' ||
        document.getElementById('browse-theater').value !== 'all' ||
        document.getElementById('browse-row').value !== 'all' ||
        document.getElementById('browse-author').value !== 'all' ||
        document.getElementById('browse-feature').value !== 'all' ||
        document.getElementById('browse-date').value !== 'all' ||
        Boolean(document.getElementById('browse-date-from').value) ||
        Boolean(document.getElementById('browse-date-to').value) ||
        state.theaterSort !== 'default';
    btn.classList.toggle('hidden', !hasFilter);
}

export function resetBrowseFilters() {
    document.getElementById('browse-cineplex').value = 'all';
    document.getElementById('browse-theater').value = 'all';
    document.getElementById('browse-row').value = 'all';
    document.getElementById('browse-author').value = 'all';
    document.getElementById('browse-feature').value = 'all';
    document.getElementById('browse-date').value = 'all';
    document.getElementById('browse-date-from').value = '';
    document.getElementById('browse-date-to').value = '';
    state.theaterSort = 'default';
    syncAllCineplexPickers();
    onBrowseDateChange(false);
    onBrowseCineplexChange();
}

function renderAvgPill(label, stat) {
    if (stat.avg === 'N/A') {
        return `
            <div class="bg-surface-soft rounded-lg px-3 py-2 border border-line text-center">
                <div class="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">${escapeHtml(label)}</div>
                <div class="text-sm font-semibold text-ink-subtle mt-0.5">N/A</div>
            </div>`;
    }
    return `
        <div class="bg-surface-soft rounded-lg px-3 py-2 border border-line text-center">
            <div class="text-[10px] font-bold uppercase tracking-wider text-ink-muted">${escapeHtml(label)}</div>
            <div class="flex items-center justify-center space-x-1 mt-0.5">
                <span class="text-base font-bold text-ink">${stat.avg}</span>
                <svg class="w-3.5 h-3.5 text-star" fill="currentColor" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${STAR_PATH}"></path></svg>
            </div>
            <div class="text-[10px] text-ink-subtle">(${stat.count})</div>
        </div>`;
}

function renderInlineAvgBadge(label, stat) {
    if (stat.avg === 'N/A') return `<span class="text-ink-subtle">${escapeHtml(label)}: —</span>`;
    return `<span class="text-ink-body font-medium">${escapeHtml(label)}: <span class="font-bold text-ink">${stat.avg}</span><span class="text-star ml-0.5">★</span></span>`;
}

function renderAvgRow({ action, value, label, stats, badgesHtml = '', notes = '', isLast = false, compact = false }) {
    const padCls = compact ? 'px-4 sm:px-5 py-3' : 'p-4';
    const borderCls = isLast ? 'rounded-b-xl' : 'border-b border-line-subtle';
    const labelCls = compact ? 'text-sm' : '';
    return `
        <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 ${padCls} ${borderCls} hover:bg-surface-soft transition-colors">
            <div class="min-w-0">
                <div class="flex items-center flex-wrap gap-2">
                    <button type="button" data-action="${escapeHtml(action)}" data-value="${escapeHtml(value)}" class="text-left font-semibold text-accent-text hover:underline ${labelCls}">
                        ${escapeHtml(label)}
                    </button>
                    ${badgesHtml}
                </div>
                ${notes ? `<p class="text-[11px] text-ink-muted mt-0.5 whitespace-pre-line">${escapeHtml(notes)}</p>` : ''}
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs shrink-0">
                ${renderInlineAvgBadge('Overall', stats.overall)}
                ${renderInlineAvgBadge('Screen', stats.screen)}
                ${renderInlineAvgBadge('Sound', stats.sound)}
                <span class="text-ink-muted">(${stats.totalReviews} review${stats.totalReviews !== 1 ? 's' : ''})</span>
            </div>
        </div>`;
}

export function renderSortMenu(currentSort) {
    const activeOpt = SORT_OPTIONS.find(o => o.key === currentSort) || SORT_OPTIONS[0];
    const btnLabel = currentSort === 'default' ? 'Sort' : `Sort: ${activeOpt.label}`;
    const items = SORT_OPTIONS.map(o => {
        const active = o.key === currentSort;
        return `<button type="button" data-action="sort-theaters" data-value="${o.key}" class="w-full text-left px-3 py-1.5 text-xs font-semibold flex items-center justify-between ${active ? 'text-accent-text bg-accent-soft' : 'text-ink-body hover:bg-surface-alt'} transition-colors">
            <span>${escapeHtml(o.label)}</span>
            ${active ? '<span>✓</span>' : ''}
        </button>`;
    }).join('');
    return `
        <div class="relative inline-block text-left" data-menu-wrap>
            <button type="button" data-toggle-menu="sort-theaters-menu" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line-strong bg-input hover:bg-surface-alt text-xs font-semibold text-ink-body transition-colors">
                <svg class="w-3.5 h-3.5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12"></path></svg>
                <span>${escapeHtml(btnLabel)}</span>
            </button>
            <div id="sort-theaters-menu" data-dropdown-menu class="hidden absolute right-0 mt-1 w-36 rounded-lg shadow-xl bg-input border border-line py-1 z-30">
                ${items}
            </div>
        </div>`;
}

export function renderBrowseList() {
    const container = document.getElementById('browse-content');
    const cineplexId = document.getElementById('browse-cineplex').value;
    const theaterNumber = document.getElementById('browse-theater').value;
    const rowKey = document.getElementById('browse-row').value;
    const advancedOn = state.advancedBrowse;
    const authorFilter = advancedOn ? document.getElementById('browse-author').value : 'all';
    const featureSelect = document.getElementById('browse-feature');
    const featureKey = (advancedOn && featureSelect) ? featureSelect.value : 'all';
    const dateSelect = document.getElementById('browse-date');
    const dateFilter = (advancedOn && dateSelect) ? dateSelect.value : 'all';
    const dateFrom = advancedOn ? (document.getElementById('browse-date-from')?.value || '') : '';
    const dateTo = advancedOn ? (document.getElementById('browse-date-to')?.value || '') : '';

    updateResetButton();
    syncUrlHash();

    let reviews = data.reviews;
    if (cineplexId !== 'all') reviews = reviews.filter(r => r.cineplexId === cineplexId);
    if (theaterNumber !== 'all') reviews = reviews.filter(r => r.theaterNumber === theaterNumber);
    if (rowKey !== 'all') reviews = reviews.filter(r => normalizeKey(r.row) === rowKey);
    if (authorFilter !== 'all') reviews = reviews.filter(r => r.author === authorFilter);
    if (featureKey !== 'all') reviews = reviews.filter(r => screenHasFeature(r.cineplexId, r.theaterNumber, featureKey));
    if (dateFilter !== 'all') reviews = reviews.filter(r => matchesDateFilter(r.date, dateFilter, dateFrom, dateTo));

    let html = '';

    if (cineplexId !== 'all' && authorFilter === 'all') {
        const cineplex = data.cineplexes.find(c => c.id === cineplexId);
        const cNameEsc = escapeHtml(cineplex?.name || 'Cineplex');
        const cIdEsc = escapeHtml(cineplexId);

        if (theaterNumber === 'all') {
            const allTheaters = getTheatersForCineplex(cineplexId)
                .filter(t => featureKey === 'all' || screenHasFeature(cineplexId, t, featureKey));
            const theaterRows = sortTheaterRows(
                allTheaters.map(t => {
                    const tReviews = reviews.filter(r => r.theaterNumber === t);
                    const details = getScreenDetails(cineplexId, t);
                    return { theater: t, stats: computeCategoryStats(tReviews), details };
                }),
                state.theaterSort
            );

            const cineplexMenu = renderGearMenu('cineplex-manage-menu', `
                <button type="button" data-action="edit" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Edit Details</button>
                <button type="button" data-action="merge" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Merge Cineplex</button>
                <button type="button" data-action="delete" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-soft">Delete Cineplex</button>
            `);

            html += `
            <div class="bg-surface rounded-xl shadow-md border border-line">
                <div class="bg-surface-soft px-4 sm:px-5 py-3 border-b border-line rounded-t-xl flex justify-between items-center gap-2">
                    <div class="min-w-0">
                        <h3 class="font-bold text-ink truncate">${cNameEsc} Averages</h3>
                        ${cineplex?.address ? `<p class="text-xs text-ink-muted truncate">${escapeHtml(cineplex.address)}</p>` : ''}
                    </div>
                    <div class="flex items-center space-x-1.5 shrink-0">
                        ${renderSortMenu(state.theaterSort)}
                        ${cineplexMenu}
                    </div>
                </div>
                <div class="p-0">
                    ${theaterRows.length === 0 ? `<div class="p-5 text-sm text-ink-muted">${featureKey !== 'all' ? 'No screens match this feature filter.' : 'No theaters added yet.'}</div>` : theaterRows.map((item, idx) => renderAvgRow({
                        action: 'filter-theater',
                        value: item.theater,
                        label: formatTheaterLabel(item.theater),
                        stats: item.stats,
                        badgesHtml: renderFeatureBadges(item.details.features, true),
                        notes: item.details.notes,
                        isLast: idx === theaterRows.length - 1
                    })).join('')}
                </div>
            </div>`;
        } else if (rowKey === 'all') {
            const tLabelEsc = escapeHtml(formatTheaterLabel(theaterNumber));
            const tValEsc = escapeHtml(theaterNumber);
            const stats = computeCategoryStats(reviews);
            const rowsList = getRowsForTheater(cineplexId, theaterNumber);
            const details = getScreenDetails(cineplexId, theaterNumber);

            const theaterMenu = renderGearMenu('theater-manage-menu', `
                <button type="button" data-action="edit-details" data-target="screen" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Edit Details</button>
                <button type="button" data-action="rename" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Rename</button>
                <button type="button" data-action="merge" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Merge Screen</button>
                <button type="button" data-action="delete" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-soft">Delete Theater</button>
            `);

            html += `
            <div class="bg-surface rounded-xl shadow-md border border-line p-4 sm:p-5 space-y-3">
                <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div class="min-w-0 flex-1">
                        <div class="flex items-start justify-between gap-2">
                            <div class="flex items-center flex-wrap gap-2">
                                <h3 class="font-bold text-ink text-lg">${tLabelEsc}</h3>
                                ${renderFeatureBadges(details.features)}
                            </div>
                            ${theaterMenu}
                        </div>
                        <p class="text-xs text-ink-muted">${cNameEsc} · ${stats.totalReviews} review${stats.totalReviews !== 1 ? 's' : ''}</p>
                        ${details.notes ? `<p class="text-xs text-ink-body mt-1.5 whitespace-pre-line">${escapeHtml(details.notes)}</p>` : ''}
                    </div>
                    <div class="grid grid-cols-3 gap-2 sm:w-72 shrink-0">
                        ${renderAvgPill('Overall', stats.overall)}
                        ${renderAvgPill('Screen', stats.screen)}
                        ${renderAvgPill('Sound', stats.sound)}
                    </div>
                </div>
            </div>`;

            if (rowsList.length > 0 && featureKey === 'all') {
                html += `
                <div class="bg-surface rounded-xl shadow-md border border-line overflow-hidden">
                    <div class="bg-surface-soft px-4 sm:px-5 py-2.5 border-b border-line">
                        <h4 class="text-xs font-bold uppercase tracking-wider text-ink-muted">Row Averages</h4>
                    </div>
                    <div>
                        ${rowsList.map((rInfo, idx) => renderAvgRow({
                            action: 'filter-row',
                            value: rInfo.key,
                            label: `Row ${rInfo.label}`,
                            stats: computeCategoryStats(reviews.filter(r => normalizeKey(r.row) === rInfo.key)),
                            isLast: idx === rowsList.length - 1,
                            compact: true
                        })).join('')}
                    </div>
                </div>`;
            }
        } else {
            const tLabelEsc = escapeHtml(formatTheaterLabel(theaterNumber));
            const matchedRow = getRowsForTheater(cineplexId, theaterNumber).find(r => r.key === rowKey);
            const rowLabelEsc = escapeHtml(matchedRow?.label || rowKey);
            const stats = computeCategoryStats(reviews);
            const details = getScreenDetails(cineplexId, theaterNumber);

            html += `
            <div class="bg-surface rounded-xl shadow-md border border-line p-4 sm:p-5">
                <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div>
                        <div class="flex items-center flex-wrap gap-2">
                            <h3 class="font-bold text-ink text-lg">${tLabelEsc} · Row ${rowLabelEsc}</h3>
                            ${renderFeatureBadges(details.features)}
                        </div>
                        <p class="text-xs text-ink-muted">${cNameEsc} · ${stats.totalReviews} review${stats.totalReviews !== 1 ? 's' : ''}</p>
                        ${details.notes ? `<p class="text-xs text-ink-body mt-1.5 whitespace-pre-line">${escapeHtml(details.notes)}</p>` : ''}
                    </div>
                    <div class="grid grid-cols-3 gap-2 sm:w-72 shrink-0">
                        ${renderAvgPill('Overall', stats.overall)}
                        ${renderAvgPill('Screen', stats.screen)}
                        ${renderAvgPill('Sound', stats.sound)}
                    </div>
                </div>
            </div>`;
        }
    }

    if (reviews.length === 0) {
        html += `<div class="bg-surface rounded-xl border border-line p-10 text-center text-ink-muted">No ratings found for these filters.</div>`;
        container.innerHTML = html;
        return;
    }

    html += `<div class="bg-surface rounded-xl shadow-md border border-line">`;
    html += reviews.map((review, index) => {
        const date = new Date(review.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        const cplex = data.cineplexes.find(c => c.id === review.cineplexId);
        const hasSubRatings = Number(review.screenRating) > 0 || Number(review.soundRating) > 0;
        const rIdEsc = escapeHtml(review.id);
        const details = getScreenDetails(review.cineplexId, review.theaterNumber);
        const reviewMenu = renderGearMenu(`review-menu-${index}`, `
            <button type="button" data-action="edit" data-target="review" data-id1="${rIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Edit Review</button>
            <button type="button" data-action="delete" data-target="review" data-id1="${rIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-soft">Delete Review</button>
        `);

        return `
            <div class="p-4 sm:p-5 ${index !== reviews.length - 1 ? 'border-b border-line-subtle' : ''}">
                <div class="flex justify-between items-start gap-3 mb-2">
                    <div class="min-w-0">
                        <div class="flex items-center flex-wrap gap-2">
                            ${cineplexId === 'all' && cplex?.name ? `<button type="button" data-action="open-screen-details" data-id1="${escapeHtml(review.cineplexId)}" data-id2="all" class="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-alt text-ink-body uppercase border border-line truncate max-w-[220px] hover:border-accent hover:text-accent-text transition-colors cursor-pointer" title="View ${escapeHtml(cplex.name)} in Screen Details">${escapeHtml(cplex.name)}</button>` : ''}
                            ${theaterNumber === 'all' ? `<button type="button" data-action="open-screen-details" data-id1="${escapeHtml(review.cineplexId)}" data-id2="${escapeHtml(review.theaterNumber)}" class="px-2 py-0.5 rounded text-[10px] font-bold bg-accent-soft text-accent-text uppercase border border-accent-line hover:bg-accent-soft transition-colors cursor-pointer" title="View ${escapeHtml(formatTheaterLabel(review.theaterNumber))} in Screen Details">${escapeHtml(formatTheaterLabel(review.theaterNumber))}</button>` : ''}
                            ${review.row ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-alt text-ink-muted uppercase border border-line">Row ${escapeHtml(review.row)}</span>` : ''}
                            ${review.seat ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-alt text-ink-muted uppercase border border-line">Seat ${escapeHtml(review.seat)}</span>` : ''}
                            ${theaterNumber === 'all' ? renderFeatureBadges(details.features, true) : ''}
                        </div>
                        <div class="text-xs text-ink-muted mt-1"><span class="font-semibold text-ink-body">${escapeHtml(review.author || 'Anonymous')}</span> · ${escapeHtml(date)}</div>
                    </div>
                    <div class="flex items-start gap-2 shrink-0">
                        <div class="flex flex-col items-end">
                            <div class="flex items-center">
                                ${Number(review.rating) > 0 ? getStaticStars(Number(review.rating), 'w-4 h-4') : '<span class="text-xs text-ink-subtle font-medium italic">No rating</span>'}
                            </div>
                            ${hasSubRatings ? `
                                <div class="mt-1 flex flex-wrap justify-end gap-2 text-[10px] font-semibold text-ink-muted">
                                    ${Number(review.screenRating) > 0 ? `<span>Screen: <span class="text-ink">${Number(review.screenRating)}</span><span class="text-star">★</span></span>` : ''}
                                    ${Number(review.soundRating) > 0 ? `<span>Sound: <span class="text-ink">${Number(review.soundRating)}</span><span class="text-star">★</span></span>` : ''}
                                </div>` : ''}
                        </div>
                        ${reviewMenu}
                    </div>
                </div>
                <p class="text-ink-body text-sm leading-relaxed whitespace-pre-line">${escapeHtml(review.text)}</p>
                ${review.movie ? `
                    <div class="mt-2.5 flex items-center text-xs text-ink-muted">
                        <svg class="w-3.5 h-3.5 mr-1.5 text-accent-text shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"></path></svg>
                        <span>Watched: <span class="font-medium text-ink-body">${escapeHtml(review.movie)}</span></span>
                    </div>` : ''}
            </div>`;
    }).join('');
    html += `</div>`;
    container.innerHTML = html;
}
