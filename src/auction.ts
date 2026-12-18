export type Player = { id: number; name: string; country: string; role: string; base: number; batting: string; bowling: string; overseas: boolean };
export type Franchise = { id: string; name: string; short: string; color: string; purse: number; spent: number; players: Player[] };
export const openingPlayers: Player[] = [
  {id:1,name:'Rishabh Pant',country:'India',role:'WK-Batter',base:2,batting:'Aggressive left-hand',bowling:'—',overseas:false},
  {id:2,name:'Jos Buttler',country:'England',role:'WK-Batter',base:2,batting:'Explosive right-hand',bowling:'—',overseas:true},
  {id:3,name:'Trent Boult',country:'New Zealand',role:'Bowler',base:2,batting:'Left-hand',bowling:'Left-arm fast',overseas:true},
  {id:4,name:'Ravindra Jadeja',country:'India',role:'All-rounder',base:2,batting:'Left-hand',bowling:'Left-arm orthodox',overseas:false},
  {id:5,name:'Shubman Gill',country:'India',role:'Batter',base:2,batting:'Right-hand',bowling:'Right-arm off-break',overseas:false},
  {id:6,name:'Mitchell Starc',country:'Australia',role:'Bowler',base:2,batting:'Left-hand',bowling:'Left-arm fast',overseas:true},
  {id:7,name:'Suryakumar Yadav',country:'India',role:'Batter',base:2,batting:'Right-hand',bowling:'Right-arm medium',overseas:false},
  {id:8,name:'Rashid Khan',country:'Afghanistan',role:'All-rounder',base:2,batting:'Right-hand',bowling:'Leg-break',overseas:true},
];
export const franchises: Franchise[] = [
  {id:'csk',name:'Chennai Super Kings',short:'CSK',color:'#f5c542',purse:130,spent:0,players:[]},
  {id:'mi',name:'Mumbai Indians',short:'MI',color:'#4b9bff',purse:130,spent:0,players:[]},
  {id:'rcb',name:'Royal Challengers Bengaluru',short:'RCB',color:'#ff5b67',purse:130,spent:0,players:[]},
  {id:'kkr',name:'Kolkata Knight Riders',short:'KKR',color:'#a98aff',purse:130,spent:0,players:[]},
  {id:'srh',name:'Sunrisers Hyderabad',short:'SRH',color:'#ff914d',purse:130,spent:0,players:[]},
  {id:'rr',name:'Rajasthan Royals',short:'RR',color:'#f08bc8',purse:130,spent:0,players:[]},
  {id:'dc',name:'Delhi Capitals',short:'DC',color:'#62b6ff',purse:130,spent:0,players:[]},
  {id:'pbks',name:'Punjab Kings',short:'PBKS',color:'#ff6b78',purse:130,spent:0,players:[]},
  {id:'gt',name:'Gujarat Titans',short:'GT',color:'#83a9bd',purse:130,spent:0,players:[]},
  {id:'lsg',name:'Lucknow Super Giants',short:'LSG',color:'#59c9d1',purse:130,spent:0,players:[]},
];
export function nextBid(current: number) { return current < 1 ? current + .05 : current < 2 ? current + .1 : current < 5 ? current + .2 : current + .25; }
export function canBid(team: Franchise, amount: number, player: Player) {
  return team.purse - team.spent >= amount && team.players.length < 25 && (!player.overseas || team.players.filter(p => p.overseas).length < 8);
}
