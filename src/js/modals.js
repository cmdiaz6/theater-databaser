import { arrayUnion, collection, commitInBatches, db, deleteDoc, doc, setDoc, updateDoc } from './db.js';
import { data, state } from './state.js';
import { syncAllCineplexPickers } from './cineplex-picker.js';
import { openScreenDetailsModal, renderScreensView } from './screens.js';
import { closeModal, openModal, renderAllStarSelectors, renderStarSelector, showNotification } from './ui.js';
import {
    escapeHtml,
    findDuplicateCineplex,
    formatCineplexOptionLabel,
    formatTheaterLabel,
    getTheatersForCineplex,
    isoToLocalDateInput,
    localDateInputToIso,
    normalizeKey
} from './utils.js';

let hooks = {
    populateCineplexDropdowns: () => {},
    onRateCineplexChange: () => {},
    onRateTheaterChange: () => {}
};

export function registerModalHooks(nextHooks) {
    hooks = { ...hooks, ...nextHooks };
}

export async function submitRating(e) {
    e.preventDefault();

    const cineplexId = document.getElementById('rate-cineplex').value;
    const theaterNumber = document.getElementById('rate-theater').value.trim();
    const authorName = document.getElementById('author-name').value.trim();

    if (!cineplexId || cineplexId === '__add_new__' || !theaterNumber || theaterNumber === '__add_new__') {
        showNotification('Please select a cineplex and theater.', 'error');
        return;
    }

    const newReview = {
        cineplexId,
        theaterNumber,
        row: document.getElementById('seat-row').value.trim(),
        seat: document.getElementById('seat-number').value.trim(),
        author: authorName,
        rating: state.ratings.overall,
        screenRating: state.ratings.screen,
        soundRating: state.ratings.sound,
        text: document.getElementById('review-text').value.trim(),
        movie: document.getElementById('movie-watched').value.trim(),
        date: new Date().toISOString()
    };

    try {
        const docRef = doc(collection(db, 'reviews'));
        await setDoc(docRef, newReview);

        localStorage.setItem('theaterTrackerAuthor', authorName);
        document.getElementById('seat-row').value = '';
        document.getElementById('seat-number').value = '';
        document.getElementById('review-text').value = '';
        document.getElementById('movie-watched').value = '';
        state.ratings = { overall: 0, screen: 0, sound: 0 };
        renderAllStarSelectors();
        showNotification('Rating saved globally!', 'success');
    } catch (error) {
        console.error("Error adding review:", error);
        showNotification('Failed to save rating', 'error');
    }
}

export function openAddCineplexModal(target = 'rate') {
    state.addCineplexTarget = target;
    document.getElementById('new-cineplex-name').value = '';
    document.getElementById('new-cineplex-address').value = '';
    clearCineplexDupWarning();
    openModal('add-modal');
    setTimeout(() => document.getElementById('new-cineplex-name').focus(), 50);
}

export function clearCineplexDupWarning() {
    state.pendingDupExistingId = null;
    document.getElementById('cineplex-dup-warning')?.classList.add('hidden');
}

function selectCineplexForTarget(id) {
    const target = state.addCineplexTarget || 'rate';
    if (target === 'screens') {
        const sel = document.getElementById('screens-cineplex');
        if (sel) sel.value = id;
        state.lastScreensCineplex = id;
        state.lastScreensTheater = 'all';
        syncAllCineplexPickers();
        renderScreensView();
    } else {
        document.getElementById('rate-cineplex').value = id;
        syncAllCineplexPickers();
        hooks.onRateCineplexChange();
    }
}

export function useExistingCineplexFromWarning() {
    const existingId = state.pendingDupExistingId;
    if (!existingId) return;
    selectCineplexForTarget(existingId);
    clearCineplexDupWarning();
    closeModal('add-modal');
    const existing = data.cineplexes.find(c => c.id === existingId);
    showNotification(`Selected "${existing?.name || 'existing cineplex'}"`, 'success');
}

