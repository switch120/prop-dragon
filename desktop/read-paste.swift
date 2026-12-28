// One explicitly pasted PNG on stdin. Only recognized text leaves this process.
import Foundation
import Vision
import ImageIO

let input = FileHandle.standardInput.readDataToEndOfFile()
guard input.count <= 6 * 1024 * 1024,
      let source = CGImageSourceCreateWithData(input as CFData, nil),
      CGImageSourceGetCount(source) == 1,
      CGImageSourceGetType(source) as String? == "public.png",
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceThumbnailMaxPixelSize: 2800,
        kCGImageSourceCreateThumbnailWithTransform: true
      ] as CFDictionary) else { exit(1) }

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
do {
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let text = lines.joined(separator: "\n")
    FileHandle.standardOutput.write(Data(text.prefix(1200).utf8))
} catch { exit(1) }
