import { APP_NAME, SITE_TITLE } from "./brand";

/**
 * The public build (`npm run build:public`) has no accounts and no database code. `vite.config.ts` leaves
 * the server modules out of it, and everything about accounts on the pages asks this.
 */
export const HAS_ACCOUNTS = import.meta.env.MODE !== "public";

/**
 * Futures made of real markets since 1900, in place of random numbers. The public site gets them once they have
 * been tried at home: set this to true then, and take the older ones out.
 */
export const REAL_MARKETS = HAS_ACCOUNTS;

/** The title of the first page. Search engines show the one of the public site. */
export const START_TITLE = HAS_ACCOUNTS ? APP_NAME : SITE_TITLE;
