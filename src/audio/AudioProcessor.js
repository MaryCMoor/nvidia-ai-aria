// Audio Feature Extraction Utilities
// All processing done client-side with Web Audio API

export class AudioFeatureExtractor {
  constructor(sampleRate = 48000, fftSize = 2048) {
    this.sampleRate = sampleRate
    this.fftSize = fftSize
    this.bufferSize = fftSize
  }

  // Autocorrelation-based pitch detection
  detectPitch(audioBuffer) {
    const data = audioBuffer
    const minPeriod = Math.floor(this.sampleRate / 500) // 500 Hz max
    const maxPeriod = Math.floor(this.sampleRate / 50)  // 50 Hz min
    
    let bestPeriod = 0
    let bestCorrelation = 0
    
    // Normalize
    let sum = 0
    for (let i = 0; i < data.length; i++) sum += data[i]
    const mean = sum / data.length
    
    const normalized = new Float32Array(data.length)
    for (let i = 0; i < data.length; i++) {
      normalized[i] = data[i] - mean
    }
    
    // Autocorrelation
    for (let period = minPeriod; period <= maxPeriod; period++) {
      let correlation = 0
      let count = 0
      
      for (let i = 0; i < data.length - period; i++) {
        correlation += normalized[i] * normalized[i + period]
        count++
      }
      
      correlation = correlation / count
      
      if (correlation > bestCorrelation) {
        bestCorrelation = correlation
        bestPeriod = period
      }
    }
    
    if (bestCorrelation < 0.3 || bestPeriod === 0) {
      return { pitch: 0, confidence: 0 }
    }
    
    const pitch = this.sampleRate / bestPeriod
    return { pitch, confidence: bestCorrelation }
  }

  // Spectral Centroid - brightness of sound
  computeSpectralCentroid(frequencyData, binWidth) {
    let weightedSum = 0
    let magnitudeSum = 0
    
    for (let i = 0; i < frequencyData.length; i++) {
      const magnitude = frequencyData[i]
      const frequency = i * binWidth
      weightedSum += frequency * magnitude
      magnitudeSum += magnitude
    }
    
    return magnitudeSum > 0 ? weightedSum / magnitudeSum : 0
  }

  // Spectral Rolloff - frequency below which 85% of energy is contained
  computeSpectralRolloff(frequencyData, binWidth, threshold = 0.85) {
    let totalEnergy = 0
    for (let i = 0; i < frequencyData.length; i++) {
      totalEnergy += frequencyData[i]
    }
    
    const targetEnergy = totalEnergy * threshold
    let cumulativeEnergy = 0
    
    for (let i = 0; i < frequencyData.length; i++) {
      cumulativeEnergy += frequencyData[i]
      if (cumulativeEnergy >= targetEnergy) {
        return i * binWidth
      }
    }
    
    return frequencyData.length * binWidth
  }

  // Frequency Energy Bins - timbre fingerprint
  computeFrequencyBins(frequencyData, numBins = 32) {
    const bins = new Float32Array(numBins)
    const binWidth = frequencyData.length / numBins
    
    for (let i = 0; i < frequencyData.length; i++) {
      const binIndex = Math.min(Math.floor(i / binWidth), numBins - 1)
      bins[binIndex] += frequencyData[i]
    }
    
    // Normalize
    const maxBin = Math.max(...bins)
    if (maxBin > 0) {
      for (let i = 0; i < numBins; i++) {
        bins[i] = bins[i] / maxBin
      }
    }
    
    return bins
  }

  // RMS Energy - volume level
  computeRMS(audioBuffer) {
    let sum = 0
    for (let i = 0; i < audioBuffer.length; i++) {
      sum += audioBuffer[i] * audioBuffer[i]
    }
    return Math.sqrt(sum / audioBuffer.length)
  }

  // Zero Crossing Rate - noisiness indicator
  computeZCR(audioBuffer) {
    let crossings = 0
    for (let i = 1; i < audioBuffer.length; i++) {
      if ((audioBuffer[i] >= 0) !== (audioBuffer[i - 1] >= 0)) {
        crossings++
      }
    }
    return crossings / audioBuffer.length
  }

