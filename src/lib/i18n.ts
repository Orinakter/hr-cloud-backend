import type { Request } from "express";

export const SUPPORTED_LOCALES = ["en", "bn", "hi"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = "en";

const CATALOG: Record<SupportedLocale, Record<string, string>> = {
  en: {
    INTERNAL_ERROR: "Internal server error",
    ROUTE_NOT_FOUND: "The requested route was not found",
    VALIDATION_ERROR: "Validation failed",
    NOT_FOUND: "The requested record was not found",
    CONFLICT: "A record with the same unique value already exists",
    RELATION_CONFLICT: "The operation conflicts with related records",
    DATABASE_ERROR: "Database operation failed",
    INVALID_JSON: "Malformed JSON request body",
    FORBIDDEN: "You do not have permission to perform this action",
    AUTH_REQUIRED: "Authentication is required",
    AUTH_INVALID_CREDENTIALS: "Invalid email or password",
    AUTH_ACCOUNT_LOCKED: "Account is temporarily locked due to too many failed login attempts",
    AUTH_ACCOUNT_DISABLED: "This account has been deactivated",
    AUTH_TOKEN_INVALID: "Invalid access token",
    AUTH_TOKEN_EXPIRED: "Access token has expired",
    AUTH_REFRESH_MISSING: "Refresh token is required",
    AUTH_REFRESH_INVALID: "Refresh token is invalid",
    AUTH_REFRESH_REUSED: "Refresh token reuse detected; session family revoked",
    AUTH_REFRESH_EXPIRED: "Refresh token has expired",
    AUTH_SESSION_INVALID: "Session is no longer valid",
    AUTH_USER_NOT_FOUND: "User no longer exists",
    EMAIL_ALREADY_REGISTERED: "An account with this email already exists",
    ORGANIZATION_REQUIRED: "This operation requires an organization account",
    ORGANIZATION_NOT_FOUND: "Organization not found",
    USER_NOT_FOUND: "User not found",
    USER_EMAIL_TAKEN: "A user with this email already exists",
    USER_SELF_MODIFICATION: "You cannot deactivate your own account or change your own role",
    USER_LAST_ADMIN: "At least one active administrator is required",
    SESSION_NOT_FOUND: "Session not found",
    FILE_TOO_LARGE: "Uploaded file exceeds the allowed size",
    UPLOAD_ERROR: "File upload failed",
    FEATURE_NOT_AVAILABLE: "This feature is not available on your current plan",
    PLAN_LIMIT_REACHED: "Your plan limit has been reached",
    PLAN_NOT_CONFIGURED: "Subscription plans are not configured",
    PLAN_NOT_FOUND: "Plan not found",
    PLAN_CODE_TAKEN: "A plan with this code already exists",
    PLAN_IN_USE: "Plan cannot be deleted while subscriptions reference it",
    PRICE_NOT_FOUND: "Plan price not found",
    PRICE_ALREADY_EXISTS: "A price for this plan, billing cycle and currency already exists",
    STRIPE_PRICE_ID_TAKEN: "This Stripe price ID is already linked to another price",
    SUBSCRIPTION_NOT_FOUND: "Subscription not found",
    SUBSCRIPTION_ALREADY_ACTIVE: "Organization already has an active Stripe subscription",
    SUBSCRIPTION_NOT_ACTIVE: "An active Stripe subscription is required for this operation",
    SUBSCRIPTION_NOT_CANCELING: "Subscription is not scheduled for cancellation",
    BILLING_PLAN_NOT_PURCHASABLE: "This plan cannot be purchased through Stripe checkout",
    BILLING_PRICE_UNAVAILABLE: "No active price is configured for this plan and billing cycle",
    BILLING_PRICE_NOT_SYNCED: "Stripe price for this plan is not synced yet",
    BILLING_CUSTOMER_NOT_FOUND: "No Stripe customer exists for this organization yet",
    STRIPE_NOT_CONFIGURED: "Stripe billing is not configured",
    STRIPE_ERROR: "Billing provider request failed",
    WEBHOOK_NOT_CONFIGURED: "Stripe webhook signing secret is not configured",
    WEBHOOK_SIGNATURE_INVALID: "Invalid Stripe webhook signature",
    WEBHOOK_PAYLOAD_INVALID: "Stripe webhook payload is missing or invalid",
  },
  bn: {
    INTERNAL_ERROR: "অভ্যন্তরীণ সার্ভার ত্রুটি",
    ROUTE_NOT_FOUND: "অনুরোধ করা রুটটি পাওয়া যায়নি",
    VALIDATION_ERROR: "যাচাইকরণ ব্যর্থ হয়েছে",
    NOT_FOUND: "অনুরোধ করা রেকর্ডটি পাওয়া যায়নি",
    CONFLICT: "একই অনন্য মানের একটি রেকর্ড ইতিমধ্যে বিদ্যমান",
    RELATION_CONFLICT: "কার্যক্রমটি সম্পর্কিত রেকর্ডের সাথে সংঘর্ষে রয়েছে",
    DATABASE_ERROR: "ডেটাবেস অপারেশন ব্যর্থ হয়েছে",
    INVALID_JSON: "অবৈধ JSON অনুরোধ বডি",
    FORBIDDEN: "এই কাজটি করার অনুমতি আপনার নেই",
    AUTH_REQUIRED: "প্রমাণীকরণ প্রয়োজন",
    AUTH_INVALID_CREDENTIALS: "অবৈধ ইমেল বা পাসওয়ার্ড",
    AUTH_ACCOUNT_LOCKED: "অনেকবার ব্যর্থ লগইন প্রচেষ্টার কারণে অ্যাকাউন্টটি সাময়িকভাবে লক করা হয়েছে",
    AUTH_ACCOUNT_DISABLED: "এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে",
    AUTH_TOKEN_INVALID: "অবৈধ অ্যাক্সেস টোকেন",
    AUTH_TOKEN_EXPIRED: "অ্যাক্সেস টোকেনের মেয়াদ শেষ হয়ে গেছে",
    AUTH_REFRESH_MISSING: "রিফ্রেশ টোকেন প্রয়োজন",
    AUTH_REFRESH_INVALID: "রিফ্রেশ টোকেন অবৈধ",
    AUTH_REFRESH_REUSED: "রিফ্রেশ টোকেন পুনরায় ব্যবহার সনাক্ত হয়েছে; সেশন পরিবার বাতিল করা হয়েছে",
    AUTH_REFRESH_EXPIRED: "রিফ্রেশ টোকেনের মেয়াদ শেষ হয়ে গেছে",
    AUTH_SESSION_INVALID: "সেশন আর বৈধ নয়",
    AUTH_USER_NOT_FOUND: "ব্যবহারকারী আর নেই",
    EMAIL_ALREADY_REGISTERED: "এই ইমেল দিয়ে একটি অ্যাকাউন্ট ইতিমধ্যে বিদ্যমান",
    ORGANIZATION_REQUIRED: "এই কাজের জন্য একটি প্রতিষ্ঠান অ্যাকাউন্ট প্রয়োজন",
    ORGANIZATION_NOT_FOUND: "প্রতিষ্ঠান পাওয়া যায়নি",
    USER_NOT_FOUND: "ব্যবহারকারী পাওয়া যায়নি",
    USER_EMAIL_TAKEN: "এই ইমেল দিয়ে একজন ব্যবহারকারী ইতিমধ্যে বিদ্যমান",
    USER_SELF_MODIFICATION: "আপনি নিজের অ্যাকাউন্ট নিষ্ক্রিয় করতে বা নিজের ভূমিকা পরিবর্তন করতে পারবেন না",
    USER_LAST_ADMIN: "কমপক্ষে একজন সক্রিয় প্রশাসক প্রয়োজন",
    SESSION_NOT_FOUND: "সেশন পাওয়া যায়নি",
    FILE_TOO_LARGE: "আপলোড করা ফাইল অনুমোদিত আকারের চেয়ে বড়",
    UPLOAD_ERROR: "ফাইল আপলোড ব্যর্থ হয়েছে",
    FEATURE_NOT_AVAILABLE: "এই বৈশিষ্ট্যটি আপনার বর্তমান প্ল্যানে উপলব্ধ নয়",
    PLAN_LIMIT_REACHED: "আপনার প্ল্যানের সীমা পূর্ণ হয়ে গেছে",
    PLAN_NOT_CONFIGURED: "সাবস্ক্রিপশন প্ল্যান কনফিগার করা নেই",
    PLAN_NOT_FOUND: "প্ল্যান পাওয়া যায়নি",
    PLAN_CODE_TAKEN: "এই কোড দিয়ে একটি প্ল্যান ইতিমধ্যে বিদ্যমান",
    PLAN_IN_USE: "সাবস্ক্রিপশন এই প্ল্যানটি ব্যবহার করছে, তাই এটি মুছে ফেলা যাবে না",
    PRICE_NOT_FOUND: "প্ল্যানের মূল্য পাওয়া যায়নি",
    PRICE_ALREADY_EXISTS: "এই প্ল্যান, চার্জ চক্র এবং মুদ্রার জন্য একটি মূল্য ইতিমধ্যে বিদ্যমান",
    STRIPE_PRICE_ID_TAKEN: "এই Stripe প্রাইস আইডি ইতিমধ্যে অন্য মূল্যের সাথে যুক্ত",
    SUBSCRIPTION_NOT_FOUND: "সাবস্ক্রিপশন পাওয়া যায়নি",
    SUBSCRIPTION_ALREADY_ACTIVE: "প্রতিষ্ঠানের ইতিমধ্যে একটি সক্রিয় Stripe সাবস্ক্রিপশন রয়েছে",
    SUBSCRIPTION_NOT_ACTIVE: "এই কাজের জন্য একটি সক্রিয় Stripe সাবস্ক্রিপশন প্রয়োজন",
    SUBSCRIPTION_NOT_CANCELING: "সাবস্ক্রিপশন বাতিলের জন্য নির্ধারিত নয়",
    BILLING_PLAN_NOT_PURCHASABLE: "এই প্ল্যানটি Stripe চেকআউটের মাধ্যমে কেনা যাবে না",
    BILLING_PRICE_UNAVAILABLE: "এই প্ল্যান ও চার্জ চক্রের জন্য কোনো সক্রিয় মূল্য কনফিগার করা নেই",
    BILLING_PRICE_NOT_SYNCED: "এই প্ল্যানের Stripe মূল্য এখনও সিঙ্ক করা হয়নি",
    BILLING_CUSTOMER_NOT_FOUND: "এই প্রতিষ্ঠানের জন্য এখনও কোনো Stripe গ্রাহক নেই",
    STRIPE_NOT_CONFIGURED: "Stripe বিলিং কনফিগার করা নেই",
    STRIPE_ERROR: "বিলিং প্রদানকারীর অনুরোধ ব্যর্থ হয়েছে",
    WEBHOOK_NOT_CONFIGURED: "Stripe ওয়েবহুক সাইনিং সিক্রেট কনফিগার করা নেই",
    WEBHOOK_SIGNATURE_INVALID: "অবৈধ Stripe ওয়েবহুক স্বাক্ষর",
    WEBHOOK_PAYLOAD_INVALID: "Stripe ওয়েবহুক পেলোড অনুপস্থিত বা অবৈধ",
  },
  hi: {
    INTERNAL_ERROR: "आंतरिक सर्वर त्रुटि",
    ROUTE_NOT_FOUND: "अनुरोधित रूट नहीं मिला",
    VALIDATION_ERROR: "सत्यापन विफल रहा",
    NOT_FOUND: "अनुरोधित रिकॉर्ड नहीं मिला",
    CONFLICT: "समान अद्वितीय मान वाला रिकॉर्ड पहले से मौजूद है",
    RELATION_CONFLICT: "यह ऑपरेशन संबंधित रिकॉर्ड के साथ टकराव में है",
    DATABASE_ERROR: "डेटाबेस ऑपरेशन विफल रहा",
    INVALID_JSON: "अमान्य JSON अनुरोध बॉडी",
    FORBIDDEN: "आपको यह कार्य करने की अनुमति नहीं है",
    AUTH_REQUIRED: "प्रमाणीकरण आवश्यक है",
    AUTH_INVALID_CREDENTIALS: "अमान्य ईमेल या पासवर्ड",
    AUTH_ACCOUNT_LOCKED: "बहुत अधिक असफल लॉगिन प्रयासों के कारण खाता अस्थायी रूप से लॉक है",
    AUTH_ACCOUNT_DISABLED: "यह खाता निष्क्रिय कर दिया गया है",
    AUTH_TOKEN_INVALID: "अमान्य एक्सेस टोकन",
    AUTH_TOKEN_EXPIRED: "एक्सेस टोकन की अवधि समाप्त हो गई है",
    AUTH_REFRESH_MISSING: "रिफ्रेश टोकन आवश्यक है",
    AUTH_REFRESH_INVALID: "रिफ्रेश टोकन अमान्य है",
    AUTH_REFRESH_REUSED: "रिफ्रेश टोकन का पुन: उपयोग पाया गया; सत्र परिवार रद्द कर दिया गया है",
    AUTH_REFRESH_EXPIRED: "रिफ्रेश टोकन की अवधि समाप्त हो गई है",
    AUTH_SESSION_INVALID: "सत्र अब मान्य नहीं है",
    AUTH_USER_NOT_FOUND: "उपयोगकर्ता अब मौजूद नहीं है",
    EMAIL_ALREADY_REGISTERED: "इस ईमेल के साथ एक खाता पहले से मौजूद है",
    ORGANIZATION_REQUIRED: "इस ऑपरेशन के लिए संगठन खाता आवश्यक है",
    ORGANIZATION_NOT_FOUND: "संगठन नहीं मिला",
    USER_NOT_FOUND: "उपयोगकर्ता नहीं मिला",
    USER_EMAIL_TAKEN: "इस ईमेल के साथ एक उपयोगकर्ता पहले से मौजूद है",
    USER_SELF_MODIFICATION: "आप अपना खाता निष्क्रिय नहीं कर सकते और न ही अपनी भूमिका बदल सकते हैं",
    USER_LAST_ADMIN: "कम से कम एक सक्रिय प्रशासक आवश्यक है",
    SESSION_NOT_FOUND: "सत्र नहीं मिला",
    FILE_TOO_LARGE: "अपलोड की गई फ़ाइल अनुमत आकार से अधिक है",
    UPLOAD_ERROR: "फ़ाइल अपलोड विफल रहा",
    FEATURE_NOT_AVAILABLE: "यह सुविधा आपके वर्तमान प्लान में उपलब्ध नहीं है",
    PLAN_LIMIT_REACHED: "आपकी योजना की सीमा पूरी हो गई है",
    PLAN_NOT_CONFIGURED: "सदस्यता योजनाएँ कॉन्फ़िगर नहीं हैं",
    PLAN_NOT_FOUND: "प्लान नहीं मिला",
    PLAN_CODE_TAKEN: "इस कोड वाला प्लान पहले से मौजूद है",
    PLAN_IN_USE: "सदस्यताएँ इस प्लान का उपयोग कर रही हैं, इसलिए इसे हटाया नहीं जा सकता",
    PRICE_NOT_FOUND: "प्लान मूल्य नहीं मिला",
    PRICE_ALREADY_EXISTS: "इस प्लान, बिलिंग चक्र और मुद्रा के लिए मूल्य पहले से मौजूद है",
    STRIPE_PRICE_ID_TAKEN: "यह Stripe मूल्य आईडी पहले से किसी अन्य मूल्य से जुड़ी है",
    SUBSCRIPTION_NOT_FOUND: "सदस्यता नहीं मिली",
    SUBSCRIPTION_ALREADY_ACTIVE: "संगठन के पास पहले से एक सक्रिय Stripe सदस्यता है",
    SUBSCRIPTION_NOT_ACTIVE: "इस ऑपरेशन के लिए एक सक्रिय Stripe सदस्यता आवश्यक है",
    SUBSCRIPTION_NOT_CANCELING: "सदस्यता रद्द करने के लिए निर्धारित नहीं है",
    BILLING_PLAN_NOT_PURCHASABLE: "यह प्लान Stripe चेकआउट के माध्यम से नहीं खरीदा जा सकता",
    BILLING_PRICE_UNAVAILABLE: "इस प्लान और बिलिंग चक्र के लिए कोई सक्रिय मूल्य कॉन्फ़िगर नहीं है",
    BILLING_PRICE_NOT_SYNCED: "इस प्लान का Stripe मूल्य अभी सिंक नहीं हुआ है",
    BILLING_CUSTOMER_NOT_FOUND: "इस संगठन के लिए अभी तक कोई Stripe ग्राहक नहीं है",
    STRIPE_NOT_CONFIGURED: "Stripe बिलिंग कॉन्फ़िगर नहीं है",
    STRIPE_ERROR: "बिलिंग प्रदाता का अनुरोध विफल रहा",
    WEBHOOK_NOT_CONFIGURED: "Stripe वेबहुक साइनिंग सीक्रेट कॉन्फ़िगर नहीं है",
    WEBHOOK_SIGNATURE_INVALID: "अमान्य Stripe वेबहुक हस्ताक्षर",
    WEBHOOK_PAYLOAD_INVALID: "Stripe वेबहुक पेलोड अनुपस्थित या अमान्य है",
  },
};

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): SupportedLocale | null {
  if (isSupportedLocale(value)) return value;
  if (typeof value === "string") {
    const short = value.trim().toLowerCase().split(/[-_,;]/)[0];
    if (isSupportedLocale(short)) return short;
  }
  return null;
}

export function getLocalizedMessage(code: string, locale: SupportedLocale, fallback: string): string {
  return CATALOG[locale][code] ?? CATALOG[DEFAULT_LOCALE][code] ?? fallback;
}

export function getRequestLocale(req: Request): SupportedLocale {
  if (req.auth) {
    const authLocale = resolveLocale(req.auth.locale);
    if (authLocale) return authLocale;
  }
  const headerLocale = resolveLocale(req.headers["x-locale"]);
  if (headerLocale) return headerLocale;
  const acceptLanguage = req.headers["accept-language"];
  if (typeof acceptLanguage === "string") {
    const first = acceptLanguage.split(",")[0];
    const resolved = resolveLocale(first);
    if (resolved) return resolved;
  }
  return DEFAULT_LOCALE;
}