export async function forceSubmitNewCineplex() {
    const name = document.getElementById('new-cineplex-name').value.trim();
    const address = document.getElementById('new-cineplex-address').value.trim();
    if (!name) return;
    clearCineplexDupWarning();
    await createCineplexRecord(name, address);
}

export async function submitNewCineplex(e) {
    e.preventDefault();
    const name = document.getElementById('new-cineplex-name').value.trim();
    const address = document.getElementById('new-cineplex-address').value.trim();
    if (!name) return;

    const dup = findDuplicateCineplex(name, address);
    if (dup) {
        const { kind, existing } = dup;
        const existingLabel = formatCineplexOptionLabel(existing);

        if (kind === 'exact') {
            selectCineplexForTarget(existing.id);
            clearCineplexDupWarning();
            closeModal('add-modal');
            showNotification(`"${existingLabel}" already exists — selected it!`, 'success');
            return;
        }

        state.pendingDupExistingId = existing.id;
        const msgEl = document.getElementById('cineplex-dup-message');
        if (kind === 'address') {
            msgEl.textContent = `A cineplex at this address already exists: "${existingLabel}". Screen formats (like XD or IMAX) belong on individual screens inside the same cineplex. Use the existing one, or add anyway if this is truly a separate venue.`;
        } else {
            msgEl.textContent = `A cineplex named "${existing.name}" already exists${existing.address ? ` (${existing.address})` : ' (no address listed)'}. Use the existing one, or add anyway if this is a different location.`;
        }
        document.getElementById('cineplex-dup-warning').classList.remove('hidden');
        return;
    }

    await createCineplexRecord(name, address);
}

async function createCineplexRecord(name, address) {
    const newCineplex = { name, address, theaters: [], screenDetails: {} };

    try {
        const docRef = doc(collection(db, 'cineplexes'));
        await setDoc(docRef, newCineplex);

        if (!data.cineplexes.some(c => c.id === docRef.id)) {
            data.cineplexes.push({ id: docRef.id, ...newCineplex });
        }
        state.pendingSelectCineplexId = docRef.id;
        hooks.populateCineplexDropdowns();
        selectCineplexForTarget(docRef.id);

        clearCineplexDupWarning();
        closeModal('add-modal');
        document.getElementById('new-cineplex-name').value = '';
        document.getElementById('new-cineplex-address').value = '';
        showNotification('Cineplex added to database!', 'success');
    } catch (error) {
        console.error("Error adding cineplex:", error);
        showNotification('Failed to add Cineplex', 'error');
    }
}

export function openAddTheaterModal(target = 'rate') {
    const cineplexId = target === 'edit'
        ? document.getElementById('edit-cineplex').value
        : target === 'screens'
            ? document.getElementById('screens-cineplex').value
            : document.getElementById('rate-cineplex').value;

    if (!cineplexId || cineplexId === '__add_new__') {
        showNotification('Select a cineplex first.', 'error');
        return;
    }

    state.addTheaterTarget = target;
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    document.getElementById('add-theater-subtitle').textContent = cineplex
        ? `Add a screen number or name to ${cineplex.name}.`
        : 'Add a screen number or name to this cineplex.';
    document.getElementById('new-theater-name').value = '';
    openModal('add-theater-modal');
    setTimeout(() => document.getElementById('new-theater-name').focus(), 50);
}

