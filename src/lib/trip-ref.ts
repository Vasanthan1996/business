/** Short booking reference shown to customers, e.g. "A1B2C3" for trip id "TR-a1b2c3d4e5". */
export const tripRef = (id: string) => id.replace(/^TR-/, "").slice(0, 6).toUpperCase();

/** Last four digits of a phone number, used to check a customer's own trip. */
export const last4 = (phone: string) => (phone || "").replace(/\D/g, "").slice(-4);

/** The travels website that customers book on. Override with NEXT_PUBLIC_TRAVEL_SITE_URL. */
export const TRAVEL_SITE = (process.env.NEXT_PUBLIC_TRAVEL_SITE_URL || "https://salar-murex.vercel.app").replace(/\/$/, "");

/** Link a customer can open to see their trip status on the website. */
export const trackLink = (id: string, phone: string) =>
  `${TRAVEL_SITE}/?track=${tripRef(id)}&p=${last4(phone)}#track`;

/** Link to the website's review section (it carries the Google review button). */
export const reviewLink = () => `${TRAVEL_SITE}/#reviews`;
