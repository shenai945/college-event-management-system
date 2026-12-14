require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const departments = await prisma.department.findMany();

  for (const department of departments) {
    await prisma.departmentStanding.upsert({
      where: {
        departmentId: department.id,
      },
      update: {},
      create: {
        departmentId: department.id,
        gold: 0,
        silver: 0,
        bronze: 0,
        points: 0,
      },
    });
  }

  console.log(
    "Point table initialized:",
    departments.length,
    "departments"
  );
}

main()
  .catch((error) => {
    console.error("Point table seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
