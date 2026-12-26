export type WebVoiceEffect = 'original' | 'robot' | 'megaphone' | 'echo';

/** Build a short-lived audio graph for the preview. Video timing is unchanged. */
export function connectVoiceEffect(context: AudioContext, source: MediaElementAudioSourceNode, effect: WebVoiceEffect): () => void {
  const nodes: AudioNode[] = [];
  let oscillator: OscillatorNode | undefined;
  switch (effect) {
    case 'robot': {
      const modulator = context.createGain();
      oscillator = context.createOscillator();
      oscillator.frequency.value = 42;
      modulator.gain.value = 0;
      oscillator.connect(modulator.gain);
      source.connect(modulator).connect(context.destination);
      oscillator.start();
      nodes.push(modulator, oscillator);
      break;
    }
    case 'megaphone': {
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1300;
      band.Q.value = 0.8;
      source.connect(band).connect(context.destination);
      nodes.push(band);
      break;
    }
    case 'echo': {
      const delay = context.createDelay();
      const level = context.createGain();
      delay.delayTime.value = 0.24;
      level.gain.value = 0.42;
      source.connect(context.destination);
      source.connect(delay).connect(level).connect(context.destination);
      nodes.push(delay, level);
      break;
    }
    default:
      source.connect(context.destination);
  }
  return () => {
    oscillator?.stop();
    source.disconnect();
    for (const node of nodes) node.disconnect();
  };
}
