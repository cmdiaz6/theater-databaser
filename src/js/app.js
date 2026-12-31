import { STORAGE_KEYS } from './constants.js';
import { collection, db, onSnapshot } from './db.js';
import { data, state } from './state.js';
import {
    closeAllCineplexPickers,
    hasOpenCineplexPicker,
    initCineplexPicker,
    syncAllCineplexPickers
} from './cineplex-picker.js';
import {
    applyAdvancedBrowseUI,
    applyUrlFilterState,
    copyShareLink,
    onBrowseCineplexChange,
    onBrowseDateChange,
    onBrowseTheaterChange,
    populateAuthorDropdown,
    populateFeatureDropdown,
    readUrlHash,
    renderBrowseList,
    resetBrowseFilters,
    syncUrlHash,
    toggleAdvancedBrowse
} from './browse.js';
import {
    addCustomFeatureTag,
    exportJsonBackup,
    onScreensCineplexChange,
    onScreensTheaterChange,
    renderScreensView,
    submitScreenDetails
} from './screens.js';
import {
    cancelConfirm,
    clearCineplexDupWarning,
    executeConfirmedDelete,
    forceSubmitNewCineplex,
    onEditCineplexChange,
    onMergeSelectChange,
    openAddCineplexModal,
    openAddTheaterModal,
    registerModalHooks,
    requestProtectedAction,
    submitAuth,
    submitEdit,
    submitEditCineplex,
    submitMergeCineplex,
    submitNewCineplex,
    submitNewTheater,
    submitRating,
    submitRenameTheater,
    useExistingCineplexFromWarning
} from './modals.js';
import {
    closeAllMenus,
    closeModal,
    openModal,
    renderAllStarSelectors,
    setEditRating,
    setRating,
    toggleMenu,
    toggleTheme
} from './ui.js';
import { escapeHtml, formatCineplexOptionLabel, formatTheaterLabel, getTheatersForCineplex } from './utils.js';

function populateCineplexDropdowns() {
    const rateSelect = document.getElementById('rate-cineplex');
    const browseSelect = document.getElementById('browse-cineplex');
    const screensSelect = document.getElementById('screens-cineplex');
    const sorted = [...data.cineplexes].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    let rateHtml = '<option value="" disabled selected>Select a Cineplex...</option><option value="__add_new__">+ Add new Cineplex</option>';
    let browseHtml = '<option value="all">All Cineplexes</option>';
    let screensHtml = '<option value="" disabled selected>Select a Cineplex...</option><option value="__add_new__">+ Add new Cineplex</option>';
    sorted.forEach(c => {
        const label = escapeHtml(formatCineplexOptionLabel(c));
        const opt = `<option value="${escapeHtml(c.id)}">${label}</option>`;
        rateHtml += opt;
        browseHtml += opt;
        screensHtml += opt;
    });

    const prevRate = state.pendingSelectCineplexId || rateSelect.value;
    const prevBrowse = browseSelect.value;
    const prevScreens = screensSelect ? screensSelect.value : '';

    rateSelect.innerHTML = rateHtml;
    browseSelect.innerHTML = browseHtml;
    if (screensSelect) screensSelect.innerHTML = screensHtml;

    if (prevRate && sorted.some(c => c.id === prevRate)) {
        rateSelect.value = prevRate;
        if (state.pendingSelectCineplexId === prevRate) state.pendingSelectCineplexId = null;
    }
    if (prevBrowse && (prevBrowse === 'all' || sorted.some(c => c.id === prevBrowse))) {
        browseSelect.value = prevBrowse;
    }
    if (screensSelect && prevScreens && sorted.some(c => c.id === prevScreens)) {
        screensSelect.value = prevScreens;
    }
    syncAllCineplexPickers();
}

