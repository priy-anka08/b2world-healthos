import axios from "axios";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { authenticator } from "otplib";
import { prisma } from "@/config/prisma";
import { env } from "@/config/env";
import { AppError } from "@/common/errors/error-handler";
import type { AuthTokenPayload } from "@/common/middleware/auth.middleware";

interface LoginResult {
  token?: string;
  mfaRequired?: boolean;
  mfaChallenge?: string;
  userId?: string;
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    isSuperAdmin: boolean;
  };
  hospitals?: { id: string; name: string; role: string }[];
}

function issueToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as never });
}

export async function login(email: string, password: string, hospitalId?: string): Promise<LoginResult> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { hospitalRoles: { include: { hospital: true, role: true } } },
  });

  if (!user || user.status !== "ACTIVE") {
    throw new AppError(401, "Invalid credentials");
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "Invalid credentials");
  }

    if (user.mfaEnabled) {
    const mfaChallenge = jwt.sign(
      {
        userId: user.id,
        purpose: "mfa_login",
        sessionVersion: user.sessionVersion,
        pwFingerprint: fingerprint(user.passwordHash),
        hospitalId: hospitalId ?? null,
      },
      env.jwtSecret,
      { expiresIn: "5m", algorithm: "HS256" }
    );

    return {
      mfaRequired: true,
      userId: user.id,
      mfaChallenge,
    };
  }

  return completeLogin(user.id, hospitalId, user.sessionVersion);
}

export async function completeLogin(userId: string, hospitalId?: string, expectedSessionVersion = 0): Promise<LoginResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { hospitalRoles: { include: { hospital: true, role: true } } },
  });
    if (!user || user.status !== "ACTIVE") {
    throw new AppError(401, "Invalid credentials");
  }

  if (user.sessionVersion !== expectedSessionVersion) {
    throw new AppError(401, "Session expired. Please login again.");
  }

  const hospitals = user.hospitalRoles.map((hr) => ({ id: hr.hospitalId, name: hr.hospital.name, role: hr.role.name }));

  const activeHospital =
    hospitalId != null ? hospitals.find((h) => h.id === hospitalId) : hospitals.length === 1 ? hospitals[0] : undefined;

  const payload: AuthTokenPayload = {
    userId: user.id,
    sessionVersion: user.sessionVersion,
    isSuperAdmin: user.isSuperAdmin,
    hospitalId: activeHospital?.id ?? null,
    organizationId: user.organizationId,
    role: activeHospital?.role ?? null,
  };

  const token = issueToken(payload);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  return {
    token,
    user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, isSuperAdmin: user.isSuperAdmin },
    hospitals,
  };
}

export async function verifyMfaAndLogin(
  userId: string,
  token: string,
  hospitalId?: string,
  mfaChallenge?: string
): Promise<LoginResult> {
  if (!mfaChallenge) {
    throw new AppError(401, "MFA challenge required");
  }

  let challenge: jwt.JwtPayload;

  try {
    const decoded = jwt.verify(
      mfaChallenge,
      env.jwtSecret,
      { algorithms: ["HS256"] }
    );

    if (typeof decoded === "string") {
      throw new Error("Invalid challenge");
    }

    challenge = decoded;
  } catch {
    throw new AppError(401, "Invalid or expired MFA challenge");
  }

  if (
    challenge.purpose !== "mfa_login" ||
    challenge.userId !== userId ||
    challenge.hospitalId !== (hospitalId ?? null)
  ) {
    throw new AppError(401, "Invalid MFA challenge");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (
    !user ||
    user.status !== "ACTIVE" ||
    !user.mfaEnabled ||
    !user.mfaSecret
  ) {
    throw new AppError(401, "MFA verification unavailable");
  }

    if (
    challenge.pwFingerprint !== fingerprint(user.passwordHash) ||
    challenge.sessionVersion !== user.sessionVersion
  ) {
    throw new AppError(401, "MFA challenge expired");
  }

  const valid = authenticator.check(token, user.mfaSecret);

  if (!valid) {
    throw new AppError(401, "Invalid MFA code");
  }

  const consumed = await prisma.user.updateMany({
    where: {
      id: userId,
      status: "ACTIVE",
      mfaEnabled: true,
      mfaSecret: user.mfaSecret,
      sessionVersion: user.sessionVersion,
      passwordHash: user.passwordHash,
    },
    data: {
      sessionVersion: { increment: 1 },
    },
  });

  if (consumed.count !== 1) {
    throw new AppError(401, "MFA challenge expired");
  }

  return completeLogin(userId, hospitalId, user.sessionVersion + 1);
}
export async function setupMfa(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");
  if (user.mfaEnabled) {
    throw new AppError(
      409,
      "Disable existing MFA before setting it up again"
    );
  }

  const secret = authenticator.generateSecret();
  await prisma.user.update({ where: { id: userId }, data: { mfaSecret: secret } });

  const otpauthUrl = authenticator.keyuri(user.email, "B2World HealthOS", secret);
  return { secret, otpauthUrl };
}

export async function enableMfa(userId: string, token: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.mfaSecret) throw new AppError(400, "Call /auth/mfa/setup first");

  const valid = authenticator.check(token, user.mfaSecret);
  if (!valid) throw new AppError(401, "Invalid MFA code");

 await prisma.user.update({
  where: { id: userId },
  data: {
    mfaEnabled: true,
    sessionVersion: { increment: 1 },
  },
});
  return { mfaEnabled: true };
}

