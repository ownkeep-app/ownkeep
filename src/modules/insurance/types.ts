import type { Attachment } from "@/lib/attachment";

export const INSURANCE_MODULE_ID = "insurance";

/**
 * Stored status. `active` / `paidUp` are still in force; the rest are terminal and show greyed out.
 * Whether an active policy is still paying or already paid up is also derived from its schedule.
 */
export const POLICY_STATUSES = [
  "active",
  "paidUp",
  "claimed",
  "expired",
  "surrendered",
] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

/** Statuses that end a policy: greyed out, no more payments or payouts. */
export const TERMINAL_STATUSES: readonly PolicyStatus[] = [
  "claimed",
  "expired",
  "surrendered",
];

export const POLICY_TYPES = [
  "criticalIllness",
  "life",
  "annuity",
  "endowment",
  "medical",
  "accident",
  "cancer",
  "other",
] as const;
export type PolicyType = (typeof POLICY_TYPES)[number];

export const PAYMENT_FREQUENCIES = ["yearly", "monthly", "single"] as const;
export type PaymentFrequency = (typeof PAYMENT_FREQUENCIES)[number];

/**
 * How a policy carries on past its term. `none`: a fixed schedule of `paymentYears`. `manual` /
 * `auto`: short-term cover (城乡居民医保, 惠民保) renewed every period with no end date, paid by hand
 * or debited automatically; reminders say which.
 */
export const RENEWAL_MODES = ["none", "manual", "auto"] as const;
export type RenewalMode = (typeof RENEWAL_MODES)[number];

export const PAYOUT_FREQUENCIES = ["once", "monthly", "yearly"] as const;
export type PayoutFrequency = (typeof PAYOUT_FREQUENCIES)[number];

/**
 * A point in a policy's life: a calendar day, or an age of the insured person (Chinese policies
 * mostly pay "at 60" rather than on a date). An age resolves to a date through the insured's birth
 * date in the module settings, so one birthday serves every policy that person holds.
 */
export interface PolicyTime {
  /** `YYYY-MM-DD`, or null when the time is given as an age (or not at all). */
  date: string | null;
  age: number | null;
}

/** A way the policy pays out, e.g. "from 2040, 2000 a month" or "at 60, 50000 once". */
export interface PayoutPlan {
  id: string;
  start: PolicyTime;
  frequency: PayoutFrequency;
  amount: number;
  /** How many payments; null pays for life. Ignored for `once`. */
  times: number | null;
  note: string;
}

/** What the policy is worth if cashed in at a given point ("20岁 领14.36万"). */
export interface CashValuePoint {
  id: string;
  at: PolicyTime;
  amount: number;
  note: string;
}

export interface ClaimRecord {
  id: string;
  /** `YYYY-MM-DD` */
  date: string;
  amount: number;
  description: string;
}

/**
 * 电子合同: the policy document, either uploaded (a PDF or photo kept inline in the vault, like
 * Events attachments) or a link to where the insurer hosts it.
 */
export type EContract =
  { type: "file"; file: Attachment } | { type: "link"; url: string };

export interface InsurancePolicy {
  id: string;
  /** 险种名称 */
  name: string;
  policyNumber: string;
  company: string;
  type: PolicyType;
  status: PolicyStatus;
  policyholder: string;
  insured: string;
  beneficiary: string;
  /** Premium per payment, in `currency`. */
  premium: number;
  currency: string;
  paymentFrequency: PaymentFrequency;
  /** How many years premiums are paid for (1 for a single payment). Ignored while renewing. */
  paymentYears: number;
  /** Renewed every period with no fixed end (`manual` / `auto`), or a fixed schedule (`none`). */
  renewal: RenewalMode;
  /** `YYYY-MM-DD` of the first premium; later ones fall on the same day each year / month. */
  firstPaymentDate: string;
  /**
   * `YYYY-MM-DD` from which no more premiums were paid (waiver, claim, surrender), or "" when the
   * schedule ran or runs its course.
   */
  paymentsStoppedOn: string;
  /** Card or account premiums are debited from. */
  paymentAccount: string;
  /** Sum insured as written on the policy, e.g. "10万+分红". */
  sumInsured: string;
  coverage: string;
  /** End of cover; both fields null means for life / not recorded. Ignored while renewing. */
  coverageUntil: PolicyTime;
  /**
   * 保险类型, one of the insurance-only list in Settings (理财 / 消费 / 社保 by default). Not the
   * app-wide category list other modules use.
   */
  kind: string;
  /** 购买处: where the policy was bought, one of the list in Settings (支付宝 / 银行 …), or "". */
  channel: string;
  /** Guaranteed annual rate in percent. */
  guaranteedRate: number | null;
  /** Expected (non-guaranteed, e.g. dividend) annual rate in percent. */
  expectedRate: number | null;
  surrenderValue: number | null;
  /** `YYYY-MM-DD` the surrender value was quoted on, or "". */
  surrenderValueDate: string;
  payouts: PayoutPlan[];
  cashValues: CashValuePoint[];
  claims: ClaimRecord[];
  /** Optional; null when no contract is attached. */
  eContract: EContract | null;
  /**
   * 附件: any other photos / PDFs worth keeping with the policy (chat with the insurer, a benefit
   * illustration), stored inline like Event Tracker attachments.
   */
  attachments: Attachment[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** Insured person → birth date (`YYYY-MM-DD`), stored under `settings.modules.insurance`. */
export type BirthDates = Record<string, string>;
