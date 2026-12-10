// SpotyAmp Audio: a real spectrum for SpotyAmp.
//
// Spotify plays its audio in a native engine that extensions can't reach, so this small background helper
// listens to the Spotify app's own output with a Core Audio process tap (macOS 14.4+; macOS asks once for
// "System Audio Recording"), runs an FFT and streams the result to SpotyAmp over a WebSocket on
// 127.0.0.1:47823. Only Spotify's page (origin https://xpui.app.spotify.com) may connect. Nothing is
// recorded or stored: the tap only exists while SpotyAmp is connected, and only the spectrum leaves it.
//
// Frame (binary, little-endian Float32): [version=1, status, sampleRate, bandCount, waveCount, level,
//   bands × bandCount (0…1), wave × waveCount (-1…1), stereoCount, left × stereoCount, right × stereoCount (-1…1)].
//   status: 1 audio, 0 Spotify not found, 2 tap failed, 3 starting (macOS may be showing its permission dialog).
//   The stereo part (the last 1024 samples of each channel, for MILKDROP) is appended after what older
//   SpotyAmp versions read, and the version stays 1, so they keep working with this helper.
//
// MIT License · Copyright (c) 2026 Ingmar Ross · https://github.com/dooker/spotyamp

import Accelerate
import CoreAudio
import Foundation
import Network

let PORT: UInt16 = 47823
let ALLOWED_ORIGIN = "https://xpui.app.spotify.com"
let FFT_LOG2N: vDSP_Length = 11 // 2048-sample window
let FFT_N = 1 << 11
let BANDS = 64
let WAVE = 128
let STEREO = 1024 // samples per channel in each frame (version 2)
let FPS = 60.0

func log(_ s: String) {
    FileHandle.standardError.write(("[spotyamp-audio] " + s + "\n").data(using: .utf8)!)
}

// MARK: - Core Audio helpers

func getDevice(_ obj: AudioObjectID, _ selector: AudioObjectPropertySelector) -> AudioObjectID? {
    var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var value = AudioObjectID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    return AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &value) == noErr ? value : nil
}

func tapSampleRate(_ tap: AudioObjectID) -> Double? {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var fmt = AudioStreamBasicDescription()
    var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    guard AudioObjectGetPropertyData(tap, &addr, 0, nil, &size, &fmt) == noErr, fmt.mSampleRate > 0 else { return nil }
    return fmt.mSampleRate
}

/// Number of input streams of a device (a headset microphone, an audio interface's inputs).
func inputStreamCount(_ dev: AudioObjectID) -> Int {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreams, mScope: kAudioObjectPropertyScopeInput, mElement: kAudioObjectPropertyElementMain)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(dev, &addr, 0, nil, &size) == noErr else { return 0 }
    return Int(size) / MemoryLayout<AudioStreamID>.size
}

func getArray(_ obj: AudioObjectID, _ selector: AudioObjectPropertySelector) -> [AudioObjectID] {
    var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(obj, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &ids) == noErr else { return [] }
    return ids
}

func getString(_ obj: AudioObjectID, _ selector: AudioObjectPropertySelector) -> String? {
    var cf: CFString = "" as CFString
    let st = withUnsafeMutablePointer(to: &cf) { ptr -> OSStatus in
        var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        var size = UInt32(MemoryLayout<CFString>.size)
        return AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, ptr)
    }
    return st == noErr ? cf as String : nil
}

/// Core Audio process objects that belong to the Spotify app (main app and its helpers).
func spotifyProcesses() -> [AudioObjectID] {
    getArray(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyProcessObjectList).filter {
        (getString($0, kAudioProcessPropertyBundleID) ?? "").hasPrefix("com.spotify.client")
    }
}

/// The output device music plays on, if it has no inputs. A device with a microphone (a headset) is left out
/// of the aggregate device: including it would open the microphone and put its input ahead of the tap.
func defaultOutputUID() -> String? {
    guard let dev = getDevice(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice),
          dev != kAudioObjectUnknown, inputStreamCount(dev) == 0 else { return nil }
    return getString(dev, kAudioDevicePropertyDeviceUID)
}

// MARK: - Tap: Spotify's output → mono samples

final class SpotifyTap {
    private let queue: DispatchQueue
    private let onSamples: (UnsafePointer<Float>, UnsafePointer<Float>, UnsafePointer<Float>, Int) -> Void
    private var tapID = AudioObjectID(kAudioObjectUnknown)
    private var aggID = AudioObjectID(kAudioObjectUnknown)
    private var procID: AudioDeviceIOProcID?
    private(set) var processes: [AudioObjectID] = []
    private(set) var outputUID: String?
    private(set) var sampleRate: Double = 44100
    private var mono = [Float](repeating: 0, count: 8192)
    private var left = [Float](repeating: 0, count: 8192)
    private var right = [Float](repeating: 0, count: 8192)

