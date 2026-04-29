import { existsSync, readFileSync } from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from './logger.js';
let db = null;
const readServiceAccount = () => {
    const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
    if (serviceAccountPath && existsSync(serviceAccountPath)) {
        const fileContent = readFileSync(serviceAccountPath, 'utf-8').trim();
        return JSON.parse(fileContent);
    }
    if (serviceAccountPath && !existsSync(serviceAccountPath)) {
        logger.warn({ serviceAccountPath }, 'Firebase service account path was not found. Falling back to environment credentials.');
    }
    if (!rawServiceAccount) {
        return null;
    }
    if (rawServiceAccount.includes('...')) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY contains a placeholder. Replace it with valid JSON or use FIREBASE_SERVICE_ACCOUNT_PATH.');
    }
    return JSON.parse(rawServiceAccount);
};
export const initFirebase = () => {
    try {
        const databaseId = process.env.FIREBASE_DATABASE_ID?.trim();
        if (!getApps().length) {
            const serviceAccount = readServiceAccount();
            if (!serviceAccount) {
                logger.warn('Firebase service account is not configured. Falling back to default credentials.');
                initializeApp();
            }
            else {
                initializeApp({
                    credential: cert(serviceAccount),
                });
            }
        }
        db = databaseId ? getFirestore(databaseId) : getFirestore();
        logger.info({ databaseId: databaseId ?? '(default)' }, 'Firebase initialized successfully');
    }
    catch (error) {
        logger.error({ err: error }, 'Failed to initialize Firebase');
        throw error;
    }
};
export const getDb = () => {
    if (!db) {
        throw new Error('Firebase not initialized. Call initFirebase() first.');
    }
    return db;
};
//# sourceMappingURL=firebase.js.map