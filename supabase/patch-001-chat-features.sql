-- =====================================================================
-- DSU Talk AI · 패치 001 (2026-12-01)
--   채팅방 나가기·초대·이름 바꾸기, 메시지 삭제(나에게서/모두에게서),
--   1:1 방 숨기기, 결재중 출장 → 결재완료 신청서로 갱신
--
-- 이미 schema.sql 로 만든 DB에 "추가"만 합니다. 데이터는 지워지지 않습니다.
-- 사용법: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run (여러 번 실행해도 안전)
-- (새로 만드는 DB라면 schema.sql 에 이미 들어 있으니 이 파일은 필요 없습니다)
-- =====================================================================

-- 1. 새 칸
alter table public.messages     add column if not exists deleted_at timestamptz;
alter table public.room_members add column if not exists hidden_at  timestamptz;

-- 2. '나에게서 삭제' 기록 테이블
create table if not exists public.message_hides (
  staff_id   text not null references public.staff (id) on delete cascade,
  message_id text not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, message_id)
);
alter table public.message_hides enable row level security;
drop policy if exists "hides_own_select" on public.message_hides;
drop policy if exists "hides_own_insert" on public.message_hides;
create policy "hides_own_select" on public.message_hides for select to authenticated using (staff_id = public.current_staff_id());
create policy "hides_own_insert" on public.message_hides for insert to authenticated with check (staff_id = public.current_staff_id());

-- 3. 권한
grant update (last_read_at, hidden_at) on public.room_members to authenticated;
grant select, insert on public.message_hides to authenticated;
grant all on public.message_hides to service_role;

-- 4. 기능 함수 (나가기·초대·이름 바꾸기·모두에게서 삭제·출장 승인 갱신)
-- 방 나가기: "OO님이 나갔습니다" 안내와 참여 해제를 한 번에 (둘 다 성공하거나 둘 다 취소)
-- 1:1 방은 나갈 수 없고(상대가 보내는 메시지를 못 받게 되므로), 오픈채팅 방장도 나갈 수 없음
create or replace function public.leave_room(p_room_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room public.rooms;
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.id is null then raise exception '존재하지 않는 채팅방입니다'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '참여하지 않은 채팅방입니다';
  end if;
  if v_room.type = 'dm' then raise exception '1:1 대화방은 나갈 수 없습니다'; end if;
  if v_room.type = 'open' and v_room.owner_id = v_me then raise exception '방장은 오픈채팅방을 나갈 수 없습니다'; end if;

  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, '나갔습니다.', true); -- 화면에서 "OO님이 " 를 앞에 붙여 표시
  delete from public.room_members where room_id = p_room_id and staff_id = v_me;
end $$;

-- 단체방에 초대: 그 방 참여자만 초대할 수 있음. 초대 안내와 참여 추가를 한 번에
-- (1:1 방에서 초대하면 앱이 create_group_room으로 새 단체방을 만듦 — 1:1 방은 그대로 유지)
create or replace function public.invite_to_room(p_room_id text, p_member_ids text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me    text := public.current_staff_id();
  v_type  text;
  v_names text;
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  select type into v_type from public.rooms where id = p_room_id;
  if v_type is null then raise exception '존재하지 않는 채팅방입니다'; end if;
  if v_type <> 'group' then raise exception '단체 채팅방에만 초대할 수 있습니다'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '참여 중인 채팅방에만 초대할 수 있습니다';
  end if;

  -- 아직 참여하지 않은 실제 교직원만 추가
  with added as (
    insert into public.room_members (room_id, staff_id)
      select p_room_id, s.id from public.staff s
      where s.id = any (p_member_ids)
        and not exists (select 1 from public.room_members m where m.room_id = p_room_id and m.staff_id = s.id)
    returning staff_id
  )
  select string_agg(s.name || '님', ', ' order by s.name) into v_names
  from added a join public.staff s on s.id = a.staff_id;

  if v_names is null then return; end if; -- 새로 들어온 사람이 없으면 안내도 남기지 않음
  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, v_names || '을 초대했습니다.', true);
