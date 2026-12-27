import { ogCard, OG_SIZE } from "@/lib/og/card";
import { getPublicHome } from "@/lib/public-page-cache";
import { formatMoneyCompact } from "@/lib/utils";
import { BRAND } from "@/lib/brand";

// Use the homepage snapshot at request time so a build can run without the database.
export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = BRAND.tagline;

export default async function Image() {
  const home = await getPublicHome().catch(() => undefined);
  const stats = home?.stats;

  const image = ogCard({
    eyebrow: "Subless",
    title: BRAND.tagline,
    subtitle: "Vote for the subscriptions you want replaced. Build free alternatives together.",
    figure: stats?.annualReplacedUsd
      ? `${formatMoneyCompact(stats.annualReplacedUsd)}/year replaced`
      : undefined,
  });
  image.headers.set(
    "Cache-Control",
    home ? "public, max-age=3600, stale-while-revalidate=3600" : "no-store",
  );
  return image;
}
