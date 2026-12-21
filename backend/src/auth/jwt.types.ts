export type AccessTokenPayload = {
  sub: string;
  org_id: string;
  email: string;
  role: string;
  membershipId?: string;
  membershipStatus?: string;
  templateAdmin?: boolean;
  jti?: string;
  /**
   * Present only on an approved impersonation token (plan §13.3).
   * The auth guard re-validates this claim against the
   * impersonation_sessions row on every request; READ_ONLY rejects
   * writes and sensitive paths stay forbidden in both modes.
   */
  imp?: {
    sid: string;
    staffUserId: string;
    orgId: string;
    targetUserId: string;
    mode: 'READ_ONLY' | 'WRITE';
  };
  /** Present only when the request was authenticated with an integration key (wdk_). */
  integrationKey?: {
    id: string;
    prefix: string;
    scopes: string[];
    rootFolderId: string | null;
    quotaBytes?: string | null;
  };
};

export const JWT_SECRET_ENV = 'JWT_SECRET';
