import { eq } from "drizzle-orm";
import { db, platformSettingsTable } from "@workspace/db";
import { logger } from "./logger";
import {
  CURRENCIES,
  CURRICULUMS,
  DEFAULT_GRADES,
  DEFAULT_SUBJECTS,
  catalogUpdateSchema,
  setCatalog,
  type CatalogDTO,
} from "@workspace/live-core";

const SETTINGS_KEY = "catalog";

export function defaultCatalog(): CatalogDTO {
  return {
    subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
    grades: DEFAULT_GRADES.map((g) => ({ ...g })),
    curriculums: CURRICULUMS.map((c) => ({ ...c })),
    currencies: CURRENCIES.map((c) => ({ ...c })),
  };
}

export async function loadCatalog(): Promise<CatalogDTO> {
  const row = await db.query.platformSettingsTable.findFirst({
    where: eq(platformSettingsTable.key, SETTINGS_KEY),
  });
  if (!row) {
    const fallback = defaultCatalog();
    setCatalog(fallback);
    return fallback;
  }
  const parsed = catalogUpdateSchema.safeParse(row.value);
  const catalog: CatalogDTO = parsed.success
    ? {
        subjects: parsed.data.subjects,
        grades: parsed.data.grades,
        curriculums: (parsed.data.curriculums as CatalogDTO["curriculums"]) ?? CURRICULUMS,
        currencies: parsed.data.currencies ?? CURRENCIES,
      }
    : salvageCatalog(row.value, parsed.error);
  setCatalog(catalog);
  return catalog;
}

export async function saveCatalog(input: CatalogDTO): Promise<CatalogDTO> {
  const now = new Date();
  await db
    .insert(platformSettingsTable)
    .values({ key: SETTINGS_KEY, value: input, updatedAt: now })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: input, updatedAt: now },
    });
  setCatalog(input);
  return input;
}

/**
 * A catalog saved before the stricter checks may not pass them. Keep every part that
 * is still usable instead of replacing the owner's whole catalog with the defaults.
 */
function salvageCatalog(value: unknown, error: unknown): CatalogDTO {
  logger.warn({ err: error }, "Stored catalog failed validation; keeping its usable parts");
  const v = (value ?? {}) as Record<string, unknown>;
  const fallback = defaultCatalog();
  const items = (list: unknown) => Array.isArray(list) && list.length > 0 && list.every((i) => i && typeof i.key === "string" && typeof i.label === "string") ? list : null;
  const curriculums = Array.isArray(v.curriculums) && v.curriculums.length > 0 && v.curriculums.every((c) => c && typeof c.id === "string" && typeof c.name === "string" && Array.isArray(c.stages) && Array.isArray(c.subjects)) ? v.curriculums : null;
  const currencies = Array.isArray(v.currencies) && v.currencies.length > 0 && v.currencies.every((c) => c && typeof c.code === "string" && typeof c.symbol === "string" && Number.isFinite(c.minPaidPriceCents) && Number.isFinite(c.minPayoutCents)) ? v.currencies : null;
  return {
    subjects: (items(v.subjects) as CatalogDTO["subjects"]) ?? fallback.subjects,
    grades: (items(v.grades) as CatalogDTO["grades"]) ?? fallback.grades,
    curriculums: (curriculums as CatalogDTO["curriculums"]) ?? fallback.curriculums,
    currencies: (currencies as CatalogDTO["currencies"]) ?? fallback.currencies,
  };
}
