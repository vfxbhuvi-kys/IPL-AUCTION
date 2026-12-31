import { useEffect, useRef, useState } from 'react';
import { teamsFor } from './vehicles';
import type { RoomData } from './types';

let audio: AudioContext | undefined;
// Browsers only allow sound after the player has tapped or clicked something.
const unlock = () => { audio ??= new AudioContext(); void audio.resume(); };
// Listens from the first tap anywhere, so a player is not silent until they tap inside the room.
if (typeof window !== 'undefined') window.addEventListener('pointerdown', unlock);

/** A short burst of noise: the wooden crack of the gavel. */
function knock(delay: number) {
  if (audio?.state !== 'running') return;
  const length = Math.floor(audio.sampleRate * 0.09);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  source.buffer = buffer;
  source.connect(filter).connect(audio.destination);
  source.start(audio.currentTime + delay);
  tone(160, 0.14, 'triangle', delay, 0.5);
}

function say(words: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(words));
}

function tone(frequency: number, seconds: number, type: OscillatorType = 'sine', delay = 0, volume = 0.2) {
  if (audio?.state !== 'running') return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

/** A chime for each bid, a tick for the last 3 seconds, and the gavel, fanfare and a call when a player is sold. */
export function useSounds({ room, bids, members }: RoomData, msLeft: number | null) {
  const [muted, setMuted] = useState(() => localStorage.getItem('auction-muted') === '1');
  const latestBid = bids[0]?.id;
  const second = msLeft === null || room.paused_at ? 0 : Math.ceil(msLeft / 1000);
  const heardBid = useRef(latestBid);
  const openLot = useRef(room.current_player_id);

  useEffect(() => {
    if (latestBid === heardBid.current) return;
    heardBid.current = latestBid;
    if (!muted && latestBid) { tone(880, 0.1, 'triangle', 0, 0.35); tone(1320, 0.22, 'triangle', 0.07, 0.35); }
  }, [latestBid, muted]);

  useEffect(() => {
    if (!muted && second >= 1 && second <= 3) tone(1200, 0.07, 'square', 0, 0.1);
  }, [second, muted]);

  useEffect(() => {
    const closed = openLot.current && !room.current_player_id ? openLot.current : null;
    openLot.current = room.current_player_id;
    if (muted || !closed) return;
    const winning = bids.find((b) => b.player_id === closed); // newest, so highest
    if (!winning) { tone(300, 0.25, 'sawtooth', 0, 0.15); tone(200, 0.45, 'sawtooth', 0.22, 0.15); return; }
    knock(0);
    knock(0.22);
    [523, 659, 784, 1047].forEach((note, i) => tone(note, i === 3 ? 0.6 : 0.16, 'triangle', 0.45 + i * 0.12, 0.3));
    const team = members.find((m) => m.user_id === winning.bidder_user_id)?.franchise_code;
    say(`Sold to ${teamsFor(room.kind).find((f) => f.short === team)?.name ?? 'the highest bidder'}!`);
    // Only the lot closing should play this, not later bid or member updates.
  }, [room.current_player_id, muted]);

  const toggle = () => {
    localStorage.setItem('auction-muted', muted ? '0' : '1');
    setMuted(!muted);
  };
  return { muted, toggle };
}