  // Extract all features from time-domain and frequency-domain data
  extractFeatures(timeDomainData, frequencyData) {
    const binWidth = this.sampleRate / this.fftSize
    
    const pitchResult = this.detectPitch(timeDomainData)
    const centroid = this.computeSpectralCentroid(frequencyData, binWidth)
    const rolloff = this.computeSpectralRolloff(frequencyData, binWidth)
    const bins = this.computeFrequencyBins(frequencyData, 32)
    const rms = this.computeRMS(timeDomainData)
    const zcr = this.computeZCR(timeDomainData)
    
    // Convert RMS to dB
    const db = rms > 0 ? 20 * Math.log10(rms) : -100
    
    return {
      pitch: pitchResult.pitch,
      pitchConfidence: pitchResult.confidence,
      spectralCentroid: centroid,
      spectralRolloff: rolloff,
      frequencyBins: bins,
      rms,
      db,
      zcr,
      timestamp: performance.now()
    }
  }
}

// Voice Signature - stores enrolled speaker characteristics
export class VoiceSignature {
  constructor(name, role = '', color = '#4f46e5') {
    this.id = crypto.randomUUID()
    this.name = name
    this.role = role
    this.color = color
    this.enrollments = [] // Array of feature vectors
    this.averagedSignature = null
    this.createdAt = Date.now()
    this.updatedAt = Date.now()
  }

  addEnrollment(features) {
    this.enrollments.push({
      ...features,
      timestamp: Date.now()
    })
    this.updateAveragedSignature()
  }

  updateAveragedSignature() {
    if (this.enrollments.length === 0) return
    
    const count = this.enrollments.length
    const avg = {
      pitch: 0,
      spectralCentroid: 0,
      spectralRolloff: 0,
      frequencyBins: new Float32Array(32),
      db: 0,
      zcr: 0
    }
    
    for (const e of this.enrollments) {
      avg.pitch += e.pitch
      avg.spectralCentroid += e.spectralCentroid
      avg.spectralRolloff += e.spectralRolloff
      avg.db += e.db
      avg.zcr += e.zcr
      if (e.frequencyBins) {
        for (let i = 0; i < 32; i++) {
          avg.frequencyBins[i] += e.frequencyBins[i]
        }
      }
    }
    
    avg.pitch /= count
    avg.spectralCentroid /= count
    avg.spectralRolloff /= count
    avg.db /= count
    avg.zcr /= count
    for (let i = 0; i < 32; i++) {
      avg.frequencyBins[i] /= count
    }
    
    this.averagedSignature = avg
    this.updatedAt = Date.now()
  }

  // Compare features against this signature
  compare(features, weights = { pitch: 0.3, timbre: 0.7 }) {
    if (!this.averagedSignature) return { match: false, distance: Infinity, confidence: 0 }
    
    const sig = this.averagedSignature
    
    // Pitch distance (normalized)
    const pitchDiff = Math.abs(features.pitch - sig.pitch) / 500
    const pitchScore = Math.max(0, 1 - pitchDiff)
    
    // Timbre distance (cosine similarity on frequency bins)
    let dotProduct = 0
    let magA = 0
    let magB = 0
    for (let i = 0; i < 32; i++) {
      const a = features.frequencyBins[i] || 0
      const b = sig.frequencyBins[i] || 0
      dotProduct += a * b
      magA += a * a
      magB += b * b
    }
    const timbreScore = (magA > 0 && magB > 0) ? dotProduct / (Math.sqrt(magA) * Math.sqrt(magB)) : 0
    
    // Spectral centroid distance
    const centroidDiff = Math.abs(features.spectralCentroid - sig.spectralCentroid) / 8000
    const centroidScore = Math.max(0, 1 - centroidDiff)
    
    // Weighted combined score
    const combinedScore = weights.pitch * pitchScore + weights.timbre * (timbreScore * 0.7 + centroidScore * 0.3)
    
    return {
      match: combinedScore > 0.5,
      distance: 1 - combinedScore,
      confidence: combinedScore,
      breakdown: {
        pitch: pitchScore,
        timbre: timbreScore,
        centroid: centroidScore
      }
    }
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      role: this.role,
      color: this.color,
      enrollments: this.enrollments.map(e => ({
        pitch: e.pitch,
        spectralCentroid: e.spectralCentroid,
        spectralRolloff: e.spectralRolloff,
        frequencyBins: Array.from(e.frequencyBins),
        db: e.db,
        zcr: e.zcr,
        timestamp: e.timestamp
      })),
      averagedSignature: this.averagedSignature ? {
        pitch: this.averagedSignature.pitch,
        spectralCentroid: this.averagedSignature.spectralCentroid,
        spectralRolloff: this.averagedSignature.spectralRolloff,
        frequencyBins: Array.from(this.averagedSignature.frequencyBins),
        db: this.averagedSignature.db,
        zcr: this.averagedSignature.zcr
      } : null,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    }
  }

  static fromJSON(data) {
    const sig = new VoiceSignature(data.name, data.role, data.color)
    sig.id = data.id
    sig.enrollments = data.enrollments.map(e => ({
      ...e,
      frequencyBins: new Float32Array(e.frequencyBins)
    }))
    if (data.averagedSignature) {
      sig.averagedSignature = {
        ...data.averagedSignature,
        frequencyBins: new Float32Array(data.averagedSignature.frequencyBins)
      }
    }
    sig.createdAt = data.createdAt
    sig.updatedAt = data.updatedAt
    return sig
  }
}

