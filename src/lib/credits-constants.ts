/**
 * Client-safe credit cost constants.
 *
 * Kept separate from `src/lib/credits.ts` (which imports `db`) so client
 * components can display accurate costs without pulling the database client
 * into the browser bundle.
 */

/** Credits charged to create a project. */
export const PROJECT_CREATION_COST = 10;

/** Credits charged per chat turn. */
export const CHAT_TURN_COST = 1;

/** Credits charged per AI commit summary. */
export const COMMIT_SUMMARY_COST = 1;

/** Credits charged per on-demand repository potential-risks analysis. */
export const RISK_ANALYSIS_COST = 1;

/**
 * Credits a brand-new account starts with. Exported so the two places that
 * provision a user (the Clerk webhook, and the lazy provisioning in
 * `projectService`) cannot drift apart on the number.
 */
export const SIGNUP_CREDIT_GRANT = 100;
