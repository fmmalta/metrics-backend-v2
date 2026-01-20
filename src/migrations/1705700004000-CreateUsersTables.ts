import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersTables1705700004000 implements MigrationInterface {
  name = 'CreateUsersTables1705700004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create workspaces table
    await queryRunner.query(`
      CREATE TABLE "workspaces" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" varchar(255) NOT NULL,
        "slug" varchar(100),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_workspaces" PRIMARY KEY ("id")
      )
    `);

    // Create unique index on workspace name
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_workspaces_name" ON "workspaces" ("name")
    `);

    // Create users table
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "email" varchar(255) NOT NULL,
        "passwordHash" varchar(255) NOT NULL,
        "firstName" varchar(100) NOT NULL,
        "lastName" varchar(100),
        "role" varchar(20) NOT NULL DEFAULT 'owner',
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "refreshTokenHash" varchar(255),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "FK_users_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    // Create indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_users_workspaceId" ON "users" ("workspaceId")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_users_workspace_email" ON "users" ("workspaceId", "email")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_users_workspace_email"`);
    await queryRunner.query(`DROP INDEX "IDX_users_workspaceId"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP INDEX "IDX_workspaces_name"`);
    await queryRunner.query(`DROP TABLE "workspaces"`);
  }
}
