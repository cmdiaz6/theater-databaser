import { DEFAULT_FEATURES, FEATURE_STYLES } from './constants.js';
import { db, doc, updateDoc } from './db.js';
import { data, state } from './state.js';
import { syncUrlHash, populateFeatureDropdown, renderBrowseList } from './browse.js';
import { closeModal, openModal, renderGearMenu, showNotification } from './ui.js';
import {
    escapeHtml,
    formatCineplexOptionLabel,
    formatTheaterLabel,
    getScreenDetails,
    getTheatersForCineplex,
    normalizeKey,
    renderFeatureBadges
} from './utils.js';

export function onScreensCineplexChange(openAddCineplexFn) {
    const select = document.getElementById('screens-cineplex');
    if (!select) return;
    if (select.value === '__add_new__') {
        select.value = state.lastScreensCineplex || '';
        openAddCineplexFn?.('screens');
        return;
    }
    state.lastScreensCineplex = select.value;
    state.lastScreensTheater = 'all';
    populateScreensTheaterDropdown();
    renderScreensView();
}

export function populateScreensTheaterDropdown() {
    const cSelect = document.getElementById('screens-cineplex');
    const tSelect = document.getElementById('screens-theater');
    if (!cSelect || !tSelect) return;

    const cineplexId = cSelect.value;
    if (!cineplexId || cineplexId === '__add_new__') {
        tSelect.innerHTML = '<option value="all">Select a cineplex first...</option>';
        tSelect.disabled = true;
        return;
    }

    const theaters = getTheatersForCineplex(cineplexId);
    const prevVal = state.lastScreensTheater || 'all';

    let html = '<option value="all">All Screens</option>';
    html += '<option value="__add_new__">+ Add new Theater / Screen</option>';
    theaters.forEach(t => {
        html += `<option value="${escapeHtml(t)}">${escapeHtml(formatTheaterLabel(t))}</option>`;
    });
    tSelect.innerHTML = html;
    tSelect.value = (prevVal !== 'all' && theaters.includes(prevVal)) ? prevVal : 'all';
    state.lastScreensTheater = tSelect.value;
    tSelect.disabled = false;
}

export function onScreensTheaterChange(openAddTheaterFn) {
    const tSelect = document.getElementById('screens-theater');
    if (!tSelect) return;
    if (tSelect.value === '__add_new__') {
        tSelect.value = state.lastScreensTheater || 'all';
        openAddTheaterFn?.('screens');
        return;
    }
    state.lastScreensTheater = tSelect.value || 'all';
    renderScreensView();
}

