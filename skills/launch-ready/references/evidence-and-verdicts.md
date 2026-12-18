# Evidence Contract, Kill Criteria & Report Format

## Evidence Contract

Every material claim must record six concrete fields (separate evidence kinds
even inside a single claim):

| Field | Requirement |
|---|---|
| **Claim** | Exact invariant or user promise being evaluated |
| **Candidate & Env** | Commit/build ID, dirty status, target env/channel |
| **Method** | Exact safe reproducible command, probe, or artifact path |
| **Observation** | What actually happened (including state/sink side effects) |
| **Evidence Kind** | `source` \| `executed` \| `device` \| `dashboard` \| `unknown` |
| **Limits** | What this evidence cannot establish |

For every unresolved gap (`HOLD`), specify:
1. **Smallest decisive check**
2. **Responsible role** (agent vs. human operator/owner)
3. **Executable acceptance condition** (what observation turns `HOLD` into `SHIP` or `STOP`)

## Non-Compensatory Kill Criteria

Never override a critical failure with passing hygiene checks elsewhere.

| Finding | Mandatory Verdict |
|---|---|
| Demonstrated unauthorized read, write, or cross-tenant leak | **`STOP`** |
| Exposed privileged credential without verified revocation/rotation | **`STOP`** |
| Silent loss or corruption of user work / original media | **`STOP`** |
| Agent triggers an external action or spend outside granted authority | **`STOP`** |
| Duplicate irreversible side effect (email, charge, store key) on retry/concurrency | **`STOP`** |
| Material paid-API path with no effective spending ceiling | **`STOP`** |
| Materially false privacy, consent, EXIF, or offline claim | **`STOP`** |
| Critical schema/data migration lacks disposable-copy recovery evidence | **`HOLD`** |
| Core hardware/iOS/Safari promise tested only in simulation or Chromium | **`HOLD`** |
| Production bindings or provider hard caps inferred only from local repo files | **`HOLD`** |
| Calibration fails (probe cannot distinguish known-good from known-bad) | **`HOLD`** |

*(A narrowed release scope may earn `SHIP` only with concrete evidence that the
unverified or failing path is inaccessible in the shipped build.)*

## Compact Final Output Format

```markdown
# Launch Ready: STOP | HOLD | SHIP

**Candidate:** <repo / version / commit / channel / target env>
**Promise:** <what this release commits to users>

## Verified
- <Claim> (`executed` / `device` / `source`): <observed result + safe locator>. *Limits: <what remains unproven>.*

## Blocking Failures (STOP)
- <Defect>: <repro + observed state/sink consequence + file/line>.

## Missing Critical Evidence (HOLD / Human Sign-Off)
- <Gap> | **Owner:** <human/agent> | **Check:** <smallest decisive check> | **Accept when:** <concrete pass criterion>.

## Rollback & Stop Trigger
- **Trigger:** <what stops rollout> · **Recovery:** <how to revert while preserving user state>.

## Excluded Surfaces
- <Surface>: <concrete reason excluded from this candidate>.
```
