import { eq } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getWeeklyState } from "@/lib/cycle";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import {
  getCatalog,
  getContestEntries,
  getNominations,
  getSiteStats,
  getTargetBySlug,
  getTargetDemandMap,
  getTargetsWithCounts,
  getTargetSwitchCount,
} from "@/lib/queries";

const PUBLIC_PAGES_TAG = "public-page-data";
const QUOTA_RETRY_MS = 5 * 60 * 1000;

export function revalidatePublicPages() {
  revalidateTag(PUBLIC_PAGES_TAG);
}

class DatabaseQuotaExceeded extends Error {}

let retryAfter = 0;

async function queryPublicData<T>(query: () => Promise<T>): Promise<T> {
  if (Date.now() < retryAfter) throw new DatabaseQuotaExceeded();

  try {
    return await query();
  } catch (error) {
    // Drizzle can wrap the original Postgres error in its cause.
    if (!isDatabaseQuotaError(error)) throw error;
    if (Date.now() >= retryAfter) {
      retryAfter = Date.now() + QUOTA_RETRY_MS;
      console.warn("Public page data unavailable: database compute quota exceeded (53000)");
    }
    // A failed refresh must leave any previously cached snapshot usable.
    throw new DatabaseQuotaExceeded();
  }
}

function isDatabaseQuotaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "53000") return true;
  return "cause" in error && isDatabaseQuotaError(error.cause);
}

async function readPublicData<T>(query: () => Promise<T>): Promise<T | undefined> {
  try {
    return await query();
  } catch (error) {
    if (error instanceof DatabaseQuotaExceeded) return undefined;
    throw error;
  }
}

async function loadWinner(projectId: number) {
  const [winner] = await db
    .select({
      slug: projects.slug,
      name: projects.name,
      tagline: projects.tagline,
      repoUrl: projects.repoUrl,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  return winner ?? null;
}

type Contest = Awaited<ReturnType<typeof getWeeklyState>>["building"];

function serializeContest(contest: Contest | undefined) {
  if (!contest) return null;
  return {
    ...contest,
    buildingStartsAt: contest.buildingStartsAt?.toISOString() ?? null,
    votingStartsAt: contest.votingStartsAt?.toISOString() ?? null,
    endsAt: contest.endsAt?.toISOString() ?? null,
  };
}

async function loadCatalog(filters: Parameters<typeof getCatalog>[0]) {
  const catalog = await getCatalog(filters);
  return catalog.map((project) => ({
    ...project,
    createdAt: project.createdAt.toISOString(),
    pushedAt: project.pushedAt?.toISOString() ?? null,
  }));
}

const loadHome = unstable_cache(
  () =>
    queryPublicData(async () => {
      const [{ building, voting, finished }, stats, nominations, topProjects] =
        await Promise.all([
          getWeeklyState(),
          getSiteStats(),
          getNominations("approved"),
          loadCatalog({ sort: "score", limit: 5 }),
        ]);
      const [entries, winner] = await Promise.all([
        voting ? getContestEntries(voting.id) : [],
        finished?.winnerProjectId ? loadWinner(finished.winnerProjectId) : null,
      ]);
      return {
        building: serializeContest(building),
        voting: serializeContest(voting),
        finished: serializeContest(finished),
        stats,
        topNominations: nominations.map(({ createdAt, ...row }) => ({
          ...row,
          createdAt: createdAt.toISOString(),
        })),
        topProjects,
        votingEntries: entries.map(({ createdAt, ...row }) => ({
          ...row,
          createdAt: createdAt.toISOString(),
        })),
        winner,
      };
    }),
  ["home-public-v1"],
  { revalidate: 1800, tags: [PUBLIC_PAGES_TAG] },
);

export function getPublicHome() {
  return readPublicData(loadHome);
}

const loadAlternatives = unstable_cache(
  () =>
    queryPublicData(async () => {
      const [targets, demand] = await Promise.all([getTargetsWithCounts(), getTargetDemandMap()]);
      return { targets, demand: Object.fromEntries(demand) as Partial<Record<number, number>> };
    }),
  ["alternatives-public-v1"],
  { revalidate: 3600, tags: [PUBLIC_PAGES_TAG] },
);

export const getPublicAlternatives = cache(() => readPublicData(loadAlternatives));

export const getPublicAlternativeSummary = cache(async (slug: string) => {
  const catalog = await getPublicAlternatives();
  if (!catalog) return undefined;
  const target = catalog.targets.find((candidate) => candidate.slug === slug);
  return target ? { target, demand: catalog.demand[target.id] ?? 0 } : null;
});

const loadAlternative = unstable_cache(
  (slug: string, targetId: number) =>
    queryPublicData(async () => {
      const [target, projects, switchCount] = await Promise.all([
        getTargetBySlug(slug),
        loadCatalog({ target: slug, sort: "score" }),
        getTargetSwitchCount(targetId),
      ]);
      return { requirements: target?.requirements ?? [], projects, switchCount };
    }),
  ["alternative-public-v1"],
  { revalidate: 86400, tags: [PUBLIC_PAGES_TAG] },
);

export function getPublicAlternative(slug: string, targetId: number) {
  return readPublicData(() => loadAlternative(slug, targetId));
}