    init(queue: DispatchQueue, onSamples: @escaping (UnsafePointer<Float>, UnsafePointer<Float>, UnsafePointer<Float>, Int) -> Void) {
        self.queue = queue
        self.onSamples = onSamples
    }

    var running: Bool { procID != nil }

    /// (Re)creates the tap when Spotify's processes or the output device changed. Returns the status code.
    func refresh() -> Float {
        let procs = spotifyProcesses()
        let out = defaultOutputUID()
        if procs.isEmpty { stop(); processes = []; return 0 }
        if running && procs == processes && out == outputUID && tapSampleRate(tapID) == sampleRate { return 1 }
        stop()
        processes = procs
        outputUID = out
        return start() ? 1 : 2
    }

    private func start() -> Bool {
        let desc = CATapDescription(stereoMixdownOfProcesses: processes)
        desc.uuid = UUID()
        desc.name = "SpotyAmp spectrum"
        desc.isPrivate = true
        desc.muteBehavior = .unmuted
        var tap = AudioObjectID(kAudioObjectUnknown)
        var st = AudioHardwareCreateProcessTap(desc, &tap)
        guard st == noErr else { log("AudioHardwareCreateProcessTap failed: \(st)"); return false }
        tapID = tap

        if let rate = tapSampleRate(tapID) { sampleRate = rate }

        var agg: [String: Any] = [
            kAudioAggregateDeviceNameKey: "SpotyAmp spectrum",
            kAudioAggregateDeviceUIDKey: "local.spotyamp.audio." + UUID().uuidString,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceIsStackedKey: false,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: desc.uuid.uuidString]],
        ]
        if let out = outputUID {
            agg[kAudioAggregateDeviceMainSubDeviceKey] = out
            agg[kAudioAggregateDeviceSubDeviceListKey] = [[kAudioSubDeviceUIDKey: out]]
        }
        var dev = AudioObjectID(kAudioObjectUnknown)
        st = AudioHardwareCreateAggregateDevice(agg as CFDictionary, &dev)
        guard st == noErr else { log("AudioHardwareCreateAggregateDevice failed: \(st)"); stop(); return false }
        aggID = dev

        var pid: AudioDeviceIOProcID?
        st = AudioDeviceCreateIOProcIDWithBlock(&pid, aggID, queue) { [weak self] _, inData, _, _, _ in
            self?.consume(inData)
        }
        guard st == noErr, let pid else { log("AudioDeviceCreateIOProcIDWithBlock failed: \(st)"); stop(); return false }
        procID = pid
        st = AudioDeviceStart(aggID, pid)
        guard st == noErr else { log("AudioDeviceStart failed: \(st)"); stop(); return false }
        log("tap running: \(processes.count) Spotify process(es), \(Int(sampleRate)) Hz")
        return true
    }

    private func consume(_ inData: UnsafePointer<AudioBufferList>) {
        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inData))
        guard let first = abl.first, let p0 = first.mData?.assumingMemoryBound(to: Float.self) else { return }
        let ch = Int(first.mNumberChannels)
        let frames = Int(first.mDataByteSize) / MemoryLayout<Float>.size / max(ch, 1)
        guard frames > 0 else { return }
        if mono.count < frames {
            mono = [Float](repeating: 0, count: frames)
            left = [Float](repeating: 0, count: frames)
            right = [Float](repeating: 0, count: frames)
        }
        if ch >= 2 {
            // interleaved stereo
            for i in 0..<frames { left[i] = p0[i * ch]; right[i] = p0[i * ch + 1] }
        } else if abl.count >= 2, let p1 = abl[1].mData?.assumingMemoryBound(to: Float.self) {
            for i in 0..<frames { left[i] = p0[i]; right[i] = p1[i] }
        } else {
            for i in 0..<frames { left[i] = p0[i]; right[i] = p0[i] }
        }
        for i in 0..<frames { mono[i] = 0.5 * (left[i] + right[i]) }
        mono.withUnsafeBufferPointer { m in
            left.withUnsafeBufferPointer { l in
                right.withUnsafeBufferPointer { r in onSamples(m.baseAddress!, l.baseAddress!, r.baseAddress!, frames) }
            }
        }
    }

    func stop() {
        if let pid = procID { AudioDeviceStop(aggID, pid); AudioDeviceDestroyIOProcID(aggID, pid) }
        procID = nil
        if aggID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggID) }
        aggID = AudioObjectID(kAudioObjectUnknown)
        if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
        tapID = AudioObjectID(kAudioObjectUnknown)
    }
}

// MARK: - Spectrum

