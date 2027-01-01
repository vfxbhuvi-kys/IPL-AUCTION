-- Rooms can also auction Marvel characters.
alter table public.auction_rooms drop constraint if exists auction_rooms_kind_check;
alter table public.auction_rooms add constraint auction_rooms_kind_check check (kind in ('cricket','car','bike','marvel'));
