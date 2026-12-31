export const data = {
    cineplexes: [],
    reviews: []
};

export const state = {
    currentTab: 'rate',
    ratings: { overall: 0, screen: 0, sound: 0 },
    editRatings: { overall: 0, screen: 0, sound: 0 },
    pendingAction: null,
    pendingConfirm: null,
    addTheaterTarget: 'rate',
    pendingSelectCineplexId: null,
    pendingSelectTheater: null,
    pendingBrowseTheater: null,
    pendingBrowseRow: null,
    pendingDupExistingId: null,
    lastRateCineplex: '',
    lastRateTheater: '',
    lastScreensCineplex: '',
    lastScreensTheater: 'all',
    advancedBrowse: false,
    theaterSort: 'default',
    cineplexesLoaded: false,
    reviewsLoaded: false,
    pendingHashPush: false,
    urlFilterState: null,
    editScreenFeatures: [],
    isDark: true
};
