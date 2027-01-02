-- Prices come from the host's browser, so the table refuses any that would create money.
-- shortcut: a host can still understate a retention price; checking that needs a player price list in the database.
alter table public.auction_players add constraint auction_players_prices_not_negative
  check (actual_sold_price_cr >= 0 and sold_price_cr >= 0);

-- Deleting an account that had bought players failed. They now leave with it, as when a manager is removed.
alter table public.auction_players drop constraint auction_players_sold_to_fkey,
  add constraint auction_players_sold_to_fkey foreign key (sold_to) references auth.users(id) on delete cascade;