final class Analyzer {
    private var ring = [Float](repeating: 0, count: FFT_N)
    private var pos = 0
    private let window: [Float]
    private let setup: FFTSetup
    private var smooth = [Float](repeating: 0, count: BANDS)
    private var ringL = [Float](repeating: 0, count: STEREO)
    private var ringR = [Float](repeating: 0, count: STEREO)
    private var posLR = 0

    init() {
        window = vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized, count: FFT_N, isHalfWindow: false)
        setup = vDSP_create_fftsetup(FFT_LOG2N, FFTRadix(kFFTRadix2))!
    }

    func reset() {
        for i in 0..<FFT_N { ring[i] = 0 }
        for b in 0..<BANDS { smooth[b] = 0 }
        for i in 0..<STEREO { ringL[i] = 0; ringR[i] = 0 }
    }

    func pushStereo(_ l: UnsafePointer<Float>, _ r: UnsafePointer<Float>, _ n: Int) {
        for i in 0..<n {
            ringL[posLR] = l[i]
            ringR[posLR] = r[i]
            posLR = (posLR + 1) & (STEREO - 1)
        }
    }

    /// The last STEREO samples of each channel, oldest first.
    func stereo() -> [Float] {
        var out = [Float](repeating: 0, count: 2 * STEREO)
        for i in 0..<STEREO {
            out[i] = ringL[(posLR + i) & (STEREO - 1)]
            out[STEREO + i] = ringR[(posLR + i) & (STEREO - 1)]
        }
        return out
    }

    func push(_ p: UnsafePointer<Float>, _ n: Int) {
        for i in 0..<n {
            ring[pos] = p[i]
            pos = (pos + 1) & (FFT_N - 1)
        }
    }

    /// Bands (log-spaced 40 Hz…16 kHz, 0…1), a short waveform and the RMS level of the last window.
    func frame(sampleRate: Double) -> (bands: [Float], wave: [Float], level: Float) {
        var x = [Float](repeating: 0, count: FFT_N)
        for i in 0..<FFT_N { x[i] = ring[(pos + i) & (FFT_N - 1)] }
        let level = vDSP.rootMeanSquare(x)
        let waveStep = FFT_N / 2 / WAVE
        let wave = (0..<WAVE).map { x[FFT_N / 2 + $0 * waveStep] }

        vDSP.multiply(x, window, result: &x)
        var re = [Float](repeating: 0, count: FFT_N / 2)
        var im = [Float](repeating: 0, count: FFT_N / 2)
        var mags = [Float](repeating: 0, count: FFT_N / 2)
        re.withUnsafeMutableBufferPointer { rp in
            im.withUnsafeMutableBufferPointer { ip in
                var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                x.withUnsafeBufferPointer { xp in
                    xp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: FFT_N / 2) {
                        vDSP_ctoz($0, 2, &split, 1, vDSP_Length(FFT_N / 2))
                    }
                }
                vDSP_fft_zrip(setup, &split, 1, FFT_LOG2N, FFTDirection(FFT_FORWARD))
                vDSP_zvabs(&split, 1, &mags, 1, vDSP_Length(FFT_N / 2))
            }
        }
        let binHz = sampleRate / Double(FFT_N)
        let lo = log2(40.0), hi = log2(16000.0)
        var bands = [Float](repeating: 0, count: BANDS)
        for b in 0..<BANDS {
            let f0 = pow(2, lo + (hi - lo) * Double(b) / Double(BANDS))
            let f1 = pow(2, lo + (hi - lo) * Double(b + 1) / Double(BANDS))
            let i0 = max(1, Int(f0 / binHz)), i1 = min(FFT_N / 2 - 1, max(i0, Int(f1 / binHz)))
            var m: Float = 0
            if i0 <= i1 { for i in i0...i1 { m = max(m, mags[i]) } } // above Nyquist (low sample rates): silent
            // magnitude → dB → 0…1 over a 66 dB range; higher bands get a small lift like a real analyser
            let db = 20 * log10(m / Float(FFT_N) + 1e-9) + Float(b) * 0.12
            let v = min(1, max(0, (db + 66) / 60))
            smooth[b] = v > smooth[b] ? v : smooth[b] * 0.82 + v * 0.18
            bands[b] = smooth[b]
        }
        return (bands, wave, level)
    }
}

// MARK: - WebSocket server (loopback only, Spotify's page only)

final class Server {
    private let queue: DispatchQueue
    private var listener: NWListener?
    private(set) var clients: [ObjectIdentifier: NWConnection] = [:]
    var onClientsChanged: (() -> Void)?

    init(queue: DispatchQueue) { self.queue = queue }

