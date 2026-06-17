import { describe, expect, it } from "vitest";
import { enterpriseAiOutboxRetryDelaySeconds } from "./aiOutboxDispatcher";

describe("enterprise AI outbox dispatcher", () => {
  it("computes capped exponential retry delays from the claimed attempt", () => {
    expect(enterpriseAiOutboxRetryDelaySeconds({
      attempt: 1,
      baseDelaySeconds: 15,
      maxDelaySeconds: 300
    })).toBe(15);
    expect(enterpriseAiOutboxRetryDelaySeconds({
      attempt: 3,
      baseDelaySeconds: 15,
      maxDelaySeconds: 300
    })).toBe(60);
    expect(enterpriseAiOutboxRetryDelaySeconds({
      attempt: 12,
      baseDelaySeconds: 15,
      maxDelaySeconds: 300
    })).toBe(300);
  });
});
