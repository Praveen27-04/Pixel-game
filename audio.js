// audio.js: the sounds of Coin Run. The browser builds each one from tones through the Web Audio API, so
// the game needs no audio files. A sound is a list of tones; a tone is one note from an oscillator, which
// can slide in pitch:
//   { freq, to, at, length, type, volume }
//   freq: the pitch at the start, in hertz; to: the pitch at the end (leave it out for no slide);
//   at: seconds from now until the tone starts (0 if left out); length: how long it lasts, in seconds;
//   type: the shape of the wave, 'square', 'triangle', 'sawtooth' or 'sine' ('square' if left out);
//   volume: from 0 to 1 (0.1 if left out: oscillators are loud).
// Nothing here touches the page: check.mjs tests it with a pretend AudioContext that writes down every call.

export const MUTE_KEY = 'coin-run-muted';      // '1' in localStorage when the sound is off

export const SOUNDS = {
  jump: [{ freq: 300, to: 620, length: 0.12, volume: 0.07 }],
  coin: [{ freq: 988, length: 0.07, volume: 0.06 }, { freq: 1319, at: 0.07, length: 0.16, volume: 0.06 }],
  hurt: [{ freq: 240, to: 70, length: 0.3, type: 'sawtooth', volume: 0.12 }],
  win: [523, 659, 784, 1047].map((freq, i) => ({ freq, at: i * 0.11, length: i === 3 ? 0.4 : 0.13,
    type: 'triangle', volume: 0.2 })),
  gameover: [{ freq: 392, to: 98, length: 0.9, type: 'triangle', volume: 0.22 },
    { freq: 196, to: 49, at: 0.15, length: 0.9, type: 'sawtooth', volume: 0.05 }],
};

// TODO 6: play one tone on audio (an AudioContext). Times in Web Audio are in seconds on the context's own
// clock, audio.currentTime, so the tone starts at audio.currentTime + at and ends length seconds later:
//   1. Make an oscillator (audio.createOscillator()) and a gain (audio.createGain()), and connect them:
//      oscillator to gain, and gain to audio.destination (the speakers). Set the oscillator's type.
//   2. Pitch: osc.frequency.setValueAtTime(freq, start), and when to is given,
//      osc.frequency.exponentialRampToValueAtTime(to, end).
//   3. Volume, so the tone does not click: gain.gain.setValueAtTime(0.0001, start), then
//      exponentialRampToValueAtTime(volume, start + 0.01), then exponentialRampToValueAtTime(0.0001, end).
//      (An exponential ramp cannot reach 0 itself: 0.0001 is silent enough.)
//   4. osc.start(start) and osc.stop(end). Give back the oscillator.
export function playTone(audio, tone) {
  const start = audio.currentTime + (tone.at ?? 0);
  const end = start + tone.length;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = tone.type ?? 'square';
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.frequency.setValueAtTime(tone.freq, start);
  if (tone.to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(tone.to, end);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(tone.volume ?? 0.1, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.start(start);
  oscillator.stop(end);
  return oscillator;
}

// TODO 7: the sound manager the game talks to. makeAudio() makes an AudioContext (in the browser it is
// () => new AudioContext()), and storage is localStorage. Browsers allow sound only after the player has
// pressed a key or clicked, so the context is made then, by unlock(), and not before. Give back an object
// with these four parts, sharing two variables of its own, audio (null at first) and muted:
//   muted: a getter that gives true or false. A new manager starts muted if storage holds '1' under MUTE_KEY.
//   unlock(): makes the context with makeAudio() the first time only; if its state is 'suspended', calls its
//     resume(). Later calls make nothing new.
//   play(name): plays every tone of SOUNDS[name] with playTone and gives back how many it played. It plays
//     nothing and gives back 0 when muted, before unlock(), or for a name SOUNDS does not have.
//   toggleMute(): flips muted, saves '1' (muted) or '0' under MUTE_KEY, and gives back the new muted.
// Reading and saving the setting must never throw: wrap them in try and catch, as saveBoard in scores.js does.
export function createSoundManager(makeAudio, storage) {
  let audio = null;
  let muted = false;
  try { muted = storage.getItem(MUTE_KEY) === '1'; } catch { /* storage may be blocked */ }
  return {
    get muted() { return muted; },
    unlock() {
      if (!audio) audio = makeAudio();
      if (audio.state === 'suspended' && typeof audio.resume === 'function') audio.resume();
      return audio;
    },
    play(name) {
      if (muted || !audio || !Object.prototype.hasOwnProperty.call(SOUNDS, name)) return 0;
      for (const tone of SOUNDS[name]) playTone(audio, tone);
      return SOUNDS[name].length;
    },
    toggleMute() {
      muted = !muted;
      try { storage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* storage may be blocked */ }
      return muted;
    },
  };
}
