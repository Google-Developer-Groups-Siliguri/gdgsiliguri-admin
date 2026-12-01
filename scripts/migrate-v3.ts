import "./lib/load-env";

import { applyMigration, validateMigration } from "../src/lib/cms/migrate";
import { applyUpgradeExtras, copyRevisions, isV2Cms, planUpgrade, readSections } from "../src/lib/cms/upgrade-v3";
import { adminFirestoreFor } from "../src/lib/firebase/admin-app";

import { runBackup } from "./backup";
import { parseArgs } from "./lib/args";
import { assertTargetAllowed, fail } from "./lib/target";

const ACTOR = { email: "migrate:v3 script" };

async function main() {
  const args = parseArgs(process.argv.slice(2));
  assertTargetAllowed(args);
  const apply = args.get("apply") === true;
  const db = adminFirestoreFor();

  const sections = await readSections(db);
  if (sections.size === 0) fail("There is no CMS content yet. Run npm run migrate:v2 first; it now writes v3.");
  if (!isV2Cms(sections.keys())) fail("The CMS is already on events (v3). Nothing to do.");

  const plan = planUpgrade(sections);
  const issues = validateMigration(plan.migration);
  console.log("Events:");
  for (const content of plan.data.events) {
    const { doc } = content;
    const featured = doc.id === plan.data.site.featuredEventId ? " (featured)" : "";
    console.log(`  ${doc.id} · ${doc.type} · ${doc.title}${featured}`);
  }
  for (const event of plan.draftOnly) console.log(`  ${event.id} · draft only · ${event.title}`);
  console.log(
    `${plan.migration.sections.length} sections, ${plan.migration.bundles.length} bundles, ` +
      `${plan.migration.legacyBundles.length} legacy bundles · ${plan.drafts.length} pending drafts carried over · ` +
      `${plan.revisions.length} revision histories copied · ${plan.removed.length} v2 sections removed`,
  );
  for (const note of plan.notes) console.log(`- ${note}`);

  if (issues.length) {
    for (const issue of issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    fail(`${issues.length} problem(s) must be fixed before upgrading.`);
  }
  if (!apply) {
    console.log("Dry run. Pass --apply to write.");
    process.exit(0);
  }

  const backup = await runBackup(`pre-migrate-v3-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  console.log(`Backed up to ${backup.firestoreFile}`);
  const copied = await copyRevisions(db, plan);
  const result = await applyMigration(db, plan.migration, {
    actor: ACTOR,
    note: "Upgraded to events (v3)",
    versions: plan.versions,
  });
  const extras = await applyUpgradeExtras(db, plan, ACTOR.email);
  console.log(`Done: ${copied + result.writes + extras} writes. Next: npm run verify:parity.`);
  process.exit(0);
}

main().catch((error: unknown) => fail((error as Error).message));
