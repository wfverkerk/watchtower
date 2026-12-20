drop function if exists public.save_app_copy_source(text, text);
drop function if exists public.save_app_copy_translation(text, text, text);
drop function if exists public.reset_app_copy(text);
drop table if exists public.app_copy cascade;
