-- SH-08. Snapshot near Sunday 23:59 UTC or during the Monday token grace period.
-- A single SELECT. No row, key, alias, timestamp, exact extreme or low-count cell is returned.
WITH snapshot AS (
  SELECT to_char((transaction_timestamp() AT TIME ZONE 'UTC') - interval '30 minutes',
                 'IYYY-"W"IW') AS season
), best AS (
  SELECT max(s.score)::integer AS score
  FROM game_scores AS s
  JOIN games AS g ON g.id = s.game_id
  JOIN snapshot AS w ON w.season = s.season
  WHERE g.slug = 'seal-the-hunter'
    AND s.duration_ms = 60000
    AND s.score BETWEEN 0 AND 188
    AND s.score = trunc(s.score)
    AND nullif(btrim(s.player_key), '') IS NOT NULL
  GROUP BY s.player_key
), bands AS (
  SELECT (score / 10) * 10 AS low, count(*) AS players
  FROM best
  GROUP BY 1
), population AS (
  SELECT low, players, sum(players) OVER () AS total FROM bands
)
SELECT w.season, p.low AS score_from, least(p.low + 9, 188) AS score_to,
       (p.players / 10) * 10 AS players_at_least
FROM population AS p
CROSS JOIN snapshot AS w
WHERE p.total >= 100 AND p.players >= 10
ORDER BY p.low;
