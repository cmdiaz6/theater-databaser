import { SORT_OPTIONS, STAR_PATH } from './constants.js';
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
            syncAllCineplexPickers();
            delete s.cineplex;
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

export function syncUrlHash() {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    if (state.urlFilterState && Object.keys(state.urlFilterState).length > 0 && !(state.cineplexesLoaded && state.reviewsLoaded)) return;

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
        if (cineplex && cineplex !== '__add_new__') params.set('cineplex', cineplex);
    }
    const str = params.toString();
    const nextUrl = str ? `#${str}` : window.location.pathname + window.location.search;
    window.history.replaceState(null, '', nextUrl);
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
    localStorage.setItem('theaterTrackerAdvancedBrowse', String(state.advancedBrowse));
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
            <div class="bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2 border border-gray-200 dark:border-gray-700/70 text-center">
                <div class="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">${escapeHtml(label)}</div>
                <div class="text-sm font-semibold text-gray-400 dark:text-gray-500 mt-0.5">N/A</div>
            </div>`;
    }
    return `
        <div class="bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2 border border-gray-200 dark:border-gray-700/70 text-center">
            <div class="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">${escapeHtml(label)}</div>
            <div class="flex items-center justify-center space-x-1 mt-0.5">
                <span class="text-base font-bold text-gray-900 dark:text-gray-100">${stat.avg}</span>
                <svg class="w-3.5 h-3.5 text-amber-400" fill="currentColor" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${STAR_PATH}"></path></svg>
            </div>
            <div class="text-[10px] text-gray-400 dark:text-gray-500">(${stat.count})</div>
        </div>`;
}

function renderInlineAvgBadge(label, stat) {
    if (stat.avg === 'N/A') return `<span class="text-gray-400 dark:text-gray-600">${escapeHtml(label)}: —</span>`;
    return `<span class="text-gray-700 dark:text-gray-300 font-medium">${escapeHtml(label)}: <span class="font-bold text-gray-900 dark:text-white">${stat.avg}</span><span class="text-amber-400 ml-0.5">★</span></span>`;
}

export function renderSortMenu(currentSort) {
    const activeOpt = SORT_OPTIONS.find(o => o.key === currentSort) || SORT_OPTIONS[0];
    const btnLabel = currentSort === 'default' ? 'Sort' : `Sort: ${activeOpt.label}`;
    const items = SORT_OPTIONS.map(o => {
        const active = o.key === currentSort;
        return `<button type="button" data-action="sort-theaters" data-value="${o.key}" class="w-full text-left px-3 py-1.5 text-xs font-semibold flex items-center justify-between ${active ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 dark:bg-indigo-900/30' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'} transition-colors">
            <span>${escapeHtml(o.label)}</span>
            ${active ? '<span>✓</span>' : ''}
        </button>`;
    }).join('');
    return `
        <div class="relative inline-block text-left" data-menu-wrap>
            <button type="button" data-toggle-menu="sort-theaters-menu" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors">
                <svg class="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12"></path></svg>
                <span>${escapeHtml(btnLabel)}</span>
            </button>
            <div id="sort-theaters-menu" data-dropdown-menu class="hidden absolute right-0 mt-1 w-36 rounded-lg shadow-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 py-1 z-30">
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
                <button type="button" data-action="edit" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">Edit Cineplex</button>
                <button type="button" data-action="delete" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30">Delete Cineplex</button>
            `);

            html += `
            <div class="bg-white dark:bg-gray-900 rounded-xl shadow-md border border-gray-200 dark:border-gray-800">
                <div class="bg-gray-50 dark:bg-gray-800/50 px-4 sm:px-5 py-3 border-b border-gray-200 dark:border-gray-800 rounded-t-xl flex justify-between items-center gap-2">
                    <div class="min-w-0">
                        <h3 class="font-bold text-gray-900 dark:text-gray-100 truncate">${cNameEsc} Averages</h3>
                        ${cineplex?.address ? `<p class="text-xs text-gray-500 dark:text-gray-400 truncate">${escapeHtml(cineplex.address)}</p>` : ''}
                    </div>
                    <div class="flex items-center space-x-1.5 shrink-0">
                        ${renderSortMenu(state.theaterSort)}
                        ${cineplexMenu}
                    </div>
                </div>
                <div class="p-0">
                    ${theaterRows.length === 0 ? `<div class="p-5 text-sm text-gray-500">${featureKey !== 'all' ? 'No screens match this feature filter.' : 'No theaters added yet.'}</div>` : theaterRows.map((item, idx) => `
                        <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 p-4 ${idx !== theaterRows.length - 1 ? 'border-b border-gray-100 dark:border-gray-800' : 'rounded-b-xl'} hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                            <div class="min-w-0">
                                <div class="flex items-center flex-wrap gap-2">
                                    <button type="button" data-action="filter-theater" data-value="${escapeHtml(item.theater)}" class="text-left font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                                        ${escapeHtml(formatTheaterLabel(item.theater))}
                                    </button>
                                    ${renderFeatureBadges(item.details.features, true)}
                                </div>
                                ${item.details.notes ? `<p class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 whitespace-pre-line">${escapeHtml(item.details.notes)}</p>` : ''}
                            </div>
                            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs shrink-0">
                                ${renderInlineAvgBadge('Overall', item.stats.overall)}
                                ${renderInlineAvgBadge('Screen', item.stats.screen)}
                                ${renderInlineAvgBadge('Sound', item.stats.sound)}
                                <span class="text-gray-500 dark:text-gray-400">(${item.stats.totalReviews} review${item.stats.totalReviews !== 1 ? 's' : ''})</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>`;
        } else if (rowKey === 'all') {
            const tLabelEsc = escapeHtml(formatTheaterLabel(theaterNumber));
            const tValEsc = escapeHtml(theaterNumber);
            const stats = computeCategoryStats(reviews);
            const rowsList = getRowsForTheater(cineplexId, theaterNumber);
            const details = getScreenDetails(cineplexId, theaterNumber);

            const theaterMenu = renderGearMenu('theater-manage-menu', `
                <button type="button" data-action="edit-details" data-target="screen" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">Edit Details</button>
                <button type="button" data-action="rename" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">Rename / Merge</button>
                <button type="button" data-action="delete" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30">Delete Theater</button>
            `);

            html += `
            <div class="bg-white dark:bg-gray-900 rounded-xl shadow-md border border-gray-200 dark:border-gray-800 p-4 sm:p-5 space-y-3">
                <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div class="min-w-0 flex-1">
                        <div class="flex items-start justify-between gap-2">
                            <div class="flex items-center flex-wrap gap-2">
                                <h3 class="font-bold text-gray-900 dark:text-gray-100 text-lg">${tLabelEsc}</h3>
                                ${renderFeatureBadges(details.features)}
                            </div>
                            ${theaterMenu}
                        </div>
                        <p class="text-xs text-gray-500 dark:text-gray-400">${cNameEsc} · ${stats.totalReviews} review${stats.totalReviews !== 1 ? 's' : ''}</p>
                        ${details.notes ? `<p class="text-xs text-gray-600 dark:text-gray-300 mt-1.5 whitespace-pre-line">${escapeHtml(details.notes)}</p>` : ''}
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
                <div class="bg-white dark:bg-gray-900 rounded-xl shadow-md border border-gray-200 dark:border-gray-800 overflow-hidden">
                    <div class="bg-gray-50 dark:bg-gray-800/50 px-4 sm:px-5 py-2.5 border-b border-gray-200 dark:border-gray-800">
                        <h4 class="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Row Averages</h4>
                    </div>
                    <div>
                        ${rowsList.map(rInfo => {
                            const rStats = computeCategoryStats(reviews.filter(r => normalizeKey(r.row) === rInfo.key));
                            return `
                                <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 px-4 sm:px-5 py-3 border-b border-gray-100 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                                    <button type="button" data-action="filter-row" data-value="${escapeHtml(rInfo.key)}" class="text-left font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-sm">
                                        Row ${escapeHtml(rInfo.label)}
                                    </button>
                                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                        ${renderInlineAvgBadge('Overall', rStats.overall)}
                                        ${renderInlineAvgBadge('Screen', rStats.screen)}
                                        ${renderInlineAvgBadge('Sound', rStats.sound)}
                                        <span class="text-gray-500 dark:text-gray-400">(${rStats.totalReviews} review${rStats.totalReviews !== 1 ? 's' : ''})</span>
                                    </div>
                                </div>`;
                        }).join('')}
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
            <div class="bg-white dark:bg-gray-900 rounded-xl shadow-md border border-gray-200 dark:border-gray-800 p-4 sm:p-5">
                <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div>
                        <div class="flex items-center flex-wrap gap-2">
                            <h3 class="font-bold text-gray-900 dark:text-gray-100 text-lg">${tLabelEsc} · Row ${rowLabelEsc}</h3>
                            ${renderFeatureBadges(details.features)}
                        </div>
                        <p class="text-xs text-gray-500 dark:text-gray-400">${cNameEsc} · ${stats.totalReviews} review${stats.totalReviews !== 1 ? 's' : ''}</p>
                        ${details.notes ? `<p class="text-xs text-gray-600 dark:text-gray-300 mt-1.5 whitespace-pre-line">${escapeHtml(details.notes)}</p>` : ''}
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
        html += `<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-10 text-center text-gray-500">No ratings found for these filters.</div>`;
        container.innerHTML = html;
        return;
    }

    html += `<div class="bg-white dark:bg-gray-900 rounded-xl shadow-md border border-gray-200 dark:border-gray-800">`;
    html += reviews.map((review, index) => {
        const date = new Date(review.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        const cplex = data.cineplexes.find(c => c.id === review.cineplexId);
        const hasSubRatings = Number(review.screenRating) > 0 || Number(review.soundRating) > 0;
        const rIdEsc = escapeHtml(review.id);
        const details = getScreenDetails(review.cineplexId, review.theaterNumber);
        const reviewMenu = renderGearMenu(`review-menu-${index}`, `
            <button type="button" data-action="edit" data-target="review" data-id1="${rIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">Edit Review</button>
            <button type="button" data-action="delete" data-target="review" data-id1="${rIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30">Delete Review</button>
        `);

        return `
            <div class="p-4 sm:p-5 ${index !== reviews.length - 1 ? 'border-b border-gray-100 dark:border-gray-800' : ''}">
                <div class="flex justify-between items-start gap-3 mb-2">
                    <div class="min-w-0">
                        <div class="flex items-center flex-wrap gap-2">
                            ${cineplexId === 'all' && cplex?.name ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 uppercase border border-gray-200 dark:border-gray-700 truncate max-w-[220px]" title="${escapeHtml(cplex.name)}">${escapeHtml(cplex.name)}</span>` : ''}
                            ${theaterNumber === 'all' ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 uppercase border border-indigo-100 dark:border-indigo-800/50">${escapeHtml(formatTheaterLabel(review.theaterNumber))}</span>` : ''}
                            ${review.row ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 uppercase border border-gray-200 dark:border-gray-700">Row ${escapeHtml(review.row)}</span>` : ''}
                            ${review.seat ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 uppercase border border-gray-200 dark:border-gray-700">Seat ${escapeHtml(review.seat)}</span>` : ''}
                            ${theaterNumber === 'all' ? renderFeatureBadges(details.features, true) : ''}
                        </div>
                        <div class="text-xs text-gray-500 mt-1"><span class="font-semibold text-gray-700 dark:text-gray-300">${escapeHtml(review.author || 'Anonymous')}</span> · ${escapeHtml(date)}</div>
                    </div>
                    <div class="flex items-start gap-2 shrink-0">
                        <div class="flex flex-col items-end">
                            <div class="flex items-center">
                                ${Number(review.rating) > 0 ? getStaticStars(Number(review.rating), 'w-4 h-4') : '<span class="text-xs text-gray-400 dark:text-gray-600 font-medium italic">No rating</span>'}
                            </div>
                            ${hasSubRatings ? `
                                <div class="mt-1 flex flex-wrap justify-end gap-2 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                                    ${Number(review.screenRating) > 0 ? `<span>Screen: <span class="text-gray-800 dark:text-gray-200">${Number(review.screenRating)}</span><span class="text-amber-400">★</span></span>` : ''}
                                    ${Number(review.soundRating) > 0 ? `<span>Sound: <span class="text-gray-800 dark:text-gray-200">${Number(review.soundRating)}</span><span class="text-amber-400">★</span></span>` : ''}
                                </div>` : ''}
                        </div>
                        ${reviewMenu}
                    </div>
                </div>
                <p class="text-gray-700 dark:text-gray-300 text-sm leading-relaxed whitespace-pre-line">${escapeHtml(review.text)}</p>
                ${review.movie ? `
                    <div class="mt-2.5 flex items-center text-xs text-gray-500 dark:text-gray-400">
                        <svg class="w-3.5 h-3.5 mr-1.5 text-indigo-500 dark:text-indigo-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"></path></svg>
                        <span>Watched: <span class="font-medium text-gray-700 dark:text-gray-300">${escapeHtml(review.movie)}</span></span>
                    </div>` : ''}
            </div>`;
    }).join('');
    html += `</div>`;
    container.innerHTML = html;
}
