-- Review candidate only. This function has not been applied to Supabase.
-- For a single section, the pool-size ordering cannot change section order,
-- so avoid the extra exam_pool count. Multi-section ordering is unchanged.

CREATE OR REPLACE FUNCTION private.exam_allocate(
  p_sections jsonb,
  p_exclude uuid[] DEFAULT '{}'::uuid[]
)
RETURNS TABLE(idx integer, question_id uuid, version integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s record;
  v_taken uuid[] := coalesce(p_exclude, '{}');
  v_q uuid[];
  v_v integer[];
BEGIN
  FOR s IN
    SELECT y.*
      FROM private.exam_split(p_sections) y
     ORDER BY CASE
                WHEN jsonb_array_length(p_sections) > 1 THEN
                  (SELECT count(*)
                     FROM private.exam_pool(y.subj, y.topics, y.levels, y.types))
                ELSE 0
              END,
              y.i,
              y.subj
  LOOP
    SELECT array_agg(p.question_id), array_agg(p.version)
      INTO v_q, v_v
      FROM (
        SELECT x.question_id, x.version
          FROM private.exam_pool(s.subj, s.topics, s.levels, s.types) x
         WHERE NOT (x.question_id = ANY (v_taken))
         ORDER BY random()
         LIMIT s.n
      ) p;

    IF v_q IS NOT NULL THEN
      RETURN QUERY SELECT s.i, u.q, u.v FROM unnest(v_q, v_v) AS u(q, v);
      v_taken := v_taken || v_q;
    END IF;
  END LOOP;
END
$function$;
