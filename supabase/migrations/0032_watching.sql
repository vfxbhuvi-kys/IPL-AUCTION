-- People can watch a room without a team. Watchers take no seat, cannot bid and are let in even when joins are stopped.

-- Guards every way of becoming a manager: a locked room, and the number of seats.
create or replace function private.keep_locked_room_closed() returns trigger language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms;
begin
 if new.franchise_code is null or (tg_op='UPDATE' and old.franchise_code is not null) then return new; end if;
 select * into v_room from public.auction_rooms where id=new.room_id;
 if v_room.locked and new.user_id is distinct from private.owner_id() then raise exception 'The host is not letting new managers in'; end if;
 if (select count(*) from public.room_members where room_id=new.room_id and franchise_code is not null and user_id<>new.user_id)>=v_room.max_managers
 then raise exception 'This room already has % managers', v_room.max_managers; end if;
 return new;
end $$;
drop trigger if exists keep_locked_room_closed on public.room_members;
create trigger keep_locked_room_closed before insert or update of franchise_code on public.room_members for each row execute function private.keep_locked_room_closed();

create or replace function private.watch_auction_room(p_code text, p_display_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms;
begin
 if v_uid is null then raise exception 'Sign in before watching'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_uid=any(v_room.banned) then raise exception 'The host removed you from this room'; end if;
 if not exists(select 1 from public.room_members where room_id=v_room.id and user_id=v_uid) then
   if (select count(*) from public.room_members where room_id=v_room.id and franchise_code is null)>=30 then raise exception 'Too many people are watching'; end if;
   insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
   update public.auction_rooms set updated_at=now() where id=v_room.id;
 end if;
 return jsonb_build_object('room_id',v_room.id);
end $$;
create or replace function public.watch_auction_room(p_code text, p_display_name text) returns jsonb
language sql security invoker set search_path='' as $$ select private.watch_auction_room(p_code,p_display_name) $$;
revoke all on function private.watch_auction_room(text,text), public.watch_auction_room(text,text) from public,anon;
grant execute on function private.watch_auction_room(text,text), public.watch_auction_room(text,text) to authenticated;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code is null or p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 if v_uid=any(v_room.banned) then raise exception 'The host removed you from this room'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is null and exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=coalesce(franchise_code,p_franchise_code) where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id and franchise_code is not null;
   if v_count>=v_room.max_managers then raise exception 'This room already has % managers', v_room.max_managers; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.list_open_rooms()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) - 'created_at' order by q.created_at desc),'[]'::jsonb) from (
   select r.invite_code code, r.name, r.status, r.kind, r.max_managers max, r.created_at, r.host_user_id=auth.uid() mine,
     (select m.display_name from public.room_members m where m.room_id=r.id and m.user_id=r.host_user_id) host,
     (select count(*) from public.room_members m where m.room_id=r.id and m.franchise_code is not null) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;
