export const FEATURE_KEYS = [
  "core_hr",
  "attendance",
  "leave",
  "documents",
  "basic_reports",
  "payroll",
  "recruitment",
  "performance",
  "workflows",
  "advanced_analytics",
  "automation",
  "audit_logs",
  "integrations",
  "api_access",
  "sso",
  "priority_support",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export function isFeatureKey(value: string): value is FeatureKey {
  return (FEATURE_KEYS as readonly string[]).includes(value);
}