    func start() throws {
        let ws = NWProtocolWebSocket.Options()
        ws.autoReplyPing = true
        ws.setClientRequestHandler(queue) { _, headers in
            let origin = headers.first { $0.name.lowercased() == "origin" }?.value
            return NWProtocolWebSocket.Response(status: origin == ALLOWED_ORIGIN ? .accept : .reject, subprotocol: nil)
        }
        let params = NWParameters.tcp
        params.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: PORT)!)
        params.allowLocalEndpointReuse = true
        let l = try NWListener(using: params)
        l.newConnectionHandler = { [weak self] c in self?.accept(c) }
        l.stateUpdateHandler = { st in
            if case .failed(let e) = st { log("listener failed: \(e)"); exit(1) }
            if case .ready = st { log("listening on 127.0.0.1:\(PORT)") }
        }
        l.start(queue: queue)
        listener = l
    }

    private func accept(_ c: NWConnection) {
        let id = ObjectIdentifier(c)
        c.stateUpdateHandler = { [weak self] st in
            guard let self else { return }
            switch st {
            case .ready:
                self.clients[id] = c
                self.onClientsChanged?()
                self.receive(c)
            case .failed, .cancelled:
                if case .failed = st { c.cancel() } // releases the connection
                if self.clients.removeValue(forKey: id) != nil { self.onClientsChanged?() }
            default: break
            }
        }
        c.start(queue: queue)
    }

    private func receive(_ c: NWConnection) {
        c.receiveMessage { [weak self] content, ctx, isComplete, err in
            let meta = ctx?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata
            // the page closed the socket, the stream ended, or it failed: drop the client at once
            if err != nil || meta?.opcode == .close || (isComplete && content == nil && meta == nil) { c.cancel(); return }
            self?.receive(c) // messages from the page are ignored; this only keeps the connection read
        }
    }

    func broadcast(_ data: Data) {
        let meta = NWProtocolWebSocket.Metadata(opcode: .binary)
        let ctx = NWConnection.ContentContext(identifier: "frame", metadata: [meta])
        for c in clients.values { c.send(content: data, contentContext: ctx, isComplete: true, completion: .idempotent) }
    }
}

// MARK: - Main

let queue = DispatchQueue(label: "spotyamp.audio") // audio callbacks, analysis, WebSocket
let control = DispatchQueue(label: "spotyamp.control") // creating/stopping the tap: may wait for the permission dialog
let analyzer = Analyzer()
let tap = SpotifyTap(queue: queue) { m, l, r, n in
    analyzer.push(m, n)
    analyzer.pushStereo(l, r, n)
}
let server = Server(queue: queue)
// on `queue`:
var status: Float = 3 // 3 = starting (macOS may be asking for permission)
var sampleRate: Double = 44100
var lastRefresh = Date.distantPast
var refreshing = false
// on `control`: whether anybody is listening (the tap is only created then)
var wanted = false

server.onClientsChanged = {
    // the tap only exists while SpotyAmp is listening
    let empty = server.clients.isEmpty
    if empty {
        status = 3 // until the next refresh: never send old sound as live
        analyzer.reset()
    } else { lastRefresh = .distantPast }
    control.async {
        wanted = !empty
        if empty && tap.running { tap.stop(); log("no listeners: tap stopped") }
    }
}

do { try server.start() } catch { log("cannot listen: \(error)"); exit(1) }

let timer = DispatchSource.makeTimerSource(queue: queue)
timer.schedule(deadline: .now(), repeating: 1.0 / FPS)
timer.setEventHandler {
    guard !server.clients.isEmpty else { return }
    if !refreshing && Date().timeIntervalSince(lastRefresh) > 2 {
        lastRefresh = Date()
        refreshing = true
        control.async {
            let s: Float? = wanted ? tap.refresh() : nil
            let rate = tap.sampleRate
            queue.async {
                if let s, !server.clients.isEmpty { status = s; sampleRate = rate }
                refreshing = false
                lastRefresh = Date()
            }
        }
    }
    let live = status == 1
    let f = analyzer.frame(sampleRate: sampleRate)
    var out: [Float] = [1, status, Float(sampleRate), Float(BANDS), Float(WAVE), live ? f.level : 0]
    out += live ? f.bands : [Float](repeating: 0, count: BANDS)
    out += live ? f.wave : [Float](repeating: 0, count: WAVE)
    out.append(Float(STEREO))
    out += live ? analyzer.stereo() : [Float](repeating: 0, count: 2 * STEREO)
    server.broadcast(out.withUnsafeBufferPointer { Data(buffer: $0) })
}
timer.resume()

// Stop the tap, but never wait on `queue` (audio callbacks run there) and never hang on a pending
// permission dialog: exit after 2 s regardless (macOS removes a dead process's private tap and device).
let signals = DispatchQueue(label: "spotyamp.signals")
signal(SIGTERM, SIG_IGN)
let term = DispatchSource.makeSignalSource(signal: SIGTERM, queue: signals)
term.setEventHandler {
    control.async { tap.stop(); exit(0) }
    signals.asyncAfter(deadline: .now() + 2) { exit(0) }
}
term.resume()

dispatchMain()