export async function disableMfa(userId: string, token: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.mfaSecret) throw new AppError(400, "MFA is not enabled");

  const valid = authenticator.check(token, user.mfaSecret);
  if (!valid) throw new AppError(401, "Invalid MFA code");

  await prisma.user.update({
  where: { id: userId },
  data: {
    mfaEnabled: false,
    mfaSecret: null,
    sessionVersion: { increment: 1 },
  },
});
  return { mfaEnabled: false };
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

// --- Self-service password reset ---
const RESET_PURPOSE = "password_reset";

// A fingerprint of the CURRENT password hash, baked into the reset token.
// The moment the password changes (via this flow or an admin reset), the
// fingerprint stops matching â€” so the token dies automatically. No
// separate reset-token table, no cleanup job, and each token is
// effectively single-use.
function fingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

function emailResetConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY &&
    process.env.BREVO_SENDER_EMAIL &&
    process.env.FRONTEND_URL
  );
}

export async function requestPasswordReset(email: string) {
  if (!emailResetConfigured()) {
    throw new AppError(503, "Password recovery is currently unavailable.");
  }

  const response = {
    message: "If an active account exists, a password reset link will be sent."
  };

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.status !== "ACTIVE") {
    return response;
  }

  const resetToken = jwt.sign(
    {
      userId: user.id,
      purpose: RESET_PURPOSE,
      pwFingerprint: fingerprint(user.passwordHash),
      sessionVersion: user.sessionVersion
    },
    env.jwtSecret,
    { expiresIn: "15m", algorithm: "HS256" }
  );

  const resetUrl = new URL("/login", process.env.FRONTEND_URL!);

  if (env.nodeEnv === "production" && resetUrl.protocol !== "https:") {
    throw new AppError(503, "Password recovery is currently unavailable.");
  }

  resetUrl.hash = new URLSearchParams({
    resetToken
  }).toString();

  try {
    await axios.post(
      "https://api.brevo.com/v3/smtp/email",
      {
        sender: {
          name: process.env.BREVO_SENDER_NAME || "B2World HealthOS",
          email: process.env.BREVO_SENDER_EMAIL
        },
        to: [{ email: user.email }],
        subject: "Reset your HealthOS password",
        textContent:
          "Reset your HealthOS password using this link: " +
          resetUrl.toString() +
          "\nThis link expires in 15 minutes. " +
          "If you did not request this, ignore this email."
      },
      {
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json"
        },
        timeout: 15000
      }
    );
  } catch {
    // Do not log credentials, recipient details or reset tokens.
    console.error("Password recovery email delivery failed");
  }

  return response;
}

export async function resetPassword(resetToken: string, newPassword: string) {
  if (!emailResetConfigured()) {
    throw new AppError(
      503,
      "Self-service password reset is currently unavailable."
    );
  }
  let payload: { userId: string; purpose: string; pwFingerprint: string; sessionVersion: number };
  try {
    payload = jwt.verify(resetToken, env.jwtSecret, { algorithms: ["HS256"] }) as never;
  } catch {
    throw new AppError(401, "Reset link is invalid or has expired");
  }
  if (payload.purpose !== RESET_PURPOSE) throw new AppError(401, "Invalid reset token");

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user) throw new AppError(401, "Reset link is invalid or has expired");

  if (
    user.status !== "ACTIVE" ||
    user.sessionVersion !== payload.sessionVersion ||
    fingerprint(user.passwordHash) !== payload.pwFingerprint
  ) {
    throw new AppError(401, "Reset link is invalid or has expired");
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await prisma.user.updateMany({
  where: {
    id: user.id,
    status: "ACTIVE",
    sessionVersion: user.sessionVersion,
    passwordHash: user.passwordHash,
  },
  data: {
    passwordHash,
    sessionVersion: { increment: 1 },
  },
});

if (updated.count !== 1) {
  throw new AppError(401, "Reset link is invalid or has expired");
}

  return { success: true };
}