export async function submitNewTheater(e) {
    e.preventDefault();
    const target = state.addTheaterTarget || 'rate';
    const cineplexId = target === 'edit'
        ? document.getElementById('edit-cineplex').value
        : target === 'screens'
            ? document.getElementById('screens-cineplex').value
            : document.getElementById('rate-cineplex').value;
    const theaterName = document.getElementById('new-theater-name').value.trim();

    if (!cineplexId || !theaterName) return;

    const existingTheaters = getTheatersForCineplex(cineplexId);
    const duplicate = existingTheaters.find(t => normalizeKey(t) === normalizeKey(theaterName));
    if (duplicate) {
        closeModal('add-theater-modal');
        if (target === 'edit') {
            populateEditTheaterDropdown(cineplexId, duplicate);
        } else if (target === 'screens') {
            state.lastScreensTheater = duplicate;
            renderScreensView();
        } else {
            document.getElementById('rate-theater').value = duplicate;
            hooks.onRateTheaterChange();
        }
        showNotification(`"${duplicate}" already exists — selected it!`, 'success');
        return;
    }

    try {
        await updateDoc(doc(db, 'cineplexes', cineplexId), {
            theaters: arrayUnion(theaterName)
        });

        const cineplex = data.cineplexes.find(c => c.id === cineplexId);
        if (cineplex) {
            cineplex.theaters = Array.isArray(cineplex.theaters) ? [...cineplex.theaters, theaterName] : [theaterName];
        }

        if (target === 'edit') {
            populateEditTheaterDropdown(cineplexId, theaterName);
        } else if (target === 'screens') {
            state.lastScreensTheater = theaterName;
            renderScreensView();
        } else {
            state.pendingSelectTheater = theaterName;
            hooks.onRateCineplexChange();
            document.getElementById('rate-theater').value = theaterName;
            hooks.onRateTheaterChange();
        }

        closeModal('add-theater-modal');
        e.target.reset();
        showNotification('Theater added!', 'success');
    } catch (error) {
        console.error("Error adding theater:", error);
        showNotification('Failed to add theater', 'error');
    }
}

export function requestProtectedAction(type, target, id1, id2) {
    state.pendingAction = { type, target, id1, id2 };
    document.getElementById('auth-password').value = '';
    openModal('auth-modal');
    setTimeout(() => document.getElementById('auth-password').focus(), 50);
}

export function submitAuth(e) {
    e.preventDefault();
    const pwd = document.getElementById('auth-password').value;
    if (pwd === 'SundayHandy') {
        closeModal('auth-modal');
        executePendingAction();
    } else {
        showNotification('Access Denied: Incorrect Password', 'error');
    }
}

function executePendingAction() {
    const action = state.pendingAction;
    state.pendingAction = null;
    if (!action) return;

    const { type, target, id1, id2 } = action;

    if (type === 'delete') {
        let message = 'Are you sure you want to delete this item?';
        if (target === 'cineplex') {
            const cineplex = data.cineplexes.find(c => c.id === id1);
            const count = data.reviews.filter(r => r.cineplexId === id1).length;
            message = `Delete cineplex "${cineplex?.name || 'Unknown'}" and all ${count} associated review${count !== 1 ? 's' : ''}?`;
        } else if (target === 'theater') {
            const cineplex = data.cineplexes.find(c => c.id === id1);
            const count = data.reviews.filter(r => r.cineplexId === id1 && r.theaterNumber === id2).length;
            message = `Delete "${formatTheaterLabel(id2)}" from ${cineplex?.name || 'this cineplex'} and all ${count} associated review${count !== 1 ? 's' : ''}?`;
        } else if (target === 'review') {
            const review = data.reviews.find(r => r.id === id1);
            message = `Delete the review by "${review?.author || 'Anonymous'}" for ${formatTheaterLabel(review?.theaterNumber || '')}?`;
        }
        state.pendingConfirm = { target, id1, id2 };
        document.getElementById('confirm-message').textContent = message;
        openModal('confirm-modal');
        return;
    }

    if (type === 'edit' && target === 'review') {
        openEditReviewModal(id1);
    } else if (type === 'edit' && target === 'cineplex') {
        const cineplex = data.cineplexes.find(c => c.id === id1);
        if (cineplex) {
            document.getElementById('edit-cineplex-id').value = cineplex.id;
            document.getElementById('edit-cineplex-name').value = cineplex.name || '';
            document.getElementById('edit-cineplex-address').value = cineplex.address || '';
            openModal('edit-cineplex-modal');
        }
    } else if (type === 'rename' && target === 'theater') {
        openRenameTheaterModal(id1, id2);
    } else if (type === 'edit-details' && target === 'screen') {
        openScreenDetailsModal(id1, id2);
    }
}

