import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowUpRight, Clock3, Copy, Gavel, LogIn, Plus, Search, Shield, Users, Wallet, Wifi, WifiOff } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import type { CSSProperties } from 'react';
import { franchises, openingPlayers, nextBid } from './auction';

const supabase = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
  ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;
const pool = openingPlayers.map(p => ({ id: String(p.id), name: p.name, country: p.country, role: p.role, base: p.base, overseas: p.overseas, batting: p.batting, bowling: p.bowling, actualSoldPrice: p.actualSoldPrice, actualTeam: p.actualTeam, set: p.set }));
const cash = (n:number) => Number(n || 0).toFixed(2);
type Room = { id:string; invite_code:string; name:string; host_user_id:string; status:'lobby'|'live'|'completed'; purse_cr:number; squad_limit:number; overseas_limit:number; current_player_id:string|null; bid_deadline:string|null };
type Member = { room_id:string; user_id:string; display_name:string; franchise_code:string|null };
type Player = { id:string; source_player_id:string; player_name:string; country:string; role:string; base_price_cr:number; is_overseas:boolean; batting:string; bowling:string; status:string; sold_to:string|null; sold_price_cr:number|null; player_order:number; reauction_count:number; actual_sold_price_cr:number|null; actual_winner:string|null; auction_set:string|null };
type Bid = { id:string; player_id:string; bidder_user_id:string; amount_cr:number; created_at:string; round_no:number };
export default function App() {
  const [userId,setUserId] = useState('');
  const [authReady,setAuthReady] = useState(false);
  const [authError,setAuthError] = useState('');
  const [email,setEmail] = useState('');
  const [emailCode,setEmailCode] = useState('');
  const [emailOtpSent,setEmailOtpSent] = useState(false);
  const [displayName,setDisplayName] = useState(localStorage.getItem('auction-display-name') || '');
  const [roomCode,setRoomCode] = useState('');
  const [roomId,setRoomId] = useState(()=>localStorage.getItem('auction-room-id')||'');
  const [room,setRoom] = useState<Room|null>(null);
  const [members,setMembers] = useState<Member[]>([]);
  const [players,setPlayers] = useState<Player[]>([]);
  const [bids,setBids] = useState<Bid[]>([]);
  const [team,setTeam] = useState('CSK');
  const [roomName,setRoomName] = useState('Auction Arena');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [online,setOnline] = useState(false);
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('All');
  const [now,setNow] = useState(Date.now());
  const closeLock = useRef(false);
  const host = !!room && room.host_user_id === userId;
  const mine = members.find(m=>m.user_id===userId);
  const active = players.find(p=>p.id===room?.current_player_id) || null;
  const lotBids = active ? bids.filter(b=>b.player_id===active.id && b.round_no===active.reauction_count).sort((a,b)=>b.created_at.localeCompare(a.created_at)) : [];
  const leader = lotBids[0] || null;
  const leaderMember = leader ? members.find(m=>m.user_id===leader.bidder_user_id) : null;
  const sold = players.filter(p=>p.status==='sold');
  const remaining = players.filter(p=>p.status==='upcoming'||p.status==='live'||p.status==='unsold');
  const seconds = room?.bid_deadline ? Math.max(0,Math.ceil((new Date(room.bid_deadline).getTime()-now)/1000)) : null;
  const next = active ? (leader ? nextBid(Number(leader.amount_cr)) : Number(active.base_price_cr)) : 0;
  const spent = useMemo(()=>members.map(m=>({member:m,total:sold.filter(p=>p.sold_to===m.user_id).reduce((a,p)=>a+Number(p.sold_price_cr||0),0),players:sold.filter(p=>p.sold_to===m.user_id)})),[members,sold]);
  const show = (message:string)=>setNotice(message);
  const refresh = useCallback(async(id:string)=>{
    if(!supabase)return;
    const [r,m,p,b]=await Promise.all([
      supabase.from('auction_rooms').select('*').eq('id',id).single(),
      supabase.from('room_members').select('*').eq('room_id',id).order('joined_at'),
      supabase.from('auction_players').select('*').eq('room_id',id).order('player_order'),
      supabase.from('auction_bids').select('*').eq('room_id',id).order('created_at',{ascending:false}).limit(150)
    ]);
    if(r.error)throw r.error;if(m.error)throw m.error;if(p.error)throw p.error;if(b.error)throw b.error;
    setRoom(r.data as Room);setMembers((m.data||[]) as Member[]);setPlayers((p.data||[]) as Player[]);setBids((b.data||[]) as Bid[]);
  },[]);
  useEffect(()=>{
    if(!supabase){setAuthReady(true);return;}
    let alive=true;
    (async()=>{
      const {data:{session}}=await supabase.auth.getSession();
      if(!alive)return;
      if(session?.user){setUserId(session.user.id);setAuthReady(true);return;}
      const {data,error}=await supabase.auth.signInAnonymously();
      if(!alive)return;
      if(error){setAuthError('Guest sign-in is disabled for this Supabase project. Enable Anonymous Sign-ins, then retry.');show('Guest sign-in is not enabled yet.');}
      else {setUserId(data.user?.id||'');setAuthError('');}
      setAuthReady(true);
    })();
    return ()=>{alive=false;};
  },[]);
  useEffect(()=>{
    if(!roomId||!supabase||!authReady||!userId)return;
    let activeChannel=true;
    refresh(roomId).catch(e=>show(e.message));
    const channel=supabase.channel('auction-'+roomId)
      .on('postgres_changes',{event:'*',schema:'public',table:'auction_rooms',filter:'id=eq.'+roomId},()=>{if(activeChannel)refresh(roomId).catch(()=>{});})
      .on('postgres_changes',{event:'*',schema:'public',table:'room_members',filter:'room_id=eq.'+roomId},()=>{if(activeChannel)refresh(roomId).catch(()=>{});})
      .on('postgres_changes',{event:'*',schema:'public',table:'auction_players',filter:'room_id=eq.'+roomId},()=>{if(activeChannel)refresh(roomId).catch(()=>{});})
      .on('postgres_changes',{event:'*',schema:'public',table:'auction_bids',filter:'room_id=eq.'+roomId},()=>{if(activeChannel)refresh(roomId).catch(()=>{});})
      .subscribe(s=>setOnline(s==='SUBSCRIBED'));
    return ()=>{activeChannel=false;supabase.removeChannel(channel);setOnline(false);};
  },[roomId,refresh,authReady,userId]);
  useEffect(()=>{if(roomId)localStorage.setItem('auction-room-id',roomId);else localStorage.removeItem('auction-room-id');},[roomId]);
  useEffect(()=>{const t=window.setInterval(()=>setNow(Date.now()),500);return()=>window.clearInterval(t);},[]);
  const action = async(fn:()=>Promise<void>)=>{
    setBusy(true);setNotice('');
    try{await fn();}catch(e){show(e instanceof Error?e.message:'Action failed. Please retry.');}finally{setBusy(false);}
  };
  const rpc = async(name:string,args:Record<string,unknown>)=>{
    if(!supabase)throw new Error('Supabase is not configured.');
    const {error}=await supabase.rpc(name,args);if(error)throw error;
    if(roomId)await refresh(roomId);
  };
  const createRoom = ()=>action(async()=>{
    if(!displayName.trim())throw new Error('Enter your display name.');
    localStorage.setItem('auction-display-name',displayName.trim());
    const {data,error}=await supabase!.rpc('create_auction_room',{p_name:roomName,p_display_name:displayName.trim(),p_players:pool,p_purse:130,p_squad_limit:25,p_overseas_limit:8});
    if(error)throw error;
    const created=data as {room_id:string;invite_code:string};
    const {error:joinError}=await supabase!.rpc('join_auction_room',{p_code:created.invite_code,p_display_name:displayName.trim(),p_franchise_code:team});
    if(joinError)throw joinError;
    setRoomId(created.room_id);setRoomCode('');
  });
  const joinRoom = ()=>action(async()=>{
    if(!displayName.trim()||!roomCode.trim())throw new Error('Enter your name and room code.');
    localStorage.setItem('auction-display-name',displayName.trim());
    const {data,error}=await supabase!.rpc('join_auction_room',{p_code:roomCode.trim().toUpperCase(),p_display_name:displayName.trim(),p_franchise_code:team});
    if(error)throw error;
    setRoomId((data as {room_id:string}).room_id);
  });
  const doRpc = (name:string,args:Record<string,unknown>)=>action(async()=>rpc(name,args));
  const copy = async()=>{if(room){await navigator.clipboard.writeText(room.invite_code);show('Invite code copied.');}};
  const leave = ()=>{if(room) setRoomCode(room.invite_code);setRoomId('');setRoom(null);setMembers([]);setPlayers([]);setBids([]);};
  const retryAuth = async()=>{if(!supabase)return;setAuthError('');setBusy(true);const {data,error}=await supabase.auth.signInAnonymously();if(error){setAuthError('Guest sign-in is disabled. Enable Anonymous Sign-ins in Supabase Authentication settings.');show(error.message);}else{setUserId(data.user?.id||'');setAuthError('');}setBusy(false);};
  const sendEmailCode = async()=>{if(!supabase)return;if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email.trim())){show('Enter a valid email address.');return;}setBusy(true);setNotice('');const {error}=await supabase.auth.signInWithOtp({email:email.trim().toLowerCase(),options:{shouldCreateUser:true}});if(error){show(error.message);}else{setEmailOtpSent(true);show('A sign-in code has been sent to your email.');}setBusy(false);};
  const verifyEmailCode = async()=>{if(!supabase)return;if(!/^\\d{6}$/.test(emailCode.trim())){show('Enter the 6-digit code from your email.');return;}setBusy(true);setNotice('');const {data,error}=await supabase.auth.verifyOtp({email:email.trim().toLowerCase(),token:emailCode.trim(),type:'email'});if(error){show(error.message);}else{setUserId(data.user?.id||'');setAuthError('');show('You are signed in. You can create or join a room now.');}setBusy(false);};
  const exportResults = ()=>{const rows=[['Player','Country','Role','Franchise','Manager','Sold price (Cr)','Overseas'],...sold.map(p=>{const m=members.find(x=>x.user_id===p.sold_to);return [p.player_name,p.country,p.role,m?.franchise_code||'',m?.display_name||'',cash(Number(p.sold_price_cr)),p.is_overseas?'Yes':'No'];})];const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='auction-'+(room?.invite_code||'results')+'.csv';a.click();URL.revokeObjectURL(url);};
  useEffect(()=>{
    if(!host||!room||!active||!leader||seconds!==0||closeLock.current)return;
    closeLock.current=true;
    void rpc('close_auction_lot',{p_room_id:room.id,p_force_unsold:false})
      .catch((e:unknown)=>show(e instanceof Error?e.message:'Could not close the expired lot.'))
      .finally(()=>{closeLock.current=false;});
  },[host,room?.id,active?.id,leader?.id,seconds]);
  if(!supabase)return <main className="shell"><header className="topbar"><a className="brand" href="#"><span className="brand-mark"><Gavel size={19}/></span><span>AUCTION<span className="brand-accent"> ARENA</span><small>PRIVATE FANTASY AUCTION</small></span></a></header><section className="setup-screen"><div className="eyebrow">CONNECTION REQUIRED</div><h1>Connect your <em>auction room.</em></h1><p>Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the Vercel project environment.</p></section></main>;
  if(!authReady)return <main className="shell"><div className="setup-screen"><h2>Connecting to Auction Arena…</h2></div></main>;
  return <main className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark"><Gavel size={19}/></span><span>AUCTION<span className="brand-accent"> ARENA</span><small>FRIENDS-ONLY IPL-STYLE AUCTION</small></span></a>
      {room&&<div className="room-pill"><span className="live-dot"/>{room.status.toUpperCase()} <b>{room.invite_code}</b><button className="copy" onClick={copy}><Copy size={12}/> COPY</button></div>}
      <div className="top-actions"><span className="connection">{online?<Wifi size={14}/>:<WifiOff size={14}/>} {online?'SYNCED':'CONNECTING'}</span><div className="host-chip"><span className="host-avatar">{(displayName||'P')[0].toUpperCase()}</span><span>{displayName||'PLAYER'}<small>{host?'HOST':'MANAGER'}</small></span></div></div>
    </header>
    {!room ? <>
      <section className="hero-row"><div><div className="eyebrow"><span className="eyebrow-line"/> SEASON 2027 · PRIVATE FANTASY AUCTION</div><h1>Build your <em>dynasty.</em></h1><p>Create a room, invite your friends and bid together from different devices.</p></div><span className="status-live"><span className="live-dot"/> MULTIPLAYER</span></section>
      {authError&&<div className="auth-warning"><Shield size={16}/><span>{authError} <a href="https://supabase.com/dashboard/project/owdldiazokjqrjejuqdg/auth/providers" target="_blank" rel="noreferrer">Open Auth settings</a></span><button className="outline-btn" disabled={busy} onClick={retryAuth}>RETRY</button></div>}
      {authError&&<div className="auth-fallback"><div className="auth-fallback-copy"><b>Continue with email instead</b><span>Guest sign-in is unavailable. Use a one-time email code—no password needed.</span></div><label className="field-label">EMAIL ADDRESS<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></label>{emailOtpSent&&<label className="field-label">6-DIGIT EMAIL CODE<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={e=>setEmailCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000"/></label>}<button className="sold-btn" disabled={busy||!email.trim()||(emailOtpSent&&emailCode.length!==6)} onClick={emailOtpSent?verifyEmailCode:sendEmailCode}>{busy?"PLEASE WAIT…":emailOtpSent?"VERIFY CODE":"SEND LOGIN CODE"}</button></div>}
      <section className="entry-grid">
        <div className="entry-card"><div className="entry-icon"><Plus/></div><div className="eyebrow">HOST A SESSION</div><h2>Create a private room</h2><p>Set up your auction and share the invite code with friends.</p><label className="field-label">YOUR DISPLAY NAME<input value={displayName} maxLength={32} onChange={e=>setDisplayName(e.target.value)} placeholder="Your name"/></label><label className="field-label">ROOM NAME<input value={roomName} maxLength={40} onChange={e=>setRoomName(e.target.value)} /></label><label className="field-label">YOUR FRANCHISE<select value={team} onChange={e=>setTeam(e.target.value)}>{franchises.map(t=><option key={t.id} value={t.short}>{t.short} · {t.name}</option>)}</select></label><button className="sold-btn full" disabled={busy||!userId||!displayName.trim()} onClick={createRoom}>{busy?'CREATING…':'CREATE ROOM'} <ArrowUpRight size={15}/></button></div>
        <div className="entry-card join-card"><div className="entry-icon"><LogIn/></div><div className="eyebrow">JOIN YOUR FRIENDS</div><h2>Enter an invite code</h2><p>Choose an available franchise and join the auction on your device.</p><label className="field-label">YOUR DISPLAY NAME<input value={displayName} maxLength={32} onChange={e=>setDisplayName(e.target.value)} placeholder="Your name"/></label><label className="field-label">ROOM INVITE CODE<input className="code-input" value={roomCode} maxLength={12} onChange={e=>setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))} placeholder="12-CHARACTER CODE"/></label><label className="field-label">YOUR FRANCHISE<select value={team} onChange={e=>setTeam(e.target.value)}>{franchises.map(t=><option key={t.id} value={t.short}>{t.short} · {t.name}</option>)}</select></label><button className="outline-btn full" disabled={busy||!userId||!displayName.trim()||roomCode.trim().length!==12} onClick={joinRoom}>JOIN ROOM <ArrowUpRight size={15}/></button></div>
      </section>
      <section className="feature-strip"><div><Users/><b>10 franchises</b><small>One manager per team</small></div><div><Wifi/><b>Live synchronized bids</b><small>Across devices</small></div><div><Shield/><b>Server-side rules</b><small>Purse and squad checks</small></div></section>
    </> : <>
      <section className="hero-row room-hero"><div><div className="eyebrow"><span className="eyebrow-line"/> {room.status==='lobby'?'ROOM LOBBY':room.status==='live'?'AUCTION IN PROGRESS':'AUCTION COMPLETE'}</div><h1>{room.name}<em>.</em></h1><p>Invite code <b className="invite-inline">{room.invite_code}</b> · {members.length}/10 managers</p></div><div className="hero-actions"><button className="outline-btn" onClick={copy}><Copy size={15}/> COPY INVITE</button><button className="pass-btn" onClick={leave}>LEAVE ROOM</button></div></section>
      <section className="stats-grid"><div className="stat-card"><span className="stat-icon"><Users size={17}/></span><span className="stat-label">MANAGERS</span><strong>{members.length}/10</strong><small>In this room</small></div><div className="stat-card"><span className="stat-icon"><Gavel size={17}/></span><span className="stat-label">PLAYERS SOLD</span><strong>{sold.length.toString().padStart(2,'0')}</strong><small>Confirmed results</small></div><div className="stat-card"><span className="stat-icon"><Wallet size={17}/></span><span className="stat-label">TOTAL SPENT</span><strong>₹{cash(sold.reduce((n,p)=>n+Number(p.sold_price_cr||0),0))}<i> Cr</i></strong><small>All franchises</small></div><div className="stat-card"><span className="stat-icon"><Activity size={17}/></span><span className="stat-label">PLAYERS LEFT</span><strong>{remaining.length.toString().padStart(2,'0')}</strong><small>In this player pool</small></div></section>
      {room.status==='lobby' ? <section className="lobby-panel"><div className="section-head"><div><div className="eyebrow">FRANCHISE DRAFT</div><h2>Managers in the lobby</h2></div><span className="subtle">ONE FRANCHISE PER PLAYER</span></div><div className="team-grid">{franchises.map(t=>{const m=members.find(x=>x.franchise_code===t.short);return <div className="team-card" key={t.id}><div className="team-top"><span className="team-crest" style={{'--team':t.color} as CSSProperties}>{t.short}</span><span className="taken-label">{m?m.display_name:'AVAILABLE'}</span></div><b>{t.name}</b></div>})}</div>{host&&<button className="sold-btn start-auction" disabled={busy||members.filter(m=>m.franchise_code).length<2} onClick={()=>doRpc('start_auction',{p_room_id:room.id})}><Gavel size={16}/> {members.filter(m=>m.franchise_code).length<2?'WAITING FOR 2 MANAGERS':'START AUCTION'}</button>}<p className="modal-note">Send your invite code to friends. Each manager chooses one available franchise. Only the host can start and advance the auction.</p></section> : <>
        <section className="workspace"><div className="main-column"><div className="section-head"><div><div className="eyebrow">LIVE AUCTION</div><h2>{room.status==='completed'?'Auction results':'The auction floor'}</h2></div><span className="status-live"><span className="live-dot"/> {room.status.toUpperCase()}</span></div>
          {active?<article className="lot-card"><div className="lot-top"><span className="lot-number">LOT {String(active.player_order).padStart(3,'0')}</span><span className="lot-category">{active.role.toUpperCase()}</span></div><div className="player-stage"><div className="player-watermark">{active.player_name.split(' ').map(x=>x[0]).join('')}</div><div className="player-info"><div className="country">{active.country.toUpperCase()} {active.is_overseas&&<span className="overseas">OVERSEAS</span>}</div><h3>{active.player_name}</h3><p>{active.batting||'—'} <span>·</span> {active.bowling||'—'}</p><div className="base-price">BASE PRICE <b>₹{cash(Number(active.base_price_cr))} Cr</b></div>{active.actual_sold_price_cr!==null&&<div className="actual-reference">2027 ACTUAL AUCTION · ₹{cash(Number(active.actual_sold_price_cr))} Cr to {active.actual_winner} · {active.auction_set}</div>}</div><div className="bid-panel"><span className="bid-caption">CURRENT BID</span><strong>₹{cash(leader?Number(leader.amount_cr):Number(active.base_price_cr))}<i> Cr</i></strong><span className="bid-leader">{leaderMember?leaderMember.display_name+' · '+leaderMember.franchise_code:'WAITING FOR FIRST BID'}</span><div className="timer"><Clock3 size={14}/> {seconds===null?'—':seconds+'s'} <small>TO BID</small></div></div></div><div className="lot-footer"><div><span className="next-label">NEXT BID</span><b>₹{cash(next)} Cr</b></div><div className="lot-actions">{host&&!leader&&<button className="pass-btn" disabled={busy} onClick={()=>doRpc('close_auction_lot',{p_room_id:room.id,p_force_unsold:true})}>UNSOLD</button>}<button className="sold-btn" disabled={busy||!mine?.franchise_code||(leader?.bidder_user_id===userId)} onClick={()=>doRpc('place_auction_bid',{p_room_id:room.id,p_player_id:active.id})}>BID ₹{cash(next)} Cr</button>{}</div></div></article> : <div className="empty-lot">{room.status==='completed'?'Auction completed. Final squads are below.':'No active lot. Host can load the next player.'}{host&&room.status==='live'&&<button className="sold-btn next-lot" disabled={busy} onClick={()=>doRpc('next_auction_lot',{p_room_id:room.id})}>NEXT PLAYER <ArrowUpRight size={14}/></button>}</div>}
          <div className="section-head team-heading"><div><div className="eyebrow">FRANCHISE WAR ROOM</div><h2>Team standings</h2></div><div className="hero-actions">{room.status==='completed'&&<button className="outline-btn" onClick={exportResults}>EXPORT CSV</button>}<span className="subtle">PURSE & SQUAD</span></div></div><div className="team-grid">{franchises.map(t=>{const m=members.find(x=>x.franchise_code===t.short);const s=m?spent.find(x=>x.member.user_id===m.user_id):null;const used=s?.total||0;const own=s?.players||[];return <div className="team-card" key={t.id}><div className="team-top"><span className="team-crest" style={{'--team':t.color} as CSSProperties}>{t.short}</span><span className="team-rank">{m?.display_name||'OPEN'}</span></div><b>{t.name}</b><div className="purse-row"><span>REMAINING PURSE</span><strong>₹{cash(Number(room.purse_cr)-used)} Cr</strong></div><div className="purse-track"><span style={{width:Math.max(0,(Number(room.purse_cr)-used)/Number(room.purse_cr)*100)+'%'}}/></div><small>{own.length}/{room.squad_limit} players · {own.filter(p=>p.is_overseas).length}/{room.overseas_limit} overseas</small>{own.length>0&&<div className="squad-mini">{own.map(p=><span key={p.id}>{p.player_name} · ₹{cash(Number(p.sold_price_cr))} Cr</span>)}</div>}</div>})}</div>
        </div><aside className="side-column"><div className="side-card player-queue"><div className="side-title"><div><div className="eyebrow">UP NEXT</div><h3>Player queue</h3></div><span>{remaining.length} LEFT</span></div><div className="search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search players..."/></div><div className="filter-row">{['All','Batter','Bowler','All-rounder','WK-Batter'].map(f=><button key={f} className={filter===f?'active':''} onClick={()=>setFilter(f)}>{f==='All-rounder'?'AR':f==='WK-Batter'?'WK':f}</button>)}</div><div className="queue-list">{remaining.filter(p=>(p.player_name.toLowerCase().includes(search.toLowerCase())||p.country.toLowerCase().includes(search.toLowerCase()))&&(filter==='All'||p.role===filter)).map(p=><div className={'queue-player '+(active?.id===p.id?'selected':'')} key={p.id}><span className="queue-avatar">{p.player_name.split(' ').map(x=>x[0]).join('')}</span><span className="queue-name"><b>{p.player_name}</b><small>{p.country} · {p.role}</small></span><span className="queue-price">₹{cash(Number(p.base_price_cr))}<small>Cr</small></span></div>)}</div></div><div className="side-card activity-card"><div className="side-title"><div><div className="eyebrow">ROOM MEMBERS</div><h3>Manager list</h3></div><Users size={15}/></div><div className="activity-list">{members.map(m=><div className="activity-item" key={m.user_id}><span className="activity-dot"/><p><b>{m.display_name}</b> · {m.franchise_code||'Host'} {m.user_id===room.host_user_id?'· HOST':''}</p></div>)}</div></div><div className="side-card activity-card"><div className="side-title"><div><div className="eyebrow">AUCTION HISTORY</div><h3>Latest sold players</h3></div><Activity size={15}/></div><div className="activity-list">{sold.slice(-10).reverse().map(p=>{const m=members.find(x=>x.user_id===p.sold_to);return <div className="activity-item" key={p.id}><span className="activity-dot"/><p><b>{p.player_name}</b> · {m?.franchise_code||'—'} · ₹{cash(Number(p.sold_price_cr))} Cr</p></div>})}{sold.length===0&&<p className="modal-note">No sold players yet.</p>}</div></div><div className="tip-card"><Shield size={17}/><div><b>Fair play.</b><p>Every bid is validated on the server against purse, squad size and overseas limits.</p></div></div></aside></section>
      </>}
    </>}
    {notice&&<div className="notice" role="status">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
    <footer><span>AUCTION ARENA <b>·</b> FAN-MADE FANTASY AUCTION</span><span><Shield size={13}/> NOT AFFILIATED WITH IPL/BCCI</span></footer>
  </main>;
}
