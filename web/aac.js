const config = {codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000};

export async function supportsNativeAac() {
  try {
    return typeof AudioEncoder === 'function' && typeof AudioData === 'function'
      && (await AudioEncoder.isConfigSupported(config)).supported;
  } catch {
    return false;
  }
}

export async function openAac(onPacket, onError) {
  if (await supportsNativeAac()) {
    const encoder = new AudioEncoder({
      output(chunk, metadata) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        const description = metadata?.decoderConfig?.description;
        onPacket({data, time: chunk.timestamp, duration: chunk.duration,
          key: chunk.type === 'key', config: description && new Uint8Array(description)});
      },
      error: onError
    });
    encoder.configure(config);
    return {
      get encodeQueueSize() { return encoder.encodeQueueSize; },
      encode(samples, timestamp) {
        const block = new AudioData({format: 'f32-planar', sampleRate: config.sampleRate,
          numberOfChannels: 2, numberOfFrames: samples.length / 2, timestamp, data: samples});
        try { encoder.encode(block); } finally { block.close(); }
      },
      flush: () => encoder.flush(),
      close: () => encoder.close()
    };
  }

  const {default: loadModule} = await import('./vendor/aac/aac.js');
  const wasm = await loadModule();
  const ctx = wasm._init_encoder(2, config.sampleRate, config.bitrate);
  if (!ctx) throw Error('Could not initialize the local AAC encoder.');
  const frameSize = wasm._get_encoder_frame_size(ctx);
  const frame = new Float32Array(frameSize * 2);
  const input = wasm._get_encode_input_ptr(ctx, frame.byteLength);
  if (!input) {
    wasm._close_encoder(ctx);
    throw Error('Could not allocate the local AAC input buffer.');
  }
  const extra = wasm._get_encoder_extradata(ctx);
  let description = wasm.HEAPU8.slice(extra, extra + wasm._get_encoder_extradata_size(ctx));
  let filled = 0, submitted = 0;
  const micros = samples => Math.round(samples * 1e6 / config.sampleRate);

  function drain() {
    let size;
    while ((size = wasm._receive_packet(ctx)) > 0) {
      const pts = Number(wasm._get_encoded_pts(ctx));
      // FFmpeg emits a priming packet before the timeline starts.
      if (pts < 0) continue;
      const end = Math.min(submitted, pts + wasm._get_encoded_duration(ctx));
      const ptr = wasm._get_encoded_data(ctx);
      onPacket({data: wasm.HEAPU8.slice(ptr, ptr + size), time: micros(pts),
        duration: micros(end) - micros(pts), key: true, config: description});
      description = null;
    }
    if (size < 0) throw Error('Could not read an encoded AAC packet.');
  }

  function submit() {
    new Float32Array(wasm.HEAPU8.buffer, input, frame.length).set(frame);
    if (wasm._send_frame(ctx, BigInt(submitted)) < 0) throw Error('Could not encode project audio.');
    submitted += filled;
    filled = 0;
    drain();
  }

  return {
    encode(samples) {
      const count = samples.length / 2;
      for (let i = 0; i < count; i++) {
        frame[2 * filled] = samples[i];
        frame[2 * filled + 1] = samples[count + i];
        if (++filled === frameSize) submit();
      }
    },
    flush() {
      if (filled) {
        frame.fill(0, filled * 2);
        submit();
      }
      wasm._flush_encoder_start(ctx);
      drain();
    },
    close: () => wasm._close_encoder(ctx)
  };
}