export function cancelConfirm() {
    state.pendingConfirm = null;
    closeModal('confirm-modal');
}

export async function executeConfirmedDelete() {
    const pending = state.pendingConfirm;
    state.pendingConfirm = null;
    closeModal('confirm-modal');
    if (!pending) return;

    const { target, id1, id2 } = pending;

    try {
        if (target === 'cineplex') {
            const reviewsToDelete = data.reviews.filter(r => r.cineplexId === id1);
            const ops = reviewsToDelete.map(r => (batch) => batch.delete(doc(db, 'reviews', r.id)));
            ops.push((batch) => batch.delete(doc(db, 'cineplexes', id1)));
            await commitInBatches(ops);
            if (document.getElementById('browse-cineplex').value === id1) {
                document.getElementById('browse-cineplex').value = 'all';
            }
            syncAllCineplexPickers();
        } else if (target === 'theater') {
            const reviewsToDelete = data.reviews.filter(r => r.cineplexId === id1 && r.theaterNumber === id2);
            const ops = reviewsToDelete.map(r => (batch) => batch.delete(doc(db, 'reviews', r.id)));
            const cineplex = data.cineplexes.find(c => c.id === id1);
            if (cineplex) {
                const patch = {};
                if (Array.isArray(cineplex.theaters) && cineplex.theaters.includes(id2)) {
                    patch.theaters = cineplex.theaters.filter(t => t !== id2);
                }
                if (cineplex.screenDetails && typeof cineplex.screenDetails === 'object' && Object.prototype.hasOwnProperty.call(cineplex.screenDetails, id2)) {
                    const nextDetails = { ...cineplex.screenDetails };
                    delete nextDetails[id2];
                    patch.screenDetails = nextDetails;
                }
                if (Object.keys(patch).length > 0) {
                    ops.push((batch) => batch.update(doc(db, 'cineplexes', id1), patch));
                }
            }
            if (ops.length > 0) await commitInBatches(ops);
            if (document.getElementById('browse-theater').value === id2) {
                document.getElementById('browse-theater').value = 'all';
            }
        } else if (target === 'review') {
            await deleteDoc(doc(db, 'reviews', id1));
        }
        showNotification('Deleted successfully globally', 'success');
    } catch (error) {
        console.error("Error deleting:", error);
        showNotification('Delete failed', 'error');
    }
}

export async function submitEditCineplex(e) {
    e.preventDefault();
    const id = document.getElementById('edit-cineplex-id').value;
    const name = document.getElementById('edit-cineplex-name').value.trim();
    const address = document.getElementById('edit-cineplex-address').value.trim();
    if (!id || !name) return;

    const dup = findDuplicateCineplex(name, address, id);
    if (dup && dup.kind === 'exact') {
        showNotification(`Another cineplex already matches "${formatCineplexOptionLabel(dup.existing)}".`, 'error');
        return;
    }

    try {
        await updateDoc(doc(db, 'cineplexes', id), { name, address });
        closeModal('edit-cineplex-modal');
        showNotification('Cineplex updated!', 'success');
    } catch (error) {
        console.error("Error updating cineplex:", error);
        showNotification('Failed to update cineplex', 'error');
    }
}