function onRateCineplexChange() {
    const rateSelect = document.getElementById('rate-cineplex');
    if (rateSelect.value === '__add_new__') {
        rateSelect.value = state.lastRateCineplex || '';
        syncAllCineplexPickers();
        openAddCineplexModal('rate');
        return;
    }

    const cineplexId = rateSelect.value;
    state.lastRateCineplex = cineplexId;
    if (cineplexId) localStorage.setItem(STORAGE_KEYS.lastCineplex, cineplexId);
    const theaterSelect = document.getElementById('rate-theater');

    if (!cineplexId) {
        theaterSelect.innerHTML = '<option value="" disabled selected>Select a cineplex first...</option>';
        theaterSelect.disabled = true;
        state.lastRateTheater = '';
        onRateTheaterChange();
        return;
    }

    const theaters = getTheatersForCineplex(cineplexId);
    const prevVal = (state.pendingSelectTheater && state.addTheaterTarget === 'rate')
        ? state.pendingSelectTheater
        : theaterSelect.value;

    let html = theaters.length === 0
        ? '<option value="" disabled selected>Select or add a Theater...</option>'
        : '<option value="" disabled selected>Select a Theater / Screen...</option>';
    html += '<option value="__add_new__">+ Add new Theater / Screen</option>';
    theaters.forEach(t => {
        html += `<option value="${escapeHtml(t)}">${escapeHtml(formatTheaterLabel(t))}</option>`;
    });
    theaterSelect.innerHTML = html;

    if (prevVal && prevVal !== '__add_new__' && theaters.includes(prevVal)) {
        theaterSelect.value = prevVal;
        if (state.pendingSelectTheater === prevVal && state.addTheaterTarget === 'rate') {
            state.pendingSelectTheater = null;
        }
    } else {
        theaterSelect.value = '';
    }
    theaterSelect.disabled = false;
    state.lastRateTheater = theaterSelect.value;
    onRateTheaterChange();
}

function onRateTheaterChange() {
    const cineplexId = document.getElementById('rate-cineplex').value;
    const theaterSelect = document.getElementById('rate-theater');
    if (theaterSelect.value === '__add_new__') {
        theaterSelect.value = state.lastRateTheater || '';
        openAddTheaterModal('rate');
        return;
    }

    state.lastRateTheater = theaterSelect.value;
    const canEnterSeat = Boolean(cineplexId && cineplexId !== '__add_new__' && theaterSelect.value && theaterSelect.value !== '__add_new__');
    const rowInput = document.getElementById('seat-row');
    const seatInput = document.getElementById('seat-number');
    if (rowInput) rowInput.disabled = !canEnterSeat;
    if (seatInput) seatInput.disabled = !canEnterSeat;
}

function switchTab(tab, updateHash = true) {
    state.currentTab = tab;
    closeAllMenus();
    closeAllCineplexPickers();
    const activeCls = 'px-3 py-2 rounded-md text-sm font-medium transition-colors bg-accent text-white shadow-inner';
    const inactiveCls = 'px-3 py-2 rounded-md text-sm font-medium transition-colors text-ink-body hover:bg-surface-alt hover:text-ink cursor-pointer';

    document.getElementById('nav-rate').className = tab === 'rate' ? activeCls : inactiveCls;
    document.getElementById('nav-browse').className = tab === 'browse' ? activeCls : inactiveCls;
    document.getElementById('nav-screens').className = tab === 'screens' ? activeCls : inactiveCls;

    document.getElementById('view-rate').classList.toggle('hidden', tab !== 'rate');
    document.getElementById('view-browse').classList.toggle('hidden', tab !== 'browse');
    document.getElementById('view-screens').classList.toggle('hidden', tab !== 'screens');
    document.getElementById('view-about').classList.toggle('hidden', tab !== 'about');

    // Flag before rendering so Browse/Screen Details pushes one clean history entry
    if (updateHash) state.pendingHashPush = true;

    if (tab === 'rate') onRateCineplexChange();
    else if (tab === 'browse') onBrowseCineplexChange();
    else if (tab === 'screens') renderScreensView();

    if (updateHash && (tab === 'rate' || tab === 'about')) syncUrlHash({ push: true });
}

