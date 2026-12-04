/**
 * Business details that aren't known yet. Every consumer must treat an
 * empty value as "not configured" and hide the related UI (button, link,
 * section) rather than rendering a fake number, email, or URL.
 *
 * Fill these in — and only these — once the real values exist. Nothing
 * else in the marketing site should need to change.
 */
export const siteConfig = {
  /** Canonical production origin, used for canonical URLs, OG tags, sitemap, robots.txt. */
  siteUrl: 'https://live.gahez.space',
  brandName: 'جاهز Live',

  /** The app (sign in, sign up, classes): the "دخول" and "إنشاء حساب" links go here. */
  appUrl: 'https://app.live.gahez.space',

  /** Support channels — leave empty until real ones exist; UI hides the ones that are empty. */
  supportEmail: '',
  whatsappNumber: '',

  /** Store listings — leave empty until the apps are actually published. */
  androidStoreUrl: '',
  iosStoreUrl: '',

  /** Social profiles — leave empty until they exist. */
  social: {
    instagram: 'https://www.instagram.com/gahez.space/',
    tiktok: 'https://www.tiktok.com/@gahez.space',
    x: '',
    youtube: 'https://www.youtube.com/@GahezSpace',
    facebook: 'https://www.facebook.com/gahez.space',
  },

  /** The founder and owner of Gahez: credited in the footer and in the Organization schema. */
  founder: {
    nameAr: 'أحمد رمضان',
    nameEn: 'Ahmed Ramadan',
    url: 'https://ahmed.gahez.space/',
    linkedin: 'https://www.linkedin.com/in/ahmedraaamadan',
  },

  /** Legal/registration details for the legal pages — fill in once available. */
  legalEntityName: '',
  legalContactAddress: '',
} as const;

export function isConfigured(value: string): boolean {
  return value.trim().length > 0;
}
