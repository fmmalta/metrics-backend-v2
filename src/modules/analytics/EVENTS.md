# Analytics Events Documentation

## Supported Event Types

### CRM Events

#### `lead_created`
Tracked when a new lead is created in the CRM.

**Entity Type:** `lead`
**Entity ID:** Lead ID (UUID)

**Payload:**
```json
{
  "leadId": "uuid",
  "pipelineId": "uuid",
  "stageId": "uuid",
  "firstName": "string",
  "lastName": "string (optional)",
  "email": "string (optional)"
}
```

**Auto-tracked:** Yes (via `LeadService.create()`)

---

#### `lead_stage_moved`
Tracked when a lead is moved between stages.

**Entity Type:** `lead`
**Entity ID:** Lead ID (UUID)

**Payload:**
```json
{
  "leadId": "uuid",
  "pipelineId": "uuid",
  "fromStageId": "uuid | null",
  "toStageId": "uuid"
}
```

**Auto-tracked:** Yes (via `LeadService.moveStage()`)

---

### Inbox Events

#### `message_received`
Tracked when an inbound message is received.

**Entity Type:** `message`
**Entity ID:** Message ID (UUID)

**Payload:**
```json
{
  "messageId": "uuid",
  "conversationId": "uuid",
  "senderId": "string (optional)",
  "content": "string (optional)"
}
```

**Auto-tracked:** No (call `POST /analytics/events` or use `AnalyticsService.trackMessageReceived()`)

---

#### `message_sent`
Tracked when an outbound message is sent.

**Entity Type:** `message`
**Entity ID:** Message ID (UUID)

**Payload:**
```json
{
  "messageId": "uuid",
  "conversationId": "uuid",
  "recipientId": "string (optional)",
  "content": "string (optional)"
}
```

**Auto-tracked:** No (call `POST /analytics/events` or use `AnalyticsService.trackMessageSent()`)

---

#### `conversation_started`
Tracked when a new conversation is started.

**Entity Type:** `conversation`
**Entity ID:** Conversation ID (UUID)

**Payload:**
```json
{
  "conversationId": "uuid",
  "contactId": "string (optional)",
  "channel": "string (optional)"
}
```

**Auto-tracked:** No (call `POST /analytics/events` or use `AnalyticsService.trackConversationStarted()`)

---

## API Usage

### Track Event Manually
```http
POST /analytics/events
Content-Type: application/json
Authorization: Bearer <token>

{
  "type": "message_received",
  "entityType": "message",
  "entityId": "550e8400-e29b-41d4-a716-446655440001",
  "occurredAt": "2024-01-15T10:30:00Z",
  "payload": {
    "messageId": "550e8400-e29b-41d4-a716-446655440001",
    "conversationId": "550e8400-e29b-41d4-a716-446655440002",
    "content": "Hello!"
  }
}
```

### Get Overview Metrics
```http
GET /analytics/overview?from=2024-01-01&to=2024-01-31
Authorization: Bearer <token>
```

**Response:**
```json
{
  "range": {
    "from": "2024-01-01",
    "to": "2024-01-31"
  },
  "inbox": {
    "conversationsNew": 15,
    "messagesIn": 150,
    "messagesOut": 120,
    "frtAvgSeconds": 300,
    "artAvgSeconds": 180
  },
  "crm": {
    "leadsCreated": 25,
    "stageMoves": 45,
    "leadsByStage": [
      { "stageId": "uuid", "stageName": "New", "count": 10 },
      { "stageId": "uuid", "stageName": "Qualified", "count": 8 }
    ],
    "avgStageTimeSeconds": 86400
  }
}
```

---

## Metrics Calculations

| Metric | Description | Calculation |
|--------|-------------|-------------|
| `conversationsNew` | New conversations in period | COUNT(conversation_started events) |
| `messagesIn` | Inbound messages | COUNT(message_received events) |
| `messagesOut` | Outbound messages | COUNT(message_sent events) |
| `frtAvgSeconds` | First Response Time | AVG(first outbound - first inbound per conversation) |
| `artAvgSeconds` | Average Response Time | AVG(outbound - previous inbound per conversation) |
| `leadsCreated` | Leads created in period | COUNT(lead_created events) |
| `stageMoves` | Stage transitions | COUNT(lead_stage_moved events) |
| `leadsByStage` | Current lead distribution | GROUP BY stageId from leads table |
| `avgStageTimeSeconds` | Average time in stages | AVG(time between stage changes in history) |

---

## Integration Example

To integrate analytics tracking in other modules:

```typescript
import { Inject, Optional } from '@nestjs/common';
import {
  ANALYTICS_TRACKER,
  IAnalyticsTracker,
} from '../analytics/interfaces/analytics-tracker.interface';

@Injectable()
export class MyService {
  constructor(
    @Optional()
    @Inject(ANALYTICS_TRACKER)
    private readonly analyticsTracker?: IAnalyticsTracker,
  ) {}

  async doSomething() {
    // ... your logic

    if (this.analyticsTracker) {
      await this.analyticsTracker.trackMessageReceived(workspaceId, {
        messageId: 'uuid',
        conversationId: 'uuid',
      });
    }
  }
}
```
