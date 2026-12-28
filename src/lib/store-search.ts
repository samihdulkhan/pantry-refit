import { z } from "zod";

export const MILES = [5, 10, 15, 25] as const;
export const DEFAULT_MILES = 10;

/** One message for any bad search, because the details of a failed union are too technical to show. */
export const SEARCH_ERROR = "Enter a 5-digit ZIP code and choose a distance";

const miles = z.literal(MILES);

/** Either a ZIP code or an exact location. */
export const storeSearchSchema = z.union([
  z.strictObject({ zip: z.string().trim().regex(/^\d{5}$/), miles }),
  z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), miles }),
]);

export type StoreSearch = z.infer<typeof storeSearchSchema>;