export function openRenameTheaterModal(cineplexId, oldTheater) {
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const count = data.reviews.filter(r => r.cineplexId === cineplexId && r.theaterNumber === oldTheater).length;
    const others = getTheatersForCineplex(cineplexId).filter(t => t !== oldTheater);

    document.getElementById('rename-cineplex-id').value = cineplexId;
    document.getElementById('rename-old-theater').value = oldTheater;
    document.getElementById('rename-new-theater').value = oldTheater;
    document.getElementById('rename-theater-desc').textContent =
        `Renaming "${formatTheaterLabel(oldTheater)}" at ${cineplex?.name || 'this cineplex'} (${count} review${count !== 1 ? 's' : ''} will be updated).`;

    const mergeWrap = document.getElementById('merge-existing-wrap');
    const mergeSelect = document.getElementById('merge-existing-select');
    if (others.length > 0) {
        let html = '<option value="">— Or type a new name below —</option>';
        others.forEach(t => {
            html += `<option value="${escapeHtml(t)}">${escapeHtml(formatTheaterLabel(t))}</option>`;
        });
        mergeSelect.innerHTML = html;
        mergeSelect.value = '';
        mergeWrap.classList.remove('hidden');
    } else {
        mergeWrap.classList.add('hidden');
    }

    openModal('rename-theater-modal');
}

export function onMergeSelectChange() {
    const val = document.getElementById('merge-existing-select').value;
    if (val) document.getElementById('rename-new-theater').value = val;
}

export async function submitRenameTheater(e) {
    e.preventDefault();
    const cineplexId = document.getElementById('rename-cineplex-id').value;
    const oldName = document.getElementById('rename-old-theater').value;
    const newName = document.getElementById('rename-new-theater').value.trim();

    if (!cineplexId || !newName) return;
    if (newName === oldName) {
        closeModal('rename-theater-modal');
        return;
    }

    const reviewsToUpdate = data.reviews.filter(
        r => r.cineplexId === cineplexId && r.theaterNumber === oldName
    );
    const cineplex = data.cineplexes.find(c => c.id === cineplexId);
    const currentTheaters = Array.isArray(cineplex?.theaters) ? cineplex.theaters : [];
    const updatedTheaters = [...new Set([
        ...currentTheaters.filter(t => t !== oldName),
        newName
    ])];

    const patch = { theaters: updatedTheaters };
    if (cineplex?.screenDetails && typeof cineplex.screenDetails === 'object' && Object.prototype.hasOwnProperty.call(cineplex.screenDetails, oldName)) {
        const nextDetails = { ...cineplex.screenDetails };
        const oldDet = nextDetails[oldName];
        const existingNewDet = nextDetails[newName];
        if (existingNewDet) {
            const featureMap = new Map();
            [...(existingNewDet.features || []), ...(oldDet.features || [])].forEach(f => {
                const trimmed = String(f).trim();
                if (trimmed && !featureMap.has(normalizeKey(trimmed))) featureMap.set(normalizeKey(trimmed), trimmed);
            });
            const mergedNotes = [existingNewDet.notes, oldDet.notes]
                .map(n => String(n ?? '').trim())
                .filter((n, i, arr) => n && arr.indexOf(n) === i)
                .join(' | ');
            nextDetails[newName] = { features: [...featureMap.values()], notes: mergedNotes };
        } else {
            nextDetails[newName] = oldDet;
        }
        delete nextDetails[oldName];
        patch.screenDetails = nextDetails;
    }

    const ops = reviewsToUpdate.map(r => (batch) =>
        batch.update(doc(db, 'reviews', r.id), { theaterNumber: newName })
    );
    ops.push((batch) => batch.update(doc(db, 'cineplexes', cineplexId), patch));

    try {
        await commitInBatches(ops);
        state.pendingBrowseTheater = newName;
        if (state.lastScreensTheater === oldName) state.lastScreensTheater = newName;
        closeModal('rename-theater-modal');
        showNotification(
            reviewsToUpdate.length > 0
                ? `Updated ${reviewsToUpdate.length} review${reviewsToUpdate.length !== 1 ? 's' : ''} to "${formatTheaterLabel(newName)}"`
                : `Renamed theater to "${formatTheaterLabel(newName)}"`,
            'success'
        );
    } catch (error) {
        console.error("Error renaming theater:", error);
        showNotification('Failed to rename theater', 'error');
    }
}