// Diarization Engine - matches live audio to enrolled speakers
export class DiarizationEngine {
  constructor(signatures = [], options = {}) {
    this.signatures = signatures
    this.noiseGateDb = options.noiseGateDb || -50
    this.identificationThreshold = options.identificationThreshold || 0.65
    this.weights = options.weights || { pitch: 0.3, timbre: 0.7 }
    this.minSegmentDuration = 500 // ms
    this.lastSpeaker = null
    this.lastSpeakerStartTime = 0
    this.segments = []
    this.currentSegment = null
    
    // Auto-detect mode (clustering without pre-enrolled signatures)
    this.autoDetectMode = options.autoDetectMode || false
    this.autoSpeakers = new Map() // clusterId -> { features: [], color, segmentCount }
    this.maxAutoSpeakers = options.maxAutoSpeakers || 8
    this.clusterThreshold = options.clusterThreshold || 0.75 // similarity threshold for clustering
  }

  setSignatures(signatures) {
    this.signatures = signatures
  }

  setOptions(options) {
    if (options.noiseGateDb !== undefined) this.noiseGateDb = options.noiseGateDb
    if (options.identificationThreshold !== undefined) this.identificationThreshold = options.identificationThreshold
    if (options.weights !== undefined) this.weights = options.weights
    if (options.autoDetectMode !== undefined) this.autoDetectMode = options.autoDetectMode
    if (options.clusterThreshold !== undefined) this.clusterThreshold = options.clusterThreshold
    if (options.maxAutoSpeakers !== undefined) this.maxAutoSpeakers = options.maxAutoSpeakers
  }

  // Compute cosine similarity between two feature vectors
  cosineSimilarity(binsA, binsB) {
    let dotProduct = 0
    let magA = 0
    let magB = 0
    for (let i = 0; i < 32; i++) {
      const a = binsA[i] || 0
      const b = binsB[i] || 0
      dotProduct += a * b
      magA += a * a
      magB += b * b
    }
    return (magA > 0 && magB > 0) ? dotProduct / (Math.sqrt(magA) * Math.sqrt(magB)) : 0
  }

