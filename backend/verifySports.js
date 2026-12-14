require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  console.log("Departments:", await prisma.department.count());
  console.log("Sports:", await prisma.sport.count());
  console.log("Categories:", await prisma.sportCategory.count());
  console.log("Department standings:", await prisma.departmentStanding.count());
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
