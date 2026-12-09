import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "@/config/prisma";
import { env } from "@/config/env";

export interface AuthTokenPayload {
  userId: string;
  isSuperAdmin: boolean;
  hospitalId: string | null;
  organizationId: string | null;
  role: string | null;
  sessionVersion: number;
}
declare global {
  namespace Express {
    interface Request {
      auth?: AuthTokenPayload;
    }
  }
}

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Missing bearer token",
    });
  }

  const token = header.slice("Bearer ".length);

  let payload: AuthTokenPayload;

  try {
    const decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
    });

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      "purpose" in decoded ||
      typeof decoded.userId !== "string" ||
!Number.isSafeInteger(decoded.sessionVersion) ||
      typeof decoded.isSuperAdmin !== "boolean" ||
      !(
        decoded.hospitalId === null ||
        typeof decoded.hospitalId === "string"
      ) ||
      !(
        decoded.organizationId === null ||
        typeof decoded.organizationId === "string"
      ) ||
      !(
        decoded.role === null ||
        typeof decoded.role === "string"
      )
    ) {
      return res.status(401).json({
        error: "Invalid authentication token",
      });
    }

    payload = decoded as AuthTokenPayload;
  } catch {
    return res.status(401).json({
      error: "Invalid or expired token",
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        status: true,
sessionVersion: true,
        isSuperAdmin: true,
        organizationId: true,
        hospitalRoles: {
          select: {
            hospitalId: true,
            role: {
              select: { name: true },
            },
          },
        },
      },
    });

       if (!user || user.status !== "ACTIVE") {
      return res.status(401).json({
        error: "Account is inactive or unavailable",
      });
    }

    if (user.sessionVersion !== payload.sessionVersion) {
      return res.status(401).json({
        error: "Session expired. Please login again.",
      });
    }

    if (
      user.isSuperAdmin !== payload.isSuperAdmin ||
      user.organizationId !== payload.organizationId
    ) {
      return res.status(401).json({
        error: "Account permissions changed. Please login again.",
      });
    }

    if (payload.hospitalId !== null) {
      const membership = user.hospitalRoles.find(
        (item) =>
          item.hospitalId === payload.hospitalId &&
          item.role.name === payload.role
      );

      if (!membership) {
        return res.status(403).json({
          error: "Hospital access is no longer authorized",
        });
      }
    } else if (payload.role !== null) {
      return res.status(401).json({
        error: "Invalid hospital context",
      });
    }

    req.auth = {
      userId: user.id,
      sessionVersion: user.sessionVersion,
      isSuperAdmin: user.isSuperAdmin,
      organizationId: user.organizationId,
      hospitalId: payload.hospitalId,
      role: payload.role,
    };
  } catch {
    return res.status(503).json({
      error: "Authentication service temporarily unavailable",
    });
  }

  next();
}