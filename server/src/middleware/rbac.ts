import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../utils/security.js';

export type UserRole = 'player' | 'captain' | 'scorer' | 'organizer' | 'admin';

const ROLE_WEIGHT: Record<UserRole, number> = {
  player: 1,
  captain: 2,
  scorer: 3,
  organizer: 4,
  admin: 5,
};

export function normalizeRole(role?: string | null): UserRole {
  if (role && role in ROLE_WEIGHT) return role as UserRole;
  return 'player';
}

export function hasRole(userRole: string | undefined, requiredRole: UserRole): boolean {
  const current = ROLE_WEIGHT[normalizeRole(userRole)];
  return current >= ROLE_WEIGHT[requiredRole];
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const currentRole = normalizeRole(req.user.role);
    const ok =
      currentRole === 'admin' ||
      allowedRoles.some((r) => ROLE_WEIGHT[currentRole] >= ROLE_WEIGHT[r]);
    if (!ok) {
      res.status(403).json({ error: 'Insufficient role permissions for this action' });
      return;
    }
    next();
  };
}

export function isAdminRole(req: AuthenticatedRequest): boolean {
  return normalizeRole(req.user?.role) === 'admin';
}
