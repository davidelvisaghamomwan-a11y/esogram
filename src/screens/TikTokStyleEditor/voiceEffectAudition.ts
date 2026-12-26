export type WebVoiceEffect = 'original' | 'robot' | 'megaphone' | 'echo';

/** Build a short-lived audio graph for the preview. Video timing is unchanged. */
export function connectVoiceEffect(context: AudioContext, source: MediaElementAudioSourceNode, effect: WebVoiceEffect): () => void {
  const nodes: AudioNode[] = [];
  let oscillator: OscillatorNode | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try { oscillator?.stop(); } catch { /* The oscillator may not have started. */ }
    try { source.disconnect(); } catch { /* Continue releasing the rest of the graph. */ }
    for (const node of nodes) {
      try { node.disconnect(); } catch { /* A closed context may have disconnected it already. */ }
    }
  };
  try {
    switch (effect) {
      case 'robot': {
        const modulator = context.createGain();
        nodes.push(modulator);
        oscillator = context.createOscillator();
        nodes.push(oscillator);
        oscillator.frequency.value = 42;
        modulator.gain.value = 0;
        oscillator.connect(modulator.gain);
        source.connect(modulator).connect(context.destination);
        oscillator.start();
        break;
      }
      case 'megaphone': {
        const band = context.createBiquadFilter();
        nodes.push(band);
        band.type = 'bandpass';
        band.frequency.value = 1300;
        band.Q.value = 0.8;
        source.connect(band).connect(context.destination);
        break;
      }
      case 'echo': {
        const delay = context.createDelay();
        nodes.push(delay);
        const level = context.createGain();
        nodes.push(level);
        delay.delayTime.value = 0.24;
        level.gain.value = 0.42;
        source.connect(context.destination);
        source.connect(delay).connect(level).connect(context.destination);
        break;
      }
      default:
        source.connect(context.destination);
    }
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
