import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, BadgeCheck, CircleHelp, Clock3, Crown, Gavel, Plus, Search, Shield, Sparkles, Users, Wallet, Zap } from 'lucide-react';
import { canBid, franchises, nextBid, openingPlayers, type Franchise, type Player } from './auction';

type Log = { id:number; text:string; tone:string };
export default function App() {
  const [teams,setTeams] = useState<Franchise[]>(franchises);
  const [players,setPlayers] = useState<Player[]>(openingPlayers);
  const [index,setIndex] = useState(0);
  const [currentBid,setCurrentBid] = useState(0);
  const [leader,setLeader] = useState<string|null>(null);
  const [logs,setLogs] = useState<Log[]>([{id:1,text:'Auction Arena is ready. Welcome, managers.',tone:'muted'}]);
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('All');
  const [room,setRoom] = useState('ARENA-27');
  const [showCreate,setShowCreate] = useState(false);
  const [showRules,setShowRules] = useState(false);
  const [seconds,setSeconds] = useState(20);
  const player = players[index];
  const sold = useMemo(()=>teams.reduce((n,t)=>n+t.players.length,0),[teams]);
  const addLog = (text:string,tone='muted')=>setLogs(old=>[{id:Date.now(),text,tone},...old].slice(0,8));
  const placeBid = (teamId:string) => {
    if (!player) return;
    const team=teams.find(t=>t.id===teamId)!;
    const amount=currentBid===0?player.base:nextBid(currentBid);
    if (!canBid(team,amount,player)) { addLog(`${team.short} cannot place this bid — purse or squad rule.`, 'danger'); return; }
    setCurrentBid(amount); setLeader(teamId); setSeconds(20);
    addLog(`${team.short} bids ₹${amount.toFixed(2)} Cr for ${player.name}.`,'live');
  };
  const closeLot = (isSold:boolean) => {
    if (!player) return;
    if (isSold && leader) {
      setTeams(old=>old.map(t=>t.id===leader?{...t,spent:t.spent+currentBid,players:[...t.players,player]}:t));
      addLog(`${player.name} SOLD to ${teams.find(t=>t.id===leader)?.short} for ₹${currentBid.toFixed(2)} Cr.`,'sold');
    } else addLog(`${player.name} goes UNSOLD.`,'danger');
    setPlayers(old=>old.filter(p=>p.id!==player.id)); setIndex(0); setCurrentBid(0); setLeader(null); setSeconds(20);
  };
  useEffect(() => {
    if (currentBid <= 0 || !player) return;
    const timer = window.setInterval(() => setSeconds(value => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [currentBid, player?.id]);

  useEffect(() => {
    if (seconds === 0 && currentBid > 0 && player && leader) closeLot(true);
  }, [seconds, currentBid, player?.id, leader]);

  const visible=players.filter(p=>(p.name.toLowerCase().includes(query.toLowerCase())||p.country.toLowerCase().includes(query.toLowerCase()))&&(filter==='All'||p.role===filter));
  const selectPlayer=(p:Player)=>{setIndex(players.findIndex(x=>x.id===p.id));setCurrentBid(0);setLeader(null);setSeconds(20);};
  return <main className="shell">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark"><Gavel size={19}/></span><span>AUCTION<span className="brand-accent"> ARENA</span><small>THE BIDDING STARTS HERE</small></span></a><div className="room-pill"><span className="live-dot"/> LOCAL DEMO <b>{room}</b><button className="copy" onClick={()=>navigator.clipboard?.writeText(room)}>COPY</button></div><div className="top-actions"><button className="icon-btn" onClick={()=>setShowRules(true)} aria-label="Auction rules"><CircleHelp size={18}/></button><div className="host-chip"><span className="host-avatar">H</span><span>HOST<small>AUCTIONEER</small></span></div></div></header>
    <section className="hero-row"><div><div className="eyebrow"><span className="eyebrow-line"/> SEASON 2027 · PRIVATE FANTASY AUCTION</div><h1>Build your <em>dynasty.</em></h1><p>Every bid writes a new story. Make every crore count.</p></div><button className="outline-btn" onClick={()=>setShowCreate(true)}><Plus size={16}/> NEW ROOM</button></section>
    <section className="stats-grid"><div className="stat-card"><span className="stat-icon"><Users size={17}/></span><span className="stat-label">FRANCHISES</span><strong>10</strong><small>All teams ready</small></div><div className="stat-card"><span className="stat-icon"><Gavel size={17}/></span><span className="stat-label">PLAYERS SOLD</span><strong>{sold.toString().padStart(2,'0')}</strong><small>Across all squads</small></div><div className="stat-card"><span className="stat-icon"><Wallet size={17}/></span><span className="stat-label">TOTAL SPENT</span><strong>₹{teams.reduce((n,t)=>n+t.spent,0).toFixed(2)}<i> Cr</i></strong><small>Combined franchise spend</small></div><div className="stat-card"><span className="stat-icon"><Activity size={17}/></span><span className="stat-label">PLAYERS LEFT</span><strong>{players.length.toString().padStart(2,'0')}</strong><small>In current sample pool</small></div></section>
    <section className="workspace"><div className="main-column"><div className="section-head"><div><div className="eyebrow">LIVE AUCTION</div><h2>The auction floor</h2></div><span className="status-live"><span className="live-dot"/> LIVE SESSION</span></div>
      {player?<article className="lot-card"><div className="lot-top"><span className="lot-number">LOT {String(index+1).padStart(3,'0')}</span><span className="lot-category">{player.role.toUpperCase()}</span></div><div className="player-stage"><div className="player-watermark">{player.name.split(' ').map(x=>x[0]).join('')}</div><div className="player-info"><div className="country">{player.country.toUpperCase()} {player.overseas&&<span className="overseas">OVERSEAS</span>}</div><h3>{player.name}</h3><p>{player.batting} <span>·</span> {player.bowling}</p><div className="base-price">BASE PRICE <b>₹{player.base.toFixed(2)} Cr</b></div></div><div className="bid-panel"><span className="bid-caption">CURRENT BID</span><strong>₹{(currentBid||player.base).toFixed(2)}<i> Cr</i></strong><span className="bid-leader">{leader?`${teams.find(t=>t.id===leader)?.short} LEADING`:'WAITING FOR FIRST BID'}</span><div className="timer"><Clock3 size={14}/> {seconds}s <small>TO BID</small></div></div></div><div className="lot-footer"><div><span className="next-label">NEXT BID</span><b>₹{(currentBid?nextBid(currentBid):player.base).toFixed(2)} Cr</b></div><div className="lot-actions"><button className="pass-btn" onClick={()=>closeLot(false)}>UNSOLD</button><button className="sold-btn" disabled={!leader} onClick={()=>closeLot(true)}><BadgeCheck size={16}/> SOLD</button></div></div></article>:<div className="empty-lot">All sample players have been processed. Add the complete player pool to continue.</div>}
      <div className="section-head team-heading"><div><div className="eyebrow">FRANCHISE WAR ROOM</div><h2>Team standings</h2></div><span className="subtle">10 FRANCHISES</span></div><div className="team-grid">{teams.map((t,i)=><div className="team-card" key={t.id}><div className="team-top"><span className="team-crest" style={{'--team':t.color} as React.CSSProperties}>{t.short}</span><span className="team-rank">#{String(i+1).padStart(2,'0')}</span></div><b>{t.name}</b><div className="purse-row"><span>REMAINING PURSE</span><strong>₹{(t.purse-t.spent).toFixed(2)} Cr</strong></div><div className="purse-track"><span style={{width:`${(t.purse-t.spent)/t.purse*100}%`}}/></div><small>{t.players.length}/25 players · {t.players.filter(p=>p.overseas).length}/8 overseas</small><button className="team-bid-btn" disabled={!player||leader===t.id||!canBid(t,currentBid?nextBid(currentBid):player.base,player)} onClick={()=>placeBid(t.id)}>BID ₹{(currentBid?nextBid(currentBid):player?.base??0).toFixed(2)} Cr</button></div>)}</div>
    </div><aside className="side-column"><div className="side-card player-queue"><div className="side-title"><div><div className="eyebrow">UP NEXT</div><h3>Player queue</h3></div><span>{players.length} LEFT</span></div><div className="search-box"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search players..."/></div><div className="filter-row">{['All','Batter','Bowler','All-rounder','WK-Batter'].map(f=><button key={f} className={filter===f?'active':''} onClick={()=>setFilter(f)}>{f==='All-rounder'?'AR':f==='WK-Batter'?'WK':f}</button>)}</div><div className="queue-list">{visible.map((p,i)=><button className={`queue-player ${player?.id===p.id?'selected':''}`} key={p.id} onClick={()=>selectPlayer(p)}><span className="queue-avatar">{p.name.split(' ').map(x=>x[0]).join('')}</span><span className="queue-name"><b>{p.name}</b><small>{p.country} · {p.role}</small></span><span className="queue-price">₹{p.base.toFixed(2)}<small>Cr</small></span></button>)}</div></div>
      <div className="side-card activity-card"><div className="side-title"><div><div className="eyebrow">LIVE FEED</div><h3>Auction activity</h3></div><span className="live-dot"/></div><div className="activity-list">{logs.map(l=><div className={`activity-item ${l.tone}`} key={l.id}><span className="activity-dot"/><p>{l.text}</p></div>)}</div></div><div className="tip-card"><Sparkles size={17}/><div><b>Play it smart.</b><p>Balance your purse, squad slots and overseas picks. The best team is built before the hammer falls.</p></div></div>
    </aside></section>
    <footer><span>AUCTION ARENA <b>·</b> FAN-MADE FANTASY AUCTION</span><span><Shield size={13}/> FRIENDS ONLY · NOT AFFILIATED WITH IPL/BCCI</span></footer>
    {showRules&&<div className="modal-backdrop" onClick={()=>setShowRules(false)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowRules(false)}>×</button><div className="eyebrow">THE RULEBOOK</div><h2>Auction rules</h2><ul><li>Every player opens at their listed base price.</li><li>Bid increments: ₹5L below ₹1 Cr, ₹10L from ₹1–2 Cr, ₹20L from ₹2–5 Cr, ₹25L above ₹5 Cr.</li><li>Each franchise starts with ₹130 Cr, up to 25 players and 8 overseas players.</li><li>A team cannot bid beyond its remaining purse or squad limits.</li><li>The countdown starts after the first bid. When it reaches zero, the leading bid is automatically marked SOLD. No-bid lots must be marked UNSOLD by the host.</li></ul><p className="modal-note">Local demo only: bids are stored in this browser session and are not synchronized with friends or other devices.</p></div></div>}
    {showCreate&&<div className="modal-backdrop" onClick={()=>setShowCreate(false)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowCreate(false)}>×</button><div className="eyebrow">PRIVATE LOBBY</div><h2>Room settings</h2><label className="field-label">ROOM INVITE CODE<input value={room} onChange={e=>setRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,12))}/></label><p className="modal-note">This is a local demo code only. It does not create a private online room or invite other devices yet.</p><button className="sold-btn full" onClick={()=>setShowCreate(false)}>SAVE ROOM CODE <ArrowUpRight size={15}/></button></div></div>}
  </main>;
}
