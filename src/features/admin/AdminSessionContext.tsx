'use client';

import React, { createContext, useContext } from 'react';
import type { AdminUserSession, AdminPermissions } from './admin-types';

const AdminSessionContext = createContext<AdminUserSession | null>(null);

export function AdminSessionProvider({
  user,
  children,
}: {
  user: AdminUserSession | null;
  children: React.ReactNode;
}) {
  return (
    <AdminSessionContext.Provider value={user}>
      {children}
    </AdminSessionContext.Provider>
  );
}

export function useAdminSession(): AdminUserSession | null {
  return useContext(AdminSessionContext);
}

export function hasAdminUiPermission(
  user: AdminUserSession | null,
  permission: keyof AdminPermissions
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'admin') return true;
  return user.permissions?.[permission] === true;
}
