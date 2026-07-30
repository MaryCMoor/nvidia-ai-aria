// Whisper Transcription Hook
// Integrates speech-to-text into the voice-analyzer workflow
// Supports both batch (post-recording) and streaming (real-time) modes

import { useState, useCallback, useRef, useEffect } from 'react'
import { 
  transcribeAudio, 
  transcribeChunk, 
  createStreamingTranscription,
  checkHealth 
} from '../utils/whisperService'

/**
 * @typedef {Object} WhisperState
 * @property {'idle' | 'loading' | 'transcribing' | 'streaming' | 'done' | 'error'} status
 * @property {string} text
 * @property {TranscriptionSegment[]} segments
 * @property {string} error
 * @property {boolean} modelLoaded
 */

/**
 * @typedef {Object} StreamingCallbacks
 * @property {function(string, boolean, number, number): void} onPartialResult - Called with (text, isFinal, start, end)
 * @property {function(): void} onStreamStart
 * @property {function(): void} onStreamEnd
 */

/**
 * Hook for Whisper transcription
 * @param {Object} options
 * @param {boolean} options.streaming - Enable real-time streaming transcription
 * @param {StreamingCallbacks} options.callbacks - Callbacks for streaming mode
 * @returns {WhisperState & {transcribe: Function, startStreaming: Function, stopStreaming: Function, sendAudio: Function, checkModel: Function}}
 */
export function useWhisperTranscription(options = {}) {
  const { streaming = false, callbacks = {} } = options
  
  const [status, setStatus] = useState('idle')
  const [text, setText] = useState('')
  const [segments, setSegments] = useState([])
  const [error, setError] = useState(null)
  const [modelLoaded, setModelLoaded] = useState(false)

  const streamingControllerRef = useRef(null)
  const accumulatedTextRef = useRef('')
  const segmentMapRef = useRef(new Map()) // Track segments by time range for merging

  // Check model health on mount
  useEffect(() => {
    checkHealth()
      .then(({ model_loaded }) => setModelLoaded(model_loaded))
      .catch(() => setModelLoaded(false))
  }, [])

  // Batch transcription (existing functionality)
  const transcribe = useCallback(async (audioBlob) => {
    if (!audioBlob) {
      setError('No audio provided')
      return
    }

    setStatus('transcribing')
    setError(null)

    try {
      const result = await transcribeAudio(audioBlob, { language: 'en' })
      setSegments(result.segments)
      setText(result.text)
      setStatus('done')
      return result
    } catch (err) {
      const msg = err.message || 'Transcription failed'
      setError(msg)
      setStatus('error')
      throw err
    }
  }, [])

  // Streaming transcription
  const startStreaming = useCallback(() => {
    if (streamingControllerRef.current?.isConnected) {
      return // Already streaming
    }

    accumulatedTextRef.current = ''
    segmentMapRef.current.clear()
    setStatus('streaming')
    setError(null)
    setText('')
    setSegments([])

    const controller = createStreamingTranscription({
      language: 'en',
      onOpen: () => {
        callbacks.onStreamStart?.()
      },
      onTranscription: (chunk) => {
        const { text: chunkText, is_final, start, end } = chunk
        
        if (is_final) {
          // Final segment - add to segments list
          const newSegment = { start, end, text: chunkText, confidence: null, is_final: true }
          setSegments(prev => [...prev, newSegment])
          accumulatedTextRef.current += (accumulatedTextRef.current ? ' ' : '') + chunkText
          setText(accumulatedTextRef.current)
          callbacks.onPartialResult?.(chunkText, true, start, end)
        } else {
          // Partial/interim result - update last segment or show as pending
          callbacks.onPartialResult?.(chunkText, false, start, end)
        }
      },
      onError: (err) => {
        setError(err)
        setStatus('error')
      },
      onClose: () => {
        callbacks.onStreamEnd?.()
        if (status === 'streaming') {
          setStatus('done')
        }
      },
    })

    streamingControllerRef.current = controller
  }, [streaming, callbacks, status])

  const stopStreaming = useCallback(() => {
    if (streamingControllerRef.current) {
      streamingControllerRef.current.finalize()
      streamingControllerRef.current.close()
      streamingControllerRef.current = null
    }
  }, [])

  const sendAudio = useCallback((audioData) => {
    if (streamingControllerRef.current) {
      return streamingControllerRef.current.sendAudio(audioData)
    }
    return false
  }, [])

  const checkModel = useCallback(async () => {
    setStatus('loading')
    try {
      const { model_loaded } = await checkHealth()
      setModelLoaded(model_loaded)
      setStatus(model_loaded ? 'idle' : 'error')
      if (!model_loaded) setError('Whisper model not loaded')
      return model_loaded
    } catch (err) {
      setModelLoaded(false)
      setStatus('error')
      setError('Failed to connect to Whisper API')
      return false
    }
  }, [])

  const reset = useCallback(() => {
    stopStreaming()
    setStatus('idle')
    setText('')
    setSegments([])
    setError(null)
    accumulatedTextRef.current = ''
    segmentMapRef.current.clear()
  }, [stopStreaming])

  return {
    // State
    status,
    text,
    segments,
    error,
    modelLoaded,
    
    // Actions
    transcribe,
    startStreaming,
    stopStreaming,
    sendAudio,
    checkModel,
    reset,
  }
}

export default useWhisperTranscription