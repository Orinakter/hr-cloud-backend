import {
  group,
  headerParam,
  jsonBody,
  multipartBody,
  q,
  qp,
  ref,
  s,
  type ErrorStatus,
  type OpenApiResponse,
  type RouteDefinition,
} from "./helpers.js";

const pageParams = () => [qp.page(), qp.limit()];
const dateRangeParams = () => [qp.from(), qp.to()];

const readErrors: ErrorStatus[] = [400, 401, 403, 404];
const listErrors: ErrorStatus[] = [400, 401, 403];
const createErrors: ErrorStatus[] = [400, 401, 403, 404, 409];
const updateErrors: ErrorStatus[] = [400, 401, 403, 404, 409];
const deleteErrors: ErrorStatus[] = [401, 403, 404, 409];

const idPath = (description = "Resource identifier"): Record<string, string> => ({ id: description });

const redirectResponse = (description: string, exampleLocation: string): OpenApiResponse => ({
  description,
  headers: {
    Location: {
      description: "Redirect target URL",
      schema: { type: "string", format: "uri", example: exampleLocation },
    },
  },
});

const healthRoutes = group("/", "Health", [
  [
    "GET /health",
    {
      operationId: "getHealth",
      summary: "Liveness probe",
      description:
        "Returns process health information. This endpoint is mounted at the application root, outside /api/v1, and is not authenticated.",
      auth: "none",
      success: {
        code: "HEALTHY",
        message: "Service is healthy",
        data: "HealthResult",
      },
    },
  ],
  [
    "GET /ready",
    {
      operationId: "getReadiness",
      summary: "Readiness probe",
      description:
        "Checks database connectivity. Returns 503 with errors.database = \"down\" when the database is unreachable.",
      auth: "none",
      success: {
        code: "READY",
        message: "Service is ready",
        data: "ReadinessResult",
      },
      extraResponses: {
        "503": {
          description: "Database dependency is unavailable",
          content: {
            "application/json": {
              schema: ref("ErrorResponse"),
              example: {
                success: false,
                statusCode: 503,
                code: "SERVICE_UNAVAILABLE",
                message: "Service is not ready",
                errors: { database: "down" },
                requestId: "6f1c2a4b-8d3e-4f5a-9a7b-1c2d3e4f5a6b",
              },
            },
          },
        },
      },
    },
  ],
]);

const webhookRoutes = group("/api/v1/webhooks", "Webhooks", [
  [
    "POST /stripe",
    {
      operationId: "handleStripeWebhook",
      summary: "Stripe webhook receiver",
      description:
        "Receives raw Stripe events. The raw JSON body is required for signature verification; authentication uses the Stripe-Signature header instead of JWT/cookies. Duplicate events are acknowledged idempotently.",
      auth: "none",
      params: [
        headerParam(
          "stripe-signature",
          s.str("t=1736933400,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd"),
          "Stripe webhook signature generated from the raw request body",
          true,
        ),
      ],
      body: {
        schema: s.json({
          id: "evt_123",
          type: "checkout.session.completed",
          data: { object: { id: "cs_test_a1b2c3" } },
        }),
        contentType: "application/json",
        required: true,
        example: {
          id: "evt_123",
          type: "checkout.session.completed",
          data: { object: { id: "cs_test_a1b2c3" } },
        },
      },
      success: {
        code: "WEBHOOK_PROCESSED",
        message: "Webhook processed",
        data: "StripeWebhookResult",
      },
      errors: [400, 500],
    },
  ],
]);

const authRoutes = group("/api/v1/auth", "Auth", [
  [
    "POST /register",
    {
      operationId: "register",
      summary: "Register organization and admin account",
      description:
        "Creates a new organization with its COMPANY_ADMIN user, sets access/refresh cookies and returns an access token. In non-production environments a dev verification token can be returned.",
      auth: "none",
      body: jsonBody("RegisterRequest"),
      success: {
        status: 201,
        code: "AUTH_REGISTERED",
        message: "Account and organization created",
        data: "RegisterResult",
      },
      errors: [400, 409, 429],
    },
  ],
  [
    "POST /login",
    {
      operationId: "login",
      summary: "Log in with email and password",
      auth: "none",
      body: jsonBody("LoginRequest"),
      success: {
        code: "AUTH_LOGGED_IN",
        message: "Login successful",
        data: "LoginResult",
      },
      errors: [400, 401, 403, 423, 429],
    },
  ],
  [
    "POST /refresh",
    {
      operationId: "refreshSession",
      summary: "Rotate refresh token and issue a new access token",
      description:
        "Reads the refreshToken cookie, rotates it and returns a new access token and user. Requires the refresh cookie rather than a bearer token.",
      auth: "refresh",
      success: {
        code: "AUTH_REFRESHED",
        message: "Session refreshed",
        data: "LoginResult",
      },
      errors: [401, 429],
    },
  ],
  [
    "POST /logout",
    {
      operationId: "logout",
      summary: "Log out current session or all sessions",
      description:
        "Clears auth cookies. Accepts an empty body or { allDevices: boolean }.",
      auth: "optional",
      body: jsonBody("LogoutRequest", false, { allDevices: false }),
      success: {
        code: "AUTH_LOGGED_OUT",
        message: "Logged out",
        data: "LoggedOutResult",
      },
      errors: [400],
    },
  ],
  [
    "GET /me",
    {
      operationId: "getMe",
      summary: "Get the authenticated user's profile and permissions",
      success: {
        code: "AUTH_ME",
        message: "Current user retrieved",
        data: "MeData",
      },
      errors: [401],
    },
  ],
  [
    "GET /google",
    {
      operationId: "startGoogleOAuth",
      summary: "Start Google OAuth flow",
      description:
        "By default responds with a 302 redirect to Google's authorization page. When mode=json is supplied, returns the authorization URL and expiry as JSON instead.",
      auth: "none",
      params: [
        qp.enum("mode", ["redirect", "json"], "Response mode", "redirect"),
        q("redirect", s.str("/dashboard", { maxLength: 300 }), "Relative or allowed frontend path to redirect to after OAuth"),
        q(
          "organizationName",
          s.str("Acme Inc", { minLength: 2, maxLength: 120 }),
          "Organization name used when a new Google user registers",
        ),
      ],
      success: {
        code: "GOOGLE_OAUTH_STARTED",
        message: "Google authorization URL generated",
        data: "GoogleStartResult",
      },
      extraResponses: {
        "302": redirectResponse(
          "Redirect to Google OAuth authorization URL",
          "https://accounts.google.com/o/oauth2/v2/auth?client_id=...",
        ),
      },
      errors: [400, 429, 503],
    },
  ],
  [
    "POST /google/callback",
    {
      operationId: "completeGoogleOAuth",
      summary: "Exchange Google authorization code for a session",
      auth: "none",
      body: jsonBody("GoogleCallbackRequest"),
      success: {
        code: "GOOGLE_AUTHENTICATED",
        message: "Google login successful",
        data: "GoogleAuthResult",
      },
      errors: [400, 401, 429, 503],
    },
  ],
  [
    "GET /google/callback",
    {
      operationId: "completeGoogleOAuthRedirect",
      summary: "Complete Google OAuth and redirect to frontend",
      description:
        "Always responds with a 302 redirect to the configured frontend URL. OAuth errors are also communicated via redirect query parameters.",
      auth: "none",
      params: [
        q("code", s.str("4/0AY0e-g7...", { minLength: 1, maxLength: 2000 }), "Google authorization code"),
        q("state", s.str("state-token-value-123", { minLength: 10, maxLength: 300 }), "OAuth state value"),
        q("error", s.str("access_denied", { maxLength: 200 }), "Google OAuth error code"),
      ],
      success: null,
      extraResponses: {
        "302": redirectResponse(
          "Redirect to frontend after OAuth success or failure",
          "https://app.hrcloud.example/dashboard?oauth=success",
        ),
      },
      errors: [429, 503],
    },
  ],
  [
    "POST /verify-email",
    {
      operationId: "verifyEmail",
      summary: "Verify a user's email address",
      auth: "none",
      body: jsonBody("TokenRequest"),
      success: {
        code: "EMAIL_VERIFIED",
        message: "Email verified",
        data: "AuthVerifiedResult",
      },
      errors: [400, 429],
    },
  ],
  [
    "POST /resend-verification",
    {
      operationId: "resendEmailVerification",
      summary: "Resend email verification link",
      auth: "none",
      body: jsonBody("EmailOnlyRequest"),
      success: {
        code: "EMAIL_VERIFICATION_SENT",
        message: "If the account exists and is unverified, a verification email has been sent",
        data: "AuthSentResult",
      },
      errors: [400, 429],
    },
  ],
  [
    "POST /forgot-password",
    {
      operationId: "forgotPassword",
      summary: "Request a password reset email",
      auth: "none",
      body: jsonBody("EmailOnlyRequest"),
      success: {
        code: "PASSWORD_RESET_EMAIL_SENT",
        message: "If the account exists, a password reset email has been sent",
        data: "AuthSentResult",
      },
      errors: [400, 429],
    },
  ],
  [
    "POST /reset-password",
    {
      operationId: "resetPassword",
      summary: "Reset password using a reset token",
      auth: "none",
      body: jsonBody("ResetPasswordRequest"),
      success: {
        code: "PASSWORD_RESET",
        message: "Password has been reset. Please sign in with your new password.",
        data: "AuthResetResult",
      },
      errors: [400, 429],
    },
  ],
  [
    "GET /sessions",
    {
      operationId: "listSessions",
      summary: "List refresh-token sessions for the current user",
      success: {
        code: "SESSIONS_LISTED",
        message: "Sessions retrieved",
        data: { arrayOf: "SessionInfo" },
      },
      errors: [401],
    },
  ],
  [
    "DELETE /sessions/{familyId}",
    {
      operationId: "revokeSession",
      summary: "Revoke one refresh-token session family",
      pathParams: { familyId: "Refresh token family identifier" },
      success: {
        code: "SESSION_REVOKED",
        message: "Session revoked",
        data: "RevokedResult",
      },
      errors: [401, 404],
    },
  ],
]);

