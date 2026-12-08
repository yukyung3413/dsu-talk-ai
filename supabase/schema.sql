-- =====================================================================
-- DSU Talk AI 쨌 Supabase ?ㅽ궎留?--
-- ?ъ슜踰? Supabase ??쒕낫????SQL Editor ?????뚯씪 ?꾩껜瑜?遺숈뿬 ?ｊ퀬 Run
--        (?щ윭 踰??ㅽ뻾?대룄 ?덉쟾?섎룄濡??묒꽦?덉뒿?덈떎. ?? ?뚯씠釉붿쓣 吏?곌퀬 ?ㅼ떆 留뚮뱾湲??뚮Ц??--         ?곗씠?곕뒗 珥덇린?붾맗?덈떎. ?ㅽ뻾 ??npm run seed 濡?媛???곗씠?곕? ?ㅼ떆 ?ｌ쑝?몄슂.)
--
-- 沅뚰븳 ?먯튃 (RLS)
--   쨌 硫붿떆吏: 諛?李몄뿬?먮쭔, 洹볦냽留먯? 蹂대궦 ?щ엺 + 諛쏅뒗 ?щ엺留?--   쨌 硫붿씪:   蹂몄씤??蹂대궡嫄곕굹 諛쏆? 硫붿씪留?--   쨌 諛??앹꽦/DM ?쒖옉? RPC ?⑥닔濡쒕쭔 (?꾩쓽濡??⑥쓽 諛⑹뿉 ?щ엺???ｌ? 紐삵븯寃?
-- =====================================================================

-- ?? 0. 珥덇린????????????????????????????????????????????????????????????
drop table if exists public.message_hides cascade;
drop table if exists public.handover_notes cascade;
drop table if exists public.post_applicants cascade;
drop table if exists public.posts cascade;
drop table if exists public.room_pins cascade;
drop table if exists public.notifications cascade;
drop table if exists public.schedule_private cascade;
drop table if exists public.ai_logs cascade;
drop table if exists public.room_summaries cascade;
drop table if exists public.schedules cascade;
drop table if exists public.mails cascade;
drop table if exists public.messages cascade;
drop table if exists public.room_members cascade;
drop table if exists public.rooms cascade;
drop table if exists public.staff cascade;
drop table if exists public.departments cascade;

-- ?? 1. ?뚯씠釉???????????????????????????????????????????????????????????
create table public.departments (
  id   text primary key,
  name text not null
);

-- 援먯쭅?? ?깆뿉???곕뒗 id(s1, s2 ????洹몃?濡??먭퀬, Supabase 濡쒓렇??怨꾩젙怨?auth_user_id濡??곌껐
create table public.staff (
  id            text primary key,
  auth_user_id  uuid unique references auth.users (id) on delete set null,
  employee_no   text not null unique,
  name          text not null,
  department_id text not null references public.departments (id),
  position      text not null,
  extension     text not null,
  email         text not null unique,
  color         text not null default '#64748b'
);

create table public.rooms (
  id          text primary key default ('r_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  type        text not null check (type in ('dm', 'group', 'open')),
  name        text,
  description text,
  topic       text,
  owner_id    text references public.staff (id),
  created_at  timestamptz not null default now()
);

create table public.room_members (
  room_id      text not null references public.rooms (id) on delete cascade,
  staff_id     text not null references public.staff (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  hidden_at    timestamptz, -- 1:1 諛??④린湲?(???쒓컖 ?ㅼ뿉 ??硫붿떆吏媛 ?ㅻ㈃ ?ㅼ떆 蹂댁엫)
  primary key (room_id, staff_id)
);
create index room_members_staff_idx on public.room_members (staff_id);

-- 洹볦냽留???곸? 蹂꾨룄 ?뚯씠釉붿씠 ?꾨땲??recipient_ids 諛곗뿴濡?媛숈? ?됱뿉 ??ν빀?덈떎.
-- (硫붿떆吏? ??곸씠 ??踰덉뿉 ??λ릺?댁빞 ?ㅼ떆媛??꾩넚 ?쒖젏??沅뚰븳 寃?ш? ?뺥솗??
create table public.messages (
  id            text primary key default gen_random_uuid()::text,
  room_id       text not null references public.rooms (id) on delete cascade,
  sender_id     text not null references public.staff (id),
  content       text not null default '',
  mention_ids   text[] not null default '{}',
  is_private    boolean not null default false,
  recipient_ids text[] not null default '{}',
  file_name     text,
  file_size     integer,
  file_path     text, -- Supabase Storage 寃쎈줈 (?뚯씪 ?낅줈???곕룞 ???ъ슜)
  system        boolean not null default false,
  important        boolean not null default false, -- 以묒슂 硫붿떆吏 (?ъ쑀 ?꾩닔)
  important_reason text,
  mail_card        jsonb,                         -- AI 鍮꾩꽌濡?李얠븘 怨듭쑀??硫붿씪 移대뱶 (?쒕ぉ쨌?붿빟留? ?먮Ц? 諛쏆? ?щ엺留?
  deleted_at       timestamptz,                   -- '紐⑤몢?먭쾶????젣' ?쒓컖 (?댁슜? 鍮꾩썙吏?
  created_at    timestamptz not null default now(),
  constraint private_needs_recipients check (not is_private or cardinality(recipient_ids) > 0),
  constraint important_needs_reason check (not important or length(coalesce(important_reason, '')) > 0)
);
create index messages_room_time_idx on public.messages (room_id, created_at);

-- '?섏뿉寃뚯꽌 ??젣': ???붾㈃?먯꽌留??④릿 硫붿떆吏 (?ㅻⅨ ?щ엺?먭쾺 洹몃?濡?蹂댁엫)
create table public.message_hides (
  staff_id   text not null references public.staff (id) on delete cascade,
  message_id text not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, message_id)
);

create table public.mails (
  id          text primary key,
  from_id     text not null references public.staff (id),
  to_ids      text[] not null,
  subject     text not null,
  body        text not null,
  sent_on     date not null,
  attachments jsonb not null default '[]'
);
create index mails_to_idx on public.mails using gin (to_ids);

-- 硫붿떊? ??붿뿉??異붿텧???쇱젙(誘명솗??. 怨듭떇 ?쇱젙(?닿??깅줉쨌異쒖옣?좎껌)? ?숈궗?됱젙 ?곕룞 ?대뙌?곌? ?쒓났
-- ?쇱젙: ??붿텛異?誘명솗?? + ?깆뿉???깅줉???닿?쨌異쒖옣(怨듭떇)
-- (?숈궗?됱젙 ?곕룞遺꾩? ?곕룞 ?대뙌?곌? ?쒓났?섎?濡??ш린????ν븯吏 ?딆쓬)
create table public.schedules (
  id             text primary key default gen_random_uuid()::text,
  staff_id       text not null references public.staff (id),
  type           text not null check (type in ('?닿?', '異쒖옣', '援먯쑁', '?멸렐')),
  title          text not null,
  start_date     date not null,
  end_date       date not null,
  source         text not null default '??붿텛異? check (source in ('??붿텛異?, '?닿??깅줉', '異쒖옣?좎껌')),
  status         text check (status in ('?뱀씤', '寃곗옱以?)),
  leave_kind     text,           -- ?곗감쨌?ㅼ쟾諛섏감쨌蹂묎? ??  days           numeric(4, 1),
  proxy_staff_id text references public.staff (id), -- ?낅Т??됱옄 (?닿?留?
  show_proxy     boolean not null default false,    -- 遺???덈궡???낅Т??됱옄 ?쒖떆 (蹂몄씤 ?좏깮, 湲곕낯 ?④?)
  location       text,
  purpose        text,
  doc_no         text,
  file_name      text,
  created_by     text references public.staff (id),
  created_at     timestamptz not null default now(),
  constraint end_after_start check (end_date >= start_date)
);

-- ?닿? ?ъ쑀: 蹂꾨룄 ?뚯씠釉붾줈 遺꾨━ ??RLS濡?蹂몄씤留?議고쉶 (?ㅻⅨ 援먯쭅?먃텮I ?듬????몄텧?섏? ?딆쓬)
create table public.schedule_private (
  schedule_id text primary key references public.schedules (id) on delete cascade,
  reason      text not null
);

-- ?뚮┝ (?낅Т??됱옄 ?덈궡, ?몄닔?멸퀎 ?명듃 ?꾩갑)
create table public.notifications (
  id         text primary key default gen_random_uuid()::text,
  to_id      text not null references public.staff (id) on delete cascade,
  from_id    text references public.staff (id),
  kind       text not null check (kind in ('proxy', 'handover', 'message', 'important')),
  title      text not null,
  body       text not null,
  link       text,
  held       boolean not null default false,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_to_idx on public.notifications (to_id, created_at desc);

-- 諛⑹뿉 怨좎젙???뺣낫 (AI ?붿빟???듭떖 ?뺣낫瑜??щ엺???뺤씤?섍퀬 怨좎젙)
create table public.room_pins (
  id        text primary key default gen_random_uuid()::text,
  room_id   text not null references public.rooms (id) on delete cascade,
  label     text not null,
  value     text not null,
  pinned_by text not null references public.staff (id),
  pinned_at timestamptz not null default now()
);

-- 而ㅻ??덊떚 寃뚯떆??(洹몃９?⑥뼱 寃뚯떆???곕룞 ?덉젙)
create table public.posts (
  id             text primary key default gen_random_uuid()::text,
  category       text not null check (category in ('紐⑥쭛', '吏덈Ц쨌?명븯??, '?섎닎', '怨듭?')),
  title          text not null,
  body           text not null,
  author_id      text not null references public.staff (id),
  capacity       integer check (capacity is null or capacity >= 2),
  deadline       date,
  linked_room_id text references public.rooms (id) on delete set null, -- 李몄뿬 ?좎껌 ???ㅼ뼱媛??ㅽ뵂梨꾪똿諛?  created_at     timestamptz not null default now()
);
create table public.post_applicants (
  post_id    text not null references public.posts (id) on delete cascade,
  staff_id   text not null references public.staff (id) on delete cascade,
  applied_at timestamptz not null default now(),
  primary key (post_id, staff_id)
);

-- ?몄닔?멸퀎 ?명듃: ?꾩엫?먭? 寃?좏븳 ?명듃留??꾩엫?먯뿉寃?怨듭쑀 (????먮Ц? ?섍린吏 ?딆쓬)
create table public.handover_notes (
  id         text primary key default gen_random_uuid()::text,
  from_id    text not null references public.staff (id),
  to_id      text not null references public.staff (id),
  title      text not null,
  items      jsonb not null default '[]',
  status     text not null default 'draft' check (status in ('draft', 'shared')),
  engine     text not null default 'rule',
  created_at timestamptz not null default now(),
  shared_at  timestamptz
);

-- ?⑥껜諛?AI ?붿빟 罹먯떆 (利앸텇 ?붿빟?? 留덉?留됱쑝濡??붿빟??硫붿떆吏 ?쒓컖 ???
create table public.room_summaries (
  room_id         text primary key references public.rooms (id) on delete cascade,
  summary         jsonb not null,
  last_message_at timestamptz not null,
  updated_at      timestamptz not null default now()
);

-- AI ?몄텧 濡쒓렇 (?좏겙 ?ъ슜???ㅼ륫 ???먯썝 ?⑥쑉???ъ궗 ?먮즺)
create table public.ai_logs (
  id            bigint generated always as identity primary key,
  staff_id      text not null references public.staff (id),
  feature       text not null, -- summary / ask / mail_search / schedule
  model         text,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);

-- ?? 2. 沅뚰븳 ?ы띁 ?⑥닔 ??????????????????????????????????????????????????
-- 濡쒓렇?명븳 ?ъ슜?먯쓽 援먯쭅??id
create or replace function public.current_staff_id()
returns text language sql stable security definer set search_path = public as $$
  select id from public.staff where auth_user_id = auth.uid()
$$;

-- ?닿? ??諛⑹쓽 李몄뿬?먯씤媛 (RLS ?뺤콉 ?덉뿉???ш? ?놁씠 ?곌린 ?꾪빐 security definer)
create or replace function public.is_room_member(p_room_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.room_members
    where room_id = p_room_id and staff_id = public.current_staff_id()
  )
$$;

-- ?? 3. RLS ?????????????????????????????????????????????????????????????
alter table public.departments    enable row level security;
alter table public.staff          enable row level security;
alter table public.rooms          enable row level security;
alter table public.room_members   enable row level security;
alter table public.messages       enable row level security;
alter table public.mails          enable row level security;
alter table public.schedules      enable row level security;
alter table public.room_summaries enable row level security;
alter table public.ai_logs        enable row level security;
alter table public.schedule_private enable row level security;
alter table public.notifications  enable row level security;
alter table public.room_pins      enable row level security;
alter table public.posts          enable row level security;
alter table public.post_applicants enable row level security;
alter table public.handover_notes enable row level security;
alter table public.message_hides  enable row level security;

-- ?섏뿉寃뚯꽌 ??젣: 蹂몄씤 湲곕줉留?蹂닿퀬 異붽?
create policy "hides_own_select" on public.message_hides for select to authenticated using (staff_id = public.current_staff_id());
create policy "hides_own_insert" on public.message_hides for insert to authenticated with check (staff_id = public.current_staff_id());

-- 遺?쑣룰탳吏곸썝 紐⑸줉: 濡쒓렇?명븳 援먯쭅???꾧뎄??議고쉶 (援먯쭅??寃??
create policy "departments_select" on public.departments for select to authenticated using (true);
create policy "staff_select"       on public.staff       for select to authenticated using (true);

-- 梨꾪똿諛? ?닿? 李몄뿬??諛?+ ?ㅽ뵂梨꾪똿 紐⑸줉
create policy "rooms_select" on public.rooms for select to authenticated
  using (type = 'open' or public.is_room_member(id));

-- 李몄뿬?? ?닿? ?랁븳 諛??먮뒗 ?ㅽ뵂梨꾪똿??李몄뿬??紐⑸줉
create policy "members_select" on public.room_members for select to authenticated
  using (
    public.is_room_member(room_id)
    or exists (select 1 from public.rooms r where r.id = room_id and r.type = 'open')
  );
-- ?ㅽ뵂梨꾪똿 李몄뿬: 蹂몄씤留? ?ㅽ뵂梨꾪똿諛⑹뿉留?create policy "members_join_open" on public.room_members for insert to authenticated
  with check (
    staff_id = public.current_staff_id()
    and exists (select 1 from public.rooms r where r.id = room_id and r.type = 'open')
  );
-- ?쎌쓬 ?쒓컖 媛깆떊: 蹂몄씤 ?됰쭔 (而щ읆 沅뚰븳?쇰줈 last_read_at留??섏젙 媛?ν븯寃??꾨옒?먯꽌 ?쒗븳)
create policy "members_update_self" on public.room_members for update to authenticated
  using (staff_id = public.current_staff_id())
  with check (staff_id = public.current_staff_id());
-- ?섍?湲? 蹂몄씤留?create policy "members_leave_self" on public.room_members for delete to authenticated
  using (staff_id = public.current_staff_id());

-- ??硫붿떆吏: 諛?李몄뿬??+ (怨듦컻 / ?닿? 蹂대깂 / ?닿? 洹볦냽留????
create policy "messages_select" on public.messages for select to authenticated
  using (
    public.is_room_member(room_id)
    and (
      not is_private
      or sender_id = public.current_staff_id()
      or public.current_staff_id() = any (recipient_ids)
    )
  );
-- 硫붿떆吏 蹂대궡湲? 蹂몄씤 ?대쫫?쇰줈, ?닿? 李몄뿬??諛⑹뿉留?create policy "messages_insert" on public.messages for insert to authenticated
  with check (sender_id = public.current_staff_id() and public.is_room_member(room_id));

-- ??硫붿씪: 蹂몄씤??蹂대궡嫄곕굹 諛쏆? 硫붿씪留?create policy "mails_select_own" on public.mails for select to authenticated
  using (from_id = public.current_staff_id() or public.current_staff_id() = any (to_ids));

-- ?쇱젙: 議고쉶???꾧뎄??(?ъ쑀??蹂꾨룄 ?뚯씠釉?, ?깅줉? 蹂몄씤 紐낆쓽濡?--   ??붿텛異??쇱젙? ??????ㅻⅨ ?щ엺 ?쇱젙???щ┫ ???덉?留? ?닿?쨌異쒖옣? 蹂몄씤 寃껊쭔 ?깅줉 媛??create policy "schedules_select" on public.schedules for select to authenticated using (true);
create policy "schedules_insert" on public.schedules for insert to authenticated
  with check (
    created_by = public.current_staff_id()
    and (source = '??붿텛異? or staff_id = public.current_staff_id())
  );
-- 蹂몄씤???깆뿉???깅줉???닿?쨌異쒖옣留?痍⑥냼 媛??create policy "schedules_delete_own" on public.schedules for delete to authenticated
  using (staff_id = public.current_staff_id() and source in ('?닿??깅줉', '異쒖옣?좎껌'));

-- ???닿? ?ъ쑀: 蹂몄씤留?create policy "schedule_private_own" on public.schedule_private for select to authenticated
  using (exists (select 1 from public.schedules s where s.id = schedule_id and s.staff_id = public.current_staff_id()));
create policy "schedule_private_insert_own" on public.schedule_private for insert to authenticated
  with check (exists (select 1 from public.schedules s where s.id = schedule_id and s.staff_id = public.current_staff_id()));

-- ?뚮┝: 諛쏆? ?щ엺留?議고쉶쨌?쎌쓬 泥섎━. 蹂대궡湲곕뒗 ?낅Т??됱옄 ?덈궡쨌?몄닔?멸퀎 ?꾩갑留?(?ъ묶 諛⑹?濡?蹂대궦 ?щ엺 ?먮룞 湲곕줉)
create policy "notifications_select_own" on public.notifications for select to authenticated
  using (to_id = public.current_staff_id());
create policy "notifications_insert" on public.notifications for insert to authenticated
  with check (kind in ('proxy', 'handover') and from_id = public.current_staff_id());
create policy "notifications_update_own" on public.notifications for update to authenticated
  using (to_id = public.current_staff_id()) with check (to_id = public.current_staff_id());

-- 諛?怨좎젙 ?뺣낫: 諛?李몄뿬?먮쭔
create policy "pins_select" on public.room_pins for select to authenticated using (public.is_room_member(room_id));
create policy "pins_insert" on public.room_pins for insert to authenticated
  with check (public.is_room_member(room_id) and pinned_by = public.current_staff_id());
create policy "pins_delete" on public.room_pins for delete to authenticated using (public.is_room_member(room_id));

-- 寃뚯떆?? 議고쉶???꾧뎄?? 湲? 蹂몄씤 紐낆쓽濡? ??젣???묒꽦?먮쭔. 李몄뿬 ?좎껌? 蹂몄씤留?create policy "posts_select" on public.posts for select to authenticated using (true);
create policy "posts_insert" on public.posts for insert to authenticated with check (author_id = public.current_staff_id());
create policy "posts_delete" on public.posts for delete to authenticated using (author_id = public.current_staff_id());
create policy "applicants_select" on public.post_applicants for select to authenticated using (true);
create policy "applicants_insert" on public.post_applicants for insert to authenticated
  with check (staff_id = public.current_staff_id());
create policy "applicants_delete" on public.post_applicants for delete to authenticated
  using (staff_id = public.current_staff_id());

-- ???몄닔?멸퀎 ?명듃: ?꾩엫?먮뒗 ?먭린 ?명듃(珥덉븞 ?ы븿), ?꾩엫?먮뒗 怨듭쑀???명듃留?create policy "handover_select" on public.handover_notes for select to authenticated
  using (from_id = public.current_staff_id() or (to_id = public.current_staff_id() and status = 'shared'));
create policy "handover_insert" on public.handover_notes for insert to authenticated
  with check (from_id = public.current_staff_id() and to_id <> from_id);
create policy "handover_update" on public.handover_notes for update to authenticated
  using (from_id = public.current_staff_id()) with check (from_id = public.current_staff_id());
create policy "handover_delete" on public.handover_notes for delete to authenticated
  using (from_id = public.current_staff_id());

-- ?붿빟 罹먯떆: 諛?李몄뿬?먮쭔
create policy "summaries_select" on public.room_summaries for select to authenticated
  using (public.is_room_member(room_id));

-- AI 濡쒓렇: 蹂몄씤 寃껊쭔
create policy "ai_logs_insert" on public.ai_logs for insert to authenticated
  with check (staff_id = public.current_staff_id());
create policy "ai_logs_select" on public.ai_logs for select to authenticated
  using (staff_id = public.current_staff_id());

-- ?? ?뚯씠釉??묎렐 沅뚰븳 (GRANT) ??
-- ?꾨줈?앺듃 ?앹꽦 ??"Grant API access to new tables automatically"瑜??꾨㈃ ?먮룞 沅뚰븳???놁쑝誘濡?-- ?꾩슂??沅뚰븳留?紐낆떆?곸쑝濡?遺?ы빀?덈떎. (耳쒖졇 ?덉뼱??媛숈? 寃곌낵媛 ?섎룄濡?癒쇱? 紐⑤몢 ?뚯닔)
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.departments, public.staff, public.rooms, public.room_members,
                public.messages, public.mails, public.schedules, public.room_summaries, public.ai_logs,
                public.schedule_private, public.notifications, public.room_pins, public.posts,
                public.post_applicants, public.handover_notes
  to authenticated;
grant insert on public.messages, public.room_members, public.schedules, public.ai_logs,
                public.schedule_private, public.notifications, public.room_pins, public.posts,
                public.post_applicants, public.handover_notes
  to authenticated;
grant delete on public.room_members, public.schedules, public.room_pins, public.posts,
                public.post_applicants, public.handover_notes
  to authenticated;
grant update (read) on public.notifications to authenticated;
grant update (to_id, title, items, status, engine, shared_at) on public.handover_notes to authenticated;
-- 而щ읆 ?⑥쐞 沅뚰븳: room_members???쎌? ?쒓컖쨌?④? ?쒓컖留??섏젙 媛??grant update (last_read_at, hidden_at) on public.room_members to authenticated;
grant select, insert on public.message_hides to authenticated;
grant execute on function public.current_staff_id() to authenticated;
-- seed ?ㅽ겕由쏀듃(secret key = service_role)?? ?먮룞 沅뚰븳??爰쇱쭊 ?꾨줈?앺듃?먯꽌???곗씠?곕? ?ｌ쓣 ???덇쾶
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- 湲곕낯媛?蹂댁젙: ?쇱젙 ?깅줉???먮룞 ?낅젰
alter table public.schedules alter column created_by set default public.current_staff_id();
alter table public.notifications alter column from_id set default public.current_staff_id();

-- ?? 4. RPC (諛?留뚮뱾湲? ?????????????????????????????????????????????????
-- 1:1 ??? ?대? ?덉쑝硫?洹?諛? ?놁쑝硫??덈줈 留뚮뱾??id 諛섑솚
create or replace function public.get_or_create_dm(p_other_id text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room text;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  if p_other_id = v_me then raise exception '?먭린 ?먯떊怨쇰뒗 ??뷀븷 ???놁뒿?덈떎'; end if;
  if not exists (select 1 from public.staff where id = p_other_id) then raise exception '議댁옱?섏? ?딅뒗 援먯쭅?먯엯?덈떎'; end if;

  select r.id into v_room
  from public.rooms r
  where r.type = 'dm'
    and exists (select 1 from public.room_members m where m.room_id = r.id and m.staff_id = v_me)
    and exists (select 1 from public.room_members m where m.room_id = r.id and m.staff_id = p_other_id)
    and (select count(*) from public.room_members m where m.room_id = r.id) = 2
  limit 1;

  if v_room is null then
    insert into public.rooms (type) values ('dm') returning id into v_room;
    insert into public.room_members (room_id, staff_id) values (v_room, v_me), (v_room, p_other_id);
  end if;
  return v_room;
end $$;

-- ?⑥껜諛?留뚮뱾湲? ??+ ?좏깮???щ엺??create or replace function public.create_group_room(p_name text, p_member_ids text[])
returns text language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room text;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  insert into public.rooms (type, name) values ('group', nullif(trim(p_name), '')) returning id into v_room;
  insert into public.room_members (room_id, staff_id)
    select v_room, s.id from public.staff s
    where s.id = any (array_append(p_member_ids, v_me))
  on conflict do nothing;
  return v_room;
end $$;

-- ?ㅽ뵂梨꾪똿 留뚮뱾湲? 留뚮뱺 ?щ엺??諛⑹옣
create or replace function public.create_open_room(p_name text, p_topic text, p_description text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room text;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  insert into public.rooms (type, name, topic, description, owner_id)
    values ('open', p_name, p_topic, p_description, v_me) returning id into v_room;
  insert into public.room_members (room_id, staff_id) values (v_room, v_me);
  insert into public.messages (room_id, sender_id, content, system)
    values (v_room, v_me, '''' || p_name || ''' ?ㅽ뵂梨꾪똿諛⑹씠 媛쒖꽕?섏뿀?듬땲??', true);
  return v_room;
end $$;

-- 諛??섍?湲? "OO?섏씠 ?섍컮?듬땲?? ?덈궡? 李몄뿬 ?댁젣瑜???踰덉뿉 (?????깃났?섍굅??????痍⑥냼)
--  - 1:1 諛⑹? ?섍컝 ???놁쓬 (?곷?媛 蹂대궡??硫붿떆吏瑜?紐?諛쏄쾶 ?섎?濡?
--  - ?ㅽ뵂梨꾪똿 諛⑹옣: ?ㅻⅨ 李몄뿬?먭? ?덉쑝硫?p_new_owner(洹?諛?李몄뿬???먭쾶 諛⑹옣???섍릿 ???섍컧
--                   ?쇱옄 ?⑥븯?쇰㈃ 諛⑹쓣 ?レ쓬 (諛㈑룸?????젣, ?곌껐??紐⑥쭛 湲? ?곌껐留??딄?)
create or replace function public.leave_room(p_room_id text, p_new_owner text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me     text := public.current_staff_id();
  v_room   public.rooms;
  v_others integer;
  v_name   text;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.id is null then raise exception '議댁옱?섏? ?딅뒗 梨꾪똿諛⑹엯?덈떎'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '李몄뿬?섏? ?딆? 梨꾪똿諛⑹엯?덈떎';
  end if;
  if v_room.type = 'dm' then raise exception '1:1 ??붾갑? ?섍컝 ???놁뒿?덈떎'; end if;

  if v_room.type = 'open' and v_room.owner_id = v_me then
    select count(*) into v_others from public.room_members where room_id = p_room_id and staff_id <> v_me;
    if v_others = 0 then
      delete from public.rooms where id = p_room_id; -- 李몄뿬?먃룸찓?쒖?쨌?붿빟쨌怨좎젙? ?④퍡 ??젣??      return;
    end if;
    if p_new_owner is null or p_new_owner = v_me
       or not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = p_new_owner) then
      raise exception '諛⑹옣???섍꺼諛쏆쓣 李몄뿬?먮? 怨⑤씪 二쇱꽭??;
    end if;
    select name into v_name from public.staff where id = p_new_owner;
    update public.rooms set owner_id = p_new_owner where id = p_room_id;
    insert into public.messages (room_id, sender_id, content, system)
      values (p_room_id, v_me, v_name || '?섏뿉寃?諛⑹옣???섍꼈?듬땲??', true); -- ?붾㈃?먯꽌 "OO?섏씠 " 瑜??욎뿉 遺숈뿬 ?쒖떆
  end if;

  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, '?섍컮?듬땲??', true);
  delete from public.room_members where room_id = p_room_id and staff_id = v_me;
end $$;

-- ?⑥껜諛⑹뿉 珥덈?: 洹?諛?李몄뿬?먮쭔 珥덈??????덉쓬. 珥덈? ?덈궡? 李몄뿬 異붽?瑜???踰덉뿉
-- (1:1 諛⑹뿉??珥덈??섎㈃ ?깆씠 create_group_room?쇰줈 ???⑥껜諛⑹쓣 留뚮벀 ??1:1 諛⑹? 洹몃?濡??좎?)
create or replace function public.invite_to_room(p_room_id text, p_member_ids text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me    text := public.current_staff_id();
  v_type  text;
  v_names text;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  select type into v_type from public.rooms where id = p_room_id;
  if v_type is null then raise exception '議댁옱?섏? ?딅뒗 梨꾪똿諛⑹엯?덈떎'; end if;
  if v_type <> 'group' then raise exception '?⑥껜 梨꾪똿諛⑹뿉留?珥덈??????덉뒿?덈떎'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '李몄뿬 以묒씤 梨꾪똿諛⑹뿉留?珥덈??????덉뒿?덈떎';
  end if;

  -- ?꾩쭅 李몄뿬?섏? ?딆? ?ㅼ젣 援먯쭅?먮쭔 異붽?
  with added as (
    insert into public.room_members (room_id, staff_id)
      select p_room_id, s.id from public.staff s
      where s.id = any (p_member_ids)
        and not exists (select 1 from public.room_members m where m.room_id = p_room_id and m.staff_id = s.id)
    returning staff_id
  )
  select string_agg(s.name || '??, ', ' order by s.name) into v_names
  from added a join public.staff s on s.id = a.staff_id;

  if v_names is null then return; end if; -- ?덈줈 ?ㅼ뼱???щ엺???놁쑝硫??덈궡???④린吏 ?딆쓬
  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, v_names || '??珥덈??덉뒿?덈떎.', true);
end $$;

revoke all on function public.leave_room(text, text)                      from public, anon;
revoke all on function public.invite_to_room(text, text[])          from public, anon;
grant execute on function public.leave_room(text, text)                   to authenticated;
grant execute on function public.invite_to_room(text, text[])       to authenticated;

-- 諛??대쫫 諛붽씀湲? ?⑥껜諛⑹? 李몄뿬???꾧뎄?? ?ㅽ뵂梨꾪똿? 諛⑹옣留? 1:1 諛⑹? ?대쫫???놁쓬
create or replace function public.rename_room(p_room_id text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me   text := public.current_staff_id();
  v_room public.rooms;
  v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  if v_name = '' then raise exception '諛??대쫫???낅젰?섏꽭??; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.id is null then raise exception '議댁옱?섏? ?딅뒗 梨꾪똿諛⑹엯?덈떎'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and staff_id = v_me) then
    raise exception '李몄뿬 以묒씤 梨꾪똿諛⑸쭔 諛붽? ???덉뒿?덈떎';
  end if;
  if v_room.type = 'dm' then raise exception '1:1 ??붾갑? ?대쫫??諛붽? ???놁뒿?덈떎'; end if;
  if v_room.type = 'open' and v_room.owner_id is distinct from v_me then raise exception '?ㅽ뵂梨꾪똿諛??대쫫? 諛⑹옣留?諛붽? ???덉뒿?덈떎'; end if;
  if v_room.name is not distinct from v_name then return; end if;

  update public.rooms set name = v_name where id = p_room_id;
  insert into public.messages (room_id, sender_id, content, system)
    values (p_room_id, v_me, '諛??대쫫??''' || v_name || '''(??濡?諛붽엥?듬땲??', true);
end $$;

-- 紐⑤몢?먭쾶????젣: ?닿? 蹂대궦 硫붿떆吏留? 蹂대궦 吏 24?쒓컙 ?대궡. ?댁슜??鍮꾩슦怨?"??젣??硫붿떆吏"濡??④?
create or replace function public.delete_message_for_all(p_message_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me  text := public.current_staff_id();
  v_msg public.messages;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  select * into v_msg from public.messages where id = p_message_id;
  if v_msg.id is null then raise exception '議댁옱?섏? ?딅뒗 硫붿떆吏?낅땲??; end if;
  if v_msg.sender_id <> v_me or v_msg.system then raise exception '?닿? 蹂대궦 硫붿떆吏留?紐⑤몢?먭쾶????젣?????덉뒿?덈떎'; end if;
  if v_msg.deleted_at is not null then return; end if;
  if v_msg.created_at < now() - interval '24 hours' then raise exception '蹂대궦 吏 24?쒓컙??吏??硫붿떆吏??紐⑤몢?먭쾶????젣?????놁뒿?덈떎'; end if;

  update public.messages
     set content = '', file_name = null, file_size = null, file_path = null, mail_card = null,
         mention_ids = '{}', important = false, important_reason = null, deleted_at = now()
   where id = p_message_id;
end $$;

-- 寃곗옱以묒씤 異쒖옣 ??寃곗옱?꾨즺 ?좎껌???댁슜?쇰줈 媛깆떊???뱀씤 泥섎━ (蹂몄씤???깆뿉???깅줉??異쒖옣留?
create or replace function public.approve_trip(
  p_id text, p_start date, p_end date, p_location text, p_purpose text, p_doc_no text, p_file_name text, p_title text
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me text := public.current_staff_id();
  v_s  public.schedules;
begin
  if v_me is null then raise exception '濡쒓렇?몄씠 ?꾩슂?⑸땲??; end if;
  select * into v_s from public.schedules where id = p_id;
  if v_s.id is null then raise exception '議댁옱?섏? ?딅뒗 ?쇱젙?낅땲??; end if;
  if v_s.staff_id <> v_me or v_s.source <> '異쒖옣?좎껌' then raise exception '蹂몄씤???깅줉??異쒖옣留?媛깆떊?????덉뒿?덈떎'; end if;
  if v_s.status = '?뱀씤' then return; end if;

  update public.schedules
     set status = '?뱀씤', start_date = p_start, end_date = p_end,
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

revoke all on function public.get_or_create_dm(text)                 from public, anon;
revoke all on function public.create_group_room(text, text[])        from public, anon;
revoke all on function public.create_open_room(text, text, text)     from public, anon;
grant execute on function public.get_or_create_dm(text)              to authenticated;
grant execute on function public.create_group_room(text, text[])     to authenticated;
grant execute on function public.create_open_room(text, text, text)  to authenticated;

-- ?? 5. ?ㅼ떆媛?Realtime) ????????????????????????????????????????????????
-- 硫붿떆吏쨌李몄뿬?먃룸갑 蹂寃쎌쓣 ?ㅼ떆媛꾩쑝濡?諛쏄린 (RLS媛 ?곸슜?섏뼱 洹볦냽留먯? ??곸옄?먭쾶留??꾩넚??
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'room_members', 'rooms', 'notifications', 'posts', 'post_applicants', 'room_pins', 'handover_notes', 'schedules'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
