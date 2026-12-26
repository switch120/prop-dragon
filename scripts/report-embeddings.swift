import Foundation
import NaturalLanguage

// No generation, tools, downloads or credentials. Only the text batch crosses stdin.
let sentences = try JSONDecoder().decode([String].self, from: FileHandle.standardInput.readDataToEndOfFile())
guard let model = NLEmbedding.sentenceEmbedding(for: .english) else { exit(2) }
let vectors = sentences.map { text -> [Double] in
    guard let vector = model.vector(for: text) else { return [] }
    let norm = sqrt(vector.reduce(0) { $0 + $1 * $1 })
    return norm > 0 ? vector.map { $0 / norm } : []
}
FileHandle.standardOutput.write(try JSONEncoder().encode(vectors))
