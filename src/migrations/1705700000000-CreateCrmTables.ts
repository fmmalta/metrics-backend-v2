import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCrmTables1705700000000 implements MigrationInterface {
  name = 'CreateCrmTables1705700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create pipelines table
    await queryRunner.query(`
      CREATE TABLE "pipelines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pipelines" PRIMARY KEY ("id")
      )
    `);

    // Create index on workspaceId for pipelines
    await queryRunner.query(`
      CREATE INDEX "IDX_pipelines_workspaceId" ON "pipelines" ("workspaceId")
    `);

    // Create stages table
    await queryRunner.query(`
      CREATE TABLE "stages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "pipelineId" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "color" character varying(7),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_stages_pipeline" FOREIGN KEY ("pipelineId")
          REFERENCES "pipelines"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    // Create composite index on pipelineId and position for stages
    await queryRunner.query(`
      CREATE INDEX "IDX_stages_pipelineId_position" ON "stages" ("pipelineId", "position")
    `);

    // Create leads table
    await queryRunner.query(`
      CREATE TABLE "leads" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "pipelineId" uuid NOT NULL,
        "stageId" uuid NOT NULL,
        "firstName" character varying(255) NOT NULL,
        "lastName" character varying(255),
        "email" character varying(255),
        "phone" character varying(50),
        "tagsJson" jsonb NOT NULL DEFAULT '[]',
        "source" character varying(50) NOT NULL DEFAULT 'manual',
        "lastContactedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_leads" PRIMARY KEY ("id"),
        CONSTRAINT "FK_leads_pipeline" FOREIGN KEY ("pipelineId")
          REFERENCES "pipelines"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_leads_stage" FOREIGN KEY ("stageId")
          REFERENCES "stages"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);

    // Create index on workspaceId for leads
    await queryRunner.query(`
      CREATE INDEX "IDX_leads_workspaceId" ON "leads" ("workspaceId")
    `);

    // Create composite index on pipelineId and stageId for leads
    await queryRunner.query(`
      CREATE INDEX "IDX_leads_pipelineId_stageId" ON "leads" ("pipelineId", "stageId")
    `);

    // Create lead_stage_history table
    await queryRunner.query(`
      CREATE TABLE "lead_stage_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "leadId" uuid NOT NULL,
        "fromStageId" uuid,
        "toStageId" uuid NOT NULL,
        "changedByUserId" uuid NOT NULL,
        "changedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lead_stage_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lead_stage_history_lead" FOREIGN KEY ("leadId")
          REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_lead_stage_history_fromStage" FOREIGN KEY ("fromStageId")
          REFERENCES "stages"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_lead_stage_history_toStage" FOREIGN KEY ("toStageId")
          REFERENCES "stages"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);

    // Create composite index on leadId and changedAt for lead_stage_history
    await queryRunner.query(`
      CREATE INDEX "IDX_lead_stage_history_leadId_changedAt" ON "lead_stage_history" ("leadId", "changedAt")
    `);

    // Enable uuid-ossp extension if not exists
    await queryRunner.query(`
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop indexes
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_lead_stage_history_leadId_changedAt"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_leads_pipelineId_stageId"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_leads_workspaceId"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_stages_pipelineId_position"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_pipelines_workspaceId"`);

    // Drop tables in reverse order of creation
    await queryRunner.query(`DROP TABLE IF EXISTS "lead_stage_history"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leads"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "pipelines"`);
  }
}
