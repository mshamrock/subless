import { ogCard, OG_SIZE } from "@/lib/og/card";
import { getPublicAlternative, getPublicAlternativeSummary } from "@/lib/public-page-cache";
import { goSublessOn } from "@/lib/brand";
import { formatYearly } from "@/lib/utils";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Free alternatives";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const summary = await getPublicAlternativeSummary(slug);
  if (!summary) {
    const image = ogCard({ eyebrow: "Subless", title: "Free alternatives" });
    image.headers.set("Cache-Control", "no-store");
    return image;
  }

  const { target } = summary;
  const alternative = await getPublicAlternative(slug, target.id);
  const switched = alternative?.switchCount ?? 0;

  const image = ogCard({
    eyebrow: "Go Subless",
    title: goSublessOn(target.name),
    subtitle: switched
      ? `${switched} ${switched === 1 ? "person has" : "people have"} already stopped paying`
      : "Free, community-built alternatives",
    figure: target.monthlyPriceUsd ? formatYearly(target.monthlyPriceUsd) : undefined,
  });
  image.headers.set(
    "Cache-Control",
    alternative ? "public, max-age=3600, stale-while-revalidate=3600" : "no-store",
  );
  return image;
}