export function renderScreensView() {
    const select = document.getElementById('screens-cineplex');
    const theaterSelect = document.getElementById('screens-theater');
    const container = document.getElementById('screens-content');
    if (!select || !container) return;

    const cineplexId = select.value;
    if (state.currentTab === 'screens') syncUrlHash();

    if (!cineplexId || cineplexId === '__add_new__') {
        container.innerHTML = `<div class="bg-surface rounded-xl border border-line p-10 text-center text-ink-muted text-sm">Select a cineplex to view and edit its screen details.</div>`;
        return;
    }

    populateScreensTheaterDropdown();
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const allTheaters = getTheatersForCineplex(cineplexId);
    const selectedTheater = theaterSelect ? theaterSelect.value : 'all';
    const theaters = (selectedTheater && selectedTheater !== 'all' && selectedTheater !== '__add_new__')
        ? allTheaters.filter(t => t === selectedTheater)
        : allTheaters;
    const cIdEsc = escapeHtml(cineplexId);
    const cNotes = String(cineplex?.notes ?? '').trim();
    const totalCineplexReviews = data.reviews.filter(r => r.cineplexId === cineplexId).length;

    const cineplexMenu = renderGearMenu('screens-cineplex-menu', `
        <button type="button" data-action="edit" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Edit Details</button>
        <button type="button" data-action="merge" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Merge Cineplex</button>
        <button type="button" data-action="delete" data-target="cineplex" data-id1="${cIdEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-soft">Delete Cineplex</button>
    `);

    // Cineplex info block (always shown above Screen info)
    let html = `
        <div class="bg-surface rounded-xl shadow-md border border-line p-4 sm:p-5 space-y-3">
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                    <h3 class="text-lg font-bold text-ink truncate">${escapeHtml(cineplex?.name || 'Cineplex')}</h3>
                    ${cineplex?.address
                        ? `<p class="text-xs text-ink-muted mt-0.5">${escapeHtml(cineplex.address)}</p>`
                        : `<p class="text-xs text-ink-subtle italic mt-0.5">No address listed</p>`}
                    <p class="text-[11px] text-ink-subtle mt-1">${allTheaters.length} screen${allTheaters.length !== 1 ? 's' : ''} · ${totalCineplexReviews} review${totalCineplexReviews !== 1 ? 's' : ''}</p>
                </div>
                <div class="shrink-0">${cineplexMenu}</div>
            </div>
            <div class="pt-3 border-t border-line-subtle">
                <div class="text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">Details</div>
                ${cNotes
                    ? `<p class="text-sm text-ink-body leading-relaxed whitespace-pre-line">${escapeHtml(cNotes)}</p>`
                    : `<button type="button" data-action="edit" data-target="cineplex" data-id1="${cIdEsc}" class="text-xs font-semibold text-accent-text hover:underline">+ Add cineplex details</button>`}
            </div>
        </div>`;

    if (allTheaters.length === 0) {
        html += `<div class="bg-surface rounded-xl border border-line p-10 text-center text-ink-muted text-sm">No screens added for ${escapeHtml(cineplex?.name || 'this cineplex')} yet. Pick <strong>+ Add new Theater / Screen</strong> in the Screen dropdown above to start.</div>`;
        container.innerHTML = html;
        return;
    }

    html += `<div class="bg-surface rounded-xl shadow-md border border-line">`;
    html += theaters.map((t, idx) => {
        const details = getScreenDetails(cineplexId, t);
        const count = data.reviews.filter(r => r.cineplexId === cineplexId && r.theaterNumber === t).length;
        const tValEsc = escapeHtml(t);
        const screenMenu = renderGearMenu(`screen-manage-menu-${idx}`, `
            <button type="button" data-action="edit-details" data-target="screen" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Edit Details</button>
            <button type="button" data-action="rename" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Rename</button>
            <button type="button" data-action="merge" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink-body hover:bg-surface-alt">Merge Screen</button>
            <button type="button" data-action="delete" data-target="theater" data-id1="${cIdEsc}" data-id2="${tValEsc}" class="w-full text-left px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-soft">Delete Screen</button>
        `);
        return `
            <div class="p-4 sm:p-5 flex items-start justify-between gap-3 ${idx !== theaters.length - 1 ? 'border-b border-line-subtle' : ''}">
                <div class="min-w-0">
                    <div class="flex items-center flex-wrap gap-2">
                        <span class="font-bold text-ink">${escapeHtml(formatTheaterLabel(t))}</span>
                        ${details.features.length > 0 ? renderFeatureBadges(details.features) : `<span class="text-xs text-ink-subtle italic">No tags yet</span>`}
                    </div>
                    ${details.notes ? `<p class="text-xs text-ink-muted mt-1 whitespace-pre-line">${escapeHtml(details.notes)}</p>` : ''}
                    <p class="text-[11px] text-ink-subtle mt-1">${count} review${count !== 1 ? 's' : ''}</p>
                </div>
                <div class="shrink-0">${screenMenu}</div>
            </div>`;
    }).join('');
    html += `</div>`;
    container.innerHTML = html;
}

export function openScreenDetailsModal(cineplexId, theaterName) {
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    if (!cineplex) return;
    const details = getScreenDetails(cineplexId, theaterName);

    document.getElementById('screen-details-cineplex-id').value = cineplexId;
    document.getElementById('screen-details-theater-name').value = theaterName;
    document.getElementById('screen-details-title').textContent = formatTheaterLabel(theaterName);
    document.getElementById('screen-details-subtitle').textContent = formatCineplexOptionLabel(cineplex);
    document.getElementById('screen-details-notes').value = details.notes;
    document.getElementById('screen-custom-feature').value = '';

    state.editScreenFeatures = [...details.features];
    renderScreenFeaturesEditor();
    openModal('screen-details-modal');
}

