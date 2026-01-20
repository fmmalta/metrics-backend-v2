import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIntegrationsTables1705700002000 implements MigrationInterface {
  name = 'CreateIntegrationsTables1705700002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create integrations table
    await queryRunner.query(`
      CREATE TABLE "integrations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "provider" character varying(50) NOT NULL,
        "status" character varying(50) NOT NULL DEFAULT 'active',
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_integrations" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_integrations_workspaceId_provider"
      ON "integrations" ("workspaceId", "provider")
    `);

    // Create integration_accounts table
    await queryRunner.query(`
      CREATE TABLE "integration_accounts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "integrationId" uuid NOT NULL,
        "type" character varying(50) NOT NULL,
        "externalId" character varying(255) NOT NULL,
        "displayName" character varying(255) NOT NULL,
        "accessTokenEncrypted" text NOT NULL,
        "tokenExpiresAt" TIMESTAMP WITH TIME ZONE,
        "isEnabled" boolean NOT NULL DEFAULT false,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_integration_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_integration_accounts_integration" FOREIGN KEY ("integrationId")
          REFERENCES "integrations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_integration_accounts_integrationId_externalId"
      ON "integration_accounts" ("integrationId", "externalId")
    `);

    // Create webhook_events table
    await queryRunner.query(`
      CREATE TABLE "webhook_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid,
        "provider" character varying(50) NOT NULL,
        "externalEventId" character varying(255),
        "payloadHash" character varying(255),
        "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "payload" jsonb NOT NULL,
        "processedAt" TIMESTAMP WITH TIME ZONE,
        "status" character varying(50) NOT NULL DEFAULT 'pending',
        "error" text,
        CONSTRAINT "PK_webhook_events" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_webhook_events_workspaceId_provider_receivedAt"
      ON "webhook_events" ("workspaceId", "provider", "receivedAt")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_webhook_events_provider_externalEventId"
      ON "webhook_events" ("provider", "externalEventId")
      WHERE "externalEventId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_webhook_events_provider_externalEventId"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_webhook_events_workspaceId_provider_receivedAt"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "webhook_events"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_integration_accounts_integrationId_externalId"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "integration_accounts"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_integrations_workspaceId_provider"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "integrations"`);
  }
}
