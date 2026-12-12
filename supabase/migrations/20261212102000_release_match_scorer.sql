create or replace function public.release_match_scorer(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.shared_matches%rowtype;
begin
  select * into v_match from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if auth.uid() is null or v_match.scorer_id is distinct from auth.uid() then
    raise exception 'Only the current scorer can stop scoring';
  end if;
  if public.session_status(p_match_id) not in ('open', 'live') then
    raise exception 'The scorer role can only be released during an open game';
  end if;
  update public.shared_matches
  set scorer_id = null, scorer_since = null
  where id = p_match_id;
  return jsonb_build_object('released', true, 'previousScorerId', auth.uid());
end;
$$;

revoke all on function public.release_match_scorer(uuid) from public;
grant execute on function public.release_match_scorer(uuid) to authenticated;
