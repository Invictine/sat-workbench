CREATE TABLE oauth_challenges (
  state_hash TEXT PRIMARY KEY NOT NULL,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX oauth_challenges_expiry ON oauth_challenges(expires_at);
