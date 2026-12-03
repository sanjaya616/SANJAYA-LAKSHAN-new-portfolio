import { initializeApp, getApps, getApp } from 'firebase/app'
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from 'firebase/auth'
import appletFirebaseConfig from '../../firebase-applet-config.json'

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletFirebaseConfig?.apiKey || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || appletFirebaseConfig?.authDomain || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || appletFirebaseConfig?.projectId || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || appletFirebaseConfig?.storageBucket || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || appletFirebaseConfig?.messagingSenderId || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || appletFirebaseConfig?.appId || ''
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

export function isFirebaseConfigured()
{
    return Boolean(auth)
}

export function onAuthChange(callback)
{
    if (auth)
    {
        return onAuthStateChanged(auth, callback)
    }

    queueMicrotask(() => callback(null))
    return () => {}
}

export async function signInWithGoogle()
{
    if (!auth)
    {
        throw new Error('Firebase Authentication is not configured for this deployment.')
    }
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    const result = await signInWithPopup(auth, provider)
    return result.user
}

export async function signOutUser()
{
    if (auth)
    {
        await signOut(auth)
    }
}

export async function getIdToken(forceRefresh = false)
{
    if (auth && auth.currentUser)
    {
        return await auth.currentUser.getIdToken(forceRefresh)
    }
    return null
}
