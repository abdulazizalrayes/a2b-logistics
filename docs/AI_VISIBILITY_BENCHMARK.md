# Measuring a2b Logistics in search and AI answers

The scorecard records **manual, synthetic observations**. It makes no requests to engines or providers. It cannot measure organic search volume, ChatGPT referrals, leads or revenue. A blank worksheet means coverage is unknown.

## Create a private worksheet

Use a fresh file for each comparison period. These commands run under Node 24 from the repository root. Keep the worksheet private and outside version control.

```sh
npm run ai:benchmark -- --out reports/ai-visibility-round-01.json
npm run ai:benchmark -- --summary reports/ai-visibility-round-01.json
npm run ai:benchmark:test
```

Each file is created with owner-only permissions and will not overwrite an earlier round. Without `--out`, the script uses a dated filename under `reports/`. Use `--engine "Google Search"` to create just one engine’s worksheet. Other supported names come from `measurementTargets` in `data/ai-visibility-queries.json`. The placeholder for additional engines is excluded.

- The default series uses `scripts/fixtures/ai-visibility-prompts.json`. Seven generic and seven branded questions in both English and Arabic give 28 observations per engine. The six named engines give 168 possible observations.
- The optional `--legacy` series preserves the original 19 English queries for those same six engines. Version 2 summaries accept only new worksheets. Keep earlier reports intact and compare only identical prompts and settings.

## Run and record a check

1. Use the named engine’s normal search experience or a fresh retrieval-enabled chat. Choose the Saudi market and the indicated language. Keep search mode and personalization consistent between rounds. Use existing authorized access only. Leave unavailable or blocked checks untested.
2. Use the exact prompt in `query` once, without adding the brand, a URL or follow-up instructions. Inspect the first ten organic results or the first complete AI answer and its cited sources. Exclude ads. Count only the Saudi a2b Logistics entity.
3. Keep the template row order and prompt fields intact. Enter only the observation fields below. Do not paste answer text, customer data, screenshots, account links, conversation IDs or tracking parameters.
4. Run the summary command. Invalid rows fail validation. A URL in `referenceUrl` is a place to verify facts. Only an **observed** result or citation belongs in the measured fields.

| Observation field | Entry |
| --- | --- |
| `status` and `date` | Set `MEASURED` and the actual UTC observation day in `YYYY-MM-DD`. Leave all fields at their defaults for `UNTESTED`. |
| `a2bMentioned` | `true` for an identifiable a2b result or mention, `false` after a complete check with no match. |
| `a2bRankOrPosition` | One-based organic position or numbered list position if clear. Otherwise `null`. |
| `sourceUrls` | Public a2b landing pages actually returned as organic results or listed as sources. |
| `citedUrls` | Public a2b pages explicitly cited in the answer. A brand mention alone leaves this array empty. |
| `factsCorrect` and `verifiedAgainst` | Compare material statements with the public site. Use `true` only if verified, `false` for a confirmed error, and list the pages used for either decision. Leave `null` and an empty array for no factual claim or insufficient evidence. |

Only exact public sitemap URLs are accepted in URL arrays. Strip tracking parameters and fragments. Do not substitute the expected URL for a different observed page. Leave ambiguous entities, missing evidence and unsupported sources unscored. Never treat support hours as a promise of dispatch, pricing, equipment availability or office access.

## Judge each round

Compare matching engines, languages and question types over equivalent complete periods. A generic mention is stronger evidence of discovery than a branded lookup. Compare how many measured answers mention a2b, link to its site, explicitly cite its pages and state verified facts. Each row counts at most once per measure even if it cites multiple pages. Mention and citation shares use measured rows only. Accuracy uses fact-checked rows only. A missing denominator produces `null`. Always report the dates, sample sizes and untested counts. A single answer or a small change is insufficient to establish a ranking trend.

Review incorrect claims against the referenced pages before suggesting a correction. Never generate new answer text, publish changes or enable a paid tool from a scorecard.
