import type { PrismaClient, User, UserRole } from "@prisma/client";

export class UserRepository {
  constructor(private readonly db: PrismaClient) {}

  findById(id: string): Promise<User | null> {
    return this.db.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.db.user.findUnique({ where: { email } });
  }

  findMany(role?: UserRole): Promise<User[]> {
    return this.db.user.findMany({
      where: role ? { role } : undefined,
      orderBy: { name: "asc" },
    });
  }

  create(data: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<User> {
    return this.db.user.create({ data });
  }
}
