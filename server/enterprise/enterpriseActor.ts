import type { EnterpriseRole } from "../../src/features/enterprise/types";

export interface EnterpriseActor {
  id: string;
  tenantId: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  roleOverride?: EnterpriseRole;
  sessionId?: string;
  sessionTokenHash?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}
