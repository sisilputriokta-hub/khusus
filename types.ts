export type AppTab =
  | 'dashboard'
  | 'campaigns'
  | 'adsets'
  | 'ads'
  | 'analytics'
  | 'ai-analyst'
  | 'bookings'
  | 'reports'
  | 'notifications'
  | 'settings';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7d'
  | 'last_14d'
  | 'last_30d'
  | 'this_month'
  | 'custom';

export interface MetaAccountPublic {
  id: string;
  name: string;
  accountId: string;
  source: 'ENV_JSON' | 'ENV_SHARED' | 'RUNTIME';
  maskedToken: string;
  addedAt: string;
  tokenUpdatedAt?: string;
  longLived?: boolean;
}

export interface DiscoveredMetaAccount {
  id: string;
  name: string;
  accountStatus: number;
  currency: string;
  balance: number;
  amountSpent: number;
  spendCap: number;
  businessName: string;
}

export interface AccountDetail {
  accountId: string;
  name: string;
  accountStatus: number;
  disableReason: number;
  currency: string;
  balance: number;
  amountSpent: number;
  spendCap: number;
}

export interface CampaignRow {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  currency: string;
  status: string;
  effectiveStatus: string;
  configuredStatus?: string;
  createdTime?: string;
  isDraft?: boolean;
  objective: string;
  dailyBudget: number;
  lifetimeBudget: number;
  spend: number;
  reach: number;
  impressions: number;
  frequency: number;
  clicks: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  results: number;
  costPerResult: number;
  revenue: number;
  roas: number;
}

export interface AdSetRow {
  id: string;
  name: string;
  campaignId: string;
  campaignName: string;
  accountId: string;
  accountName: string;
  currency: string;
  status: string;
  effectiveStatus: string;
  configuredStatus?: string;
  createdTime?: string;
  isDraft?: boolean;
  targetingLocation: string;
  targetingAge: string;
  placement: string;
  dailyBudget: number;
  lifetimeBudget: number;
  spend: number;
  reach: number;
  impressions: number;
  frequency: number;
  clicks: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  results: number;
  costPerResult: number;
}

export interface AdCreativeRow {
  id: string;
  name: string;
  adSetId: string;
  adSetName: string;
  campaignId: string;
  campaignName: string;
  accountId: string;
  accountName: string;
  currency: string;
  status: string;
  effectiveStatus: string;
  configuredStatus?: string;
  createdTime?: string;
  isDraft?: boolean;
  creativeType: 'IMAGE' | 'VIDEO' | 'CAROUSEL' | 'UNKNOWN';
  previewUrl: string;
  headline: string;
  bodyText: string;
  callToAction: string;
  spend: number;
  reach: number;
  impressions: number;
  clicks: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  results: number;
  costPerResult: number;
  revenue: number;
  roas: number;
}

export type MetaManagedEntityType = 'campaign' | 'adset' | 'ad';

export interface MetaObjectMutation {
  accountId: string;
  objectId: string;
  entityType: MetaManagedEntityType;
  operation: 'update' | 'delete';
  updates?: {
    name?: string;
    status?: 'ACTIVE' | 'PAUSED';
    dailyBudget?: number;
    lifetimeBudget?: number;
  };
}

export interface DailySeriesPoint {
  date: string;
  currency: string;
  spend: number;
  revenue: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  results: number;
  ctr: number;
  cpc: number;
  cpm: number;
  roas: number;
}

export interface AccountDailySeriesPoint extends DailySeriesPoint {
  accountId: string;
  accountName: string;
}

export type LeadStatus = 'New Lead' | 'Contacted' | 'Negotiation' | 'Booked' | 'Lost';

export interface LeadActivity {
  id: string;
  timestamp: string;
  status: LeadStatus;
  note: string;
}

export interface IncomingLeadMessage {
  id: string;
  text: string;
  receivedAt: string;
  handledAt?: string;
}

export interface LeadRecord {
  id: string;
  name: string;
  whatsapp: string;
  campaignId: string;
  campaignName: string;
  adSetName: string;
  adName: string;
  createdAt: string;
  status: LeadStatus;
  notes: string;
  estimatedValue: number;
  currency: string;
  activities: LeadActivity[];
  messages?: IncomingLeadMessage[];
}

export interface BookingRecord {
  id: string;
  leadId?: string;
  customerName: string;
  whatsapp: string;
  serviceName: string;
  campaignName: string;
  amount: number;
  currency: string;
  bookingDate: string;
  paymentStatus: 'Paid' | 'Pending' | 'Cancelled';
  notes: string;
}

export type NotificationType =
  | 'spend_limit'
  | 'cpr_spike'
  | 'ctr_drop'
  | 'campaign_paused'
  | 'sync_error'
  | 'summary';

export interface AppNotification {
  id: string;
  type: NotificationType;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  metricContext?: string;
}

export interface WorkspaceSettings {
  userName: string;
  userRole: 'Admin' | 'Staff';
  businessName: string;
  defaultCurrency: string;
  timezone: string;
  dailySpendLimit: number;
  minCtrThreshold: number;
  maxCprThreshold: number;
  pushNotifications: boolean;
  theme: 'light' | 'dark';
  autoSyncMinutes: number;
}

export interface AiAnalysisResponse {
  id: string;
  timestamp: string;
  mode: string;
  dateRangeLabel: string;
  currency: string;
  summary: string;
  dailySummary: string;
  costAlerts: string[];
  ctrAlerts: string[];
  topCampaigns: string[];
  evaluateCampaigns: string[];
  recommendations: string[];
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  target: string;
  ip: string;
}

export interface MetaBundleError {
  accountId: string;
  name: string;
  error: string;
}

export interface MetaBundleWarning {
  accountId: string;
  name: string;
  message: string;
}