  // Find or create auto-detected speaker cluster
  findOrCreateAutoSpeaker(features) {
    if (!features.frequencyBins) return null
    
    const bins = features.frequencyBins
    let bestClusterId = null
    let bestSimilarity = 0
    
    // Find best matching existing cluster
    for (const [clusterId, cluster] of this.autoSpeakers) {
      const similarity = this.cosineSimilarity(bins, cluster.avgBins)
      if (similarity > bestSimilarity && similarity >= this.clusterThreshold) {
        bestSimilarity = similarity
        bestClusterId = clusterId
      }
    }
    
    if (bestClusterId) {
      // Update cluster average
      const cluster = this.autoSpeakers.get(bestClusterId)
      cluster.features.push(bins)
      cluster.segmentCount++
      
      // Recalculate average bins
      const newAvg = new Float32Array(32)
      for (const f of cluster.features) {
        for (let i = 0; i < 32; i++) {
          newAvg[i] += f[i]
        }
      }
      for (let i = 0; i < 32; i++) {
        newAvg[i] /= cluster.features.length
      }
      cluster.avgBins = newAvg
      
      return { clusterId: bestClusterId, isNew: false }
    }
    
    // Create new cluster if under limit
    if (this.autoSpeakers.size < this.maxAutoSpeakers) {
      const clusterId = `auto_${this.autoSpeakers.size + 1}`
      const colors = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6']
      this.autoSpeakers.set(clusterId, {
        features: [bins],
        avgBins: bins.slice(),
        color: colors[this.autoSpeakers.size % colors.length],
        segmentCount: 1
      })
      return { clusterId, isNew: true }
    }
    
    // At max speakers, find closest anyway
    let closestClusterId = null
    let closestSimilarity = 0
    for (const [clusterId, cluster] of this.autoSpeakers) {
      const similarity = this.cosineSimilarity(bins, cluster.avgBins)
      if (similarity > closestSimilarity) {
        closestSimilarity = similarity
        closestClusterId = clusterId
      }
    }
    
    if (closestClusterId) {
      const cluster = this.autoSpeakers.get(closestClusterId)
      cluster.features.push(bins)
      cluster.segmentCount++
      // Update average
      const newAvg = new Float32Array(32)
      for (const f of cluster.features) {
        for (let i = 0; i < 32; i++) {
          newAvg[i] += f[i]
        }
      }
      for (let i = 0; i < 32; i++) {
        newAvg[i] /= cluster.features.length
      }
      cluster.avgBins = newAvg
      return { clusterId: closestClusterId, isNew: false }
    }
    
    return null
  }

  process(features) {
    const isSilence = features.db < this.noiseGateDb
    
    if (isSilence) {
      return this.finalizeSegment('Silence', features, { isSilence: true })
    }
    
    let speakerName, speakerColor, speakerId, confidence, isUnknown = false, isAutoDetected = false
    
    if (this.autoDetectMode) {
      // Auto-detect mode: cluster voices without pre-enrolled signatures
      const clusterResult = this.findOrCreateAutoSpeaker(features)
      if (clusterResult) {
        const cluster = this.autoSpeakers.get(clusterResult.clusterId)
        speakerName = `Speaker ${clusterResult.clusterId.split('_')[1]}`
        speakerColor = cluster.color
        speakerId = clusterResult.clusterId
        confidence = clusterResult.isNew ? 0.8 : 0.9
        isAutoDetected = true
      } else {
        speakerName = 'Unknown Speaker'
        speakerColor = '#64748b'
        speakerId = 'unknown'
        confidence = 0
        isUnknown = true
      }
    } else {
      // Normal mode: match against enrolled signatures
      let bestMatch = null
      let bestScore = -1
      let bestSpeaker = null
      
      for (const sig of this.signatures) {
        const result = sig.compare(features, this.weights)
        if (result.confidence > bestScore) {
          bestScore = result.confidence
          bestMatch = result
          bestSpeaker = sig
        }
      }
      
      const isMatch = bestMatch && bestMatch.confidence >= this.identificationThreshold
      speakerName = isMatch ? bestSpeaker.name : 'Unknown Speaker'
      speakerColor = isMatch ? bestSpeaker.color : '#64748b'
      speakerId = isMatch ? bestSpeaker.id : 'unknown'
      confidence = bestMatch?.confidence || 0
      isUnknown = !isMatch
    }
    
    return this.finalizeSegment(speakerName, features, {
      speakerId,
      speakerColor,
      confidence,
      isUnknown,
      isSilence: false,
      isAutoDetected
    })
  }

