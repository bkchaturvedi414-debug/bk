export type DateFilterKey =
  | 'maximum'
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_week'
  | 'this_month';

export type CampaignStatus = 'Active' | 'Paused' | 'Draft' | 'Completed';
export type StatusFilterKey = 'all' | CampaignStatus;
export type SortField = 'default' | 'spent_desc' | 'results_desc' | 'cpr_asc' | 'name_asc';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface DateRangeOption {
  key: DateFilterKey;
  label: string;
  rangeText: string;
}

export interface CampaignMetricSnapshot {
  results: number;
  amountSpent: number;
  reach: number;
  impressions: number;
  linkClicks: number;
}

export interface AdCreative {
  pageName: string;
  pageHandle: string;
  adName: string;
  mediaType: 'Video' | 'Image';
  primaryText: string;
  destinationUrl: string;
  ctaLabel: string;
  durationSeconds: number;
  likesCount: number;
  isLiked: boolean;
  commentsCount: number;
  customMediaDataUrl?: string;
  customThumbnailDataUrl?: string;
  mediaRefId?: string;
  mediaFilename?: string;
  headline?: string;
  aiDisclosure?: boolean;
  websiteOptions?: string[];
  customAvatarDataUrl?: string;
  defaultVideoUrl?: string;
  creativeVariant: 'portrait_red' | 'studio_blue' | 'minimal_dark' | 'warm_editorial';
}

export interface Campaign {
  id: string;
  accountId: string;
  name: string;
  status: CampaignStatus;
  objective: string;
  resultLabel: string;
  dailyBudget: number;
  startDate: string;
  startTime?: string;
  endDate: string | null;
  optimizationGoal: string;
  billingEvent: string;
  adSetName: string;
  adSetStatus: CampaignStatus;
  adSetStartDate: string;
  conversionLocation: string;
  audienceSummary: string;
  placements: string;
  attributionSetting: string;
  creative: AdCreative;
  metricsByDate: Record<DateFilterKey, CampaignMetricSnapshot> &
    Record<string, CampaignMetricSnapshot>;
}

export interface PaymentMethod {
  id: string;
  type: 'UPI' | 'Card' | 'NetBanking';
  label: string;
  details: string;
  isPrimary: boolean;
  addedAt: string;
}

export interface TransactionCampaignBreakdown {
  campaignName: string;
  amount: number;
  impressions: number;
}

export type TransactionStatus = 'Paid' | 'Funded';

export interface BillingTransaction {
  id: string;
  accountId: string;
  dateISO: string;
  displayDateShort: string;
  displayDateFull: string;
  status: TransactionStatus;
  amount: number;
  subtotal: number;
  tax: number;
  billingReason: string;
  paymentMethod: string;
  transactionId: string;
  productType: 'Facebook' | 'Instagram' | 'Meta Ads';
  billingAddress: string;
  isLocalTestEntry?: boolean;
  campaignDateRange?: string;
  campaigns?: TransactionCampaignBreakdown[];
}

export interface AccountNotification {
  id: string;
  title: string;
  body: string;
  timeAgo: string;
  unread: boolean;
  category: 'billing' | 'campaign' | 'policy';
}

export interface AdAccount {
  id: string;
  username: string;
  name: string;
  currency: CurrencyCode;
  availableFunds: number;
  spendingLimitRemaining: number;
  opportunityScore: number;
  recommendationsCount: number;
  taxBannerDismissed: boolean;
  gstNumber: string;
  taxVerified: boolean;
  businessName: string;
  billingAddress: string;
  cityState: string;
  country: string;
  paymentMethods: PaymentMethod[];
  notifications: AccountNotification[];
}

export type ScreenRoute =
  | { name: 'dashboard' }
  | { name: 'select_account' }
  | { name: 'campaign_detail'; campaignId: string }
  | { name: 'edit_setup'; campaignId: string }
  | { name: 'edit_ad_creative'; campaignId: string }
  | { name: 'ad_preview'; campaignId: string }
  | { name: 'billing'; accountId: string }
  | { name: 'payment_activity'; accountId: string }
  | { name: 'transaction_detail'; accountId: string; transactionId: string };

export type DashboardTab = 'home' | 'opportunity' | 'settings';

export interface DataSourceState {
  mode: 'editable_test_workspace' | 'live_meta_api';
  graphVersion: string;
  lastSyncedAt: string | null;
  syncError: string | null;
}
