-- The host can remove a manager.

alter table public.auction_rooms add column if not exists banned uuid[] not null default '{}';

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
   if v_count>=15 then raise exception 'This room already has 15 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.kick_manager(p_room_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms; v_last integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can remove a manager'; end if;
 if p_user_id=v_room.host_user_id then raise exception 'The host cannot be removed'; end if;
 if v_room.status='completed' then raise exception 'The auction has ended'; end if;
 delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 if not found then raise exception 'That manager is not in this room'; end if;
 delete from public.auction_bids where room_id=p_room_id and bidder_user_id=p_user_id;
 -- Their players go back to the end of the queue.
 select coalesce(max(player_order),0) into v_last from public.auction_players where room_id=p_room_id;
 update public.auction_players p set status='upcoming',sold_to=null,sold_price_cr=null,reauction_count=0,player_order=v_last+q.n
 from (select id,row_number() over(order by player_order,id) n from public.auction_players where room_id=p_room_id and sold_to=p_user_id) q
 where p.id=q.id;
 -- A fresh clock for the open lot, since its leader may have just gone. A paused clock stays as it is.
 update public.auction_rooms set banned=array_append(banned,p_user_id),updated_at=now(),
   bid_deadline=case when paused_at is null and bid_deadline is not null then clock_timestamp()+interval '7 seconds' else bid_deadline end
 where id=p_room_id;
end $$;

create or replace function public.kick_manager(p_room_id uuid,p_user_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.kick_manager(p_room_id,p_user_id) $$;

revoke all on function private.kick_manager(uuid,uuid) from public,anon;
revoke all on function public.kick_manager(uuid,uuid) from public,anon;
grant execute on function private.kick_manager(uuid,uuid) to authenticated;
grant execute on function public.kick_manager(uuid,uuid) to authenticated;
