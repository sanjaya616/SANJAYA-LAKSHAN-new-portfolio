import { initializeApp, getApps } from 'firebase/app'
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from 'firebase/auth'
import firebaseConfig from '../../firebase-applet-config.json'

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
export const auth = getAuth(app)

const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

export async function signInWithGoogle()
{
    const result = await signInWithPopup(auth, googleProvider)
    return result.user
}

export async function signOutUser()
{
    await signOut(auth)
}

export function onAuthChange(callback)
{
    return onAuthStateChanged(auth, callback)
}

export async function getIdToken(forceRefresh = false)
{
    const user = auth.currentUser
    if (!user) return null
    return user.getIdToken(forceRefresh)
}