export function renderScreenFeaturesEditor() {
    const checklist = document.getElementById('screen-features-checklist');
    const customList = document.getElementById('screen-custom-features-list');
    const selectedKeys = new Set(state.editScreenFeatures.map(f => normalizeKey(f)));
    const defaultKeys = new Set(DEFAULT_FEATURES.map(f => normalizeKey(f)));

    checklist.innerHTML = '';
    DEFAULT_FEATURES.forEach(feat => {
        const key = normalizeKey(feat);
        const isSelected = selectedKeys.has(key);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = isSelected
            ? `px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${FEATURE_STYLES[key] || 'bg-accent/20 text-indigo-300 border-indigo-500/50'} ring-2 ring-accent`
            : 'px-3 py-1.5 rounded-lg border text-xs font-semibold border-line-strong text-ink-muted bg-input hover:bg-surface-alt transition-colors';
        btn.textContent = (isSelected ? '✓ ' : '') + feat;
        btn.addEventListener('click', () => toggleScreenFeature(feat));
        checklist.appendChild(btn);
    });

    const customTags = state.editScreenFeatures.filter(f => !defaultKeys.has(normalizeKey(f)));
    customList.innerHTML = '';
    customTags.forEach(tag => {
        const chip = document.createElement('span');
        chip.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold bg-slate-600/15 text-slate-700 dark:text-slate-300 border-slate-500/40';
        const labelSpan = document.createElement('span');
        labelSpan.textContent = tag;
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'ml-0.5 text-slate-500 hover:text-danger-text font-bold';
        removeBtn.textContent = '×';
        removeBtn.setAttribute('aria-label', `Remove ${tag}`);
        removeBtn.addEventListener('click', () => toggleScreenFeature(tag));
        chip.appendChild(labelSpan);
        chip.appendChild(removeBtn);
        customList.appendChild(chip);
    });
}

export function toggleScreenFeature(tag) {
    const key = normalizeKey(tag);
    const exists = state.editScreenFeatures.some(f => normalizeKey(f) === key);
    state.editScreenFeatures = exists
        ? state.editScreenFeatures.filter(f => normalizeKey(f) !== key)
        : [...state.editScreenFeatures, tag.trim()];
    renderScreenFeaturesEditor();
}

export function addCustomFeatureTag() {
    const input = document.getElementById('screen-custom-feature');
    const tag = input.value.trim();
    if (!tag) return;
    const key = normalizeKey(tag);
    if (!state.editScreenFeatures.some(f => normalizeKey(f) === key)) {
        const matchingDefault = DEFAULT_FEATURES.find(f => normalizeKey(f) === key);
        state.editScreenFeatures = [...state.editScreenFeatures, matchingDefault || tag];
    }
    input.value = '';
    renderScreenFeaturesEditor();
}

export async function submitScreenDetails(e) {
    e.preventDefault();
    const cineplexId = document.getElementById('screen-details-cineplex-id').value;
    const theaterName = document.getElementById('screen-details-theater-name').value;
    const notes = document.getElementById('screen-details-notes').value.trim();
    const features = [...state.editScreenFeatures];
    if (!cineplexId || !theaterName) return;

    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const nextDetails = { ...(cineplex?.screenDetails && typeof cineplex.screenDetails === 'object' ? cineplex.screenDetails : {}) };
    if (features.length === 0 && !notes) {
        delete nextDetails[theaterName];
    } else {
        nextDetails[theaterName] = { features, notes };
    }

    try {
        await updateDoc(doc(db, 'cineplexes', cineplexId), { screenDetails: nextDetails });
        if (cineplex) cineplex.screenDetails = nextDetails;
        populateFeatureDropdown();
        if (state.currentTab === 'browse') renderBrowseList();
        if (state.currentTab === 'screens') renderScreensView();
        closeModal('screen-details-modal');
        showNotification('Screen details saved!', 'success');
    } catch (error) {
        console.error("Error saving screen details:", error);
        showNotification('Failed to save screen details', 'error');
    }
}

export function exportJsonBackup() {
    const payload = {
        exportedAt: new Date().toISOString(),
        cineplexes: data.cineplexes,
        reviews: data.reviews
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `theater-database-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showNotification(`Exported ${data.cineplexes.length} cineplexes & ${data.reviews.length} reviews`, 'success');
}