const organizationRoutes = group("/api/v1/organization", "Organizations", [
  [
    "GET /",
    {
      operationId: "getOrganization",
      summary: "Get the current organization",
      success: {
        code: "ORGANIZATION_RETRIEVED",
        message: "Organization retrieved",
        data: "Organization",
      },
      errors: readErrors,
    },
  ],
  [
    "PATCH /",
    {
      operationId: "updateOrganization",
      summary: "Update the current organization profile",
      body: jsonBody("UpdateOrganizationRequest"),
      success: {
        code: "ORGANIZATION_UPDATED",
        message: "Organization updated",
        data: "Organization",
      },
      errors: updateErrors,
    },
  ],
  [
    "GET /settings",
    {
      operationId: "getOrganizationSettings",
      summary: "Get organization settings",
      success: {
        code: "SETTINGS_RETRIEVED",
        message: "Organization settings retrieved",
        data: "OrganizationSettings",
      },
      errors: readErrors,
    },
  ],
  [
    "PATCH /settings",
    {
      operationId: "updateOrganizationSettings",
      summary: "Update organization settings",
      body: jsonBody("UpdateOrganizationSettingsRequest"),
      success: {
        code: "SETTINGS_UPDATED",
        message: "Organization settings updated",
        data: "OrganizationSettings",
      },
      errors: updateErrors,
    },
  ],
]);

