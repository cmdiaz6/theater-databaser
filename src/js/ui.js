import { STAR_PATH } from './constants.js';
import { state } from './state.js';
import { escapeHtml } from './utils.js';

export function toggleTheme() {
    const html = document.documentElement;
    if (html.classList.contains('dark')) {
        html.classList.remove('dark');
        localStorage.theme = 'light';
        state.isDark = false;
    } else {
        html.classList.add('dark');
        localStorage.theme = 'dark';
        state.isDark = true;
    }
}

export function openModal(id) {
    document.getElementById(id)?.classList.remove('hidden');
}

export function closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
}

export function showNotification(msg, type = 'success') {
    const notif = document.getElementById('notification');
    if (!notif) return;
    notif.textContent = msg;
    notif.className = `fixed top-20 left-1/2 transform -translate-x-1/2 z-[70] px-5 py-3 rounded-lg shadow-xl text-sm font-bold text-white transition-all duration-300 ${type === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`;
    notif.classList.remove('hidden', 'opacity-0', '-translate-y-4');
    setTimeout(() => {
        notif.classList.add('opacity-0', '-translate-y-4');
        setTimeout(() => notif.classList.add('hidden'), 300);
    }, 3000);
}

export function toggleMenu(menuId) {
    const target = document.getElementById(menuId);
    if (!target) return;
    const wasHidden = target.classList.contains('hidden');
    closeAllMenus();
    if (wasHidden) target.classList.remove('hidden');
}

export function closeAllMenus() {
    document.querySelectorAll('[data-dropdown-menu]').forEach(el => el.classList.add('hidden'));
}

export function renderGearMenu(menuId, itemsHtml) {
    const idEsc = escapeHtml(menuId);
    return `
        <div class="relative inline-block text-left" data-menu-wrap>
            <button type="button" data-toggle-menu="${idEsc}" aria-label="Manage" title="Manage" class="p-1.5 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-200/70 dark:hover:bg-gray-700/70 hover:text-gray-800 dark:hover:text-gray-200 transition-colors">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            </button>
            <div id="${idEsc}" data-dropdown-menu class="hidden absolute right-0 mt-1 w-40 rounded-lg shadow-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 py-1 z-30">
                ${itemsHtml}
            </div>
        </div>`;
}

export function renderStarSelector(containerId, currentRating, field, mode, sizeClass = 'w-7 h-7') {
    const container = document.getElementById(containerId);
    if (!container) return;

    const clearBtnId = mode === 'rate' ? `clear-star-${field}` : `clear-edit-${field}`;
    const clearBtn = document.getElementById(clearBtnId);
    if (clearBtn) clearBtn.classList.toggle('hidden', currentRating === 0);

    container.innerHTML = '';
    const stars = [];

    const paint = (value) => {
        stars.forEach((svg, idx) => {
            const filled = idx + 1 <= value;
            svg.setAttribute('fill', filled ? 'currentColor' : 'none');
            svg.classList.toggle('text-amber-400', filled);
            svg.classList.toggle('text-gray-400', !filled);
            svg.classList.toggle('dark:text-gray-600', !filled);
        });
    };

    for (let i = 1; i <= 5; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', `${i} star${i > 1 ? 's' : ''}`);
        btn.className = 'focus:outline-none transition-transform hover:scale-110';

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('class', `${sizeClass} cursor-pointer transition-colors duration-150`);
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('d', STAR_PATH);
        svg.appendChild(path);
        btn.appendChild(svg);

        btn.addEventListener('mouseenter', () => paint(i));
        btn.addEventListener('click', () => {
            if (mode === 'rate') setRating(field, i);
            else setEditRating(field, i);
        });

        stars.push(svg);
        container.appendChild(btn);
    }

    container.onmouseleave = () => paint(currentRating);
    paint(currentRating);
}

export function renderAllStarSelectors() {
    const sz = 'w-4 h-4 min-[420px]:w-5 min-[420px]:h-5 sm:w-7 sm:h-7';
    renderStarSelector('star-selector-overall', state.ratings.overall, 'overall', 'rate', sz);
    renderStarSelector('star-selector-screen', state.ratings.screen, 'screen', 'rate', sz);
    renderStarSelector('star-selector-sound', state.ratings.sound, 'sound', 'rate', sz);
}

export function setRating(field, val) {
    state.ratings[field] = val;
    renderStarSelector(`star-selector-${field}`, val, field, 'rate', 'w-4 h-4 min-[420px]:w-5 min-[420px]:h-5 sm:w-7 sm:h-7');
}

export function setEditRating(field, val) {
    state.editRatings[field] = val;
    renderStarSelector(`edit-star-${field}`, val, field, 'edit', 'w-6 h-6');
}
