export type UserRole = 'Superadmin' | 'Admin' | 'Helper' | 'Observer';

export interface User {
  id: string;
  name: string;
  role: UserRole;
}
