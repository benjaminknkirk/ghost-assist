import CoreAudio
import CoreMedia
import EventKit
import Foundation
import ScreenCaptureKit

private func printError(_ message: String) {
    guard let data = (message + "\n").data(using: .utf8) else { return }
    FileHandle.standardError.write(data)
}

private final class SystemAudioOutput: NSObject, SCStreamOutput, SCStreamDelegate {
    private let writeLock = NSLock()
    private var reportedUnsupportedFormat = false

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        printError("sysaudio: stream stopped: \(error.localizedDescription)")
        Foundation.exit(1)
    }

    func stream(
        _ stream: SCStream,
        didOutputSampleBuffer sampleBuffer: CMSampleBuffer,
        of type: SCStreamOutputType
    ) {
        guard type == .audio, CMSampleBufferDataIsReady(sampleBuffer) else { return }
        guard let pcm = convertToInt16PCM(sampleBuffer) else {
            if !reportedUnsupportedFormat {
                reportedUnsupportedFormat = true
                printError("sysaudio: unsupported audio format")
            }
            return
        }
        writeLock.lock()
        FileHandle.standardOutput.write(pcm)
        writeLock.unlock()
    }

    private func convertToInt16PCM(_ sampleBuffer: CMSampleBuffer) -> Data? {
        guard
            let formatDescription = CMSampleBufferGetFormatDescription(sampleBuffer),
            let descriptionPointer = CMAudioFormatDescriptionGetStreamBasicDescription(formatDescription)
        else { return nil }

        let description = descriptionPointer.pointee
        guard description.mFormatID == kAudioFormatLinearPCM else { return nil }

        var blockBuffer: CMBlockBuffer?
        var audioBufferList = AudioBufferList()
        let status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
            sampleBuffer,
            bufferListSizeNeededOut: nil,
            bufferListOut: &audioBufferList,
            bufferListSize: MemoryLayout<AudioBufferList>.size,
            blockBufferAllocator: nil,
            blockBufferMemoryAllocator: nil,
            flags: 0,
            blockBufferOut: &blockBuffer
        )
        guard status == noErr else { return nil }

        let buffers = UnsafeMutableAudioBufferListPointer(&audioBufferList)
        guard !buffers.isEmpty else { return nil }

        let channels = max(1, Int(description.mChannelsPerFrame))
        let bitsPerChannel = Int(description.mBitsPerChannel)
        let bytesPerSample = max(1, bitsPerChannel / 8)
        let isFloat = description.mFormatFlags & kAudioFormatFlagIsFloat != 0
        let isBigEndian = description.mFormatFlags & kAudioFormatFlagIsBigEndian != 0
        let isNonInterleaved = description.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0

        // ScreenCaptureKit is configured for one channel. The channel
        // handling below also makes the conversion safe if macOS hands
        // back an interleaved multichannel buffer instead.
        let frameCount: Int
        if isNonInterleaved {
            guard let first = buffers.first else { return nil }
            frameCount = Int(first.mDataByteSize) / bytesPerSample
        } else {
            let bytesPerFrame = max(bytesPerSample * channels, Int(description.mBytesPerFrame))
            guard bytesPerFrame > 0, let first = buffers.first else { return nil }
            frameCount = Int(first.mDataByteSize) / bytesPerFrame
        }
        guard frameCount > 0 else { return Data() }

        var output = Data()
        output.reserveCapacity(frameCount * MemoryLayout<Int16>.size)

        func sampleValue(bufferIndex: Int, frame: Int, channel: Int) -> Double? {
            let buffer: AudioBuffer
            let offset: Int
            if isNonInterleaved {
                guard bufferIndex < buffers.count else { return nil }
                buffer = buffers[bufferIndex]
                offset = frame * bytesPerSample
            } else {
                guard let first = buffers.first else { return nil }
                buffer = first
                offset = frame * bytesPerSample * channels + channel * bytesPerSample
            }
            guard let base = buffer.mData, offset + bytesPerSample <= Int(buffer.mDataByteSize) else {
                return nil
            }
            let pointer = base.advanced(by: offset)

            if isFloat {
                if bitsPerChannel == 32 {
                    var value: Float32 = 0
                    memcpy(&value, pointer, MemoryLayout<Float32>.size)
                    return Double(value)
                }
                if bitsPerChannel == 64 {
                    var value: Float64 = 0
                    memcpy(&value, pointer, MemoryLayout<Float64>.size)
                    return value
                }
                return nil
            }

            switch bitsPerChannel {
            case 16:
                var raw: UInt16 = 0
                memcpy(&raw, pointer, MemoryLayout<UInt16>.size)
                let ordered = isBigEndian ? UInt16(bigEndian: raw) : raw
                return Double(Int16(bitPattern: ordered)) / Double(Int16.max)
            case 24:
                let bytes = pointer.assumingMemoryBound(to: UInt8.self)
                let rawUnsigned: UInt32 = isBigEndian
                    ? (UInt32(bytes[0]) << 16) | (UInt32(bytes[1]) << 8) | UInt32(bytes[2])
                    : (UInt32(bytes[2]) << 16) | (UInt32(bytes[1]) << 8) | UInt32(bytes[0])
                let signed = rawUnsigned & 0x800000 != 0
                    ? Int32(bitPattern: rawUnsigned | 0xff000000)
                    : Int32(bitPattern: rawUnsigned)
                return Double(signed) / 8388608.0
            case 32:
                var raw: UInt32 = 0
                memcpy(&raw, pointer, MemoryLayout<UInt32>.size)
                let ordered = isBigEndian ? UInt32(bigEndian: raw) : raw
                return Double(Int32(bitPattern: ordered)) / Double(Int32.max)
            case 8:
                // Core Audio's 8-bit linear PCM is unsigned.
                let value = pointer.assumingMemoryBound(to: UInt8.self).pointee
                return (Double(value) - 128.0) / 128.0
            default:
                return nil
            }
        }

        for frame in 0..<frameCount {
            var sum = 0.0
            var count = 0
            for channel in 0..<channels {
                let bufferIndex = isNonInterleaved ? channel : 0
                guard let value = sampleValue(bufferIndex: bufferIndex, frame: frame, channel: channel) else {
                    return nil
                }
                sum += value
                count += 1
            }
            let averaged = count > 0 ? sum / Double(count) : 0
            let clamped = max(-1.0, min(1.0, averaged))
            let intValue = Int16(clamped * Double(Int16.max))
            output.append(UInt8(intValue & 0x00ff))
            output.append(UInt8((UInt16(bitPattern: intValue) >> 8) & 0x00ff))
        }
        return output
    }
}

