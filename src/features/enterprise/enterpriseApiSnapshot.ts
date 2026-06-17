import { API_BASE_URL } from "@/config/appConfig";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import { localEnterpriseState } from "./enterpriseApiLocalState";
import { parseEnterpriseSnapshotResponse } from "./enterpriseApiResponse";
import type { EnterpriseSnapshot } from "./types";

export async function fetchEnterpriseSnapshot(): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/snapshot`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseSnapshotResponse(response);
}