function handlePopState() {
    const hashState = readUrlHash();
    const tab = (hashState?.view && ['rate', 'browse', 'screens', 'about'].includes(hashState.view))
        ? hashState.view
        : 'rate';

    closeAllMenus();
    closeAllCineplexPickers();

    if (tab === 'browse') {
        // Reset first so going Back clears deeper screen/row/advanced filters
        document.getElementById('browse-cineplex').value = 'all';
        document.getElementById('browse-theater').value = 'all';
        document.getElementById('browse-row').value = 'all';
        document.getElementById('browse-author').value = 'all';
        document.getElementById('browse-feature').value = 'all';
        document.getElementById('browse-date').value = 'all';
        document.getElementById('browse-date-from').value = '';
        document.getElementById('browse-date-to').value = '';
        state.theaterSort = 'default';
        state.pendingBrowseTheater = null;
        state.pendingBrowseRow = null;

        if (hashState) {
            state.urlFilterState = { ...hashState };
            if (hashState.author || hashState.feature || hashState.date) {
                state.advancedBrowse = true;
                document.getElementById('browse-advanced-toggle').checked = true;
            }
            if (hashState.sort && ['default', 'overall', 'reviews', 'screen', 'sound'].includes(hashState.sort)) {
                state.theaterSort = hashState.sort;
            }
            applyAdvancedBrowseUI();
            applyUrlFilterState();
        } else {
            onBrowseDateChange(false);
        }
        syncAllCineplexPickers();
    } else if (tab === 'screens') {
        if (hashState?.cineplex) {
            state.urlFilterState = { ...hashState };
            state.lastScreensTheater = hashState.screen || 'all';
            applyUrlFilterState();
        } else {
            document.getElementById('screens-cineplex').value = '';
            state.lastScreensCineplex = '';
            state.lastScreensTheater = 'all';
            syncAllCineplexPickers();
        }
    }

    state.pendingHashPush = false;
    switchTab(tab, false);
}

function openScreenDetailsFor(cineplexId, theater = 'all') {
    if (!cineplexId) return;
    document.getElementById('screens-cineplex').value = cineplexId;
    state.lastScreensCineplex = cineplexId;
    state.lastScreensTheater = theater || 'all';
    syncAllCineplexPickers();
    switchTab('screens');
}

function startListeners() {
    onSnapshot(collection(db, 'cineplexes'), (snapshot) => {
        data.cineplexes = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        state.cineplexesLoaded = true;
        populateCineplexDropdowns();
        populateFeatureDropdown();
        applyUrlFilterState();
        onRateCineplexChange();
        if (state.currentTab === 'browse') onBrowseCineplexChange();
        if (state.currentTab === 'screens') renderScreensView();
    }, (error) => console.error("Error fetching cineplexes:", error));

    onSnapshot(collection(db, 'reviews'), (snapshot) => {
        data.reviews = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        state.reviewsLoaded = true;
        data.reviews.sort((a, b) => new Date(b.date) - new Date(a.date));
        populateAuthorDropdown();
        applyUrlFilterState();
        onRateCineplexChange();
        if (state.currentTab === 'browse') onBrowseCineplexChange();
        if (state.currentTab === 'screens') renderScreensView();
    }, (error) => console.error("Error fetching reviews:", error));
}

