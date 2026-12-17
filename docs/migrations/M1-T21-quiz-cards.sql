-- M1-T21. Apply once to an existing schema after review. New installs use Payload's schema.
-- Both fields are optional so existing questions keep their original rendering and scoring.
BEGIN;

CREATE TYPE public.enum_quizzes_questions_card AS ENUM ('standard', 'myth');
CREATE TYPE public.enum__quizzes_v_version_questions_card AS ENUM ('standard', 'myth');

ALTER TABLE public.quizzes_questions
  ADD COLUMN card public.enum_quizzes_questions_card,
  ADD COLUMN source_url varchar;

ALTER TABLE public._quizzes_v_version_questions
  ADD COLUMN card public.enum__quizzes_v_version_questions_card,
  ADD COLUMN source_url varchar;

COMMIT;
