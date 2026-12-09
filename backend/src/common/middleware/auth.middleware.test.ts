import { describe, it, expect, vi, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

vi.mock("@/config/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/config/env", () => ({
  env: {
    jwtSecret: "unit-test-secret-not-for-production",
  },
}));

import { prisma } from "@/config/prisma";
import { env } from "@/config/env";
import { authMiddleware } from "./auth.middleware";

const payload = {
  userId: "u1", sessionVersion: 0,
  isSuperAdmin: false,
  hospitalId: "h1",
  organizationId: "org1",
  role: "DOCTOR",
};

const activeUser = {
  id: "u1", sessionVersion: 0,
  status: "ACTIVE",
  isSuperAdmin: false,
  organizationId: "org1",
  hospitalRoles: [
    {
      hospitalId: "h1",
      role: { name: "DOCTOR" },
    },
  ],
};

function createToken(data = payload) {
  return jwt.sign(data, env.jwtSecret, {
    expiresIn: "1h",
  });
}

function mockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

async function execute(token?: string) {
  const req: any = {
    headers: token
      ? { authorization: `Bearer ${token}` }
      : {},
  };

  const res = mockRes();
  const next = vi.fn();

  await authMiddleware(req, res, next);

  return { req, res, next };
}

describe("authMiddleware", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    (prisma.user.findUnique as any)
      .mockResolvedValue(activeUser);
  });

  it("rejects missing bearer token", async () => {
    const { res, next } = await execute();

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("allows active authorized users", async () => {
    const { req, next } = await execute(createToken());

    expect(next).toHaveBeenCalledOnce();
    expect(req.auth.userId).toBe("u1");
    expect(req.auth.role).toBe("DOCTOR");
  });

  it("rejects invalid tokens", async () => {
    const { res, next } = await execute("invalid-token");

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects expired tokens", async () => {
    const token = jwt.sign(payload, env.jwtSecret, {
      expiresIn: -1,
    });

    const { res, next } = await execute(token);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    "INACTIVE",
    "LOCKED",
    "PENDING_VERIFICATION",
  ])("rejects users with status %s", async (status) => {
    (prisma.user.findUnique as any).mockResolvedValue({
      ...activeUser,
      status,
    });

    const { res, next } = await execute(createToken());

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects deleted users", async () => {
    (prisma.user.findUnique as any)
      .mockResolvedValue(null);

    const { res, next } = await execute(createToken());

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects password reset tokens", async () => {
    const token = jwt.sign(
      {
        userId: "u1", sessionVersion: 0,
        purpose: "password_reset",
      },
      env.jwtSecret,
      { expiresIn: "15m" }
    );

    const { res, next } = await execute(token);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects unauthorized hospital access", async () => {
    const token = createToken({
      ...payload,
      hospitalId: "h2",
    });

    const { res, next } = await execute(token);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects outdated roles", async () => {
    const token = createToken({
      ...payload,
      role: "HOSPITAL_ADMIN",
    });

    const { res, next } = await execute(token);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects changed super admin privileges", async () => {
    const token = createToken({
      ...payload,
      isSuperAdmin: true,
    });

    const { res, next } = await execute(token);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks access when database is unavailable", async () => {
    (prisma.user.findUnique as any)
      .mockRejectedValue(new Error("Database unavailable"));

    const { res, next } = await execute(createToken());

    expect(res.status).toHaveBeenCalledWith(503);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects revoked sessions", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      ...activeUser,
      sessionVersion: 1,
    });
    const { res, next } = await execute(createToken());
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects legacy tokens without session version", async () => {
    const { sessionVersion, ...legacyPayload } = payload;
    const token = jwt.sign(legacyPayload, env.jwtSecret, {
      expiresIn: "1h",
    });
    const { res, next } = await execute(token);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});