export type Room = {
  id: string; invite_code: string; name: string; host_user_id: string;
  status: 'lobby' | 'live' | 'completed';
  purse_cr: number; squad_limit: number; overseas_limit: number;
  /** Set by car, bike and Marvel hosts. Rooms without it take 15. */
  max_managers?: number;
  /** The host has stopped new managers joining. */
  locked?: boolean;
  updated_at?: string;
  pool_size?: number | null;
  kind?: 'cricket' | 'car' | 'bike' | 'marvel';
  current_player_id: string | null; bid_deadline: string | null; next_lot_at: string | null; paused_at: string | null;
};
export type Member = { room_id: string; user_id: string; display_name: string; franchise_code: string | null; retained?: string[]; team_name?: string | null };
export type LotPlayer = {
  id: string; source_player_id: string; player_name: string; country: string; role: string; base_price_cr: number; is_overseas: boolean;
  batting: string; bowling: string; status: 'upcoming' | 'live' | 'sold' | 'unsold';
  sold_to: string | null; sold_price_cr: number | null; player_order: number; reauction_count: number;
  actual_sold_price_cr: number | null; actual_winner: string | null;
  /** The team that keeps this player before the auction, when the room uses real retentions. */
  retained_by?: string | null;
};
export type Bid = { id: string; player_id: string; bidder_user_id: string; amount_cr: number; round_no: number };
export type Trade = { id: string; from_user: string; to_user: string; give_player: string; get_player: string; cash_cr: number; status: 'pending' | 'accepted' | 'rejected' };
/** `members` are the managers with a team; `watchers` only look on. */
export type RoomData = { room: Room; members: Member[]; watchers?: Member[]; players: LotPlayer[]; bids: Bid[]; trades?: Trade[] };