export function openEditReviewModal(id) {
    const review = data.reviews.find(r => r.id === id);
    if (!review) return;

    document.getElementById('edit-review-id').value = review.id;

    const editCineplex = document.getElementById('edit-cineplex');
    const sorted = [...data.cineplexes].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    editCineplex.innerHTML = sorted.map(c =>
        `<option value="${escapeHtml(c.id)}">${escapeHtml(formatCineplexOptionLabel(c))}</option>`
    ).join('');
    editCineplex.value = review.cineplexId;
    syncAllCineplexPickers();

    populateEditTheaterDropdown(review.cineplexId, review.theaterNumber);

    document.getElementById('edit-row').value = review.row || '';
    document.getElementById('edit-seat').value = review.seat || '';
    document.getElementById('edit-author').value = review.author || '';
    document.getElementById('edit-date').value = isoToLocalDateInput(review.date);
    document.getElementById('edit-text').value = review.text || '';
    document.getElementById('edit-movie').value = review.movie || '';

    state.editRatings = {
        overall: Number(review.rating) || 0,
        screen: Number(review.screenRating) || 0,
        sound: Number(review.soundRating) || 0
    };
    renderStarSelector('edit-star-overall', state.editRatings.overall, 'overall', 'edit', 'w-6 h-6');
    renderStarSelector('edit-star-screen', state.editRatings.screen, 'screen', 'edit', 'w-6 h-6');
    renderStarSelector('edit-star-sound', state.editRatings.sound, 'sound', 'edit', 'w-6 h-6');

    openModal('edit-modal');
}

export function onEditCineplexChange() {
    const cineplexId = document.getElementById('edit-cineplex').value;
    populateEditTheaterDropdown(cineplexId, '');
}

export function populateEditTheaterDropdown(cineplexId, selectedTheater) {
    const editTheater = document.getElementById('edit-theater');
    const theaters = getTheatersForCineplex(cineplexId);
    if (selectedTheater && !theaters.includes(selectedTheater)) theaters.push(selectedTheater);

    if (theaters.length === 0) {
        editTheater.innerHTML = '<option value="" disabled selected>No theaters — click + New</option>';
    } else {
        editTheater.innerHTML = theaters.map(t =>
            `<option value="${escapeHtml(t)}">${escapeHtml(formatTheaterLabel(t))}</option>`
        ).join('');
    }
    if (selectedTheater) editTheater.value = selectedTheater;
}

export async function submitEdit(e) {
    e.preventDefault();

    const id = document.getElementById('edit-review-id').value;
    const cineplexId = document.getElementById('edit-cineplex').value;
    const theaterNumber = document.getElementById('edit-theater').value.trim();

    if (!cineplexId || cineplexId === '__add_new__' || !theaterNumber || theaterNumber === '__add_new__') {
        showNotification('Please select a cineplex and theater.', 'error');
        return;
    }

    const existing = data.reviews.find(r => r.id === id);
    const dateVal = document.getElementById('edit-date').value;
    const updatedDate = localDateInputToIso(dateVal, existing?.date);

    const updateData = {
        cineplexId,
        theaterNumber,
        row: document.getElementById('edit-row').value.trim(),
        seat: document.getElementById('edit-seat').value.trim(),
        author: document.getElementById('edit-author').value.trim(),
        date: updatedDate,
        text: document.getElementById('edit-text').value.trim(),
        movie: document.getElementById('edit-movie').value.trim(),
        rating: state.editRatings.overall,
        screenRating: state.editRatings.screen,
        soundRating: state.editRatings.sound
    };

    try {
        await updateDoc(doc(db, 'reviews', id), updateData);
        showNotification('Review updated globally', 'success');
        closeModal('edit-modal');
    } catch (error) {
        console.error("Error updating review:", error);
        showNotification("Failed to update review", "error");
    }
}
