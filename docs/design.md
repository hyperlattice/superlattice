# Superlattice application design

A single process runs the Discord client and receives GitHub organization webhooks over HTTP. It validates the raw-body signature and repository owner before using the event. PR opened and review-requested events carry requested users and teams. Issue opened events carry assignees.

Direct recipients are matched case-insensitively against the GitHub-to-Discord mapping. For a team review request, the bot first resolves team membership through the GitHub API. Only mapped users can be added to the Discord mention allowlist.

SQLite records newly seen recipients and queues the Discord message in one transaction. A reviewer listed in both a PR opened and a review-requested event is pinged once. Discord message delivery uses a stable nonce for retries, and sent payloads are removed from the queue. Run one bot process per volume.
