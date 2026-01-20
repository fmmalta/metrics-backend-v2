import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Conversation } from './entities/conversation.entity';
import { Participant } from './entities/participant.entity';
import { Message } from './entities/message.entity';
import { ConversationService } from './services/conversation.service';
import { MessageService } from './services/message.service';
import { InboxController } from './controllers/inbox.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Conversation, Participant, Message])],
  providers: [ConversationService, MessageService],
  controllers: [InboxController],
  exports: [ConversationService, MessageService],
})
export class InboxModule {}
