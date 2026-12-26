interface MetaActionValue {
  action_type?: unknown;
  value?: unknown;
}

export interface MetaResultContext {
  objective?: unknown;
  optimizationGoal?: unknown;
  promotedObject?: unknown;
  reach?: number;
  impressions?: number;
}

const ACTION_TYPES_BY_CUSTOM_EVENT: Record<string, string[]> = {
  PURCHASE: ['offsite_conversion.fb_pixel_purchase', 'omni_purchase', 'purchase'],
  LEAD: [
    'onsite_conversion.lead_grouped',
    'onsite_conversion.lead',
    'offsite_conversion.fb_pixel_lead',
    'lead',
  ],
  COMPLETE_REGISTRATION: [
    'offsite_conversion.fb_pixel_complete_registration',
    'complete_registration',
  ],
  ADD_TO_CART: [
    'offsite_conversion.fb_pixel_add_to_cart',
    'omni_add_to_cart',
    'add_to_cart',
  ],
  INITIATED_CHECKOUT: [
    'offsite_conversion.fb_pixel_initiate_checkout',
    'omni_initiated_checkout',
    'initiate_checkout',
  ],
  VIEW_CONTENT: [
    'offsite_conversion.fb_pixel_view_content',
    'omni_view_content',
    'view_content',
  ],
};

const ACTION_TYPES_BY_OPTIMIZATION_GOAL: Record<string, string[]> = {
  APP_INSTALLS: ['mobile_app_install', 'app_install'],
  CONVERSATIONS: ['onsite_conversion.messaging_conversation_started_7d'],
  LANDING_PAGE_VIEWS: ['landing_page_view'],
  LEAD_GENERATION: ACTION_TYPES_BY_CUSTOM_EVENT.LEAD,
  LINK_CLICKS: ['link_click'],
  PAGE_LIKES: ['like'],
  POST_ENGAGEMENT: ['post_engagement'],
  QUALITY_LEAD: ACTION_TYPES_BY_CUSTOM_EVENT.LEAD,
  THRUPLAY: ['thruplay'],
};

const ACTION_TYPES_BY_OBJECTIVE: Record<string, string[]> = {
  APP_PROMOTION: ACTION_TYPES_BY_OPTIMIZATION_GOAL.APP_INSTALLS,
  BRAND_AWARENESS: ['reach'],
  IMPRESSIONS: ['impressions'],
  LINK_CLICKS: ACTION_TYPES_BY_OPTIMIZATION_GOAL.LINK_CLICKS,
  MESSAGES: ACTION_TYPES_BY_OPTIMIZATION_GOAL.CONVERSATIONS,
  LEAD_GENERATION: ACTION_TYPES_BY_CUSTOM_EVENT.LEAD,
  POST_ENGAGEMENT: ACTION_TYPES_BY_OPTIMIZATION_GOAL.POST_ENGAGEMENT,
  REACH: ['reach'],
  OUTCOME_AWARENESS: ['reach'],
  OUTCOME_APP_PROMOTION: ACTION_TYPES_BY_OPTIMIZATION_GOAL.APP_INSTALLS,
  OUTCOME_LEADS: ACTION_TYPES_BY_CUSTOM_EVENT.LEAD,
  OUTCOME_SALES: ACTION_TYPES_BY_CUSTOM_EVENT.PURCHASE,
  OUTCOME_TRAFFIC: ACTION_TYPES_BY_OPTIMIZATION_GOAL.LINK_CLICKS,
  VIDEO_VIEWS: ['thruplay'],
};

function toActionValues(value: unknown): MetaActionValue[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is MetaActionValue => Boolean(item) && typeof item === 'object'
    );
  }
  return value && typeof value === 'object' ? [value as MetaActionValue] : [];
}

function parseActionValue(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function extractMetaResultCount(value: unknown): number | null {
  const values = toActionValues(value)
    .map((action) => parseActionValue(action.value))
    .filter((actionValue): actionValue is number => actionValue !== null);
  return values.length > 0 ? values.reduce((total, actionValue) => total + actionValue, 0) : null;
}

function getFallbackActionTypes(context: MetaResultContext): string[] {
  const promotedObject =
    context.promotedObject && typeof context.promotedObject === 'object'
      ? (context.promotedObject as Record<string, unknown>)
      : {};
  const customEventType =
    typeof promotedObject.custom_event_type === 'string'
      ? promotedObject.custom_event_type.toUpperCase()
      : '';
  if (customEventType && ACTION_TYPES_BY_CUSTOM_EVENT[customEventType]) {
    return ACTION_TYPES_BY_CUSTOM_EVENT[customEventType];
  }

  const optimizationGoal =
    typeof context.optimizationGoal === 'string' ? context.optimizationGoal.toUpperCase() : '';
  if (optimizationGoal === 'REACH') return ['reach'];
  if (optimizationGoal === 'IMPRESSIONS') return ['impressions'];
  if (optimizationGoal === 'AD_RECALL_LIFT') return ['estimated_ad_recallers'];
  if (ACTION_TYPES_BY_OPTIMIZATION_GOAL[optimizationGoal]) {
    return ACTION_TYPES_BY_OPTIMIZATION_GOAL[optimizationGoal];
  }

  const objective = typeof context.objective === 'string' ? context.objective.toUpperCase() : '';
  return ACTION_TYPES_BY_OBJECTIVE[objective] || [];
}

function extractActionCount(actions: unknown, actionTypes: string[]): number {
  const values = toActionValues(actions);
  for (const actionType of actionTypes) {
    const matches = values.filter((action) => action.action_type === actionType);
    if (matches.length === 0) continue;
    return matches.reduce((total, action) => total + (parseActionValue(action.value) || 0), 0);
  }
  return 0;
}

export function normalizeMetaResults(
  actionsResults: unknown,
  actions: unknown,
  context: MetaResultContext = {}
): number {
  const officialResult = extractMetaResultCount(actionsResults);
  if (officialResult !== null) return officialResult;

  const actionTypes = getFallbackActionTypes(context);
  if (actionTypes.includes('reach')) {
    return parseActionValue(context.reach) || 0;
  }
  if (actionTypes.includes('impressions')) {
    return parseActionValue(context.impressions) || 0;
  }
  return extractActionCount(actions, actionTypes);
}
