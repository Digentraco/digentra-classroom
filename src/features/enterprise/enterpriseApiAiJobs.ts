import { API_BASE_URL } from "@/config/appConfig";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { parseEnterpriseResponse } from "./enterpriseApiResponse";
import { enterpriseFetch, enterpriseHeaders } from "./enterpriseApiRuntime";
import type {
  SubmitEnterpriseAiJobInput,
  SubmitEnterpriseAiJobResult
} from "./enterpriseAiJobs";

export async function submitEnterpriseAiJob(
  input: SubmitEnterpriseAiJobInput
): Promise<SubmitEnterpriseAiJobResult> {
  if (!API_BASE_URL) {
    throw new EnterpriseApiError(
      "Enterprise AI jobs require the backend API because provider credentials and PostgreSQL audit state stay server-side."
    );
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/ai/jobs`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<SubmitEnterpriseAiJobResult>(response, "result");
}
