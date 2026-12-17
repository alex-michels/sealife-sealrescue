-- M1-T22. Run once after M1-T21 and commit before using any new enum value.
BEGIN;

ALTER TYPE public.enum_quizzes_questions_card ADD VALUE 'elephant';
ALTER TYPE public.enum_quizzes_questions_card ADD VALUE 'bearded';
ALTER TYPE public.enum_quizzes_questions_card ADD VALUE 'hooded';
ALTER TYPE public.enum_quizzes_questions_card ADD VALUE 'ribbon';

ALTER TYPE public.enum__quizzes_v_version_questions_card ADD VALUE 'elephant';
ALTER TYPE public.enum__quizzes_v_version_questions_card ADD VALUE 'bearded';
ALTER TYPE public.enum__quizzes_v_version_questions_card ADD VALUE 'hooded';
ALTER TYPE public.enum__quizzes_v_version_questions_card ADD VALUE 'ribbon';

COMMIT;
