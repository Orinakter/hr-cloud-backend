# CODINGRULES.md

> **Permanent coding standard for AI coding agents and human developers.**
> Follow these rules in every project unless the repository has a more specific, intentional convention. These rules define coding style and engineering discipline—not a mandatory technology stack.

## 1. Mandatory Workflow

1. Inspect the repository before writing code: folder structure, `package.json`/equivalent, configs, existing modules, tests, naming, imports, error handling, and `AGENTS.md` or other project instructions.
2. Identify the project's actual stack and established conventions. **Do not impose a new architecture, library, naming style, or folder structure** when a working convention already exists.
3. For a new project, propose a small, maintainable structure before implementation.
4. Make only changes required by the task. Avoid unrelated refactors, duplicate utilities, unnecessary dependencies, and speculative abstractions.
5. Reuse existing components, helpers, types, services, hooks, and patterns before creating new ones.
6. Implement complete behavior—never fake success, leave placeholder CRUD, or hide unfinished work behind mock responses.
7. Verify changes with the available formatter, lint, typecheck, tests, and build. Report anything that could not be verified.

## 2. Core Coding Principles

- Write clean, readable, predictable, maintainable, and strongly typed code.
- Prefer simple solutions over clever or over-engineered abstractions.
- Keep each function, component, class, and module focused on one responsibility.
- Separate presentation, business logic, data access, validation, and infrastructure concerns.
- Use meaningful, consistent names. Avoid unclear abbreviations, magic values, and unexplained side effects.
- Keep functions reasonably small; extract logic only when it improves clarity or reuse.
- Avoid duplication, but do not create generic abstractions for one-off code without a real reuse need.
- Do not use `any` or unsafe type assertions to bypass TypeScript. Use proper types, narrowing, generics, and `unknown` where appropriate.
- Remove unused imports, variables, dead code, debug logs, and commented-out implementation.
- Add comments only when they explain intent, constraints, or non-obvious decisions—not what the code already says.
- Preserve existing public APIs and behavior unless the task explicitly requires a change.

## 3. Backend Rules (Adapt to the Existing Backend Stack)

### Preferred modular organization

When the project uses a modular REST backend, organize code by business feature/module. Follow the repository's existing spelling and naming conventions.

A typical module may contain:

```text
modules/
  auth/
    auth.route.ts
    auth.controller.ts
    auth.service.ts
    auth.validation.ts
    auth.interface.ts
```

- **Route:** Define endpoints and attach middleware/validation. Keep it free of business logic.
- **Controller:** Read request data, call the service, and send the HTTP response. Keep it thin.
- **Service:** Own business rules and orchestrate data operations. Do not depend on Express request/response objects.
- **Interface/Types:** Define request, response, domain, and shared types.
- **Validation:** Validate untrusted input at the system boundary using the project's chosen validation tool.
- **Repository/Data layer:** Add only when the project needs a separate data-access abstraction; do not create needless layers.

### Async and error handling

- Use the project's centralized async wrapper (for example, `catchAsync`) for asynchronous request handlers when that is the established pattern.
- The async wrapper must forward rejected promises to the centralized error middleware; do not repeat `try/catch` in every controller without a specific recovery reason.
- Keep one centralized error-handling strategy. Preserve meaningful HTTP status codes and safe error messages.
- Use typed/custom application errors where appropriate. Do not turn every error into HTTP 500.
- Never expose stack traces, SQL details, secrets, tokens, or internal implementation details in production responses.
- Do not swallow errors or return success after a failed operation.
- Avoid unused `next` parameters and redundant imports. Follow the framework's current async/error semantics; do not add wrappers blindly if the framework already handles the same behavior.

### API response conventions

- Reuse the project's shared response utility (for example, `sendResponse`) so success responses have a consistent shape.
- Keep response structure predictable, such as `success`, `statusCode`, `message`, `data`, and optional `meta`.
- Use correct HTTP status codes and appropriate methods.
- Keep controllers thin; do not put database queries or business rules in routes/controllers.
- Validate query params, route params, body, and uploaded files.
- Use pagination, filtering, sorting, and field selection at the data/query layer for collections.
- Do not return password hashes, private tokens, or internal fields. Use explicit response mapping/select/omit.

### Database and security

- Keep database access in the service/data layer and reuse the configured database client.
- Use transactions for operations that must succeed or fail together.
- Add appropriate constraints and indexes; avoid unnecessary queries and N+1 patterns.
- Scope tenant-owned data by the authenticated organization/account on the server—not by trusting a client-supplied tenant ID.
- Enforce authentication, authorization, ownership, and permission checks on every protected operation.
- Hash passwords with a suitable password-hashing algorithm; never store plaintext passwords.
- Protect secrets through environment variables/secret management. Never commit `.env` values or print secrets.
- Apply safe rate limits, CORS, secure headers, cookie settings, CSRF protection where relevant, and safe file-upload validation.
- Never trust client-side validation as a replacement for server-side validation.

## 4. Frontend Rules (Adapt to the Existing Frontend Stack)

### Structure and components

- Follow the framework's conventions. In Next.js, use App Router conventions and route groups when they improve route organization.
- Keep route/page files focused on composition and page-level data flow.
- Put reusable UI in the repository's established shared component directory; put feature-specific components close to their feature.
- Separate components, hooks, types/interfaces, schemas, data, and utilities when that improves discoverability.
- Use clear component names and one component per file when consistent with the project.
- Build reusable components with explicit, well-typed props. Avoid giant components and unnecessary prop drilling.
- Reuse the existing UI library and design system. Do not recreate existing shadcn/ui or project components.
- Keep the existing import aliases and path conventions. Do not create competing folders such as `component/` and `components/` without first resolving the established convention.