const userRoutes = group("/api/v1/users", "Users", [
  [
    "PATCH /me/locale",
    {
      operationId: "updateMyLocale",
      summary: "Update the authenticated user's locale",
      description: "Requires authentication only; organization membership is not required.",
      body: jsonBody("UpdateLocaleRequest"),
      success: {
        code: "LOCALE_UPDATED",
        message: "Locale updated",
        data: "PublicUser",
      },
      errors: [400, 401],
    },
  ],
  [
    "GET /",
    {
      operationId: "listUsers",
      summary: "List organization users",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.enum(
          "role",
          ["PLATFORM_OWNER", "COMPANY_ADMIN", "HR_MANAGER", "DEPARTMENT_MANAGER", "EMPLOYEE"],
          "Filter by role",
        ),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["name", "email", "role", "createdAt", "lastLoginAt"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "USERS_LISTED",
        message: "Users retrieved",
        data: { arrayOf: "PublicUser" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /invite",
    {
      operationId: "inviteUser",
      summary: "Invite a user to the organization",
      body: jsonBody("InviteUserRequest"),
      success: {
        status: 201,
        code: "USER_INVITED",
        message: "User invited",
        data: "InvitedUserResult",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getUser",
      summary: "Get an organization user",
      pathParams: idPath("User identifier"),
      success: {
        code: "USER_RETRIEVED",
        message: "User retrieved",
        data: "PublicUser",
      },
      errors: readErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateUser",
      summary: "Update an organization user",
      pathParams: idPath("User identifier"),
      body: jsonBody("UpdateUserRequest"),
      success: {
        code: "USER_UPDATED",
        message: "User updated",
        data: "PublicUser",
      },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deactivateUser",
      summary: "Deactivate an organization user",
      pathParams: idPath("User identifier"),
      success: {
        code: "USER_DEACTIVATED",
        message: "User deactivated",
        data: "PublicUser",
      },
      errors: deleteErrors,
    },
  ],
]);

const planRoutes = group("/api/v1/plans", "Plans", [
  [
    "GET /",
    {
      operationId: "listPublicPlans",
      summary: "List publicly available subscription plans",
      auth: "none",
      success: {
        code: "PLANS_RETRIEVED",
        message: "Plans retrieved",
        data: { arrayOf: "PublicPlan" },
      },
      errors: [500],
    },
  ],
  [
    "GET /{code}",
    {
      operationId: "getPublicPlan",
      summary: "Get a public subscription plan by code",
      auth: "none",
      pathParams: { code: "Plan code (case-insensitive)" },
      success: {
        code: "PLAN_RETRIEVED",
        message: "Plan retrieved",
        data: "PublicPlan",
      },
      errors: [400, 404],
    },
  ],
]);

const platformRoutes = group("/api/v1/platform", "Platform", [
  [
    "GET /plans",
    {
      operationId: "listPlatformPlans",
      summary: "List all plans (platform owner)",
      success: {
        code: "PLANS_RETRIEVED",
        message: "Plans retrieved",
        data: { arrayOf: "PlatformPlan" },
      },
      errors: [401, 403],
    },
  ],
  [
    "POST /plans",
    {
      operationId: "createPlatformPlan",
      summary: "Create a plan (platform owner)",
      body: jsonBody("CreatePlanRequest"),
      success: {
        status: 201,
        code: "PLAN_CREATED",
        message: "Plan created",
        data: "PlatformPlan",
      },
      errors: [400, 401, 403, 409],
    },
  ],
  [
    "PATCH /plans/{id}",
    {
      operationId: "updatePlatformPlan",
      summary: "Update a plan (platform owner)",
      pathParams: idPath("Plan identifier"),
      body: jsonBody("UpdatePlanRequest"),
      success: {
        code: "PLAN_UPDATED",
        message: "Plan updated",
        data: "PlatformPlan",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "DELETE /plans/{id}",
    {
      operationId: "deletePlatformPlan",
      summary: "Delete a plan (platform owner)",
      pathParams: idPath("Plan identifier"),
      success: {
        code: "PLAN_DELETED",
        message: "Plan deleted",
        data: "DeletedFlag",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "POST /plans/{planId}/prices",
    {
      operationId: "createPlatformPlanPrice",
      summary: "Add a price to a plan (platform owner)",
      pathParams: { planId: "Plan identifier" },
      body: jsonBody("CreatePriceRequest"),
      success: {
        status: 201,
        code: "PLAN_PRICE_CREATED",
        message: "Plan price created",
        data: "PlatformPlanPrice",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "PATCH /prices/{id}",
    {
      operationId: "updatePlatformPlanPrice",
      summary: "Update a plan price (platform owner)",
      pathParams: idPath("Plan price identifier"),
      body: jsonBody("UpdatePriceRequest"),
      success: {
        code: "PLAN_PRICE_UPDATED",
        message: "Plan price updated",
        data: "PlatformPlanPrice",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "DELETE /prices/{id}",
    {
      operationId: "deletePlatformPlanPrice",
      summary: "Delete a plan price (platform owner)",
      pathParams: idPath("Plan price identifier"),
      success: {
        code: "PLAN_PRICE_DELETED",
        message: "Plan price deleted",
        data: "DeletedFlag",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "GET /subscriptions",
    {
      operationId: "listPlatformSubscriptions",
      summary: "List organization subscriptions (platform owner)",
      params: [
        ...pageParams(),
        qp.enum("status", ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"], "Filter by status"),
        qp.string("planCode", "Filter by plan code", 40),
      ],
      success: {
        code: "SUBSCRIPTIONS_LISTED",
        message: "Subscriptions retrieved",
        data: { arrayOf: "PlatformSubscription" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "PATCH /organizations/{organizationId}/subscription",
    {
      operationId: "assignPlatformSubscription",
      summary: "Assign or override an organization subscription (platform owner)",
      pathParams: { organizationId: "Organization identifier" },
      body: jsonBody("AssignSubscriptionRequest"),
      success: {
        code: "SUBSCRIPTION_ASSIGNED",
        message: "Subscription updated",
        data: "SubscriptionOverview",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
]);

const subscriptionRoutes = group("/api/v1/subscription", "Subscription", [
  [
    "GET /",
    {
      operationId: "getSubscriptionOverview",
      summary: "Get the current organization's subscription and entitlements",
      success: {
        code: "SUBSCRIPTION_RETRIEVED",
        message: "Subscription retrieved",
        data: "SubscriptionOverview",
      },
      errors: readErrors,
    },
  ],
]);

const billingRoutes = group("/api/v1/billing", "Billing", [
  [
    "POST /checkout",
    {
      operationId: "createCheckoutSession",
      summary: "Create a Stripe Checkout session",
      body: jsonBody("CheckoutSessionRequest"),
      success: {
        status: 201,
        code: "BILLING_CHECKOUT_CREATED",
        message: "Checkout session created",
        data: "CheckoutSessionView",
      },
      errors: [400, 401, 403, 404, 409, 502, 503],
    },
  ],
  [
    "POST /portal",
    {
      operationId: "createPortalSession",
      summary: "Create a Stripe billing portal session",
      success: {
        status: 201,
        code: "BILLING_PORTAL_CREATED",
        message: "Billing portal session created",
        data: "PortalSessionView",
      },
      errors: [401, 403, 404, 409, 502, 503],
    },
  ],
  [
    "POST /change-plan",
    {
      operationId: "changeSubscriptionPlan",
      summary: "Change the active subscription plan",
      body: jsonBody("ChangePlanRequest"),
      success: {
        code: "BILLING_PLAN_CHANGED",
        message: "Subscription plan changed",
        data: "SubscriptionOverview",
      },
      errors: [400, 401, 403, 404, 409, 502, 503],
    },
  ],
  [
    "POST /cancel",
    {
      operationId: "cancelSubscription",
      summary: "Cancel the organization subscription",
      body: jsonBody("CancelSubscriptionRequest"),
      success: {
        code: "SUBSCRIPTION_CANCELED",
        message: "Subscription cancellation processed",
        data: "SubscriptionOverview",
      },
      errors: [400, 401, 403, 404, 409, 502, 503],
    },
  ],
  [
    "POST /resume",
    {
      operationId: "resumeSubscription",
      summary: "Resume a subscription scheduled to cancel at period end",
      success: {
        code: "SUBSCRIPTION_RESUMED",
        message: "Subscription resumed",
        data: "SubscriptionOverview",
      },
      errors: [401, 403, 404, 409, 502, 503],
    },
  ],
]);

const departmentRoutes = group("/api/v1/departments", "Departments", [
  [
    "GET /",
    {
      operationId: "listDepartments",
      summary: "List departments",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.sortBy(["name", "createdAt", "updatedAt"], "name"),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "DEPARTMENTS_RETRIEVED",
        message: "Departments retrieved",
        data: { arrayOf: "Department" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getDepartment",
      summary: "Get a department",
      pathParams: idPath("Department identifier"),
      success: { code: "DEPARTMENT_RETRIEVED", message: "Department retrieved", data: "Department" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createDepartment",
      summary: "Create a department",
      body: jsonBody("CreateDepartmentRequest"),
      success: { status: 201, code: "DEPARTMENT_CREATED", message: "Department created", data: "Department" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateDepartment",
      summary: "Update a department",
      pathParams: idPath("Department identifier"),
      body: jsonBody("UpdateDepartmentRequest"),
      success: { code: "DEPARTMENT_UPDATED", message: "Department updated", data: "Department" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteDepartment",
      summary: "Delete a department",
      pathParams: idPath("Department identifier"),
      success: { code: "DEPARTMENT_DELETED", message: "Department deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const designationRoutes = group("/api/v1/designations", "Designations", [
  [
    "GET /",
    {
      operationId: "listDesignations",
      summary: "List designations",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.sortBy(["title", "createdAt", "updatedAt"], "title"),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "DESIGNATIONS_RETRIEVED",
        message: "Designations retrieved",
        data: { arrayOf: "Designation" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getDesignation",
      summary: "Get a designation",
      pathParams: idPath("Designation identifier"),
      success: { code: "DESIGNATION_RETRIEVED", message: "Designation retrieved", data: "Designation" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createDesignation",
      summary: "Create a designation",
      body: jsonBody("CreateDesignationRequest"),
      success: { status: 201, code: "DESIGNATION_CREATED", message: "Designation created", data: "Designation" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateDesignation",
      summary: "Update a designation",
      pathParams: idPath("Designation identifier"),
      body: jsonBody("UpdateDesignationRequest"),
      success: { code: "DESIGNATION_UPDATED", message: "Designation updated", data: "Designation" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteDesignation",
      summary: "Delete a designation",
      pathParams: idPath("Designation identifier"),
      success: { code: "DESIGNATION_DELETED", message: "Designation deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const employeeRoutes = group("/api/v1/employees", "Employees", [
  [
    "GET /me",
    {
      operationId: "getMyEmployee",
      summary: "Get the employee record linked to the current user",
      success: { code: "EMPLOYEE_RETRIEVED", message: "Employee retrieved", data: "Employee" },
      errors: readErrors,
    },
  ],
  [
    "GET /",
    {
      operationId: "listEmployees",
      summary: "List employees",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.id("departmentId", "Filter by department identifier"),
        qp.id("designationId", "Filter by designation identifier"),
        qp.id("managerId", "Filter by manager employee identifier"),
        qp.enum("employmentStatus", ["ACTIVE", "INACTIVE", "TERMINATED", "ON_LEAVE"], "Filter by status"),
        qp.enum("employmentType", ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"], "Filter by type"),
        qp.sortBy(
          ["firstName", "lastName", "employeeCode", "dateOfJoining", "employmentStatus", "createdAt", "updatedAt"],
          "createdAt",
        ),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "EMPLOYEES_RETRIEVED",
        message: "Employees retrieved",
        data: { arrayOf: "Employee" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getEmployee",
      summary: "Get an employee",
      pathParams: idPath("Employee identifier"),
      success: { code: "EMPLOYEE_RETRIEVED", message: "Employee retrieved", data: "Employee" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createEmployee",
      summary: "Create an employee",
      body: jsonBody("CreateEmployeeRequest"),
      success: { status: 201, code: "EMPLOYEE_CREATED", message: "Employee created", data: "Employee" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateEmployee",
      summary: "Update an employee",
      pathParams: idPath("Employee identifier"),
      body: jsonBody("UpdateEmployeeRequest"),
      success: { code: "EMPLOYEE_UPDATED", message: "Employee updated", data: "Employee" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteEmployee",
      summary: "Delete an employee",
      pathParams: idPath("Employee identifier"),
      success: { code: "EMPLOYEE_DELETED", message: "Employee deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
  [
    "GET /{id}/history",
    {
      operationId: "listEmployeeHistory",
      summary: "List employment history for an employee",
      pathParams: idPath("Employee identifier"),
      params: [...pageParams(), qp.sortOrder("desc")],
      success: {
        code: "EMPLOYMENT_HISTORY_RETRIEVED",
        message: "Employment history retrieved",
        data: { arrayOf: "EmploymentHistory" },
        meta: "pagination",
      },
      errors: readErrors,
    },
  ],
  [
    "POST /{id}/history",
    {
      operationId: "createEmployeeHistory",
      summary: "Record an employment history event",
      pathParams: idPath("Employee identifier"),
      body: jsonBody("CreateEmploymentHistoryRequest"),
      success: {
        status: 201,
        code: "EMPLOYMENT_HISTORY_CREATED",
        message: "Employment history recorded",
        data: "EmploymentHistory",
      },
      errors: createErrors,
    },
  ],
]);

const shiftRoutes = group("/api/v1/shifts", "Shifts", [
  [
    "GET /",
    {
      operationId: "listShifts",
      summary: "List shifts",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["name", "createdAt", "updatedAt"], "name"),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "SHIFTS_RETRIEVED",
        message: "Shifts retrieved",
        data: { arrayOf: "Shift" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getShift",
      summary: "Get a shift",
      pathParams: idPath("Shift identifier"),
      success: { code: "SHIFT_RETRIEVED", message: "Shift retrieved", data: "Shift" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createShift",
      summary: "Create a shift",
      body: jsonBody("CreateShiftRequest"),
      success: { status: 201, code: "SHIFT_CREATED", message: "Shift created", data: "Shift" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateShift",
      summary: "Update a shift",
      pathParams: idPath("Shift identifier"),
      body: jsonBody("UpdateShiftRequest"),
      success: { code: "SHIFT_UPDATED", message: "Shift updated", data: "Shift" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteShift",
      summary: "Delete a shift",
      pathParams: idPath("Shift identifier"),
      success: { code: "SHIFT_DELETED", message: "Shift deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const holidayRoutes = group("/api/v1/holidays", "Holidays", [
  [
    "GET /",
    {
      operationId: "listHolidays",
      summary: "List holidays",
      params: [
        ...pageParams(),
        qp.year("Filter by calendar year"),
        qp.from("Inclusive start date (YYYY-MM-DD)"),
        qp.to("Inclusive end date (YYYY-MM-DD)"),
        qp.search(100),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "HOLIDAYS_RETRIEVED",
        message: "Holidays retrieved",
        data: { arrayOf: "Holiday" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getHoliday",
      summary: "Get a holiday",
      pathParams: idPath("Holiday identifier"),
      success: { code: "HOLIDAY_RETRIEVED", message: "Holiday retrieved", data: "Holiday" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createHoliday",
      summary: "Create a holiday",
      body: jsonBody("CreateHolidayRequest"),
      success: { status: 201, code: "HOLIDAY_CREATED", message: "Holiday created", data: "Holiday" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateHoliday",
      summary: "Update a holiday",
      pathParams: idPath("Holiday identifier"),
      body: jsonBody("UpdateHolidayRequest"),
      success: { code: "HOLIDAY_UPDATED", message: "Holiday updated", data: "Holiday" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteHoliday",
      summary: "Delete a holiday",
      pathParams: idPath("Holiday identifier"),
      success: { code: "HOLIDAY_DELETED", message: "Holiday deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const attendanceRoutes = group("/api/v1/attendance", "Attendance", [
  [
    "POST /check-in",
    {
      operationId: "attendanceCheckIn",
      summary: "Check in for the current employee",
      success: {
        status: 201,
        code: "ATTENDANCE_CHECKED_IN",
        message: "Checked in successfully",
        data: "AttendanceRecord",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "POST /check-out",
    {
      operationId: "attendanceCheckOut",
      summary: "Check out for the current employee",
      success: {
        code: "ATTENDANCE_CHECKED_OUT",
        message: "Checked out successfully",
        data: "AttendanceRecord",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "GET /me",
    {
      operationId: "listMyAttendance",
      summary: "List the current employee's attendance records",
      params: [...pageParams(), ...dateRangeParams(), qp.sortOrder("desc")],
      success: {
        code: "ATTENDANCE_RETRIEVED",
        message: "Attendance records retrieved",
        data: { arrayOf: "AttendanceRecord" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /summary",
    {
      operationId: "getAttendanceSummary",
      summary: "Get an attendance summary",
      params: [
        ...dateRangeParams(),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("departmentId", "Filter by department identifier"),
      ],
      success: {
        code: "ATTENDANCE_SUMMARY_RETRIEVED",
        message: "Attendance summary retrieved",
        data: "AttendanceSummary",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "POST /mark",
    {
      operationId: "manualMarkAttendance",
      summary: "Record attendance for an employee",
      body: jsonBody("ManualMarkAttendanceRequest"),
      success: {
        code: "ATTENDANCE_MARKED",
        message: "Attendance marked",
        data: "AttendanceRecord",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /",
    {
      operationId: "listAttendance",
      summary: "List attendance records",
      params: [
        ...pageParams(),
        ...dateRangeParams(),
        qp.date("date", "Filter by exact attendance date"),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("departmentId", "Filter by department identifier"),
        qp.enum(
          "status",
          ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "ON_LEAVE", "HOLIDAY"],
          "Filter by attendance status",
        ),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "ATTENDANCE_RETRIEVED",
        message: "Attendance records retrieved",
        data: { arrayOf: "AttendanceRecord" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getAttendance",
      summary: "Get an attendance record",
      pathParams: idPath("Attendance record identifier"),
      success: {
        code: "ATTENDANCE_RECORD_RETRIEVED",
        message: "Attendance record retrieved",
        data: "AttendanceRecord",
      },
      errors: readErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateAttendance",
      summary: "Update an attendance record",
      pathParams: idPath("Attendance record identifier"),
      body: jsonBody("UpdateAttendanceRequest"),
      success: {
        code: "ATTENDANCE_UPDATED",
        message: "Attendance record updated",
        data: "AttendanceRecord",
      },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteAttendance",
      summary: "Delete an attendance record",
      pathParams: idPath("Attendance record identifier"),
      success: { code: "ATTENDANCE_DELETED", message: "Attendance record deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const leaveRoutes = group("/api/v1/leave", "Leave", [
  [
    "GET /types",
    {
      operationId: "listLeaveTypes",
      summary: "List leave types",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["name", "code", "createdAt"], "name"),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "LEAVE_TYPES_RETRIEVED",
        message: "Leave types retrieved",
        data: { arrayOf: "LeaveType" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /types/{id}",
    {
      operationId: "getLeaveType",
      summary: "Get a leave type",
      pathParams: idPath("Leave type identifier"),
      success: { code: "LEAVE_TYPE_RETRIEVED", message: "Leave type retrieved", data: "LeaveType" },
      errors: readErrors,
    },
  ],
  [
    "POST /types",
    {
      operationId: "createLeaveType",
      summary: "Create a leave type",
      body: jsonBody("CreateLeaveTypeRequest"),
      success: { status: 201, code: "LEAVE_TYPE_CREATED", message: "Leave type created", data: "LeaveType" },
      errors: createErrors,
    },
  ],
  [
    "PATCH /types/{id}",
    {
      operationId: "updateLeaveType",
      summary: "Update a leave type",
      pathParams: idPath("Leave type identifier"),
      body: jsonBody("UpdateLeaveTypeRequest"),
      success: { code: "LEAVE_TYPE_UPDATED", message: "Leave type updated", data: "LeaveType" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /types/{id}",
    {
      operationId: "deleteLeaveType",
      summary: "Delete a leave type",
      pathParams: idPath("Leave type identifier"),
      success: { code: "LEAVE_TYPE_DELETED", message: "Leave type deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
  [
    "GET /balances/me",
    {
      operationId: "listMyLeaveBalances",
      summary: "List the current employee's leave balances",
      description: "Uses count meta ({ total, count }) rather than pagination meta.",
      params: [qp.year("Filter by calendar year")],
      success: {
        code: "LEAVE_BALANCES_RETRIEVED",
        message: "Leave balances retrieved",
        data: { arrayOf: "LeaveBalance" },
        meta: "countMeta",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "POST /balances/initialize",
    {
      operationId: "initializeLeaveBalances",
      summary: "Initialize leave balances for all employees",
      body: jsonBody("InitializeBalancesRequest"),
      success: {
        status: 201,
        code: "LEAVE_BALANCES_INITIALIZED",
        message: "Leave balances initialized",
        data: "InitializeBalancesResult",
      },
      errors: [400, 401, 403, 409],
    },
  ],
  [
    "GET /balances",
    {
      operationId: "listLeaveBalances",
      summary: "List leave balances",
      params: [
        ...pageParams(),
        qp.year("Filter by calendar year"),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("leaveTypeId", "Filter by leave type identifier"),
      ],
      success: {
        code: "LEAVE_BALANCES_RETRIEVED",
        message: "Leave balances retrieved",
        data: { arrayOf: "LeaveBalance" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /balances",
    {
      operationId: "upsertLeaveBalance",
      summary: "Create or update a leave balance",
      body: jsonBody("UpsertBalanceRequest"),
      success: { code: "LEAVE_BALANCE_SAVED", message: "Leave balance saved", data: "LeaveBalance" },
      errors: createErrors,
    },
  ],
  [
    "GET /requests/me",
    {
      operationId: "listMyLeaveRequests",
      summary: "List the current employee's leave requests",
      params: [
        ...pageParams(),
        qp.enum("status", ["PENDING", "APPROVED", "REJECTED", "CANCELLED"], "Filter by status"),
        qp.id("leaveTypeId", "Filter by leave type identifier"),
        qp.sortBy(["createdAt", "startDate", "updatedAt"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "LEAVE_REQUESTS_RETRIEVED",
        message: "Leave requests retrieved",
        data: { arrayOf: "LeaveRequest" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /requests",
    {
      operationId: "listLeaveRequests",
      summary: "List leave requests",
      params: [
        ...pageParams(),
        qp.enum("status", ["PENDING", "APPROVED", "REJECTED", "CANCELLED"], "Filter by status"),
        qp.id("leaveTypeId", "Filter by leave type identifier"),
        qp.id("employeeId", "Filter by employee identifier"),
        ...dateRangeParams(),
        qp.sortBy(["createdAt", "startDate", "updatedAt"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "LEAVE_REQUESTS_RETRIEVED",
        message: "Leave requests retrieved",
        data: { arrayOf: "LeaveRequest" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /requests",
    {
      operationId: "applyLeave",
      summary: "Submit a leave request",
      body: jsonBody("ApplyLeaveRequest"),
      success: {
        status: 201,
        code: "LEAVE_REQUEST_SUBMITTED",
        message: "Leave request submitted",
        data: "LeaveRequest",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /requests/{id}",
    {
      operationId: "getLeaveRequest",
      summary: "Get a leave request",
      pathParams: idPath("Leave request identifier"),
      success: {
        code: "LEAVE_REQUEST_RETRIEVED",
        message: "Leave request retrieved",
        data: "LeaveRequest",
      },
      errors: readErrors,
    },
  ],
  [
    "POST /requests/{id}/approve",
    {
      operationId: "approveLeaveRequest",
      summary: "Approve a pending leave request",
      pathParams: idPath("Leave request identifier"),
      body: jsonBody("ReviewLeaveRequest", false, { note: "Approved" }),
      success: {
        code: "LEAVE_REQUEST_APPROVED",
        message: "Leave request approved",
        data: "LeaveRequest",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "POST /requests/{id}/reject",
    {
      operationId: "rejectLeaveRequest",
      summary: "Reject a pending leave request",
      pathParams: idPath("Leave request identifier"),
      body: jsonBody("ReviewLeaveRequest", false, { note: "Insufficient balance" }),
      success: {
        code: "LEAVE_REQUEST_REJECTED",
        message: "Leave request rejected",
        data: "LeaveRequest",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "POST /requests/{id}/cancel",
    {
      operationId: "cancelLeaveRequest",
      summary: "Cancel a leave request",
      pathParams: idPath("Leave request identifier"),
      success: {
        code: "LEAVE_REQUEST_CANCELLED",
        message: "Leave request cancelled",
        data: "LeaveRequest",
      },
      errors: [401, 403, 404, 409],
    },
  ],
]);

const workflowRoutes = group("/api/v1/workflows", "Workflows", [
  [
    "GET /",
    {
      operationId: "listWorkflows",
      summary: "List approval workflows",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["name", "createdAt", "updatedAt"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "WORKFLOWS_RETRIEVED",
        message: "Approval workflows retrieved",
        data: { arrayOf: "Workflow" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getWorkflow",
      summary: "Get an approval workflow",
      pathParams: idPath("Workflow identifier"),
      success: { code: "WORKFLOW_RETRIEVED", message: "Approval workflow retrieved", data: "Workflow" },
      errors: readErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "createWorkflow",
      summary: "Create an approval workflow",
      body: jsonBody("CreateWorkflowRequest"),
      success: {
        status: 201,
        code: "WORKFLOW_CREATED",
        message: "Approval workflow created",
        data: "Workflow",
      },
      errors: createErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateWorkflow",
      summary: "Update an approval workflow",
      pathParams: idPath("Workflow identifier"),
      body: jsonBody("UpdateWorkflowRequest"),
      success: { code: "WORKFLOW_UPDATED", message: "Approval workflow updated", data: "Workflow" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteWorkflow",
      summary: "Delete an approval workflow",
      pathParams: idPath("Workflow identifier"),
      success: { code: "WORKFLOW_DELETED", message: "Approval workflow deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const payrollRoutes = group("/api/v1/payroll", "Payroll", [
  [
    "GET /summary",
    {
      operationId: "getPayrollSummary",
      summary: "Get a payroll cost summary",
      params: [qp.year("Filter by calendar year")],
      success: {
        code: "PAYROLL_SUMMARY_RETRIEVED",
        message: "Payroll summary retrieved",
        data: "PayrollSummary",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /components",
    {
      operationId: "listSalaryComponents",
      summary: "List salary components",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.enum("type", ["EARNING", "DEDUCTION"], "Filter by component type"),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["name", "createdAt", "updatedAt"], "name"),
        qp.sortOrder("asc"),
      ],
      success: {
        code: "SALARY_COMPONENTS_RETRIEVED",
        message: "Salary components retrieved",
        data: { arrayOf: "SalaryComponent" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /components/{id}",
    {
      operationId: "getSalaryComponent",
      summary: "Get a salary component",
      pathParams: idPath("Salary component identifier"),
      success: {
        code: "SALARY_COMPONENT_RETRIEVED",
        message: "Salary component retrieved",
        data: "SalaryComponent",
      },
      errors: readErrors,
    },
  ],
  [
    "POST /components",
    {
      operationId: "createSalaryComponent",
      summary: "Create a salary component",
      body: jsonBody("CreateSalaryComponentRequest"),
      success: {
        status: 201,
        code: "SALARY_COMPONENT_CREATED",
        message: "Salary component created",
        data: "SalaryComponent",
      },
      errors: createErrors,
    },
  ],
  [
    "PATCH /components/{id}",
    {
      operationId: "updateSalaryComponent",
      summary: "Update a salary component",
      pathParams: idPath("Salary component identifier"),
      body: jsonBody("UpdateSalaryComponentRequest"),
      success: {
        code: "SALARY_COMPONENT_UPDATED",
        message: "Salary component updated",
        data: "SalaryComponent",
      },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /components/{id}",
    {
      operationId: "deleteSalaryComponent",
      summary: "Delete a salary component",
      pathParams: idPath("Salary component identifier"),
      success: {
        code: "SALARY_COMPONENT_DELETED",
        message: "Salary component deleted",
        data: "DeletedFlag",
      },
      errors: deleteErrors,
    },
  ],
  [
    "GET /salaries/me",
    {
      operationId: "getMySalary",
      summary: "Get the current employee's active salary",
      success: { code: "SALARY_RETRIEVED", message: "Salary retrieved", data: "EmployeeSalary" },
      errors: [401, 403, 404],
    },
  ],
  [
    "GET /salaries",
    {
      operationId: "listEmployeeSalaries",
      summary: "List employee salaries",
      params: [
        ...pageParams(),
        qp.search(100),
        qp.id("departmentId", "Filter by department identifier"),
        qp.boolean("isActive", "Filter by active status"),
        qp.sortBy(["createdAt", "baseSalaryCents", "effectiveFrom"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "EMPLOYEE_SALARIES_RETRIEVED",
        message: "Employee salaries retrieved",
        data: { arrayOf: "EmployeeSalary" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /salaries/{employeeId}",
    {
      operationId: "getEmployeeSalary",
      summary: "Get an employee's salary",
      pathParams: { employeeId: "Employee identifier" },
      success: { code: "SALARY_RETRIEVED", message: "Salary retrieved", data: "EmployeeSalary" },
      errors: readErrors,
    },
  ],
  [
    "PUT /salaries/{employeeId}",
    {
      operationId: "upsertEmployeeSalary",
      summary: "Create or update an employee's salary",
      pathParams: { employeeId: "Employee identifier" },
      body: jsonBody("UpsertEmployeeSalaryRequest"),
      success: { code: "SALARY_SAVED", message: "Salary saved", data: "EmployeeSalary" },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "GET /runs",
    {
      operationId: "listPayrollRuns",
      summary: "List payroll runs",
      params: [
        ...pageParams(),
        qp.year("Filter by year"),
        qp.month("Filter by month"),
        qp.enum("status", ["DRAFT", "PROCESSED", "PAID", "CANCELLED"], "Filter by status"),
        qp.sortBy(["year", "month", "createdAt", "totalNetCents"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "PAYROLL_RUNS_RETRIEVED",
        message: "Payroll runs retrieved",
        data: { arrayOf: "PayrollRun" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /runs",
    {
      operationId: "createPayrollRun",
      summary: "Create a payroll run for a month",
      body: jsonBody("CreatePayrollRunRequest"),
      success: {
        status: 201,
        code: "PAYROLL_RUN_CREATED",
        message: "Payroll run created",
        data: "PayrollRunDetail",
      },
      errors: [400, 401, 403, 404, 409],
    },
  ],
  [
    "GET /runs/{id}",
    {
      operationId: "getPayrollRun",
      summary: "Get a payroll run with payslips",
      pathParams: idPath("Payroll run identifier"),
      success: {
        code: "PAYROLL_RUN_RETRIEVED",
        message: "Payroll run retrieved",
        data: "PayrollRunDetail",
      },
      errors: readErrors,
    },
  ],
  [
    "POST /runs/{id}/process",
    {
      operationId: "processPayrollRun",
      summary: "Process a draft payroll run",
      pathParams: idPath("Payroll run identifier"),
      success: {
        code: "PAYROLL_RUN_PROCESSED",
        message: "Payroll run processed",
        data: "PayrollRunDetail",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "POST /runs/{id}/pay",
    {
      operationId: "payPayrollRun",
      summary: "Mark a processed payroll run as paid",
      pathParams: idPath("Payroll run identifier"),
      success: {
        code: "PAYROLL_RUN_PAID",
        message: "Payroll run marked as paid",
        data: "PayrollRunDetail",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "POST /runs/{id}/cancel",
    {
      operationId: "cancelPayrollRun",
      summary: "Cancel a payroll run",
      pathParams: idPath("Payroll run identifier"),
      success: {
        code: "PAYROLL_RUN_CANCELLED",
        message: "Payroll run cancelled",
        data: "PayrollRunDetail",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "GET /payslips/me",
    {
      operationId: "listMyPayslips",
      summary: "List the current employee's payslips",
      params: [...pageParams(), qp.year("Filter by year"), qp.month("Filter by month")],
      success: {
        code: "PAYSLIPS_RETRIEVED",
        message: "Payslips retrieved",
        data: { arrayOf: "Payslip" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /payslips",
    {
      operationId: "listPayslips",
      summary: "List payslips",
      params: [
        ...pageParams(),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("payrollRunId", "Filter by payroll run identifier"),
        qp.year("Filter by year"),
        qp.month("Filter by month"),
        qp.enum("status", ["DRAFT", "ISSUED", "PAID"], "Filter by payslip status"),
        qp.sortBy(["createdAt", "netSalaryCents", "grossSalaryCents"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "PAYSLIPS_RETRIEVED",
        message: "Payslips retrieved",
        data: { arrayOf: "Payslip" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /payslips/{id}",
    {
      operationId: "getPayslip",
      summary: "Get a payslip (own or with payroll read access)",
      pathParams: idPath("Payslip identifier"),
      success: { code: "PAYSLIP_RETRIEVED", message: "Payslip retrieved", data: "Payslip" },
      errors: readErrors,
    },
  ],
]);

const recruitmentRoutes = group("/api/v1/recruitment", "Recruitment", [
  [
    "GET /jobs",
    {
      operationId: "listJobOpenings",
      summary: "List job openings",
      params: [
        ...pageParams(),
        qp.search(150),
        qp.id("departmentId", "Filter by department identifier"),
        qp.id("designationId", "Filter by designation identifier"),
        qp.enum("status", ["OPEN", "CLOSED", "ON_HOLD"], "Filter by status"),
        qp.enum("employmentType", ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"], "Filter by employment type"),
        qp.sortBy(["createdAt", "title", "closingDate", "status"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "JOB_OPENINGS_RETRIEVED",
        message: "Job openings retrieved",
        data: { arrayOf: "JobOpening" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /jobs/{id}/funnel",
    {
      operationId: "getRecruitmentFunnel",
      summary: "Get the hiring funnel for a job opening",
      pathParams: idPath("Job opening identifier"),
      success: {
        code: "RECRUITMENT_FUNNEL_RETRIEVED",
        message: "Recruitment funnel retrieved",
        data: "RecruitmentFunnel",
      },
      errors: readErrors,
    },
  ],
  [
    "GET /jobs/{id}",
    {
      operationId: "getJobOpening",
      summary: "Get a job opening",
      pathParams: idPath("Job opening identifier"),
      success: { code: "JOB_OPENING_RETRIEVED", message: "Job opening retrieved", data: "JobOpening" },
      errors: readErrors,
    },
  ],
  [
    "POST /jobs",
    {
      operationId: "createJobOpening",
      summary: "Create a job opening",
      body: jsonBody("CreateJobOpeningRequest"),
      success: {
        status: 201,
        code: "JOB_OPENING_CREATED",
        message: "Job opening created",
        data: "JobOpening",
      },
      errors: createErrors,
    },
  ],
  [
    "PATCH /jobs/{id}",
    {
      operationId: "updateJobOpening",
      summary: "Update a job opening",
      pathParams: idPath("Job opening identifier"),
      body: jsonBody("UpdateJobOpeningRequest"),
      success: { code: "JOB_OPENING_UPDATED", message: "Job opening updated", data: "JobOpening" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /jobs/{id}",
    {
      operationId: "deleteJobOpening",
      summary: "Delete a job opening",
      pathParams: idPath("Job opening identifier"),
      success: { code: "JOB_OPENING_DELETED", message: "Job opening deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
  [
    "GET /applicants",
    {
      operationId: "listApplicants",
      summary: "List job applicants",
      params: [
        ...pageParams(),
        qp.id("jobOpeningId", "Filter by job opening identifier"),
        qp.enum("stage", ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED"], "Filter by stage"),
        qp.string("source", "Filter by source", 100),
        qp.search(150),
        qp.sortBy(["createdAt", "appliedAt", "rating", "stage"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "APPLICANTS_RETRIEVED",
        message: "Applicants retrieved",
        data: { arrayOf: "Applicant" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /applicants",
    {
      operationId: "createApplicant",
      summary: "Add an applicant to a job opening",
      body: jsonBody("CreateApplicantRequest"),
      success: {
        status: 201,
        code: "APPLICANT_CREATED",
        message: "Applicant created",
        data: "Applicant",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /applicants/{id}",
    {
      operationId: "getApplicant",
      summary: "Get an applicant",
      pathParams: idPath("Applicant identifier"),
      success: { code: "APPLICANT_RETRIEVED", message: "Applicant retrieved", data: "Applicant" },
      errors: readErrors,
    },
  ],
  [
    "PATCH /applicants/{id}",
    {
      operationId: "updateApplicant",
      summary: "Update an applicant",
      pathParams: idPath("Applicant identifier"),
      body: jsonBody("UpdateApplicantRequest"),
      success: { code: "APPLICANT_UPDATED", message: "Applicant updated", data: "Applicant" },
      errors: updateErrors,
    },
  ],
  [
    "PATCH /applicants/{id}/stage",
    {
      operationId: "changeApplicantStage",
      summary: "Move an applicant to a new hiring stage",
      pathParams: idPath("Applicant identifier"),
      body: jsonBody("ChangeApplicantStageRequest"),
      success: {
        code: "APPLICANT_STAGE_CHANGED",
        message: "Applicant stage updated",
        data: "Applicant",
      },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /applicants/{id}",
    {
      operationId: "deleteApplicant",
      summary: "Delete an applicant",
      pathParams: idPath("Applicant identifier"),
      success: { code: "APPLICANT_DELETED", message: "Applicant deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const performanceRoutes = group("/api/v1/performance", "Performance", [
  [
    "GET /reviews/me",
    {
      operationId: "listMyReviews",
      summary: "List the current employee's performance reviews",
      params: [
        ...pageParams(),
        qp.enum("status", ["DRAFT", "SUBMITTED", "COMPLETED"], "Filter by review status"),
        qp.string("cycleName", "Filter by cycle name", 150),
        qp.year("Filter by calendar year"),
      ],
      success: {
        code: "PERFORMANCE_REVIEWS_RETRIEVED",
        message: "Performance reviews retrieved",
        data: { arrayOf: "PerformanceReview" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /reviews",
    {
      operationId: "listReviews",
      summary: "List performance reviews",
      params: [
        ...pageParams(),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("departmentId", "Filter by department identifier"),
        qp.string("cycleName", "Filter by cycle name", 150),
        qp.enum("status", ["DRAFT", "SUBMITTED", "COMPLETED"], "Filter by review status"),
        qp.year("Filter by calendar year"),
        qp.sortBy(["createdAt", "cycleName", "periodEnd", "overallRating", "status"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "PERFORMANCE_REVIEWS_RETRIEVED",
        message: "Performance reviews retrieved",
        data: { arrayOf: "PerformanceReview" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /reviews",
    {
      operationId: "createReview",
      summary: "Create a performance review",
      body: jsonBody("CreateReviewRequest"),
      success: {
        status: 201,
        code: "PERFORMANCE_REVIEW_CREATED",
        message: "Performance review created",
        data: "PerformanceReview",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /reviews/{id}",
    {
      operationId: "getReview",
      summary: "Get a performance review",
      pathParams: idPath("Performance review identifier"),
      success: {
        code: "PERFORMANCE_REVIEW_RETRIEVED",
        message: "Performance review retrieved",
        data: "PerformanceReview",
      },
      errors: readErrors,
    },
  ],
  [
    "PATCH /reviews/{id}",
    {
      operationId: "updateReview",
      summary: "Update a performance review",
      pathParams: idPath("Performance review identifier"),
      body: jsonBody("UpdateReviewRequest"),
      success: {
        code: "PERFORMANCE_REVIEW_UPDATED",
        message: "Performance review updated",
        data: "PerformanceReview",
      },
      errors: updateErrors,
    },
  ],
  [
    "POST /reviews/{id}/submit",
    {
      operationId: "submitReview",
      summary: "Submit a draft performance review",
      pathParams: idPath("Performance review identifier"),
      success: {
        code: "PERFORMANCE_REVIEW_SUBMITTED",
        message: "Performance review submitted",
        data: "PerformanceReview",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "POST /reviews/{id}/complete",
    {
      operationId: "completeReview",
      summary: "Complete a submitted performance review",
      pathParams: idPath("Performance review identifier"),
      success: {
        code: "PERFORMANCE_REVIEW_COMPLETED",
        message: "Performance review completed",
        data: "PerformanceReview",
      },
      errors: [401, 403, 404, 409],
    },
  ],
  [
    "DELETE /reviews/{id}",
    {
      operationId: "deleteReview",
      summary: "Delete a performance review",
      pathParams: idPath("Performance review identifier"),
      success: { code: "PERFORMANCE_REVIEW_DELETED", message: "Performance review deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
  [
    "GET /goals/me",
    {
      operationId: "listMyGoals",
      summary: "List the current employee's goals",
      params: [
        ...pageParams(),
        qp.enum("status", ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"], "Filter by goal status"),
        qp.search(150),
      ],
      success: {
        code: "PERFORMANCE_GOALS_RETRIEVED",
        message: "Goals retrieved",
        data: { arrayOf: "Goal" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /goals",
    {
      operationId: "listGoals",
      summary: "List goals",
      params: [
        ...pageParams(),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("departmentId", "Filter by department identifier"),
        qp.enum("status", ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"], "Filter by goal status"),
        qp.search(150),
        qp.sortBy(["createdAt", "dueDate", "title", "progress", "status"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "PERFORMANCE_GOALS_RETRIEVED",
        message: "Goals retrieved",
        data: { arrayOf: "Goal" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /goals",
    {
      operationId: "createGoal",
      summary: "Create a performance goal",
      body: jsonBody("CreateGoalRequest"),
      success: { status: 201, code: "PERFORMANCE_GOAL_CREATED", message: "Goal created", data: "Goal" },
      errors: createErrors,
    },
  ],
  [
    "GET /goals/{id}",
    {
      operationId: "getGoal",
      summary: "Get a performance goal",
      pathParams: idPath("Goal identifier"),
      success: { code: "PERFORMANCE_GOAL_RETRIEVED", message: "Goal retrieved", data: "Goal" },
      errors: readErrors,
    },
  ],
  [
    "PATCH /goals/{id}/progress",
    {
      operationId: "updateGoalProgress",
      summary: "Update goal progress (employee self-service)",
      pathParams: idPath("Goal identifier"),
      body: jsonBody("UpdateGoalProgressRequest"),
      success: {
        code: "PERFORMANCE_GOAL_PROGRESS_UPDATED",
        message: "Goal progress updated",
        data: "Goal",
      },
      errors: [400, 401, 403, 404],
    },
  ],
  [
    "PATCH /goals/{id}",
    {
      operationId: "updateGoal",
      summary: "Update a performance goal",
      pathParams: idPath("Goal identifier"),
      body: jsonBody("UpdateGoalRequest"),
      success: { code: "PERFORMANCE_GOAL_UPDATED", message: "Goal updated", data: "Goal" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /goals/{id}",
    {
      operationId: "deleteGoal",
      summary: "Delete a performance goal",
      pathParams: idPath("Goal identifier"),
      success: { code: "PERFORMANCE_GOAL_DELETED", message: "Goal deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
  [
    "GET /feedback/me",
    {
      operationId: "listMyFeedback",
      summary: "List feedback for the current employee",
      params: [
        ...pageParams(),
        qp.enum("type", ["PRAISE", "CONSTRUCTIVE", "GENERAL"], "Filter by feedback type"),
      ],
      success: {
        code: "PERFORMANCE_FEEDBACK_RETRIEVED",
        message: "Feedback retrieved",
        data: { arrayOf: "Feedback" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /feedback",
    {
      operationId: "listFeedback",
      summary: "List performance feedback",
      params: [
        ...pageParams(),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("departmentId", "Filter by department identifier"),
        qp.id("reviewId", "Filter by performance review identifier"),
        qp.enum("type", ["PRAISE", "CONSTRUCTIVE", "GENERAL"], "Filter by feedback type"),
        qp.sortBy(["createdAt", "type"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "PERFORMANCE_FEEDBACK_RETRIEVED",
        message: "Feedback retrieved",
        data: { arrayOf: "Feedback" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /feedback",
    {
      operationId: "createFeedback",
      summary: "Create performance feedback",
      body: jsonBody("CreateFeedbackRequest"),
      success: {
        status: 201,
        code: "PERFORMANCE_FEEDBACK_CREATED",
        message: "Feedback created",
        data: "Feedback",
      },
      errors: createErrors,
    },
  ],
  [
    "GET /feedback/{id}",
    {
      operationId: "getFeedback",
      summary: "Get performance feedback",
      pathParams: idPath("Feedback identifier"),
      success: { code: "PERFORMANCE_FEEDBACK_RETRIEVED", message: "Feedback retrieved", data: "Feedback" },
      errors: readErrors,
    },
  ],
  [
    "PATCH /feedback/{id}",
    {
      operationId: "updateFeedback",
      summary: "Update performance feedback",
      pathParams: idPath("Feedback identifier"),
      body: jsonBody("UpdateFeedbackRequest"),
      success: { code: "PERFORMANCE_FEEDBACK_UPDATED", message: "Feedback updated", data: "Feedback" },
      errors: updateErrors,
    },
  ],
  [
    "DELETE /feedback/{id}",
    {
      operationId: "deleteFeedback",
      summary: "Delete performance feedback",
      pathParams: idPath("Feedback identifier"),
      success: { code: "PERFORMANCE_FEEDBACK_DELETED", message: "Feedback deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const documentRoutes = group("/api/v1/documents", "Documents", [
  [
    "POST /avatar",
    {
      operationId: "updateAvatar",
      summary: "Upload a profile avatar for the current user",
      description:
        "Multipart upload with a single 'file' field (JPG, PNG, GIF or WEBP; max 5 MB). Subject to the upload rate limiter.",
      body: multipartBody("AvatarUploadForm"),
      success: { code: "AVATAR_UPDATED", message: "Avatar updated", data: "AvatarUpdatedResult" },
      errors: [400, 401, 403, 413, 429, 500, 502],
    },
  ],
  [
    "GET /",
    {
      operationId: "listDocuments",
      summary: "List documents",
      params: [
        ...pageParams(),
        qp.enum(
          "category",
          ["EMPLOYEE_DOCUMENT", "PROFILE_IMAGE", "APPLICANT_RESUME", "ORGANIZATION_DOCUMENT", "OTHER"],
          "Filter by category",
        ),
        qp.enum("visibility", ["PRIVATE", "PUBLIC"], "Filter by visibility"),
        qp.id("employeeId", "Filter by employee identifier"),
        qp.id("applicantId", "Filter by applicant identifier"),
        qp.id("uploadedByUserId", "Filter by uploader user identifier"),
        qp.search(150),
        qp.sortBy(["createdAt", "name", "sizeBytes"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "DOCUMENTS_RETRIEVED",
        message: "Documents retrieved",
        data: { arrayOf: "Document" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "POST /",
    {
      operationId: "uploadDocument",
      summary: "Upload a document",
      description:
        "Multipart upload with a required 'file' field (PDF, DOC, DOCX, JPG, PNG, GIF or WEBP; max 10 MB) and optional metadata fields. Subject to the upload rate limiter and plan storage limits.",
      body: multipartBody("UploadDocumentForm"),
      success: { status: 201, code: "DOCUMENT_UPLOADED", message: "Document uploaded", data: "Document" },
      errors: [400, 401, 403, 404, 413, 429, 500, 502],
    },
  ],
  [
    "GET /{id}/download",
    {
      operationId: "downloadDocument",
      summary: "Generate a short-lived signed download link",
      pathParams: idPath("Document identifier"),
      success: {
        code: "DOCUMENT_DOWNLOAD_LINK_CREATED",
        message: "Download link generated",
        data: "SignedDownloadLink",
      },
      errors: readErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getDocument",
      summary: "Get document metadata",
      pathParams: idPath("Document identifier"),
      success: { code: "DOCUMENT_RETRIEVED", message: "Document retrieved", data: "Document" },
      errors: readErrors,
    },
  ],
  [
    "PATCH /{id}",
    {
      operationId: "updateDocument",
      summary: "Update document metadata",
      pathParams: idPath("Document identifier"),
      body: jsonBody("UpdateDocumentRequest"),
      success: { code: "DOCUMENT_UPDATED", message: "Document updated", data: "Document" },
      errors: updateErrors,
    },
  ],
  [
    "PUT /{id}/file",
    {
      operationId: "replaceDocumentFile",
      summary: "Replace a document's file",
      description:
        "Multipart upload with a required 'file' field. Subject to the upload rate limiter and plan storage limits.",
      pathParams: idPath("Document identifier"),
      body: multipartBody("DocumentFileForm"),
      success: { code: "DOCUMENT_REPLACED", message: "Document file replaced", data: "Document" },
      errors: [400, 401, 403, 404, 413, 429, 500, 502],
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteDocument",
      summary: "Delete a document",
      pathParams: idPath("Document identifier"),
      success: { code: "DOCUMENT_DELETED", message: "Document deleted", data: "DeletedFlag" },
      errors: deleteErrors,
    },
  ],
]);

const notificationRoutes = group("/api/v1/notifications", "Notifications", [
  [
    "GET /unread-count",
    {
      operationId: "getUnreadNotificationCount",
      summary: "Get unread notification count",
      success: {
        code: "NOTIFICATIONS_UNREAD_COUNT_RETRIEVED",
        message: "Unread notification count retrieved",
        data: "UnreadCountResult",
      },
      errors: [401, 403],
    },
  ],
  [
    "PATCH /read-all",
    {
      operationId: "markAllNotificationsRead",
      summary: "Mark all notifications as read",
      success: {
        code: "NOTIFICATIONS_MARKED_READ",
        message: "All notifications marked as read",
        data: "MarkAllReadResult",
      },
      errors: [401, 403],
    },
  ],
  [
    "GET /",
    {
      operationId: "listNotifications",
      summary: "List notifications for the current user",
      params: [
        ...pageParams(),
        qp.boolean("unreadOnly", "Return only unread notifications"),
        qp.string("type", "Filter by notification type", 100),
        qp.search(150),
        ...dateRangeParams(),
        qp.sortBy(["createdAt", "readAt", "type"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "NOTIFICATIONS_RETRIEVED",
        message: "Notifications retrieved",
        data: { arrayOf: "Notification" },
        meta: "pagination",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "PATCH /{id}/read",
    {
      operationId: "markNotificationRead",
      summary: "Mark a notification as read",
      pathParams: idPath("Notification identifier"),
      success: {
        code: "NOTIFICATION_MARKED_READ",
        message: "Notification marked as read",
        data: "Notification",
      },
      errors: [401, 403, 404],
    },
  ],
  [
    "DELETE /{id}",
    {
      operationId: "deleteNotification",
      summary: "Delete a notification",
      pathParams: idPath("Notification identifier"),
      success: { code: "NOTIFICATION_DELETED", message: "Notification deleted", data: "DeletedFlag" },
      errors: [401, 403, 404],
    },
  ],
]);

const auditLogRoutes = group("/api/v1/audit-logs", "Audit Logs", [
  [
    "GET /",
    {
      operationId: "listAuditLogs",
      summary: "List audit logs",
      description: "Requires the audit_logs feature and AUDIT_READ permission.",
      params: [
        ...pageParams(),
        qp.string("action", "Filter by action code", 150),
        qp.string("entityType", "Filter by entity type", 100),
        qp.string("entityId", "Filter by entity identifier", 150),
        qp.id("actorUserId", "Filter by actor user identifier"),
        qp.search(200),
        ...dateRangeParams(),
        qp.sortBy(["createdAt", "action", "entityType"], "createdAt"),
        qp.sortOrder("desc"),
      ],
      success: {
        code: "AUDIT_LOGS_RETRIEVED",
        message: "Audit logs retrieved",
        data: { arrayOf: "AuditLog" },
        meta: "pagination",
      },
      errors: listErrors,
    },
  ],
  [
    "GET /{id}",
    {
      operationId: "getAuditLog",
      summary: "Get an audit log entry",
      pathParams: idPath("Audit log identifier"),
      success: { code: "AUDIT_LOG_RETRIEVED", message: "Audit log retrieved", data: "AuditLog" },
      errors: readErrors,
    },
  ],
]);

const analyticsRoutes = group("/api/v1/analytics", "Analytics", [
  [
    "GET /dashboard",
    {
      operationId: "getDashboardMetrics",
      summary: "Get dashboard core metrics",
      description: "Requires the basic_reports feature and ANALYTICS_VIEW permission.",
      success: {
        code: "DASHBOARD_METRICS_RETRIEVED",
        message: "Dashboard metrics retrieved",
        data: "DashboardMetrics",
      },
      errors: [401, 403],
    },
  ],
  [
    "GET /advanced/headcount-growth",
    {
      operationId: "getHeadcountGrowthAnalytics",
      summary: "Headcount growth analytics",
      description: "Requires the advanced_analytics feature and ANALYTICS_ADVANCED permission.",
      params: dateRangeParams(),
      success: {
        code: "HEADCOUNT_GROWTH_RETRIEVED",
        message: "Headcount growth analytics retrieved",
        data: "HeadcountGrowthAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /advanced/attendance",
    {
      operationId: "getAttendanceAnalytics",
      summary: "Attendance analytics",
      description: "Requires advanced_analytics + attendance features and ANALYTICS_ADVANCED permission.",
      params: dateRangeParams(),
      success: {
        code: "ATTENDANCE_ANALYTICS_RETRIEVED",
        message: "Attendance analytics retrieved",
        data: "AttendanceAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /advanced/leave",
    {
      operationId: "getLeaveAnalytics",
      summary: "Leave utilization analytics",
      description: "Requires advanced_analytics + leave features and ANALYTICS_ADVANCED permission.",
      params: [...dateRangeParams(), qp.year("Filter by calendar year")],
      success: {
        code: "LEAVE_ANALYTICS_RETRIEVED",
        message: "Leave analytics retrieved",
        data: "LeaveAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /advanced/payroll",
    {
      operationId: "getPayrollAnalytics",
      summary: "Payroll cost analytics",
      description: "Requires advanced_analytics + payroll features and ANALYTICS_ADVANCED permission.",
      params: dateRangeParams(),
      success: {
        code: "PAYROLL_ANALYTICS_RETRIEVED",
        message: "Payroll analytics retrieved",
        data: "PayrollAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /advanced/recruitment",
    {
      operationId: "getRecruitmentAnalytics",
      summary: "Recruitment funnel analytics",
      description: "Requires advanced_analytics + recruitment features and ANALYTICS_ADVANCED permission.",
      params: dateRangeParams(),
      success: {
        code: "RECRUITMENT_ANALYTICS_RETRIEVED",
        message: "Recruitment analytics retrieved",
        data: "RecruitmentAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /advanced/performance",
    {
      operationId: "getPerformanceAnalytics",
      summary: "Performance analytics",
      description: "Requires advanced_analytics + performance features and ANALYTICS_ADVANCED permission.",
      params: dateRangeParams(),
      success: {
        code: "PERFORMANCE_ANALYTICS_RETRIEVED",
        message: "Performance analytics retrieved",
        data: "PerformanceAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
]);

const reportRoutes = group("/api/v1/reports", "Reports", [
  [
    "GET /headcount",
    {
      operationId: "getHeadcountReport",
      summary: "Headcount report",
      description: "Requires the basic_reports feature and REPORTS_VIEW permission.",
      params: [
        qp.date("asOf", "Snapshot date (defaults to organization today)"),
        qp.id("departmentId", "Filter by department identifier"),
        qp.id("designationId", "Filter by designation identifier"),
        qp.enum("employmentStatus", ["ACTIVE", "INACTIVE", "TERMINATED", "ON_LEAVE"], "Filter by status"),
      ],
      success: {
        code: "HEADCOUNT_REPORT_RETRIEVED",
        message: "Headcount report retrieved",
        data: "HeadcountReport",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /attendance",
    {
      operationId: "getAttendanceReport",
      summary: "Attendance report",
      description:
        "Requires the basic_reports + attendance features and REPORTS_VIEW permission.",
      params: [...dateRangeParams(), qp.id("departmentId", "Filter by department identifier")],
      success: {
        code: "ATTENDANCE_REPORT_RETRIEVED",
        message: "Attendance report retrieved",
        data: "AttendanceAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
  [
    "GET /leave",
    {
      operationId: "getLeaveReport",
      summary: "Leave report",
      description: "Requires the basic_reports + leave features and REPORTS_VIEW permission.",
      params: [
        ...dateRangeParams(),
        qp.id("departmentId", "Filter by department identifier"),
        qp.year("Filter by calendar year"),
      ],
      success: {
        code: "LEAVE_REPORT_RETRIEVED",
        message: "Leave report retrieved",
        data: "LeaveAnalytics",
      },
      errors: [400, 401, 403],
    },
  ],
]);

export const routeDefinitions: RouteDefinition[] = [
  ...healthRoutes,
  ...webhookRoutes,
  ...authRoutes,
  ...organizationRoutes,
  ...userRoutes,
  ...planRoutes,
  ...platformRoutes,
  ...subscriptionRoutes,
  ...billingRoutes,
  ...departmentRoutes,
  ...designationRoutes,
  ...employeeRoutes,
  ...shiftRoutes,
  ...holidayRoutes,
  ...attendanceRoutes,
  ...leaveRoutes,
  ...workflowRoutes,
  ...payrollRoutes,
  ...recruitmentRoutes,
  ...performanceRoutes,
  ...documentRoutes,
  ...notificationRoutes,
  ...auditLogRoutes,
  ...analyticsRoutes,
  ...reportRoutes,
];
