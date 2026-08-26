import { describe, expect, it, beforeEach } from "vitest";
import type { User, UserRole } from "@prisma/client";
import { AuthService } from "../../src/services/auth/authService.js";

let idCounter = 0;

class FakeUserRepository {
  private users = new Map<string, User>();
  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }
  findByEmail(email: string): Promise<User | null> {
    return Promise.resolve([...this.users.values()].find((u) => u.email === email) ?? null);
  }
  findMany(role?: UserRole): Promise<User[]> {
    const all = [...this.users.values()];
    return Promise.resolve(role ? all.filter((u) => u.role === role) : all);
  }
  create(data: { name: string; email: string; passwordHash: string; role: UserRole }): Promise<User> {
    idCounter += 1;
    const user: User = { id: `user_${idCounter}`, createdAt: new Date(), ...data };
    this.users.set(user.id, user);
    return Promise.resolve(user);
  }
}

describe("AuthService", () => {
  let repo: FakeUserRepository;
  let service: AuthService;

  beforeEach(() => {
    repo = new FakeUserRepository();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service = new AuthService(repo as any);
  });

  it("registers a new user and returns a token", async () => {
    const result = await service.register({
      name: "Jane Doe",
      email: "jane@example.com",
      password: "supersecret",
      role: "REPORTER",
    });
    expect(result.user.email).toBe("jane@example.com");
    expect(result.token).toEqual(expect.any(String));
  });

  it("rejects registration with a short password", async () => {
    await expect(
      service.register({ name: "Jane", email: "jane2@example.com", password: "short", role: "REPORTER" }),
    ).rejects.toThrow(/at least 8/);
  });

  it("rejects registration with an invalid email", async () => {
    await expect(
      service.register({ name: "Jane", email: "not-an-email", password: "supersecret", role: "REPORTER" }),
    ).rejects.toThrow(/valid email/);
  });

  it("rejects duplicate email registration", async () => {
    await service.register({ name: "Jane", email: "dup@example.com", password: "supersecret", role: "REPORTER" });
    await expect(
      service.register({ name: "Jane2", email: "dup@example.com", password: "supersecret", role: "REPORTER" }),
    ).rejects.toThrow(/already exists/);
  });

  it("logs in with correct credentials", async () => {
    await service.register({ name: "Jane", email: "login@example.com", password: "supersecret", role: "AGENT" });
    const result = await service.login({ email: "login@example.com", password: "supersecret" });
    expect(result.user.role).toBe("AGENT");
  });

  it("rejects login with the wrong password", async () => {
    await service.register({ name: "Jane", email: "wrong@example.com", password: "supersecret", role: "AGENT" });
    await expect(
      service.login({ email: "wrong@example.com", password: "incorrect" }),
    ).rejects.toThrow(/Invalid email or password/);
  });

  it("rejects login for an unknown email", async () => {
    await expect(
      service.login({ email: "nobody@example.com", password: "supersecret" }),
    ).rejects.toThrow(/Invalid email or password/);
  });
});
