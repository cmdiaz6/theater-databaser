import { APP_CONFIG } from './constants.js';
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
    getFirestore,
    collection,
    updateDoc,
    deleteDoc,
    doc,
    setDoc,
    onSnapshot,
    writeBatch,
    arrayUnion
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { firebaseConfig } from '../firebase-config.js';

const firebaseApp = initializeApp(firebaseConfig);
export const db = getFirestore(firebaseApp);

export {
    collection,
    updateDoc,
    deleteDoc,
    doc,
    setDoc,
    onSnapshot,
    writeBatch,
    arrayUnion
};

export async function commitInBatches(operations) {
    const CHUNK_SIZE = APP_CONFIG.batchChunkSize;
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = operations.slice(i, i + CHUNK_SIZE);
        chunk.forEach(op => op(batch));
        await batch.commit();
    }
}
