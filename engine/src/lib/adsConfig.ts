/**
 * adsConfig.ts — single place for the ads pricing and timing.
 *
 * Shared by the editor's Ads tool (ToolView) and the in-game overlay (AdsPlayer).
 * The backend (sweetforge-server) must use the SAME numbers: see the
 * matching constants in src/app/api/ads/campaign and src/app/api/ads/play.
 *
 * Tokens are whole numbers (the database stores Int), so pricing is done in
 * batches of views instead of per view.
 */

/** How long the ad overlay stays on screen before the player can close it. */
export const AD_DURATION_SEC = 10;

/** Views are sold in batches. Buyers enter a number of batches, not single views. */
export const AD_BATCH_VIEWS = 100;

/** Tokens the advertiser pays per batch of views. */
export const AD_COST_PER_BATCH = 8;

/**
 * The developer whose game shows the ad receives AD_HOST_PAYOUT_TOKENS
 * every AD_HOST_PAYOUT_EVERY views. Paying often (every 20 views) keeps
 * developers motivated without making them wait for a big batch.
 */
export const AD_HOST_PAYOUT_EVERY = 20;
export const AD_HOST_PAYOUT_TOKENS = 1;

/** Payout per batch of views (derived, shown in the UI). */
export const AD_HOST_PAYOUT_PER_BATCH = (AD_BATCH_VIEWS / AD_HOST_PAYOUT_EVERY) * AD_HOST_PAYOUT_TOKENS;

/** Platform fee per batch = cost − host payout (shown openly in the UI). */
export const AD_PLATFORM_FEE_PER_BATCH = AD_COST_PER_BATCH - AD_HOST_PAYOUT_PER_BATCH;

/** Upper limit for one purchase, in batches. */
export const AD_MAX_BATCHES = 10;

/** Recently shown campaigns are remembered locally to rotate the ads. */
export const AD_RECENT_KEY = "sweetforge:ads-recent";
export const AD_RECENT_LIMIT = 8;
