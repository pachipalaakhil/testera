-- Review candidate only. This function has not been applied to Supabase.
-- It preserves the answer-window checks while avoiding a platform_settings
-- lookup for exams that do not use sectional timing, and reads only the two
-- exam flags used by this function instead of materializing the full exam row.

CREATE OR REPLACE FUNCTION private.exam_check_answer(a public.attempts, p_position integer)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_allow_back_navigation boolean;
  v_sectional_timing boolean;
  v_grace integer;
  v_window record;
BEGIN
  SELECT allow_back_navigation, sectional_timing
    INTO v_allow_back_navigation, v_sectional_timing
    FROM public.exams
   WHERE id = a.exam_id;

  IF NOT v_allow_back_navigation AND p_position < a.current_position THEN
    PERFORM private.fail('QUESTION_LOCKED', '{"why":"You cannot go back to earlier questions in this exam."}');
  END IF;

  IF v_sectional_timing THEN
    SELECT answer_grace_seconds
      INTO v_grace
      FROM public.platform_settings
     WHERE id;

    SELECT *
      INTO v_window
      FROM private.exam_section_windows(a) x
     WHERE p_position BETWEEN x.first_pos AND x.last_pos;

    IF v_window.section_id IS NOT NULL
       AND (now() > v_window.closes + make_interval(secs => v_grace) OR now() < v_window.opens) THEN
      PERFORM private.fail(
        'SECTION_CLOSED',
        jsonb_build_object('why', 'This section is closed.', 'section', v_window.section_id)
      );
    END IF;
  END IF;
END
$function$;
