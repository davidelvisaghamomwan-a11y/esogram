const assert = require('node:assert/strict');
const { test } = require('node:test');
const { connectVoiceEffect } = require('../src/screens/TikTokStyleEditor/voiceEffectAudition.ts');

function fixture() {
  const nodes = [];
  function node(name) {
    const result = {
      name, outputs: [], gain: {}, delayTime: {}, frequency: {}, Q: {}, starts: 0, stops: 0,
      connect(next) { this.outputs.push(next); return next; },
      disconnect() { this.outputs = []; },
      start() { this.starts++; },
      stop() { this.stops++; },
    };
    nodes.push(result);
    return result;
  }
  const source = node('video');
  const context = {
    destination: node('speaker'),
    createGain: () => node('gain'),
    createDelay: () => node('delay'),
    createOscillator: () => node('oscillator'),
    createBiquadFilter: () => node('filter'),
  };
  return { source, context, nodes };
}

test('echo routes both direct and delayed sound; reset removes the echo path', () => {
  const { source, context, nodes } = fixture();
  const disconnect = connectVoiceEffect(context, source, 'echo');
  const [, speaker, delay, echoGain] = nodes;
  assert.deepEqual(source.outputs, [speaker, delay]);
  assert.ok(delay.delayTime.value > 0);
  assert.ok(echoGain.gain.value > 0 && echoGain.gain.value < 1);
  assert.deepEqual(echoGain.outputs, [speaker]);
  disconnect();
  const reset = connectVoiceEffect(context, source, 'original');
  assert.deepEqual(source.outputs, [speaker]);
  assert.deepEqual(delay.outputs, []);
  reset();
  assert.deepEqual(source.outputs, []);
});

test('changing Robot to Megaphone stops modulation and replaces the signal path', () => {
  const { source, context, nodes } = fixture();
  const disconnect = connectVoiceEffect(context, source, 'robot');
  const [, speaker, gain, oscillator] = nodes;
  assert.deepEqual(oscillator.outputs, [gain.gain]);
  assert.equal(oscillator.starts, 1);
  assert.deepEqual(gain.outputs, [speaker]);
  disconnect();
  assert.equal(oscillator.stops, 1);
  const stop = connectVoiceEffect(context, source, 'megaphone');
  assert.equal(source.outputs[0].type, 'bandpass');
  assert.deepEqual(source.outputs[0].outputs, [speaker]);
  stop();
  assert.deepEqual(source.outputs, []);
});
