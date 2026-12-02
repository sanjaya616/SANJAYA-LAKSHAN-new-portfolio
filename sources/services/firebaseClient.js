import { initializeApp, getApps, getApp } from 'firebase/app'
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from 'firebase/auth'

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID
}

let auth = null
const hasConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

if (hasConfig)
{
    try
    {
        const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
        auth = getAuth(app)
    }
    catch(err)
    {
        console.warn('Firebase client initialization deferred:', err)
    }
}

const LOCAL_STORAGE_KEY = 'sl_admin_mock_token'
const listeners = new Set()

export function onAuthChange(callback)
{
    if (auth)
    {
        return onAuthStateChanged(auth, callback)
    }

    listeners.add(callback)
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_KEY) : null
    if (stored)
    {
        callback({
            uid: 'dev-admin-uid',
            email: 'sanjayalasnan327@gmail.com',
            displayName: 'Sanjaya Lakshan',
            photoURL: null,
            getIdToken: async () => stored
        })
    }
    else
    {
        callback(null)
    }

    return () => listeners.delete(callback)
}

export async function signInWithGoogle()
{
    if (auth)
    {
        const provider = new GoogleAuthProvider()
        const result = await signInWithPopup(auth, provider)
        return result.user
    }

    const mockToken = 'mock-admin-token'
    if (typeof localStorage !== 'undefined')
    {
        localStorage.setItem(LOCAL_STORAGE_KEY, mockToken)
    }
    const mockUser = {
        uid: 'dev-admin-uid',
        email: 'sanjayalasnan327@gmail.com',
        displayName: 'Sanjaya Lakshan',
        photoURL: null,
        getIdToken: async () => mockToken
    }
    for (const listener of listeners)
    {
        listener(mockUser)
    }
    return mockUser
}

export async function signOutUser()
{
    if (auth)
    {
        await signOut(auth)
        return
    }

    if (typeof localStorage !== 'undefined')
    {
        localStorage.removeItem(LOCAL_STORAGE_KEY)
    }
    for (const listener of listeners)
    {
        listener(null)
    }
}

export async function getIdToken()
{
    if (auth && auth.currentUser)
    {
        return await auth.currentUser.getIdToken()
    }
    if (typeof localStorage !== 'undefined')
    {
        return localStorage.getItem(LOCAL_STORAGE_KEY) || null
    }
    return null
}
