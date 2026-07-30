// Web Audio API Manager Hook
import { useRef, useCallback, useEffect } from 'react'
import { AudioFeatureExtractor, VoiceSignature, DiarizationEngine } from '../audio/AudioProcessor'
import { AUDIO_CONSTANTS } from '../constants'

export function useAudioEngine() {
  // Refs for high-frequency data (no re-renders)
  const audioContextRef = useRef(null)
  const analyserRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const processorRef = useRef(null)
  const extractorRef = useRef(null)
  const diarizationRef = useRef(null)
  const animationFrameRef = useRef(null)
  const isRecordingRef = useRef(false)
  const isEnrollingRef = useRef(false)
  const enrollmentDataRef = useRef([])
  const enrollmentStartRef = useRef(0)
  const enrollmentTargetRef = useRef(null)
  const autoDetectModeRef = useRef(false)
  
  // Audio buffers for visualization
  const timeDomainDataRef = useRef(new Float32Array(AUDIO_CONSTANTS.FFT_SIZE))
  const frequencyDataRef = useRef(new Uint8Array(AUDIO_CONSTANTS.FFT_SIZE))
  
  // Recording
  const mediaRecorderRef = useRef(null)
  const recordedChunksRef = useRef([])
  const audioBlobRef = useRef(null)
  
  // Callbacks (set by components)
  const onFeaturesRef = useRef(null)
  const onSegmentRef = useRef(null)
  const onEnrollmentProgressRef = useRef(null)
  const onEnrollmentCompleteRef = useRef(null)
  const onErrorRef = useRef(null)
  const onStateChangeRef = useRef(null)
  const onAudioDataRef = useRef(null) // For streaming transcription

  // Initialize Audio Context
  const initializeAudio = useCallback(async () => {
    try {
      if (audioContextRef.current) return true
      
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) {
        throw new Error('Web Audio API not supported')
      }
      
      audioContextRef.current = new AudioContext({ sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE })
      extractorRef.current = new AudioFeatureExtractor(
        audioContextRef.current.sampleRate,
        AUDIO_CONSTANTS.FFT_SIZE
      )
      
      // Resume if suspended (browser policy)
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume()
      }
      
      return true
    } catch (error) {
      console.error('Audio initialization failed:', error)
      onErrorRef.current?.(error.message)
      return false
    }
  }, [])

  // Start microphone
  const startMicrophone = useCallback(async () => {
    try {
      await initializeAudio()
      
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE,
          channelCount: 1
        }
      })
      
      mediaStreamRef.current = stream
      
      // Create analyser
      analyserRef.current = audioContextRef.current.createAnalyser()
      analyserRef.current.fftSize = AUDIO_CONSTANTS.FFT_SIZE
      analyserRef.current.smoothingTimeConstant = AUDIO_CONSTANTS.SMOOTHING_TIME_CONSTANT
      
      // Connect microphone to analyser
      const source = audioContextRef.current.createMediaStreamSource(stream)
      source.connect(analyserRef.current)
      
      // Create script processor for real-time analysis (deprecated but works)
      // Better: use AudioWorklet when available
      processorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1)
      processorRef.current.onaudioprocess = handleAudioProcess
      source.connect(processorRef.current)
      processorRef.current.connect(audioContextRef.current.destination)
      
      onStateChangeRef.current?.('ready')
      return true
    } catch (error) {
      console.error('Microphone access failed:', error)
      onErrorRef.current?.(error.message)
      return false
    }
  }, [initializeAudio])

  // Audio processing callback
  const handleAudioProcess = useCallback((event) => {
    if (!analyserRef.current || !extractorRef.current) return
    
    const inputBuffer = event.inputBuffer.getChannelData(0)
    
    // Send raw audio data for streaming transcription (convert to Int16)
    if (onAudioDataRef.current) {
      const int16Data = new Int16Array(inputBuffer.length)
      for (let i = 0; i < inputBuffer.length; i++) {
        const s = Math.max(-1, Math.min(1, inputBuffer[i]))
        int16Data[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
      }
      onAudioDataRef.current(int16Data)
    }
    
    // Get frequency data
    analyserRef.current.getFloatTimeDomainData(timeDomainDataRef.current)
    analyserRef.current.getByteFrequencyData(frequencyDataRef.current)
    
    // Convert frequency data to float
    const freqFloat = new Float32Array(frequencyDataRef.current.length)
    for (let i = 0; i < freqFloat.length; i++) {
      freqFloat[i] = frequencyDataRef.current[i] / 255
    }
    
    // Extract features
    const features = extractorRef.current.extractFeatures(timeDomainDataRef.current, freqFloat)
    
    // Handle enrollment
    if (isEnrollingRef.current) {
      const elapsed = features.timestamp - enrollmentStartRef.current
      const progress = Math.min(elapsed / AUDIO_CONSTANTS.ENROLLMENT_DURATION, 1)
      
      onEnrollmentProgressRef.current?.(progress)
      
      if (features.db > -50) { // Only enroll if there's voice activity
        enrollmentDataRef.current.push(features)
      }
      
      if (progress >= 1) {
        finishEnrollment()
      }
      return
    }
    
    // Regular diarization
    if (diarizationRef.current && isRecordingRef.current) {
      const result = diarizationRef.current.process(features)
      if (result.isNew) {
        onSegmentRef.current?.(result.segment)
      }
      onFeaturesRef.current?.(features, result.segment)
    } else if (!isRecordingRef.current) {
      // Still send features for visualization
      onFeaturesRef.current?.(features, null)
    }
  }, [])

  // Start enrollment for a speaker
  const startEnrollment = useCallback((signature) => {
    if (!audioContextRef.current) return false
    
    enrollmentDataRef.current = []
    enrollmentStartRef.current = performance.now()
    enrollmentTargetRef.current = signature
    isEnrollingRef.current = true
    onStateChangeRef.current?.('enrolling')
    return true
  }, [])

  // Finish enrollment
  const finishEnrollment = useCallback(() => {
    isEnrollingRef.current = false
    
    if (enrollmentDataRef.current.length > 0 && enrollmentTargetRef.current) {
      // Average the collected features
      const count = enrollmentDataRef.current.length
      const avg = {
        pitch: 0,
        spectralCentroid: 0,
        spectralRolloff: 0,
        frequencyBins: new Float32Array(32),
        db: 0,
        zcr: 0
      }
      
      for (const f of enrollmentDataRef.current) {
        avg.pitch += f.pitch
        avg.spectralCentroid += f.spectralCentroid
        avg.spectralRolloff += f.spectralRolloff
        avg.db += f.db
        avg.zcr += f.zcr
        for (let i = 0; i < 32; i++) {
          avg.frequencyBins[i] += f.frequencyBins[i]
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
      
      enrollmentTargetRef.current.addEnrollment(avg)
      onEnrollmentCompleteRef.current?.(enrollmentTargetRef.current)
    }
    
    enrollmentTargetRef.current = null
    onStateChangeRef.current?.('ready')
  }, [])

  // Start diarization recording
    const startRecording = useCallback((signatures, options = {}, autoDetectMode = false) => {
      if (!audioContextRef.current) return false

      autoDetectModeRef.current = autoDetectMode
      diarizationRef.current = new DiarizationEngine(signatures, options, autoDetectMode)
      isRecordingRef.current = true
      onStateChangeRef.current?.('recording')
      return true
    }, [])

  // Stop recording
  const stopRecording = useCallback(() => {
    isRecordingRef.current = false
    const segments = diarizationRef.current?.getSegments() || []
    onStateChangeRef.current?.('stopped')
    // Immediately transition to idle after a brief moment to ensure UI updates
    setTimeout(() => {
      onStateChangeRef.current?.('idle')
    }, 100)
    return segments
  }, [])

  // Start audio recording (MediaRecorder)
  const startAudioRecording = useCallback(async () => {
    if (!mediaStreamRef.current) return false
    
    try {
      recordedChunksRef.current = []
      mediaRecorderRef.current = new MediaRecorder(mediaStreamRef.current, {
        mimeType: 'audio/webm;codecs=opus'
      })
      
      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data)
      }
      
      mediaRecorderRef.current.onstop = () => {
        audioBlobRef.current = new Blob(recordedChunksRef.current, { type: 'audio/webm' })
      }
      
      mediaRecorderRef.current.start(100) // Collect every 100ms
      return true
    } catch (error) {
      console.error('Audio recording failed:', error)
      return false
    }
  }, [])

  // Stop audio recording
  const stopAudioRecording = useCallback(() => {
    return new Promise((resolve) => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = () => {
          resolve(audioBlobRef.current)
        }
        mediaRecorderRef.current.stop()
      } else {
        resolve(null)
      }
    })
  }, [])

  // Get recorded audio blob
  const getAudioBlob = useCallback(() => {
    return audioBlobRef.current
  }, [])

  // Create audio URL for playback
  const createAudioUrl = useCallback(() => {
    if (!audioBlobRef.current) return null
    return URL.createObjectURL(audioBlobRef.current)
  }, [])

  // Update diarization options
  const updateDiarizationOptions = useCallback((options) => {
    diarizationRef.current?.setOptions(options)
  }, [])

  // Update signatures
  const updateSignatures = useCallback((signatures) => {
    diarizationRef.current?.setSignatures(signatures)
  }, [])

  // Get current visualization data
  const getVisualizationData = useCallback(() => {
    return {
      timeDomain: new Float32Array(timeDomainDataRef.current),
      frequency: new Uint8Array(frequencyDataRef.current)
    }
  }, [])

  // Get share of voice
  const getShareOfVoice = useCallback(() => {
    return diarizationRef.current?.getShareOfVoice() || { percentages: {}, totalDuration: 0 }
  }, [])

  // Get auto-detected speakers (for post-recording identification)
  const getAutoSpeakers = useCallback(() => {
    return diarizationRef.current?.getAutoSpeakers?.() || []
  }, [])

  // Get all segments
  const getSegments = useCallback(() => {
    return diarizationRef.current?.getSegments() || []
  }, [])

  // Cleanup
  const cleanup = useCallback(() => {
    isRecordingRef.current = false
    isEnrollingRef.current = false
    
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }
    
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }
    
    if (analyserRef.current) {
      analyserRef.current.disconnect()
      analyserRef.current = null
    }
    
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop())
      mediaStreamRef.current = null
    }
    
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close()
      audioContextRef.current = null
    }
    
    if (mediaRecorderRef.current) {
          mediaRecorderRef.current = null
        }

        recordedChunksRef.current = []
        audioBlobRef.current = null
      }, [])

      // Stop microphone (stop media stream tracks but keep audio context for potential restart)
      const stopMicrophone = useCallback(() => {
        if (processorRef.current) {
          processorRef.current.disconnect()
          processorRef.current.onaudioprocess = null
          processorRef.current = null
        }
        if (analyserRef.current) {
          analyserRef.current.disconnect()
          analyserRef.current = null
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach(track => track.stop())
          mediaStreamRef.current = null
        }
        // Note: We keep audioContext alive to allow quick restart
        // Use cleanup() to fully dispose
      }, [])

      // Set callbacks
  const setCallbacks = useCallback((callbacks) => {
    if (callbacks.onFeatures) onFeaturesRef.current = callbacks.onFeatures
    if (callbacks.onSegment) onSegmentRef.current = callbacks.onSegment
    if (callbacks.onEnrollmentProgress) onEnrollmentProgressRef.current = callbacks.onEnrollmentProgress
    if (callbacks.onEnrollmentComplete) onEnrollmentCompleteRef.current = callbacks.onEnrollmentComplete
    if (callbacks.onError) onErrorRef.current = callbacks.onError
    if (callbacks.onStateChange) onStateChangeRef.current = callbacks.onStateChange
    if (callbacks.onAudioData) onAudioDataRef.current = callbacks.onAudioData
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => cleanup()
  }, [cleanup])

  return {
    // State
    audioContext: audioContextRef.current,
    isRecording: isRecordingRef,
    isEnrolling: isEnrollingRef,
    
    // Actions
    initializeAudio,
    startMicrophone,
    stopMicrophone,
    startEnrollment,
    startRecording,
    stopRecording,
    startAudioRecording,
    stopAudioRecording,
    getAudioBlob,
    createAudioUrl,
    updateDiarizationOptions,
    updateSignatures,
    getVisualizationData,
    getShareOfVoice,
    getAutoSpeakers,
    getSegments,
    cleanup,
    setCallbacks
  }
}