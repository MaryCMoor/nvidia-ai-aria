export const toSpeakerId = (speaker) => (speaker || 'Speaker 1').toLowerCase().replace(/\s+/g, '-')

export const getRelativeSegmentSeconds = (segment, recordingStartTime = 0) => {
  const startTime = segment?.startTime || 0
  const endTime = segment?.endTime || 0
  const start = Math.max(0, (startTime - recordingStartTime) / 1000)
  const end = Math.max(start, (endTime - recordingStartTime) / 1000)
  return { start, end, mid: (start + end) / 2 }
}

export const mapTranscriptToSegments = (baseSegments, transcriptSegments, recordingStartTime = 0) => {
  const chunks = (transcriptSegments || []).filter(chunk => chunk?.text && chunk.text.trim())
  if (chunks.length === 0) return baseSegments

  return (baseSegments || []).map(segment => {
    const segTime = getRelativeSegmentSeconds(segment, recordingStartTime)
    const overlapping = chunks.filter(chunk => {
      const chunkMid = ((chunk.start || 0) + (chunk.end || 0)) / 2
      return chunkMid >= segTime.start && chunkMid <= segTime.end
    })

    if (overlapping.length > 0) {
      const speaker = overlapping[0].speaker || segment.speaker || 'Speaker 1'
      return {
        ...segment,
        text: overlapping.map(chunk => chunk.text.trim()).join(' '),
        speaker,
        speakerId: segment.speakerId || toSpeakerId(speaker),
        whisperConfidence: 1.0,
      }
    }

    let nearest = null
    let minDist = Infinity
    for (const chunk of chunks) {
      const chunkMid = ((chunk.start || 0) + (chunk.end || 0)) / 2
      const dist = Math.abs(chunkMid - segTime.mid)
      if (dist < minDist) {
        minDist = dist
        nearest = chunk
      }
    }

    if (nearest && minDist < 3.0) {
      const speaker = nearest.speaker || segment.speaker || 'Speaker 1'
      return {
        ...segment,
        text: nearest.text.trim(),
        speaker,
        speakerId: segment.speakerId || toSpeakerId(speaker),
        whisperConfidence: 0.8,
      }
    }

    return segment
  })
}

export const transcriptionResultToSegments = (transcriptionSegments) => {
  return (transcriptionSegments || []).map((segment, index) => {
    const speaker = segment.speaker || 'Speaker 1'
    return {
      id: `batch-seg-${index}`,
      speaker,
      speakerId: toSpeakerId(speaker),
      text: segment.text || '',
      startTime: (segment.start || 0) * 1000,
      endTime: (segment.end || 0) * 1000,
      startTimestamp: Date.now() + (segment.start || 0) * 1000,
      endTimestamp: Date.now() + (segment.end || 0) * 1000,
      whisperConfidence: 1.0,
    }
  })
}
