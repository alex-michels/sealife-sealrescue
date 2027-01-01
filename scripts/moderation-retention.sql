-- EU-10. Read-only counts. Set both session parameters to approved whole days before use.
-- Absence or invalid settings should block an operational report instead of inventing deadlines.
WITH limits AS (
  SELECT current_setting('moderation.review_days')::integer AS review_days,
         current_setting('moderation.history_days')::integer AS history_days
), cases AS (
  SELECT s.status, s.updated_at, s.created_at,
         now() - make_interval(days => l.review_days) AS review_before
  FROM user_submissions s CROSS JOIN limits l
  WHERE l.review_days BETWEEN 1 AND 3650 AND l.history_days BETWEEN 1 AND 3650
)
SELECT
  (SELECT count(*) FROM cases WHERE status = 'pending' AND created_at < review_before) AS pending_to_escalate,
  (SELECT count(*) FROM cases WHERE status IN ('approved','rejected') AND updated_at < review_before) AS closed_to_review,
  (SELECT count(*) FROM (
      SELECT e.submission_id
      FROM moderation_events e
      WHERE NOT EXISTS (SELECT 1 FROM user_submissions s WHERE s.id = e.submission_id)
      GROUP BY e.submission_id
      HAVING max(e.created_at) < now() - make_interval(days => l.history_days)
   ) AS groups_to_review) AS history_to_review
FROM limits l
WHERE l.review_days BETWEEN 1 AND 3650 AND l.history_days BETWEEN 1 AND 3650;
