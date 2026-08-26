import type { User, UserRole } from "@prisma/client";
import type { UserRepository } from "../../repositories/userRepository.js";
import { AppError } from "../errors.js";
import {
  assertMinLength,
  assertNonEmptyString,
  assertValidEmail,
} from "../../validation/validators.js";
import { hashPassword, verifyPassword } from "./password.js";
import { signToken } from "./jwt.js";

export interface AuthPayload {
  token: string;
  user: User;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface LoginInput {
  email: string;
  password: string;
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async register(input: RegisterInput): Promise<AuthPayload> {
    const name = assertNonEmptyString(input.name, "Name");
    const email = assertValidEmail(input.email);
    assertMinLength(input.password, "Password", 8);

    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw new AppError("EMAIL_ALREADY_REGISTERED", `An account already exists for ${email}.`);
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.users.create({ name, email, passwordHash, role: input.role });
    const token = signToken({ sub: user.id, role: user.role });

    return { token, user };
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    const email = assertValidEmail(input.email);
    const user = await this.users.findByEmail(email);

    if (!user) {
      throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const passwordMatches = await verifyPassword(user.passwordHash, input.password);
    if (!passwordMatches) {
      throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const token = signToken({ sub: user.id, role: user.role });
    return { token, user };
  }
}
