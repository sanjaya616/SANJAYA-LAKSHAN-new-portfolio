import type { Request, Response, NextFunction } from 'express'
import { eq } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { users } from '../db/schema.ts'
import { verifyFirebaseToken } from '../lib/firebase-admin.ts'

export interface AuthUser {
  id: number
  firebaseUid: string
  email: string
  displayName: string | null
  photoUrl: string | null
  role: string
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser
}

const DEFAULT_ADMIN_EMAILS = [
  'rmpadmalatha47@gmail.com',
  'sanjayalasnan327@gmail.com',
]

function getAdminAllowList(): Set<string> {
  const fromEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
  return new Set([...DEFAULT_ADMIN_EMAILS, ...fromEnv])
}

export function isAllowlistedAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false
  return getAdminAllowList().has(email.trim().toLowerCase())
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' })
      return
    }

    const token = authHeader.slice('Bearer '.length).trim()
    if (!token) {
      res.status(401).json({ error: 'Authentication token missing' })
      return
    }

    const decoded = await verifyFirebaseToken(token)
    const email = (decoded.email || '').trim().toLowerCase()
    if (!email) {
      res.status(401).json({ error: 'Verified email required' })
      return
    }

    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, decoded.uid))
      .limit(1)

    const allowlisted = isAllowlistedAdminEmail(email)
    let userRow = existingRows[0]

    if (!userRow) {
      const assignedRole = allowlisted ? 'admin' : 'viewer'
      const inserted = await db
        .insert(users)
        .values({
          firebaseUid: decoded.uid,
          email,
          displayName: typeof decoded.name === 'string' ? decoded.name : null,
          photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
          role: assignedRole,
        })
        .returning()
      userRow = inserted[0]
    } else {
      const desiredRole = allowlisted ? 'admin' : userRow.role
      if (
        userRow.email !== email ||
        (allowlisted && userRow.role !== 'admin') ||
        (typeof decoded.name === 'string' && decoded.name !== userRow.displayName)
      ) {
        const updated = await db
          .update(users)
          .set({
            email,
            displayName: typeof decoded.name === 'string' ? decoded.name : userRow.displayName,
            photoUrl: typeof decoded.picture === 'string' ? decoded.picture : userRow.photoUrl,
            role: desiredRole,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userRow.id))
          .returning()
        userRow = updated[0]
      }
    }

    req.authUser = {
      id: userRow.id,
      firebaseUid: userRow.firebaseUid,
      email: userRow.email,
      displayName: userRow.displayName,
      photoUrl: userRow.photoUrl,
      role: userRow.role,
    }

    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' })
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }

  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required' })
    return
  }

  next()
}

export async function isRequestAdmin(req: Request): Promise<boolean> {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false
    const token = authHeader.slice('Bearer '.length).trim()
    if (!token) return false

    const decoded = await verifyFirebaseToken(token)
    const email = (decoded.email || '').trim().toLowerCase()
    if (!email) return false
    if (isAllowlistedAdminEmail(email)) return true

    const existingRows = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.firebaseUid, decoded.uid))
      .limit(1)
    return existingRows[0]?.role === 'admin'
  } catch {
    return false
  }
}

