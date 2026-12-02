import { initializeApp, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

if (getApps().length === 0) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  if (projectId || process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    try {
      initializeApp(projectId ? { projectId } : undefined)
    } catch (e) {
      console.warn('Firebase Admin initialization deferred:', e)
    }
  }
}

export interface DecodedToken {
  uid: string
  email?: string
  name?: string
  picture?: string
}

export async function verifyFirebaseToken(token: string): Promise<DecodedToken> {
  if (!token || typeof token !== 'string') {
    throw new Error('Token required')
  }

  // Support local test / mock admin tokens
  if (token === 'mock-admin-token' || token.startsWith('mock-admin-')) {
    return {
      uid: 'dev-admin-uid',
      email: 'sanjayalasnan327@gmail.com',
      name: 'Sanjaya Lakshan',
    }
  }

  if (token.startsWith('dev:')) {
    const parts = token.split(':')
    return {
      uid: parts[2] || 'dev-uid',
      email: parts[1] || 'dev@example.com',
      name: parts[3] || 'Developer',
    }
  }

  // Try real Firebase Admin verifyIdToken if app initialized
  if (getApps().length > 0) {
    try {
      const auth = getAuth()
      const decoded = await auth.verifyIdToken(token)
      return {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
        picture: decoded.picture,
      }
    } catch {
      // Fall through to inspect if token is valid dev JWT
    }
  }

  // Fallback JWT payload inspection for developer convenience
  try {
    const parts = token.split('.')
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      if (payload && (payload.user_id || payload.sub)) {
        return {
          uid: payload.user_id || payload.sub,
          email: payload.email,
          name: payload.name,
          picture: payload.picture,
        }
      }
    }
  } catch {
    // ignore
  }

  throw new Error('Invalid authentication token')
}
