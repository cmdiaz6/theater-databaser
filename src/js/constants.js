// =====================================================================
// APP SETTINGS — Common knobs & defaults in one easy-to-edit file!
// =====================================================================

export const APP_CONFIG = {
    maxStars: 5,
    batchChunkSize: 400
};

export const STORAGE_KEYS = {
    theme: 'theme',
    lastAuthor: 'theaterTrackerAuthor',
    lastCineplex: 'theaterTrackerLastCineplex',
    advancedBrowse: 'theaterTrackerAdvancedBrowse'
};

export const DATE_FILTER_DAYS = {
    day: 1,
    week: 7,
    month: 30,
    year: 365
};

export const STAR_PATH =
    "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z";

export const DEFAULT_FEATURES = [
    'IMAX',
    'Cinemark XD',
    'ScreenX',
    'D-BOX',
    'Dolby Atmos',
    'RealD 3D'
];

// Format badge colors (kept separate from the main theme in styles.css)
export const FEATURE_STYLES = {
    'imax': 'bg-blue-600/15 text-blue-700 dark:text-blue-300 border-blue-500/40',
    'cinemark xd': 'bg-red-600/15 text-red-700 dark:text-red-300 border-red-500/40',
    'screenx': 'bg-cyan-600/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40',
    'd-box': 'bg-orange-600/15 text-orange-700 dark:text-orange-300 border-orange-500/40',
    'dolby atmos': 'bg-purple-600/15 text-purple-700 dark:text-purple-300 border-purple-500/40',
    'reald 3d': 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
};

export const SORT_OPTIONS = [
    { key: 'default', label: 'Screen #' },
    { key: 'overall', label: 'Overall' },
    { key: 'reviews', label: 'Most Reviews' },
    { key: 'screen', label: 'Screen' },
    { key: 'sound', label: 'Sound' }
];
