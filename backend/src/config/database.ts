import { PrismaClient } from "@prisma/client";
import { ObservedPrismaPg } from "../observability/request-db-timing.js";
import { environment } from "./environment.js";

if (!environment.databaseUrl) {
  throw new Error("DATABASE_URL is required to initialize Prisma");
}

const adapter = new ObservedPrismaPg({ connectionString: environment.databaseUrl });
const prisma = new PrismaClient({ adapter });

export default prisma;
