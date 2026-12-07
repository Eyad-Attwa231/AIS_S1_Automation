export type UserRole = 'admin' | 'employee' | string;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export const ALLOWED_ROLES: string[] = ['admin', 'employee'];

export function isAuthorizedRole(role?: string): boolean {
  if (!role) return false;
  return ALLOWED_ROLES.includes(role.toLowerCase());
}
