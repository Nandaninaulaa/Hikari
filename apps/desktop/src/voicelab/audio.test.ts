import { afterEach, describe, expect, it, vi } from "vitest";
import { ClipRecorder } from "./audio";

class MockAudioNode {
  connect<T extends MockAudioNode>(node: T): T {
    return node;
  }
  disconnect = vi.fn();
}

class MockAudioContext {
  state: AudioContextState = "running";
  sampleRate = 48_000;
  destination = new MockAudioNode();
  audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) };
  close = vi.fn(async () => {
    this.state = "closed";
  });
  resume = vi.fn(async () => {
    this.state = "running";
  });
  createGain() {
    return Object.assign(new MockAudioNode(), { gain: { value: 1 } });
  }
  createMediaStreamSource(_stream: MediaStream) {
    return new MockAudioNode();
  }
}

class MockAudioWorkletNode extends MockAudioNode {
  port: { onmessage: ((event: MessageEvent) => void) | null } = { onmessage: null };
  constructor(_context: AudioContext, _name: string, _options?: AudioWorkletNodeOptions) {
    super();
  }
}

class MockScheduledSourceNode extends MockAudioNode {
  stop = vi.fn();
}

function mockStream() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ClipRecorder input selection", () => {
  it("requests the selected input and releases its track before opening the next device", async () => {
    const first = mockStream();
    const second = mockStream();
    const getUserMedia = vi.fn()
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    vi.stubGlobal("AudioContext", MockAudioContext);
    vi.stubGlobal("AudioWorkletNode", MockAudioWorkletNode);
    vi.stubGlobal("AudioScheduledSourceNode", MockScheduledSourceNode);

    const recorder = new ClipRecorder();
    await recorder.open("usb-microphone");

    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: {
        deviceId: { exact: "usb-microphone" },
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    recorder.close();
    expect(first.track.stop).toHaveBeenCalledOnce();

    await recorder.open("built-in-microphone");
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: {
        deviceId: { exact: "built-in-microphone" },
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    recorder.close();
    expect(second.track.stop).toHaveBeenCalledOnce();
  });

  it("stops a stream that resolves after the recorder was switched or closed", async () => {
    const stale = mockStream();
    const current = mockStream();
    let resolveStale!: (stream: MediaStream) => void;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveStale = resolve;
    });
    const getUserMedia = vi.fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(current.stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    vi.stubGlobal("AudioContext", MockAudioContext);
    vi.stubGlobal("AudioWorkletNode", MockAudioWorkletNode);
    vi.stubGlobal("AudioScheduledSourceNode", MockScheduledSourceNode);

    const recorder = new ClipRecorder();
    const staleOpen = recorder.open("removed-device");
    // Let addModule settle so the first getUserMedia request is in flight.
    await Promise.resolve();
    await Promise.resolve();

    recorder.close();
    const currentOpen = recorder.open("replacement-device");
    resolveStale(stale.stream);

    await Promise.all([staleOpen, currentOpen]);
    expect(stale.track.stop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledTimes(2);

    recorder.close();
    expect(current.track.stop).toHaveBeenCalledOnce();
  });

  it("uses the system default when no device ID is selected", async () => {
    const defaultInput = mockStream();
    const getUserMedia = vi.fn().mockResolvedValue(defaultInput.stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    vi.stubGlobal("AudioContext", MockAudioContext);
    vi.stubGlobal("AudioWorkletNode", MockAudioWorkletNode);
    vi.stubGlobal("AudioScheduledSourceNode", MockScheduledSourceNode);

    const recorder = new ClipRecorder();
    await recorder.open();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    recorder.close();
    expect(defaultInput.track.stop).toHaveBeenCalledOnce();
  });
});
