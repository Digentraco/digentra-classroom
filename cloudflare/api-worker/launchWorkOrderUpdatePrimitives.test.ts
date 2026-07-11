import { describe, expect, it, vi } from "vitest";
import {
  launchWorkOrderPriorities,
  launchWorkOrderStatuses,
  launchWorkOrderUpdateInputFromRequest,
  type LaunchWorkOrderPriority,
  type LaunchWorkOrderStatus,
  type WorkerLaunchWorkOrderUpdateInput
} from "./launchWorkOrderUpdatePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function requestFor(
  body: unknown,
  options: {
    contentLength?: string;
    contentType?: string | null;
    rawBody?: string;
  } = {}
): Request {
  const headers = new Headers();

  if (options.contentLength !== undefined) {
    headers.set("Content-Length", options.contentLength);
  }
  if (options.contentType !== null) {
    headers.set("Content-Type", options.contentType ?? "application/json; charset=utf-8");
  }

  const request = new Request(
    "https://api.digentra.example/api/enterprise/launch-work-orders/work_order_001",
    {
      body: options.rawBody ?? JSON.stringify(body),
      headers,
      method: "PATCH"
    }
  );

  if (options.contentType === null) {
    request.headers.delete("Content-Type");
  }

  return request;
}

describe("launchWorkOrderUpdatePrimitives", () => {
  it("accepts every launch work-order status and priority", async () => {
    const statuses: LaunchWorkOrderStatus[] = [
      "open",
      "in_progress",
      "blocked",
      "completed"
    ];
    const priorities: LaunchWorkOrderPriority[] = ["normal", "high", "urgent"];

    expect([...launchWorkOrderStatuses]).toEqual(statuses);
    expect([...launchWorkOrderPriorities]).toEqual(priorities);

    for (const status of statuses) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor({ status }))
      ).resolves.toEqual({ status });
    }
    for (const priority of priorities) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor({ priority }))
      ).resolves.toEqual({ priority });
    }
  });

  it("normalizes owner and due-date updates without mutating inputs", async () => {
    const body = {
      dueAt: " 2026-07-12T14:30:00+02:00 ",
      note: "  Waiting on the SIS owner.  ",
      ownerName: "  Northview Admin  ",
      ownerUserId: "  user_admin  "
    };
    const before = structuredClone(body);
    const request = requestFor(body);
    const text = vi.spyOn(request, "text");
    const expected: WorkerLaunchWorkOrderUpdateInput = {
      dueAt: "2026-07-12T12:30:00.000Z",
      note: "Waiting on the SIS owner.",
      ownerName: "Northview Admin",
      ownerUserId: "user_admin"
    };

    await expect(launchWorkOrderUpdateInputFromRequest(request)).resolves.toEqual(expected);
    await expect(
      launchWorkOrderUpdateInputFromRequest(requestFor({ note: "   ", status: "blocked" }))
    ).resolves.toEqual({ status: "blocked" });
    expect(body).toEqual(before);
    expect(text).toHaveBeenCalledOnce();
  });

  it("enforces declared and actual 4096 character ceilings", async () => {
    const exactBody = JSON.stringify({ status: "blocked" });
    const declared = launchWorkOrderUpdateInputFromRequest(
      requestFor({}, { contentLength: "4097", rawBody: exactBody })
    );
    const actual = launchWorkOrderUpdateInputFromRequest(
      requestFor({}, { rawBody: exactBody.padEnd(4097, " ") })
    );
    const exact = launchWorkOrderUpdateInputFromRequest(
      requestFor({}, {
        contentLength: "4096",
        contentType: null,
        rawBody: exactBody.padEnd(4096, " ")
      })
    );

    await expect(declared).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    await expect(actual).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    await expect(exact).resolves.toEqual({ status: "blocked" });
  });

  it("enforces content type, JSON syntax, and object-root boundaries", async () => {
    await expect(
      launchWorkOrderUpdateInputFromRequest(
        requestFor({ status: "open" }, { contentType: null })
      )
    ).resolves.toEqual({ status: "open" });
    await expect(
      launchWorkOrderUpdateInputFromRequest(
        requestFor({ status: "completed" }, { contentType: "Application/JSON; charset=utf-8" })
      )
    ).resolves.toEqual({ status: "completed" });

    for (const request of [
      requestFor({ status: "open" }, { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" }),
      requestFor("open", { rawBody: '"open"' }),
      requestFor({}, { rawBody: "" }),
      requestFor({}, { rawBody: " \n\t" })
    ]) {
      await expect(launchWorkOrderUpdateInputFromRequest(request)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects unknown fields and annotation-only requests", async () => {
    for (const body of [
      {},
      { note: "Note alone is not an update." },
      { ownerName: "Northview Admin" },
      { note: "Annotation only.", ownerName: "Northview Admin" },
      { status: "open", unexpected: true },
      { status: "open", tenantId: "tenant_other" },
      { status: "open", userId: "user_other" }
    ]) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor(body))
      ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    }
  });

  it("rejects invalid status and priority values without normalization", async () => {
    for (const body of [
      { status: "cancelled" },
      { status: "Blocked" },
      { status: 42 },
      { priority: "low" },
      { priority: "Urgent" },
      { priority: 42 }
    ]) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor(body))
      ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    }
  });

  it("rejects unsafe owner and note fields", async () => {
    for (const body of [
      { ownerUserId: "../user_admin" },
      { ownerUserId: "u".repeat(161) },
      { ownerUserId: "user\u0000admin" },
      { ownerUserId: 42 },
      { ownerName: "n".repeat(161), status: "open" },
      { ownerName: "Northview\u0000Admin", status: "open" },
      { ownerName: 42, status: "open" },
      { note: "n".repeat(601), status: "open" },
      { note: "unsafe\u0000note", status: "open" },
      { note: 42, status: "open" }
    ]) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor(body))
      ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    }
  });

  it("classifies invalid due dates with the exact authorization error", async () => {
    const invalidDate = launchWorkOrderUpdateInputFromRequest(
      requestFor({ dueAt: "not-a-date" })
    );

    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);
    await expect(invalidDate).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });

    for (const dueAt of [42, null, "", "   "]) {
      await expect(
        launchWorkOrderUpdateInputFromRequest(requestFor({ dueAt }))
      ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    }
  });
});
