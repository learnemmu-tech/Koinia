import { canonicalAppOrigin } from "@/lib/marketing/host-routing";

export const DEFAULT_SONG_COVER = "/images/default-cover.png";

/** Application origin. Marketing and the signed-in app share the canonical www host. */
const APP_ORIGIN = canonicalAppOrigin();

export const siteConfig = {
  name: "FaithSouls",
  url: APP_ORIGIN,
  description:
    "FaithSouls is a church platform for church websites, songs, sermons, articles, prayer requests, events, and community.",
  image: "/icons/shepherd-ai.webp",
  icon: "/icons/shepherd-ai-fallback.png",
  appleIcon: "/icons/shepherd-ai-fallback.png",

  ministry: {
    title: "FaithSouls",
    author: "Emmanuel",
  },

  profile: {
    name: "Emmanuel",
    image: "/images/profile.png",
  },

  author: {
    name: "FaithSouls",
    url: "",
    email: "admin@faithsouls.com",
    x: "",
  },

  links: {
    github: "",
    discord: "",
    x: "",
  },
};

export type SiteConfig = typeof siteConfig;
