const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const ts = require('typescript');
const compiled = ts.transpileModule(fs.readFileSync('src/screens/TikTokStyleEditor/voiceEffectAudition.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const audioModule = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, audioModule, audioModule.exports);
const { connectVoiceEffect } = audioModule.exports;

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

test('vibrato modulates the delay and releases its oscillator', () => {
  const { source, context, nodes } = fixture();
  const disconnect = connectVoiceEffect(context, source, 'vibrato');
  const [, speaker, delay, depth, oscillator] = nodes;
  assert.equal(delay.delayTime.value, 0.012);
  assert.equal(depth.gain.value, 0.006);
  assert.equal(oscillator.frequency.value, 5);
  assert.deepEqual(source.outputs, [delay]);
  assert.deepEqual(delay.outputs, [speaker]);
  assert.deepEqual(oscillator.outputs, [depth]);
  assert.deepEqual(depth.outputs, [delay.delayTime]);
  assert.equal(oscillator.starts, 1);
  disconnect();
  assert.equal(oscillator.stops, 1);
  assert.deepEqual(source.outputs, []);
  assert.deepEqual(delay.outputs, []);
});

test('a failed echo connection releases its partial graph', () => {
  const { source, context, nodes } = fixture();
  const connect = source.connect;
  source.connect = function(next) {
    if (this.outputs.length) throw new Error('connection failed');
    return connect.call(this, next);
  };
  assert.throws(() => connectVoiceEffect(context, source, 'echo'), /connection failed/);
  assert.deepEqual(source.outputs, []);
  assert.deepEqual(nodes[2].outputs, []);
  assert.deepEqual(nodes[3].outputs, []);
});

test('disposing Robot twice stops its oscillator only once', () => {
  const { source, context, nodes } = fixture();
  const disconnect = connectVoiceEffect(context, source, 'robot');
  const oscillator = nodes[3];
  const stop = oscillator.stop;
  oscillator.stop = function() {
    if (this.stops) throw new Error('already stopped');
    stop.call(this);
  };
  disconnect();
  assert.doesNotThrow(disconnect);
  assert.equal(oscillator.stops, 1);
  assert.deepEqual(source.outputs, []);
});

test('failure to start Robot releases the connected nodes', () => {
  const { source, context, nodes } = fixture();
  const createOscillator = context.createOscillator;
  context.createOscillator = () => {
    const oscillator = createOscillator();
    oscillator.start = () => { throw new Error('oscillator failed'); };
    oscillator.stop = () => { throw new Error('not started'); };
    return oscillator;
  };
  assert.throws(() => connectVoiceEffect(context, source, 'robot'), /oscillator failed/);
  assert.deepEqual(source.outputs, []);
  assert.deepEqual(nodes[2].outputs, []);
  assert.deepEqual(nodes[3].outputs, []);
});
