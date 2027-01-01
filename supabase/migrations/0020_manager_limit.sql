-- Car, bike and Marvel hosts choose how many managers can join.

alter table public.auction_rooms add column if not exists max_managers integer not null default 15 check (max_managers between 2 and 15);

create or replace function private.set_room_limit(p_room_id uuid,p_max integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set max_managers=p_max where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can choose this before the auction'; end if;
end $$;

create or replace function public.set_room_limit(p_room_id uuid,p_max integer) returns void
language sql security invoker set search_path='' as $$ select private.set_room_limit(p_room_id,p_max) $$;

revoke all on function private.set_room_limit(uuid,integer), public.set_room_limit(uuid,integer) from public,anon;
grant execute on function private.set_room_limit(uuid,integer), public.set_room_limit(uuid,integer) to authenticated;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 if v_uid=any(v_room.banned) then raise exception 'The host removed you from this room'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is null and exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=coalesce(franchise_code,p_franchise_code) where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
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
     (select count(*) from public.room_members m where m.room_id=r.id) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;
