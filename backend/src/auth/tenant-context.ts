import { AsyncLocalStorage } from 'node:async_hooks';

export type TenantStore = {
  orgId: string;
  userId: string;
};

const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function runWithTenant<T>(store: TenantStore, fn: () => T): T {
  return tenantStorage.run(store, fn);
}

/**
 * Run cross-organization platform-admin work outside the tenant scope so
 * the Prisma org-scope extension never narrows platform queries (e.g. the
 * all-organizations file count) to the staff member's current org.
 * Only reachable behind the platform staff guard.
 */
export function runWithoutTenant<T>(fn: () => T): T {
  return tenantStorage.exit(fn);
}

export function getTenantStore(): TenantStore | undefined {
  return tenantStorage.getStore();
}

export function requireTenantOrgId(): string {
  const orgId = tenantStorage.getStore()?.orgId;
  if (!orgId) {
    throw new Error('Tenant context is missing');
  }
  return orgId;
}