private struct CalendarEventOutput: Encodable {
    let title: String
    let startISO: String
    let endISO: String
    let calendar: String
    let location: String?
    let allDay: Bool
}

private struct CalendarErrorOutput: Encodable {
    let error: String
}

private enum CalendarMode {
    static func run() async {
        do {
            let store = EKEventStore()
            let granted = try await requestFullAccess(store)
            guard granted else {
                fail("Calendar access was not granted.")
            }

            let start = Date()
            guard let end = Calendar.current.date(byAdding: .day, value: 7, to: start) else {
                fail("Could not calculate the calendar date range.")
            }

            let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime]
            let events = store.events(matching: predicate)
                .sorted { $0.startDate < $1.startDate }
                .map { event in
                    CalendarEventOutput(
                        title: event.title ?? "Untitled event",
                        startISO: formatter.string(from: event.startDate),
                        endISO: formatter.string(from: event.endDate),
                        calendar: event.calendar.title,
                        location: (event.location?.isEmpty == false) ? event.location : nil,
                        allDay: event.isAllDay
                    )
                }
            let data = try JSONEncoder().encode(events)
            FileHandle.standardOutput.write(data)
            FileHandle.standardOutput.write(Data("\n".utf8))
        } catch {
            fail(error.localizedDescription)
        }
    }

    private static func requestFullAccess(_ store: EKEventStore) async throws -> Bool {
        if #available(macOS 14.0, *) {
            return try await store.requestFullAccessToEvents()
        }
        return try await withCheckedThrowingContinuation { continuation in
            store.requestAccess(to: .event) { granted, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: granted)
                }
            }
        }
    }

    private static func fail(_ message: String) -> Never {
        if let data = try? JSONEncoder().encode(CalendarErrorOutput(error: message)) {
            FileHandle.standardOutput.write(data)
            FileHandle.standardOutput.write(Data("\n".utf8))
        }
        Foundation.exit(1)
    }
}

@main
struct SysAudioMain {
    static func main() async {
        if CommandLine.arguments.dropFirst().first == "calendar" {
            await CalendarMode.run()
            return
        }

        do {
            let content = try await SCShareableContent.excludingDesktopWindows(
                false,
                onScreenWindowsOnly: true
            )
            guard let display = content.displays.first else {
                printError("sysaudio: no display is available for system audio capture")
                Foundation.exit(2)
            }

            let filter = SCContentFilter(display: display, excludingWindows: [])
            let configuration = SCStreamConfiguration()
            configuration.width = 2
            configuration.height = 2
            configuration.minimumFrameInterval = CMTime(value: 1, timescale: 1)
            configuration.queueDepth = 6
            configuration.showsCursor = false
            configuration.capturesAudio = true
            configuration.excludesCurrentProcessAudio = true
            configuration.sampleRate = 16000
            configuration.channelCount = 1

            let output = SystemAudioOutput()
            let stream = SCStream(filter: filter, configuration: configuration, delegate: output)
            try stream.addStreamOutput(
                output,
                type: .audio,
                sampleHandlerQueue: DispatchQueue(label: "com.benkirk.friday.sysaudio")
            )
            try await stream.startCapture()
            printError("sysaudio: capturing system audio at 16000 Hz")

            while true {
                try await Task.sleep(nanoseconds: 1_000_000_000)
            }
        } catch {
            printError("sysaudio: \(error.localizedDescription)")
            Foundation.exit(1)
        }
    }
}
