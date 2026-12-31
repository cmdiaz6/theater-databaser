import { APP_CONFIG, DATE_FILTER_DAYS, DEFAULT_FEATURES, FEATURE_STYLES, STAR_PATH } from './constants.js';
import { data } from './state.js';

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function normalizeKey(str) {
    return String(str ?? '').trim().toLowerCase();
}

export function normalizeAddress(str) {
    return String(str ?? '')
        .trim()
        .toLowerCase()
        .replace(/[.,#]/g, '')
        .replace(/\s+/g, ' ');
}

export function formatCineplexOptionLabel(c) {
    if (!c) return '';
    const name = String(c.name ?? '').trim();
    const address = String(c.address ?? '').trim();
    return address ? `${name} — ${address}` : name;
}

export function formatTheaterLabel(name) {
    const trimmed = String(name ?? '').trim();
    return /^\d+$/.test(trimmed) ? `Screen ${trimmed}` : trimmed;
}

export function getTheatersForCineplex(cineplexId) {
    if (!cineplexId || cineplexId === 'all') return [];
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const saved = Array.isArray(cineplex?.theaters) ? cineplex.theaters : [];
    const fromReviews = data.reviews
        .filter(r => r.cineplexId === cineplexId && r.theaterNumber)
        .map(r => r.theaterNumber.trim());
    return [...new Set([...saved.map(t => String(t).trim()).filter(Boolean), ...fromReviews])]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

export function getRowsForTheater(cineplexId, theaterNumber) {
    const map = new Map();
    data.reviews
        .filter(r => r.cineplexId === cineplexId && r.theaterNumber === theaterNumber && r.row && r.row.trim())
        .forEach(r => {
            const trimmed = r.row.trim();
            const key = normalizeKey(trimmed);
            if (!map.has(key)) map.set(key, trimmed);
        });
    return [...map.entries()]
        .map(([key, label]) => ({ key, label }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
}

export function getScreenDetails(cineplexId, theaterNumber) {
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const raw = cineplex?.screenDetails?.[theaterNumber];
    if (!raw || typeof raw !== 'object') return { features: [], notes: '' };
    const features = Array.isArray(raw.features)
        ? raw.features.map(f => String(f).trim()).filter(Boolean)
        : [];
    return { features, notes: String(raw.notes ?? '').trim() };
}

export function mergeScreenDetailsEntry(existing, incoming) {
    if (!existing) return incoming;
    if (!incoming) return existing;
    const featureMap = new Map();
    [...(existing.features || []), ...(incoming.features || [])].forEach(f => {
        const trimmed = String(f).trim();
        if (trimmed && !featureMap.has(normalizeKey(trimmed))) {
            featureMap.set(normalizeKey(trimmed), trimmed);
        }
    });
    const mergedNotes = [existing.notes, incoming.notes]
        .map(n => String(n ?? '').trim())
        .filter((n, i, arr) => n && arr.indexOf(n) === i)
        .join(' | ');
    return { features: [...featureMap.values()], notes: mergedNotes };
}

export function getAllFeatureTags() {
    const map = new Map();
    DEFAULT_FEATURES.forEach(f => map.set(normalizeKey(f), f));
    data.cineplexes.forEach(c => {
        if (!c.screenDetails || typeof c.screenDetails !== 'object') return;
        Object.values(c.screenDetails).forEach(det => {
            if (!Array.isArray(det?.features)) return;
            det.features.forEach(f => {
                const trimmed = String(f).trim();
                if (!trimmed) return;
                const key = normalizeKey(trimmed);
                if (!map.has(key)) map.set(key, trimmed);
            });
        });
    });
    return [...map.values()];
}

export function screenHasFeature(cineplexId, theaterNumber, featureKey) {
    if (!featureKey || featureKey === 'all') return true;
    const { features } = getScreenDetails(cineplexId, theaterNumber);
    return features.some(f => normalizeKey(f) === featureKey);
}

export function renderFeatureBadges(features, compact = false) {
    if (!Array.isArray(features) || features.length === 0) return '';
    const sizeCls = compact
        ? 'px-1.5 py-0.5 text-[9px]'
        : 'px-2 py-0.5 text-[10px]';
    return features.map(f => {
        const key = normalizeKey(f);
        const style = FEATURE_STYLES[key] || 'bg-slate-600/15 text-slate-700 dark:text-slate-300 border-slate-500/40';
        return `<span class="inline-flex items-center rounded border font-bold tracking-wide uppercase ${sizeCls} ${style}">${escapeHtml(f)}</span>`;
    }).join('');
}

export function findDuplicateCineplex(name, address, excludeId = null) {
    const normName = normalizeKey(name);
    const normAddr = normalizeAddress(address);
    const candidates = data.cineplexes.filter(c => c.id !== excludeId);

    const exactMatch = candidates.find(c =>
        normalizeKey(c.name) === normName &&
        normalizeAddress(c.address) === normAddr
    );
    if (exactMatch) return { kind: 'exact', existing: exactMatch };

    if (normAddr) {
        const addrMatch = candidates.find(c => normalizeAddress(c.address) === normAddr);
        if (addrMatch) return { kind: 'address', existing: addrMatch };
    }

    const nameMatch = candidates.find(c => normalizeKey(c.name) === normName);
    if (nameMatch) return { kind: 'name', existing: nameMatch };

    return null;
}

export function computeCategoryStats(reviews) {
    const calc = (field) => {
        const valid = reviews.filter(r => Number(r[field]) > 0);
        if (!valid.length) return { avg: 'N/A', count: 0 };
        const sum = valid.reduce((acc, r) => acc + Number(r[field]), 0);
        return { avg: (sum / valid.length).toFixed(1), count: valid.length };
    };
    return {
        overall: calc('rating'),
        screen: calc('screenRating'),
        sound: calc('soundRating'),
        totalReviews: reviews.length
    };
}

export function sortTheaterRows(rows, sortKey = 'default') {
    const copy = [...rows];
    const numOrNeg = (val) => (val === 'N/A' || val === undefined || val === null) ? -1 : Number(val);
    const byName = (a, b) => a.theater.localeCompare(b.theater, undefined, { numeric: true, sensitivity: 'base' });
    if (sortKey === 'overall') {
        return copy.sort((a, b) => (numOrNeg(b.stats.overall.avg) - numOrNeg(a.stats.overall.avg)) || (b.stats.overall.count - a.stats.overall.count) || byName(a, b));
    }
    if (sortKey === 'reviews') {
        return copy.sort((a, b) => (b.stats.totalReviews - a.stats.totalReviews) || (numOrNeg(b.stats.overall.avg) - numOrNeg(a.stats.overall.avg)) || byName(a, b));
    }
    if (sortKey === 'screen') {
        return copy.sort((a, b) => (numOrNeg(b.stats.screen.avg) - numOrNeg(a.stats.screen.avg)) || (b.stats.screen.count - a.stats.screen.count) || byName(a, b));
    }
    if (sortKey === 'sound') {
        return copy.sort((a, b) => (numOrNeg(b.stats.sound.avg) - numOrNeg(a.stats.sound.avg)) || (b.stats.sound.count - a.stats.sound.count) || byName(a, b));
    }
    return copy.sort(byName);
}

export function getStaticStars(rating, sizeClass = 'w-4 h-4') {
    let html = '<div class="flex">';
    for (let i = 1; i <= APP_CONFIG.maxStars; i++) {
        const isFilled = i <= rating;
        const fillAttr = isFilled ? 'currentColor' : 'none';
        const colorClass = isFilled ? 'text-star' : 'text-ink-subtle';
        html += `<svg class="${sizeClass} ${colorClass}" fill="${fillAttr}" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${STAR_PATH}"></path></svg>`;
    }
    return html + '</div>';
}

export function isoToLocalDateInput(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function localDateInputToIso(dateStr, fallbackIso) {
    const match = String(dateStr ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return fallbackIso || new Date().toISOString();
    const [, y, m, day] = match;
    const orig = fallbackIso ? new Date(fallbackIso) : null;
    const hasOrig = orig && !Number.isNaN(orig.getTime());
    const localDate = new Date(
        Number(y),
        Number(m) - 1,
        Number(day),
        hasOrig ? orig.getHours() : 12,
        hasOrig ? orig.getMinutes() : 0,
        hasOrig ? orig.getSeconds() : 0,
        hasOrig ? orig.getMilliseconds() : 0
    );
    return localDate.toISOString();
}

export function matchesDateFilter(isoStr, dateFilter, fromStr, toStr, nowMs = Date.now()) {
    if (!dateFilter || dateFilter === 'all') return true;
    const ts = new Date(isoStr).getTime();
    if (Number.isNaN(ts)) return false;

    if (DATE_FILTER_DAYS[dateFilter]) {
        return ts >= nowMs - DATE_FILTER_DAYS[dateFilter] * 24 * 60 * 60 * 1000;
    }

    if (dateFilter === 'custom') {
        if (fromStr) {
            const fm = String(fromStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (fm) {
                const start = new Date(Number(fm[1]), Number(fm[2]) - 1, Number(fm[3]), 0, 0, 0, 0).getTime();
                if (ts < start) return false;
            }
        }
        if (toStr) {
            const tm = String(toStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (tm) {
                const end = new Date(Number(tm[1]), Number(tm[2]) - 1, Number(tm[3]), 23, 59, 59, 999).getTime();
                if (ts > end) return false;
            }
        }
        return true;
    }

    return true;
}
