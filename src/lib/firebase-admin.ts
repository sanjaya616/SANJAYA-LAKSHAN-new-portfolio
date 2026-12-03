import fs from 'node:fs'
import path from 'node:path'
import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

function resolveFirebaseProjectId(): string | undefined {
  const fromEnv = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim()
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json')
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
      if (raw && typeof raw.projectId === 'string' && raw.projectId.trim()) {
        return raw.projectId.trim()
      }
    }
  } catch {
    // ignore invalid optional config
  }
  return undefined
}

if (getApps().length === 0) {
  const projectId = resolveFirebaseProjectId()
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')

  try {
    if (clientEmail && privateKey && projectId) {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
        projectId,
      })
    } else if (projectId) {
      initializeApp({ projectId })
    }
  } catch (e) {
    console.warn('Firebase Admin initialization deferred:', e)
  }
}

export interface DecodedToken {
  uid: string
  email?: string
  name?: string
  picture?: string
}

function isLocalDevAuthEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_AUTH === 'true'
}

export async function verifyFirebaseToken(token: string): Promise<DecodedToken> {
  if (!token || typeof token !== 'string') {
    throw new Error('Token required')
  }

  // Strictly permit dev tokens only in explicit local development mode
  if (isLocalDevAuthEnabled()) {
    if (token.startsWith('dev:')) {
      const parts = token.split(':')
      if (parts[1]) {
        return {
          uid: parts[2] || 'dev-uid',
          email: parts[1],
          name: parts[3] || 'Developer',
        }
      }
    }
  }

  if (getApps().length === 0) {
    throw new Error('Firebase Admin not configured')
  }

  const auth = getAuth()
  const decoded = await auth.verifyIdToken(token)
  if (!decoded.email || decoded.email_verified === false) {
    throw new Error('Verified email required')
  }

  return {
    uid: decoded.uid,
    email: decoded.email,
    name: decoded.name,
    picture: decoded.picture,
  }
}
