-- Дополнительные функции панели организатора.
-- Запустить ОДИН раз в Supabase -> SQL Editor -> New query -> Run.
-- Эти функции проверяют, что пользователь вошёл и зарегистрирован в таблице admins.

create or replace function public.admin_list_groups()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin() then raise exception 'Нет доступа'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'title', title) order by title)
    from groups
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_group_details(p_group uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin() then raise exception 'Нет доступа'; end if;
  if not exists (select 1 from groups where id = p_group) then
    raise exception 'Комната не найдена';
  end if;
  return jsonb_build_object(
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'in_draw', in_draw) order by created_at)
      from participants where group_id = p_group
    ), '[]'::jsonb),
    'votes', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.name, 'date', v.vote_date, 'time', v.time_pref, 'place', v.place, 'note', v.note) order by v.updated_at)
      from votes v join participants p on p.id = v.participant_id where v.group_id = p_group
    ), '[]'::jsonb),
    'event', (select jsonb_build_object('event_date', event_date, 'time_pref', time_pref, 'place', place) from events where group_id = p_group),
    'draw', (select jsonb_build_object('done', done, 'n', n, 'drawn_at', drawn_at) from draw_status where group_id = p_group)
  );
end;
$$;

revoke execute on function public.admin_list_groups() from public, anon;
revoke execute on function public.admin_group_details(uuid) from public, anon;
grant execute on function public.admin_list_groups() to authenticated;
grant execute on function public.admin_group_details(uuid) to authenticated;
