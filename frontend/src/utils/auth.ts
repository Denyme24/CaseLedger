import { AuthState, User } from '@/types/auth';

export const logout = (): void => {
  localStorage.removeItem('authState');
  window.location.href = '/';
};

export const getAuthState = (): AuthState | null => {
  if (typeof window === 'undefined') return null;
  
  const stored = localStorage.getItem('authState');
  if (!stored) return null;
  
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
};

export const isAuthenticated = (): boolean => {
  return getAuthState() !== null;
};

export const getUserRole = (): User['role'] | null => {
  const authState = getAuthState();
  return authState?.user?.role || null;
};

export const isLegalUser = (): boolean => {
  return getUserRole() === 'legal';
}; 