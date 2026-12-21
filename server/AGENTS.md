# Local API and jobs

Follow the [root guidelines](../AGENTS.md). Keep loopback binding and origin checks intact. Treat imported files, source IDs, job IDs and download names as untrusted input.

- Trace terrain imports and Python process handling in `index.mjs`. Preserve the distinction between preview cancellation and export cancellation.
- Check `laser.mjs` for Studio feature requests and browser SVG saves. Check `laser-jobs.mjs` for streamed imports, indexed exports and job downloads. Verify the correct endpoint and cache policy for each route.
- Reuse `../shared/laser-query.mjs` for layer and bounds checks. Preserve public endpoint limits and keep styling out of feature cache keys.
- For cancellation or retry changes, verify that late worker messages cannot publish cancelled output. Retain completed source indexes and valid cache entries.

Run `npm run test:api` from the root with port 4312 free. Extend `tests/api-smoke.mjs` for changed request or download contracts. Check attachment names, content and physical dimensions as applicable. Keep default tests independent of public services.
