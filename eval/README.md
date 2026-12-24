# Measuring the prompts

`pnpm eval` runs the editor's prompts against real, paid calls and records what
came back. It is not part of `pnpm test`, and nothing here is packed for npm or
injected into a site.

## What it does

For each brief of each prompt family it does what the editor's step does, with
the product's own code: prompt assembly (`aiPrompts.ts`), the call
(`aiGeneration.ts`), the second try, the parser (`aiPaneParser.ts`) and the
creative ingest (`creativeIngest.ts`). It then records:

- what ingest reported as repaired and as lost, on the first draft and on the
  reply that would be used;
- the checks only code can make for that family (contrast of a shell, every
  word of pasted Markdown kept, heading structure of recipe copy, quotes word
  for word, ids kept by a refine);
- tokens and seconds for every call;
- when grading is on, a stronger model's yes or no on each line of the family's
  checklist. The grader is told what the kind of pane can hold
  (`paneContract.ts`), the same text whichever prompts are measured, so a reply
  is not marked down for doing what the pane forces.

The editor's three requests are answered the way a site answers them: the text
model and the creative check by a running backend, the pane CSS compile by the
real compile function (`utils/creativeCss.ts`).

## What it needs

| Variable              | What it is                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EVAL_MEASURE_DIR`    | A folder holding `briefs/<family>.json` and `briefs/checklists.json`. Results go to `runs/<label>/` in it and the running spend to `spend.json`                            |
| `EVAL_BACKEND`        | A running tractstack-go for a tenant that has a Claude or AssemblyAI key. Default `http://127.0.0.1:18080`                                                                 |
| `EVAL_SANDBOX_SECRET` | That backend's `SANDBOX_SECRET`, which is how the run is let in                                                                                                            |
| `EVAL_DESIGN_LIBRARY` | A design library file (`tractstack-go/pkg/designs/designLibrary.json`)                                                                                                     |
| `EVAL_RECIPE`         | The recipe whose prompts are measured (`tractstack-go/pkg/recipes/bunny-video/video-moments.json`)                                                                         |
| `EVAL_LABEL`          | A name for this run                                                                                                                                                        |
| `EVAL_PROMPTS`        | Optional. A `prompts.json` to measure in place of the repository's: every import of it resolves to this file, so the product code runs unchanged on another set of prompts |
| `EVAL_SET`            | `tune`, `held` or `all` (default). Held-back briefs are for the final score only: do not read their replies while rewording a prompt                                       |
| `EVAL_REPS`           | Runs of each brief. Default 1                                                                                                                                              |
| `EVAL_FAMILIES`       | Comma-separated families. Default all                                                                                                                                      |
| `EVAL_LIMIT`          | Briefs per family, for a smoke test. Default all                                                                                                                           |
| `EVAL_JUDGE`          | `1` to grade with `claude-opus-5-5`; needs `EVAL_JUDGE_KEY`, a Claude API key                                                                                              |
| `EVAL_BUDGET`         | Dollars. The run stops before a call once `spend.json` reaches it, across every run. Default 50                                                                            |
| `EVAL_CONCURRENCY`    | Briefs in flight. Default 6                                                                                                                                                |

Every call costs money. Costs are added up from the tokens each reply reports,
at list price, in `spend.json`.

## Reading a run

`runs/<label>/summary.md` has one row per family and one for all families.
"First draft clean" is the headline. `runs/<label>/results.jsonl` has one line
per reply, with the reply itself, every call's tokens and time, and the
grader's reason for each line.

With 24 briefs a family, a difference between two runs of under about 30 points
in one family is no difference shown.
