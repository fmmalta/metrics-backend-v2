export interface LeadsByStage {
  stageId: string;
  stageName: string;
  count: number;
}

export interface InboxMetrics {
  conversationsNew: number;
  messagesIn: number;
  messagesOut: number;
  frtAvgSeconds: number | null;
  artAvgSeconds: number | null;
}

export interface CrmMetrics {
  leadsCreated: number;
  stageMoves: number;
  leadsByStage: LeadsByStage[];
  avgStageTimeSeconds: number | null;
}

export interface OverviewResponse {
  range: {
    from: string;
    to: string;
  };
  inbox: InboxMetrics;
  crm: CrmMetrics;
}