### React and Next.js

- Prefer Server Components by default in Next.js; use Client Components only for browser APIs, state, effects, event handlers, or interactive UI.
- Keep client boundaries as small as practical.
- Use hooks consistently and only for their intended purpose. Derive values instead of storing duplicate state.
- Use memoization (`useMemo`, `useCallback`, `memo`) only when it provides a real benefit or prevents measurable unnecessary work.
- Use stable keys when rendering lists. Avoid array indexes as keys when items can change order.
- Handle loading, empty, error, success, and disabled states for data-driven interactions.
- Avoid unnecessary client-side fetching when server-side data loading is more suitable. For client data fetching, reuse the project's established query/cache strategy.
- Use framework image, font, link, and navigation optimizations where appropriate.
- Do not access `window`, `document`, or browser-only APIs during server rendering.

### Styling and UI quality

- Follow the existing design system, theme tokens, spacing, typography, colors, radius, and component variants.
- Prefer utility classes and reusable variants over scattered one-off styles.
- Use the project's established Tailwind and shadcn/ui conventions; keep `cn`/class-merging utilities consistent.
- Use Lucide or the project's existing icon library consistently.
- Build responsive layouts mobile-first; verify narrow mobile, tablet, laptop, and wide desktop.
- Include accessible labels, semantic HTML, keyboard support, visible focus states, and sufficient contrast.
- Avoid arbitrary hard-coded colors when theme tokens exist.
- Do not add animations or visual effects that harm usability, accessibility, or performance.
- Use real, relevant assets where the product needs imagery; optimize image size and provide meaningful alt text.

## 5. Types, Forms, and Data Flow

- Define shared domain types once in the appropriate location; avoid duplicate or drifting interfaces.
- Keep API request/response types explicit and separate from database models when their shapes differ.
- Validate all external data at runtime where appropriate; TypeScript types alone do not validate network input.
- Use the project's established form library and validation approach. Do not introduce another library without a clear need.
- Keep form state, validation errors, pending state, success state, and server errors predictable.
- Normalize and transform data at clear boundaries rather than scattering conversions throughout the UI.
- Do not trust values from URL params, forms, local storage, cookies, or API clients without validation.

## 6. Reuse and Abstraction

Before creating anything new, search for an existing equivalent.

Reuse:
- Shared response and error utilities.
- Async wrappers and middleware.
- Database clients and query helpers.
- Validation schemas and common types.
- UI primitives, layouts, forms, tables, dialogs, and feedback components.
- Hooks, formatters, constants, and API clients.

Create an abstraction only when it has a clear responsibility, stable interface, and meaningful reuse. Avoid premature abstraction, over-generalized helpers, duplicate components, and deeply nested folder structures.

## 7. Performance and Reliability

- Optimize based on evidence; do not add complexity for theoretical performance.
- Avoid unnecessary renders, effects, network requests, large bundles, and oversized dependencies.
- Paginate large datasets and avoid loading data the screen does not need.
- Select only required database fields and use indexes for real query patterns.
- Use caching only with a clear invalidation and freshness strategy.
- Handle timeouts, retries, cancellation, and concurrency deliberately where relevant.
- Keep expensive work out of request/response paths when a background job is appropriate.
- Ensure cleanup of subscriptions, listeners, timers, and resources.
- Never trade correctness, security, or accessibility for a small performance gain.

## 8. Testing and Completion

- Follow the repository's existing test framework and test organization.
- Test important business rules, success paths, invalid input, authorization failures, edge cases, and error paths.
- For APIs, verify status codes, response shape, and access control—not only that the endpoint returns 200.
- For UI, verify key interactions, responsive behavior, loading/empty/error states, and accessibility basics.
- Run relevant formatting, lint, typecheck, tests, and production build commands.
- Fix issues introduced by the change. Do not claim a check passed unless it was actually run.
- Do not modify tests merely to make incorrect implementation pass; update expectations only when requirements changed.

## 9. Change Discipline

- Respect project boundaries, package boundaries, and folder ownership.
- Do not modify unrelated files, configs, lockfiles, environment files, or generated code.
- Do not install dependencies when existing tools can solve the task.
- Do not overwrite user changes or secrets. Inspect the current state before editing.
- Keep changes focused and reviewable.
- Update documentation only when behavior, setup, architecture, or usage changes.
- If requirements are ambiguous and materially affect implementation, ask one focused question; otherwise make the smallest reasonable assumption and state it.

## 10. Required Agent Final Report

At the end of every task, provide a concise report:

1. **Implemented:** What changed and what works.
2. **Files changed:** List the important modified/created files.
3. **Verification:** Exact checks run and their results.
4. **Limitations:** Known issues, untested paths, assumptions, or remaining work.
5. **Next step:** Only if a meaningful next step remains.

Never say “complete,” “production-ready,” or “all tests passed” unless the implementation and relevant verification support that claim.

---

## Highest-Priority Instruction

**Inspect first. Follow the repository. Reuse before creating. Keep layers separate. Handle async errors centrally. Validate at boundaries. Type everything properly. Secure every server operation. Test what you change. Do not make unrelated changes.**

When project-specific instructions conflict with this document, follow the more specific repository instructions unless they violate security or the user's explicit requirements. These rules are a portable baseline, not permission to force one architecture or stack onto every project.
