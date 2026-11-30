# Notes for Claude

## Poll gently after a release

Releases publish from the `publish.yml` GitHub Actions run, then land on npm.

- Watch the run with `gh run watch <id> --interval 30 --exit-status` (the default checks every 3s).
- Then check npm once with `npm view @rickycourtes/mdtest@<version> version`. If it isn't there
  yet, retry every 30s, giving up after about 5 minutes. Never a tight `curl` loop against
  registry.npmjs.org or api.github.com.
