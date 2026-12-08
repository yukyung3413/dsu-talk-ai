-- =====================================================================
-- DSU Talk AI · 패치 002 (2026-12-05)
--   오픈채팅 방장 나가기: 다른 참여자에게 방장을 넘기고 나가기.
--   방장 혼자 남은 방에서 나가면 방이 닫힘(대화 삭제).
--
-- 이미 만든 DB를 "바꾸기"만 합니다. 다른 데이터는 지워지지 않습니다.
-- 사용법: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run (여러 번 실행해도 안전)
-- =====================================================================

drop function if exists public.leave_room(text);
drop function if exists public.leave_room(text, text);

-- 방 나가기: "OO님이 나갔습니다" 안내와 참여 해제를 한 번에 (둘 다 성공하거나 둘 다 취소)
--  - 1:1 방은 나갈 수 없음 (상대가 보내는 메시지를 못 받게 되므로)
--  - 오픈채팅 방장: 다른 참여자가 있으면 p_new_owner(그 방 참여자)에게 방장을 넘긴 뒤 나감
--                   혼자 남았으면 방을 닫음 (방·대화 삭제, 연결된 모집 글은 연결만 끊김)
create or replace function public.leave_room(p_room_id text, p_new_owner text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me     text := public.current_staff_id();
  v_room   public.rooms;
  v_others integer;
  v_name   text;
begin
  if v_me is null then raise exception '로그인이 필요합니다'; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.id is null then raise exception '존재하지 않는 채팅방입니다'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '참여하지 않은 채팅방입니다';
  end if;
  if v_room.type = 'dm' then raise exception '1:1 대화방은 나갈 수 없습니다'; end if;

  if v_room.type = 'open' and v_room.owner_id = v_me then
    select count(*) into v_others from public.room_members where room_id = p_room_id and staff_id <> v_me;
    if v_others = 0 then
      delete from public.rooms where id = p_room_id; -- 참여자·메시지·요약·고정은 함께 삭제됨
      return;
    end if;
    if p_new_owner is null or p_new_owner = v_me
       or not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = p_new_owner) then
      raise exception '방장을 넘겨받을 참여자를 골라 주세요';
    end if;
    select name into v_name from public.staff where id = p_new_owner;
    update public.rooms set owner_id = p_new_owner where id = p_room_id;
    insert into public.messages (room_id, sender_id, content, system)
      values (p_room_id, v_me, v_name || '님에게 방장을 넘겼습니다.', true); -- 화면에서 "OO님이 " 를 앞에 붙여 표시
  end if;

  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, '나갔습니다.', true);
  delete from public.room_members where room_id = p_room_id and staff_id = v_me;
end $$;

revoke all on function public.leave_room(text, text) from public, anon;
grant execute on function public.leave_room(text, text) to authenticated;
