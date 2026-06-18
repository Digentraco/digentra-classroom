export interface ReleaseProvenance {
  ci: {
    job?: string;
    provider: "github-actions" | "local";
    ref?: string;
    runAttempt?: string;
    runId?: string;
    workflow?: string;
  };
  generatedBy?: string;
  schema: "digentra-release-provenance-v1";
  source: {
    dirtyWorktree: boolean;
    gitBranch?: string;
    gitHead?: string;
    packageLockSha256?: string;
  };
}

export interface BuildReleaseProvenanceOptions {
  env?: NodeJS.ProcessEnv;
  packageLockSha256?: string;
  rootDir?: string;
  tool?: string;
}

export const RELEASE_PROVENANCE_SCHEMA: "digentra-release-provenance-v1";

export function buildReleaseProvenance(
  options?: BuildReleaseProvenanceOptions
): ReleaseProvenance;
