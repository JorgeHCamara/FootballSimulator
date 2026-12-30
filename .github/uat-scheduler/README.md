# Temporary UAT scheduler

Cloudflare Workers Free sends a GitHub workflow dispatch at **:02 and :32 UTC**. The existing GitHub schedule at **:07 and :37** stays enabled as a backup. Only the temporary UAT workflow on `main` is addressed. The Worker has no HTTP route, sports data, repository contents permission or Vercel credentials.

## Activation after merge

1. Use the **Workers Free** plan. From the merged checkout, run `cd .github/uat-scheduler` and `npx wrangler@4.177.0 login`. Confirm the intended account with `npx wrangler@4.177.0 whoami`.
2. Create an expiring, fine-grained GitHub token restricted to **JorgeHCamara/FootballSimulator**, granting **Actions → Read and write** plus GitHub's mandatory metadata read access. This permission can dispatch other workflows in the selected repository. Keep the token private and rotate it before expiry.
3. Using a secure editor or secret manager, prepare a private JSON file outside the checkout with a single key named `UAT_DISPATCH_TOKEN` and the token as its string value. Keep the file owner-readable only. Never paste a credential into an issue, chat, Wrangler config or command line.
4. Run `npx wrangler@4.177.0 deploy --secrets-file /absolute/path/to/private.json` from this directory to supply the Worker secret and schedule together. Remove the temporary copy afterwards. Cron updates can take several minutes to propagate. Merging alone leaves GitHub's existing schedule in operation.
5. Check Cloudflare's scheduled events and [GitHub Actions](https://github.com/JorgeHCamara/FootballSimulator/actions/workflows/uat-season-import.yml). A dispatch acknowledgement means GitHub accepted the request. Verify the actual **Publish UAT** job, any competition warnings and the Preview refresh when data changed. Confirm that the backup's plan skips duplicates.

## Operation

- A single publication lock covers GitHub schedules, Worker dispatches and the existing publisher. Within each UTC half hour (00–29 and 30–59), a successful run containing a successful **Publish UAT** job for the same UAT commit satisfies that interval, including a valid no-change run. A dry run, skipped job, failed workflow or different revision cannot suppress it. A run that succeeds with a competition warning still counts. Review the log for individual failures.
- A history lookup failure logs a warning and allows the serialized, diff-only importer to proceed. In this case duplicate checks are possible. Only changed documents generate Preview cache notices. If a refresh fails after publication, rerun the failed refresh job while the same UAT revision is deployed. A no-change import cannot recreate its notices.
- The Worker retries network errors, HTTP 429 and 5xx responses twice. Permanent API errors fail the scheduled event. GitHub warns during planning if no successful publication for this revision was found in the past hour. The gap check requires another run to start. Neither scheduler guarantees exact start times.
- Set the repository variable `FOOTSIMU_UAT_IMPORT_PAUSED=true` to pause UAT imports from both triggers. Manual validation defaults to dry run. The global pause and automatic stop on promotion remain in effect.
- Before production takes over, remove the Cloudflare trigger or delete this dedicated Worker with `npx wrangler@4.177.0 delete` from this directory, and revoke the dispatch token. Do not repoint it at the production workflow.

## Local checks

From the repository root, run `node --test scripts/uat*.test.ts scripts/vercelIgnore.test.ts` and `npx wrangler@4.177.0 deploy --dry-run --config .github/uat-scheduler/wrangler.json`. Neither requires credentials or sends a workflow dispatch.
