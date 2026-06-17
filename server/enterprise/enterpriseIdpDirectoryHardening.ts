import type {
  EnterpriseSnapshot,
  HardenEnterpriseIdpDirectoryInput,
  IdpDirectoryUserRow
} from "../../src/features/enterprise/types";

export function normalizeIdpDirectoryHardeningDomain(domain?: string): string | undefined {
  const normalizedDomain = domain?.trim().toLowerCase().replace(/^@/, "");
  return normalizedDomain || undefined;
}

export function defaultIdpDirectoryHardeningUsers(
  snapshot: EnterpriseSnapshot,
  input: HardenEnterpriseIdpDirectoryInput
): IdpDirectoryUserRow[] {
  const staffEmailDomain =
    normalizeIdpDirectoryHardeningDomain(input.staffEmailDomain) ??
    snapshot.securityPolicy.allowedEmailDomains[0] ??
    "northview.edu";
  const adminGroup = input.adminGroup?.trim() || "northview-admins";
  const organizationUnitId =
    input.organizationUnitId ??
    snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active")?.id ??
    snapshot.organizationUnits.find((unit) => unit.status === "active")?.id;
  const existingStaff =
    snapshot.teachers.find((teacher) => teacher.status === "active" && teacher.email.endsWith(`@${staffEmailDomain}`)) ??
    snapshot.teachers.find((teacher) => teacher.status === "active");

  return [
    {
      email: `directory.admin@${staffEmailDomain}`,
      name: "Directory Admin",
      status: "active",
      groups: [adminGroup],
      organizationUnitId
    },
    ...(existingStaff
      ? [
          {
            email: existingStaff.email,
            name: existingStaff.name,
            status: "active" as const,
            groups: ["northview-staff"],
            organizationUnitId: existingStaff.organizationUnitId ?? organizationUnitId
          }
        ]
      : [])
  ];
}
