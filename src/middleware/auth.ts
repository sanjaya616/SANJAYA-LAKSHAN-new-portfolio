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

function getAdminAllowList(): Set<string> {
  const raw = process.env.ADMIN_ALLOWED_EMAILS || process.env.ADMIN_EMAILS || ''
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isAllowlistedAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false
  const allowList = getAdminAllowList()
  if (allowList.size === 0) return false
  return allowList.has(email.trim().toLowerCase())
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

    const allowlisted = isAllowlistedAdminEmail(email)
    const assignedRole = allowlisted ? 'admin' : 'viewer'

    if (!process.env.SQL_HOST) {
      req.authUser = {
        id: 0,
        firebaseUid: decoded.uid,
        email,
        displayName: typeof decoded.name === 'string' ? decoded.name : null,
        photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
        role: assignedRole,
      }
      next()
      return
    }

    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, decoded.uid))
      .limit(1)

    let userRow = existingRows[0]

    if (!userRow) {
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
      if (
        userRow.email !== email ||
        userRow.role !== assignedRole ||
        (typeof decoded.name === 'string' && decoded.name !== userRow.displayName)
      ) {
        const updated = await db
          .update(users)
          .set({
            email,
            displayName: typeof decoded.name === 'string' ? decoded.name : userRow.displayName,
            photoUrl: typeof decoded.picture === 'string' ? decoded.picture : userRow.photoUrl,
            role: assignedRole,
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

  if (req.authUser.role !== 'admin' || !isAllowlistedAdminEmail(req.authUser.email)) {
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
    return isAllowlistedAdminEmail(email)
  } catch {
    return false
  }
}
