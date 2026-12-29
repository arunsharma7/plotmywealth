import { APP_NAME, SITE_TITLE } from "./brand";

/**
 * The public build (`npm run build:public`) has no accounts and no database code. `vite.config.ts` leaves
 * the server modules out of it, and everything about accounts on the pages asks this.
 */
export const HAS_ACCOUNTS = import.meta.env.MODE !== "public";

/** The title of the first page. Search engines show the one of the public site. */
export const START_TITLE = HAS_ACCOUNTS ? APP_NAME : SITE_TITLE;
