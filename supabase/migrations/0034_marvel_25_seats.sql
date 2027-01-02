-- Marvel rooms seat up to 25 managers. The others keep 15, one per franchise.
alter table public.auction_rooms drop constraint if exists auction_rooms_max_managers_check;
alter table public.auction_rooms add constraint auction_rooms_max_managers_check check (max_managers between 2 and 25 and (max_managers <= 15 or kind = 'marvel'));

create or replace function private.seat_ok(p_code text, p_kind text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_code in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL')
   or (p_kind='marvel' and p_code ~ '^M(1[6-9]|2[0-5])$'), false)
$$;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if not private.seat_ok(p_franchise_code,v_room.kind) then raise exception 'Choose a valid franchise'; end if;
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

create or replace function private.change_my_team(p_room_id uuid,p_franchise_code text)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'lobby' then raise exception 'Teams are locked once the auction starts'; end if;
 if not private.seat_ok(p_franchise_code,v_room.kind) then raise exception 'Choose a valid franchise'; end if;
 if exists(select 1 from public.room_members where room_id=p_room_id and franchise_code=p_franchise_code and user_id<>v_uid) then raise exception 'That franchise is already taken'; end if;
 -- Players picked from the old team no longer apply.
 update public.room_members set franchise_code=p_franchise_code,retained='{}' where room_id=p_room_id and user_id=v_uid;
 if not found then raise exception 'You are not in this room'; end if;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;
