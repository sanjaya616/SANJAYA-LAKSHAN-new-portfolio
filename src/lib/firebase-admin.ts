import { initializeApp, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import type { DecodedIdToken } from 'firebase-admin/auth'
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' }

const projectId = process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId

if (getApps().length === 0) {
  initializeApp({ projectId })
}

export const firebaseAdminAuth = getAuth()

export async function verifyFirebaseToken(idToken: string): Promise<DecodedIdToken> {
  return firebaseAdminAuth.verifyIdToken(idToken)
}
