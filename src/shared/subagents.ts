export interface Selection {
  enabled: boolean;
  rules: Record<string, string>;
}
export interface Role {
  name: string;
  description: string;
  project: boolean;
}
export interface RoleRequest {
  id: string;
  workspace: string;
  action: 'read' | 'preview' | 'save';
  revision?: string;
  selection?: Selection;
}
export interface RoleResult {
  selection: Selection;
  roles: Role[];
  revision: string;
  preview: string;
  managed: boolean;
}