end $$;

revoke all on function public.leave_room(text)                      from public, anon;
revoke all on function public.invite_to_room(text, text[])          from public, anon;
grant execute on function public.leave_room(text)                   to authenticated;
grant execute on function public.invite_to_room(text, text[])       to authenticated;

-- 방 이름 바꾸기: 단체방은 참여자 누구나, 오픈채팅은 방장만. 1:1 방은 이름이 없음
create or replace function public.rename_room(p_room_id text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room public.rooms;
  v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  if v_name = '' then raise exception '방 이름을 입력하세요'; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.id is null then raise exception '존재하지 않는 채팅방입니다'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '참여 중인 채팅방만 바꿀 수 있습니다';
  end if;
  if v_room.type = 'dm' then raise exception '1:1 대화방은 이름을 바꿀 수 없습니다'; end if;
  if v_room.type = 'open' and v_room.owner_id is distinct from v_me then raise exception '오픈채팅방 이름은 방장만 바꿀 수 있습니다'; end if;
  if v_room.name is not distinct from v_name then return; end if;

  update public.rooms set name = v_name where id = p_room_id;
  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, '방 이름을 ''' || v_name || '''(으)로 바꿨습니다.', true);
end $$;

-- 모두에게서 삭제: 내가 보낸 메시지만, 보낸 지 24시간 이내. 내용을 비우고 "삭제된 메시지"로 남김
create or replace function public.delete_message_for_all(p_message_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me  text := public.current_staff_id();
  v_msg public.messages;
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  select * into v_msg from public.messages where id = p_message_id;
  if v_msg.id is null then raise exception '존재하지 않는 메시지입니다'; end if;
  if v_msg.sender_id <> v_me or v_msg.system then raise exception '내가 보낸 메시지만 모두에게서 삭제할 수 있습니다'; end if;
  if v_msg.deleted_at is not null then return; end if;
  if v_msg.created_at < now() - interval '24 hours' then raise exception '보낸 지 24시간이 지난 메시지는 모두에게서 삭제할 수 없습니다'; end if;

  update public.messages
     set content = '', file_name = null, file_size = null, file_path = null, mail_card = null,
         mention_ids = '{}', important = false, important_reason = null, deleted_at = now()
   where id = p_message_id;
end $$;

-- 결재중인 출장 → 결재완료 신청서 내용으로 갱신해 승인 처리 (본인이 앱에서 등록한 출장만)
create or replace function public.approve_trip(
  p_id text, p_start date, p_end date, p_location text, p_purpose text, p_doc_no text, p_file_name text, p_title text
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me text := public.current_staff_id();
  v_s  public.schedules;
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  select * into v_s from public.schedules where id = p_id;
  if v_s.id is null then raise exception '존재하지 않는 일정입니다'; end if;
  if v_s.staff_id <> v_me or v_s.source <> '출장신청' then raise exception '본인이 등록한 출장만 갱신할 수 있습니다'; end if;
  if v_s.status = '승인' then return; end if;

  update public.schedules
     set status = '승인', start_date = p_start, end_date = p_end,
         location = coalesce(p_location, location), purpose = coalesce(p_purpose, purpose),
         title = coalesce(nullif(trim(p_title), ''), title),
         doc_no = coalesce(p_doc_no, doc_no), file_name = coalesce(p_file_name, file_name)
   where id = p_id;
end $$;

revoke all on function public.rename_room(text, text)                from public, anon;
revoke all on function public.delete_message_for_all(text)           from public, anon;
revoke all on function public.approve_trip(text, date, date, text, text, text, text, text) from public, anon;
grant execute on function public.rename_room(text, text)             to authenticated;
grant execute on function public.delete_message_for_all(text)        to authenticated;
grant execute on function public.approve_trip(text, date, date, text, text, text, text, text) to authenticated;
