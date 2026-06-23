import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNetworkTables1760000000001 implements MigrationInterface {
  name = 'CreateNetworkTables1760000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "network_profiles" (
        "id" SERIAL NOT NULL,
        "telegramId" text NOT NULL,
        "about" text NOT NULL,
        "optedIn" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_network_profiles_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_network_profiles_telegram_id_unique"
      ON "network_profiles" ("telegramId")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "coffee_invitations" (
        "id" SERIAL NOT NULL,
        "requesterTgId" text NOT NULL,
        "candidateTgId" text NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_coffee_invitations_id" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "idx_network_profiles_telegram_id_unique"');
    await queryRunner.query('DROP TABLE IF EXISTS "coffee_invitations"');
    await queryRunner.query('DROP TABLE IF EXISTS "network_profiles"');
  }
}