function init() {
    registerModalHooks({ populateCineplexDropdowns, onRateCineplexChange, onRateTheaterChange });

    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    if (savedTheme === 'light' || (!savedTheme && window.matchMedia('(prefers-color-scheme: light)').matches)) {
        document.documentElement.classList.remove('dark');
        state.isDark = false;
    }

    // Upgrade Cineplex selects to searchable dropdowns with lighter address text
    initCineplexPicker('rate-cineplex', { placeholder: 'Select a Cineplex...', includeAddNew: true });
    initCineplexPicker('browse-cineplex', { placeholder: 'All Cineplexes', includeAllOption: true, compact: true });
    initCineplexPicker('screens-cineplex', { placeholder: 'Select a Cineplex...', includeAddNew: true });
    initCineplexPicker('edit-cineplex', { placeholder: 'Select a Cineplex...' });

    const lastAuthor = localStorage.getItem(STORAGE_KEYS.lastAuthor);
    if (lastAuthor) document.getElementById('author-name').value = lastAuthor;

    const lastCineplex = localStorage.getItem(STORAGE_KEYS.lastCineplex);
    if (lastCineplex) state.pendingSelectCineplexId = lastCineplex;

    const hashState = readUrlHash();
    if (hashState) {
        state.urlFilterState = hashState;
        if (hashState.author || hashState.feature || hashState.date) {
            state.advancedBrowse = true;
            document.getElementById('browse-advanced-toggle').checked = true;
            applyAdvancedBrowseUI();
        }
        if (hashState.sort && ['default', 'overall', 'reviews', 'screen', 'sound'].includes(hashState.sort)) {
            state.theaterSort = hashState.sort;
        }
    } else if (localStorage.getItem(STORAGE_KEYS.advancedBrowse) === 'true') {
        state.advancedBrowse = true;
        document.getElementById('browse-advanced-toggle').checked = true;
        applyAdvancedBrowseUI();
    }

    renderAllStarSelectors();
    const initialTab = (hashState?.view && ['rate', 'browse', 'screens', 'about'].includes(hashState.view))
        ? hashState.view
        : 'rate';
    switchTab(initialTab, false);

    // Close open menus and pickers when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('[data-menu-wrap]')) closeAllMenus();
        if (!e.target.closest('[data-cineplex-picker]')) closeAllCineplexPickers();
    });

    // Delegated click listener for Browse actions
    document.getElementById('browse-content').addEventListener('click', (e) => {
        const menuToggle = e.target.closest('[data-toggle-menu]');
        if (menuToggle) {
            e.stopPropagation();
            const el = document.getElementById(menuToggle.dataset.toggleMenu);
            if (!el) return;
            const wasHidden = el.classList.contains('hidden');
            closeAllMenus();
            if (wasHidden) el.classList.remove('hidden');
            return;
        }
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const { action, target, id1, id2, value } = btn.dataset;
        closeAllMenus();
        if (action === 'filter-theater') {
            state.pendingHashPush = true;
            document.getElementById('browse-theater').value = value;
            onBrowseTheaterChange(false);
        } else if (action === 'filter-row') {
            state.pendingHashPush = true;
            document.getElementById('browse-row').value = value;
            renderBrowseList();
        } else if (action === 'sort-theaters') {
            state.theaterSort = value;
            renderBrowseList();
        } else if (action === 'open-screen-details') {
            openScreenDetailsFor(id1, id2);
        } else {
            requestProtectedAction(action, target, id1, id2);
        }
    });

    // Delegated click listener for Screens tab actions
    document.getElementById('screens-content').addEventListener('click', (e) => {
        const menuToggle = e.target.closest('[data-toggle-menu]');
        if (menuToggle) {
            e.stopPropagation();
            toggleMenu(menuToggle.dataset.toggleMenu);
            return;
        }
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const { action, target, id1, id2 } = btn.dataset;
        closeAllMenus();
        requestProtectedAction(action, target, id1, id2);
    });

    // Escape closes top-most picker, menu, or modal
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (hasOpenCineplexPicker()) {
            closeAllCineplexPickers();
            return;
        }
        const openMenu = document.querySelector('[data-dropdown-menu]:not(.hidden)');
        if (openMenu) {
            closeAllMenus();
            return;
        }
        const modalIds = [
            'add-theater-modal',
            'confirm-modal',
            'auth-modal',
            'screen-details-modal',
            'edit-modal',
            'merge-cineplex-modal',
            'rename-theater-modal',
            'edit-cineplex-modal',
            'add-modal'
        ];
        for (const id of modalIds) {
            const el = document.getElementById(id);
            if (el && !el.classList.contains('hidden')) {
                if (id === 'confirm-modal') cancelConfirm();
                else closeModal(id);
                break;
            }
        }
    });

    window.addEventListener('popstate', handlePopState);
    startListeners();
}

window.app = {
    switchTab,
    toggleTheme,
    toggleMenu,
    closeAllMenus,
    openModal,
    closeModal,
    setRating,
    setEditRating,
    onRateCineplexChange,
    onRateTheaterChange,
    onBrowseCineplexChange,
    onBrowseTheaterChange,
    onBrowseDateChange,
    toggleAdvancedBrowse,
    resetBrowseFilters,
    copyShareLink,
    renderBrowseList,
    onScreensCineplexChange: () => onScreensCineplexChange(openAddCineplexModal),
    onScreensTheaterChange: () => onScreensTheaterChange(openAddTheaterModal),
    renderScreensView,
    exportJsonBackup,
    submitRating,
    openAddCineplexModal,
    clearCineplexDupWarning,
    useExistingCineplexFromWarning,
    forceSubmitNewCineplex,
    submitNewCineplex,
    openAddTheaterModal,
    submitNewTheater,
    requestProtectedAction,
    submitAuth,
    cancelConfirm,
    executeConfirmedDelete,
    submitEditCineplex,
    submitMergeCineplex,
    onMergeSelectChange,
    submitRenameTheater,
    onEditCineplexChange,
    submitEdit,
    addCustomFeatureTag,
    submitScreenDetails
};

window.addEventListener('DOMContentLoaded', init);
