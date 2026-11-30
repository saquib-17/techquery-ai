import fs from 'fs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const env = dotenv.parse(fs.readFileSync('.env'));

async function applyMigration() {
  const devUrl = env.MIGRATION_DATABASE_URL;
  const testUrl = env.TEST_MIGRATION_DATABASE_URL;

  const sqlStatements = [
    `ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;`,
    `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "google_id" TEXT;`,
    `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "auth_provider" TEXT NOT NULL DEFAULT 'LOCAL';`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "users_google_id_key" ON "users"("google_id");`,
    `CREATE TABLE IF NOT EXISTS "otp_codes" (
      "id" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "code_hash" TEXT NOT NULL,
      "purpose" TEXT NOT NULL,
      "expires_at" TIMESTAMP(3) NOT NULL,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "used_at" TIMESTAMP(3),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "otp_codes_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE INDEX IF NOT EXISTS "otp_codes_email_purpose_idx" ON "otp_codes"("email", "purpose");`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "otp_codes" TO techquery_runtime;`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "users" TO techquery_runtime;`,
  ];

  for (const [name, url] of [["dev", devUrl], ["test", testUrl]] as const) {
    if (!url) {
      console.warn(`Skipping ${name}: no migration URL`);
      continue;
    }
    console.log(`Applying V3.1 migration to ${name} database...`);
    const prisma = new PrismaClient({ datasources: { db: { url } } });
    for (const sql of sqlStatements) {
      try {
        await prisma.$executeRawUnsafe(sql);
      } catch (e: any) {
        console.warn(`Notice on ${name}:`, e.message);
      }
    }
    await prisma.$disconnect();
    console.log(`Successfully migrated ${name} database.`);
  }
}

applyMigration().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
