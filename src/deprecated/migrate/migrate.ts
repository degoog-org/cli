/** @deprecated old extension system */

import { relative } from "node:path";
import { findStoreRoot } from "../../utils/store";
import { toPosix } from "../../utils/imports";
import type { CheckResult } from "../../commands/doctor/types";
import { DEPRECATED_DIR, DEPRECATED_ENTRY } from "../paths";
import { applyMigration } from "./apply";
import { DRAFT_ENTRY, bumpVersion, writeDrafts } from "./draft";
import { markOldFiles } from "./notes";
import { planMigration, type Plan } from "./plan";

const STORE_AUTHOR = "fccview";
const LISTED = 4;

export type Migration = { status: Plan["status"]; results: CheckResult[] };

const listed = (files: string[]): string =>
  files.length <= LISTED
    ? files.join(", ")
    : `${files.slice(0, LISTED).join(", ")} and ${files.length - LISTED} more`;

const pageStyleNotes = (outside: string[], adds: string[]): CheckResult[] => {
  const why = [
    outside.length > 0
      ? `nothing in the plugin seems to draw ${listed(outside)}`
      : "",
    adds.length > 0 ? `${listed(adds)} adds elements to the page` : "",
  ].filter(Boolean);
  if (why.length === 0) return [];
  return [
    {
      label: "some of the CSS probably belongs in page.css",
      status: "warn",
      detail: `${why.join(". ")}. index.css only reaches what the plugin draws`,
    },
  ];
};

const drafted = async (dir: string): Promise<CheckResult[]> => {
  const { written, unread, missing, routes, trigger, outside, adds } =
    await writeDrafts(dir);
  const results: CheckResult[] = [];
  if (written.length > 0) {
    results.push({
      label: "started the new files",
      status: "fix",
      detail: written.join(", "),
    });
  }
  if (routes) {
    results.push({
      label: `routes are not in ${DRAFT_ENTRY}`,
      status: "warn",
      detail: `copy them over from ${DEPRECATED_ENTRY}`,
    });
  }
  if (trigger.length > 0) {
    results.push({
      label: `trigger is not in ${DRAFT_ENTRY}`,
      status: "warn",
      detail: `the old one reads ${listed(trigger)}, which configure changes, and a trigger gets no ctx. Write one that only reads the query, and check the settings in execute, which can return null`,
    });
  }
  results.push(...pageStyleNotes(outside, adds));
  if (missing.length > 0) {
    results.push({
      label: `${DRAFT_ENTRY} still needs`,
      status: "warn",
      detail: `${listed(missing)}, from files that are now in ${DEPRECATED_DIR}/`,
    });
  }
  if (unread) {
    results.push({
      label: `no ${DRAFT_ENTRY}`,
      status: "warn",
      detail: `cannot read the settings out of ${DEPRECATED_ENTRY}, write index.jsx by hand`,
    });
  }
  return results;
};

export const migratePlugin = async (dir: string): Promise<Migration> => {
  const plan = await planMigration(dir);
  if (plan.status === "done") {
    return {
      status: plan.status,
      results: [
        { label: plan.reason, status: "pass" },
        ...(await drafted(dir)),
      ],
    };
  }
  if (plan.status === "left") {
    return {
      status: plan.status,
      results: [
        { label: "left as it is", status: "warn", detail: plan.reason },
      ],
    };
  }

  const official = (await findStoreRoot(dir))?.manifest.author === STORE_AUTHOR;
  await applyMigration(dir, plan);
  const marked = await markOldFiles(dir, official);

  const along = plan.moves
    .map(({ to }) => toPosix(relative(dir, to)))
    .filter((file) => file !== DEPRECATED_ENTRY)
    .map((file) => file.slice(DEPRECATED_DIR.length + 1))
    .sort();

  const results: CheckResult[] = [
    { label: `${plan.entry} is now ${DEPRECATED_ENTRY}`, status: "fix" },
  ];
  if (along.length > 0) {
    results.push({
      label: `moved into ${DEPRECATED_DIR}/ with it`,
      status: "fix",
      detail: listed(along),
    });
  }
  if (marked.length > 0)
    results.push({
      label: "deprecation comment added",
      status: "fix",
      detail: listed(marked),
    });
  results.push(...(await drafted(dir)));
  const version = await bumpVersion(dir);
  if (version)
    results.push({
      label: `version ${version.from} is now ${version.to}`,
      status: "fix",
    });

  return { status: plan.status, results };
};