  finalizeSegment(speakerName, features, metadata) {
    const now = features.timestamp
    
    // Check if same speaker as last segment
    if (this.currentSegment && this.currentSegment.speaker === speakerName) {
      // Extend current segment
      this.currentSegment.endTime = now
      this.currentSegment.endTimestamp = new Date(now).toISOString()
      this.currentSegment.features = features
      return { segment: this.currentSegment, isNew: false }
    }
    
    // Finalize previous segment if it exists and meets minimum duration
    if (this.currentSegment) {
      const duration = this.currentSegment.endTime - this.currentSegment.startTime
      if (duration >= this.minSegmentDuration) {
        this.segments.push({ ...this.currentSegment })
      }
    }
    
    // Start new segment
    this.currentSegment = {
      id: crypto.randomUUID(),
      speaker: speakerName,
      startTime: now,
      startTimestamp: new Date(now).toISOString(),
      endTime: now,
      endTimestamp: new Date(now).toISOString(),
      features,
      ...metadata
    }
    
    this.lastSpeaker = speakerName
    this.lastSpeakerStartTime = now
    
    return { segment: this.currentSegment, isNew: true }
  }

  getSegments() {
    // Include current segment if it meets minimum duration
    const segments = [...this.segments]
    if (this.currentSegment) {
      const duration = this.currentSegment.endTime - this.currentSegment.startTime
      if (duration >= this.minSegmentDuration) {
        segments.push({ ...this.currentSegment })
      }
    }
    return segments
  }

  getCurrentSegment() {
    return this.currentSegment
  }

  reset() {
    this.segments = []
    this.currentSegment = null
    this.lastSpeaker = null
    this.lastSpeakerStartTime = 0
    this.autoSpeakers.clear()
  }

  // Get auto-detected speakers as VoiceSignature-compatible objects
  getAutoSpeakers() {
    const speakers = []
    for (const [clusterId, cluster] of this.autoSpeakers) {
      if (cluster.features.length === 0) continue
      
      // Compute average features from all samples in cluster
      const avgBins = cluster.avgBins
      let avgPitch = 0, avgCentroid = 0, avgRolloff = 0, avgDb = 0, avgZcr = 0
      let pitchCount = 0
      
      for (const seg of this.segments) {
        if (seg.speakerId === clusterId && seg.features) {
          avgPitch += seg.features.pitch || 0
          avgCentroid += seg.features.spectralCentroid || 0
          avgRolloff += seg.features.spectralRolloff || 0
          avgDb += seg.features.db || 0
          avgZcr += seg.features.zcr || 0
          pitchCount++
        }
      }
      
      if (pitchCount > 0) {
        avgPitch /= pitchCount
        avgCentroid /= pitchCount
        avgRolloff /= pitchCount
        avgDb /= pitchCount
        avgZcr /= pitchCount
      }
      
      speakers.push({
        clusterId,
        name: `Speaker ${clusterId.split('_')[1]}`,
        color: cluster.color,
        segmentCount: cluster.segmentCount,
        avgFeatures: {
          pitch: avgPitch,
          spectralCentroid: avgCentroid,
          spectralRolloff: avgRolloff,
          frequencyBins: avgBins,
          db: avgDb,
          zcr: avgZcr
        }
      })
    }
    return speakers
  }

  // Convert auto-detected speakers to VoiceSignature objects for enrollment
  autoSpeakersToSignatures() {
    const signatures = []
    const autoSpeakers = this.getAutoSpeakers()
    
    for (const autoSpeaker of autoSpeakers) {
      const sig = new VoiceSignature(autoSpeaker.name, '', autoSpeaker.color)
      sig.id = autoSpeaker.clusterId
      
      // Create enrollments from segment features
      for (const seg of this.segments) {
        if (seg.speakerId === autoSpeaker.clusterId && seg.features) {
          sig.addEnrollment(seg.features)
        }
      }
      
      signatures.push(sig)
    }
    
    return signatures
  }

  // Calculate share of voice
  getShareOfVoice() {
    const segments = this.getSegments()
    const totalDuration = segments.reduce((sum, s) => sum + (s.endTime - s.startTime), 0)
    
    const speakerDurations = {}
    for (const seg of segments) {
      if (!speakerDurations[seg.speaker]) speakerDurations[seg.speaker] = 0
      speakerDurations[seg.speaker] += seg.endTime - seg.startTime
    }
    
    const result = {}
    for (const [speaker, duration] of Object.entries(speakerDurations)) {
      result[speaker] = totalDuration > 0 ? (duration / totalDuration) * 100 : 0
    }
    
    return { percentages: result, totalDuration }
  }
}