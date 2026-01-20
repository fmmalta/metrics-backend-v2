import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInboxTables1705700003000 implements MigrationInterface {
  name = 'CreateInboxTables1705700003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create participants table
    await queryRunner.query(`
      CREATE TABLE "participants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "provider" character varying(50) NOT NULL,
        "externalId" character varying(255) NOT NULL,
        "type" character varying(50) NOT NULL DEFAULT 'contact',
        "name" character varying(255),
        "email" character varying(255),
        "phone" character varying(50),
        "avatarUrl" text,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_participants" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_participants_workspaceId_provider_externalId"
      ON "participants" ("workspaceId", "provider", "externalId")
    `);

    // Create conversations table
    await queryRunner.query(`
      CREATE TABLE "conversations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "integrationAccountId" uuid,
        "provider" character varying(50) NOT NULL,
        "channel" character varying(50) NOT NULL,
        "externalId" character varying(255) NOT NULL,
        "status" character varying(50) NOT NULL DEFAULT 'open',
        "subject" text,
        "lastMessageAt" TIMESTAMP WITH TIME ZONE,
        "unreadCount" integer NOT NULL DEFAULT 0,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_conversations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_conversations_integration_account" FOREIGN KEY ("integrationAccountId")
          REFERENCES "integration_accounts"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_conversations_workspaceId_provider_externalId"
      ON "conversations" ("workspaceId", "provider", "externalId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_conversations_workspaceId_status_lastMessageAt"
      ON "conversations" ("workspaceId", "status", "lastMessageAt" DESC)
    `);

    // Create messages table
    await queryRunner.query(`
      CREATE TABLE "messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "conversationId" uuid NOT NULL,
        "senderId" uuid,
        "provider" character varying(50) NOT NULL,
        "externalId" character varying(255),
        "direction" character varying(50) NOT NULL,
        "type" character varying(50) NOT NULL DEFAULT 'text',
        "content" text,
        "attachments" jsonb NOT NULL DEFAULT '[]',
        "status" character varying(50) NOT NULL DEFAULT 'sent',
        "sentAt" TIMESTAMP WITH TIME ZONE,
        "deliveredAt" TIMESTAMP WITH TIME ZONE,
        "readAt" TIMESTAMP WITH TIME ZONE,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_messages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_messages_conversation" FOREIGN KEY ("conversationId")
          REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_messages_sender" FOREIGN KEY ("senderId")
          REFERENCES "participants"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_messages_conversationId_createdAt"
      ON "messages" ("conversationId", "createdAt")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_messages_provider_externalId"
      ON "messages" ("provider", "externalId")
      WHERE "externalId" IS NOT NULL
    `);

    // Create conversation_participants junction table
    await queryRunner.query(`
      CREATE TABLE "conversation_participants" (
        "conversationId" uuid NOT NULL,
        "participantId" uuid NOT NULL,
        CONSTRAINT "PK_conversation_participants" PRIMARY KEY ("conversationId", "participantId"),
        CONSTRAINT "FK_conversation_participants_conversation" FOREIGN KEY ("conversationId")
          REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_conversation_participants_participant" FOREIGN KEY ("participantId")
          REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_conversation_participants_participantId"
      ON "conversation_participants" ("participantId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_conversation_participants_participantId"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "conversation_participants"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_messages_provider_externalId"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_messages_conversationId_createdAt"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "messages"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_conversations_workspaceId_status_lastMessageAt"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_conversations_workspaceId_provider_externalId"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "conversations"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_participants_workspaceId_provider_externalId"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "participants"`);
  }
}
