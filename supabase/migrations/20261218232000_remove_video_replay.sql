delete from public.shared_matches
where game_data->'matchInfo'->>'kind' = 'video_replay';

drop function if exists public.open_video_replay_session(uuid, jsonb, text);
drop function if exists public.unlock_video_replay(text);
drop table if exists public.video_replay_access;
