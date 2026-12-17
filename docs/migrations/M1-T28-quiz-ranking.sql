-- M1-T28. Additive migration for existing databases only. Review on staging first.
-- Hidden collections with lockDocuments=false, no changes to quizzes or game_scores.
BEGIN;
CREATE TABLE quiz_rounds (
  id serial PRIMARY KEY,
  nonce varchar NOT NULL,
  expires_at timestamptz(3) NOT NULL,
  updated_at timestamptz(3) DEFAULT now() NOT NULL,
  created_at timestamptz(3) DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX quiz_rounds_nonce_idx ON quiz_rounds (nonce);
CREATE INDEX quiz_rounds_expires_at_idx ON quiz_rounds (expires_at);
CREATE INDEX quiz_rounds_created_at_idx ON quiz_rounds (created_at);
CREATE INDEX quiz_rounds_updated_at_idx ON quiz_rounds (updated_at);

CREATE TABLE quiz_scores (
  id serial PRIMARY KEY,
  board varchar NOT NULL,
  quiz_id numeric NOT NULL,
  player_key varchar NOT NULL,
  score numeric NOT NULL,
  expires_at timestamptz(3) NOT NULL,
  updated_at timestamptz(3) DEFAULT now() NOT NULL,
  created_at timestamptz(3) DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX "board_playerKey_idx" ON quiz_scores (board, player_key);
CREATE INDEX quiz_scores_expires_at_idx ON quiz_scores (expires_at);
CREATE INDEX quiz_scores_created_at_idx ON quiz_scores (created_at);
CREATE INDEX quiz_scores_updated_at_idx ON quiz_scores (updated_at);
COMMIT;
