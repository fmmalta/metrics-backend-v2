import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsEventsTable1705700001000 implements MigrationInterface {
  name = 'CreateAnalyticsEventsTable1705700001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create analytics_events table
    await queryRunner.query(`
      CREATE TABLE "analytics_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "type" character varying(100) NOT NULL,
        "entityType" character varying(50) NOT NULL,
        "entityId" character varying(255) NOT NULL,
        "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_analytics_events" PRIMARY KEY ("id")
      )
    `);

    // Create index on workspaceId and occurredAt for time-range queries
    await queryRunner.query(`
      CREATE INDEX "IDX_analytics_events_workspaceId_occurredAt"
      ON "analytics_events" ("workspaceId", "occurredAt")
    `);

    // Create index on workspaceId, type, and occurredAt for filtered time-range queries
    await queryRunner.query(`
      CREATE INDEX "IDX_analytics_events_workspaceId_type_occurredAt"
      ON "analytics_events" ("workspaceId", "type", "occurredAt")
    `);

    // Create index on workspaceId, entityType, and entityId for entity lookups
    await queryRunner.query(`
      CREATE INDEX "IDX_analytics_events_workspaceId_entityType_entityId"
      ON "analytics_events" ("workspaceId", "entityType", "entityId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop indexes
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_analytics_events_workspaceId_entityType_entityId"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_analytics_events_workspaceId_type_occurredAt"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_analytics_events_workspaceId_occurredAt"`,
    );

    // Drop table
    await queryRunner.query(`DROP TABLE IF EXISTS "analytics_events"`);
  }
}
