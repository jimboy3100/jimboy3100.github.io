# Development workflow governance (LM-BUILD-R03)

Owner decision: preserve the optimized development pipeline as the repository grows.
Runtime correctness, deterministic outputs, security checks and meaningful tests are
non-negotiable. Speed is a constraint, not permission to weaken verification.

## Routine development

- Use the existing change-aware preparation command once per coherent change:
  node developers/tools/hooks.js prepare --test <relevant-suite[:groups]>
- Select all applicable checks; normally use one to three relevant existing tests.
  Add new regression cases where necessary. Keep tests focused and deterministic.
  Broad or uncertain changes require all relevant coverage. Release/integration
  verification remains independent; consult RELEASE.md and AGENTS.md.
- Stage the actual source and generated files; let the installed hooks do their work.
  Never repeat a successful equivalent command on unchanged inputs merely for reassurance.
  Re-run when relevant inputs change, evidence is incomplete, a check failed or a new risk is found.
  Do not repeat prepare --dry or status queries when the plan/state is already known.
- Preserve the existing strict compiler, generators, generated parity, syntax,
  security, deletion, public URL and release checks. No diagnostic suppression,
  test weakening, budget-based omission of mandatory checks or hook bypass.
  Existing optional fast/full push behavior is not a new verification guarantee.
- Successful steps should produce a compact summary; inspect detailed local output
  for actual failures. Avoid repeated optimization/retry loops; report a blocker once.
- Do not add a global operation to routine preparation/hooks simply because a feature
  has new tests. Keep expensive independent coverage at its appropriate existing
  integration/release gate. No new GitHub workflow or recurring full-suite requirement.

## Protected changes

Shared compiler, generator, cache/index and verification infrastructure, selected
architecture fixtures, hook code, workflow policy and compiler settings require
explicit owner review. Ordinary tests and generated source-file inventories remain
editable. The matcher is in hooks.ts. A routine feature change must not alter this
architecture without a separate justified performance/correctness proposal.

The existing local pre-commit and pre-push hooks reject protected changes unless
the exact changed protected Git objects have been reviewed:

    node developers/tools/hooks.js workflow-review --staged
    node developers/tools/hooks.js workflow-review --base origin/master

Review the complete diff, test evidence and independent benchmark comparison before
approval. After explicit owner approval, set LM_WORKFLOW_APPROVAL to the printed
full fingerprint in the shell for that commit or push, then unset it. A changed
protected blob or mode invalidates the approval. A push spanning several commits
may need a new fingerprint for its complete range. Never generate approval on the
owner's behalf without explicit authorization. Never retry by changing the guard,
baseline, hook settings, skip flags or approval variable.

Example in PowerShell, with a fingerprint already approved by the owner:

    $env:LM_WORKFLOW_APPROVAL = '<approved fingerprint>'
    git commit -m '<reviewed commit message>'
    Remove-Item Env:LM_WORKFLOW_APPROVAL

For push, use the reviewed push-range fingerprint, not blindly the staged one.
Local hooks are not a security boundary: someone with the same account can alter
or bypass them, and direct GitHub writes can bypass local checks. Remote mandatory
review would require a separately agreed branch protection policy. This change
does not alter GitHub Actions or branch settings.

## Performance review

The Phase 11 numbers in performance-budget.json are a reported provisional reference,
not an independently reproduced baseline. Replace them only after the current
optimization finishes and the owner approves equivalent measured baseline evidence.
The 30-second objective is aspirational; do not lower safety standards to attain it.

For a proposed shared workflow change, compare at least three successful reference
and candidate runs on the same machine, tool versions, fixture/edit, command,
cache condition and concurrency. Measure cold/fresh/warm/repeated, branch switches
and concurrent worktrees separately when relevant. Compare outputs and diagnostics
against independent clean verification; run invalidation/failure tests as applicable.
Use a scratch report (not a tracked benchmark artifact) with this shape:

    {
      "reference": {
        "context": {
          "machine": "same machine and power mode",
          "node": "same pinned version",
          "typescript": "same pinned version",
          "fixture": "same edit and source baseline",
          "cache": "warm repeated edit",
          "concurrency": "one agent, no competing load",
          "command": "prepare + pre-commit, excluding push"
        },
        "samples": {"beforePush": [60800, 61000, 60600]}
      },
      "candidate": {
        "context": {
          "machine": "same machine and power mode",
          "node": "same pinned version",
          "typescript": "same pinned version",
          "fixture": "same edit and source baseline",
          "cache": "warm repeated edit",
          "concurrency": "one agent, no competing load",
          "command": "prepare + pre-commit, excluding push"
        },
        "samples": {"beforePush": [60300, 60200, 60400]}
      }
    }

    node developers/tools/hooks.js performance-review <report.json>

The reviewer rejects incomparable declared contexts or missing samples, warns for
median regressions above 10%, and exits nonzero above 20%. It reports worst observed
times too. Repeat suspicious measurements under comparable conditions; don't block
unrelated commits on transient load. This is an explicit review tool, not a new
benchmark in the normal hooks. Include every affected component and end-to-end
timing in the review, not only the fastest component. The owner can approve a
justified unavoidable regression, with measured evidence and a recorded reason,
without weakening checks. No benchmark report alone proves correctness; never
accept an incorrect result merely because it is faster.

## Stop condition

Once the optimized workflow is accepted, freeze its architecture. Future work
should improve features, not repeatedly optimize preparation. If the measured
workflow remains correct and within its approved envelope, proceed to commit/push.
If a reproducible regression appears, open a focused infrastructure review rather
than entering an unbounded tuning cycle.
