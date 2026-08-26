import jwt from "jsonwebtoken";
import type { UserRole } from "@prisma/client";
import { config } from "../../config.js";

export interface JwtPayload {
  sub: string; // user id
  role: UserRole;
}

export function signToken(payload: JwtPayload): string {
  const options: jwt.SignOptions = { expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"] };
  return jwt.sign(payload, config.jwtSecret, options);
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (typeof decoded === "string" || decoded["sub"] === undefined) {
      return null;
    }
    return { sub: String(decoded["sub"]), role: decoded["role"] as UserRole };
  } catch {
    return null;
  }
}
