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
 * Hook for Whisper transcription
 * @param {Object} options
 * @param {boolean} options.streaming - Enable real-time streaming transcription
 * @param {Object} options.callbacks - {onStreamStart, onStreamEnd, onTranscript}
 * @returns {Object} state and actions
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
  const transcriptSegmentsRef = useRef([]) // Whisper transcript segments
  const partialTextRef = useRef('') // Current partial (not yet final)

  // Keep callbacks in a ref so we don't recreate the controller on every render
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks

  // Diarization results ref — accessible from App.jsx after streaming stops
  const diarizationRef = useRef(null)

  // Check model health on mount
  useEffect(() => {
    checkHealth()
      .then(({ model_loaded }) => setModelLoaded(model_loaded))
      .catch(() => setModelLoaded(false))
  }, [])

  // Batch transcription (post-recording)
  const transcribe = useCallback(async (audioBlob) => {
    if (!audioBlob) {
      setError('No audio provided')
      return null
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
      console.log('[Whisper] Already streaming, skipping')
      return
    }

    // Reset state
    accumulatedTextRef.current = ''
    partialTextRef.current = ''
    transcriptSegmentsRef.current = []
    setStatus('streaming')
    setError(null)
    setText('')
    setSegments([])

    const controller = createStreamingTranscription({
      language: 'en',
      onOpen: () => {
        console.log('[Whisper] Stream opened')
        callbacksRef.current.onStreamStart?.()
      },
      onTranscription: (chunk) => {
        const { text: chunkText, is_final, start, end, speaker } = chunk

        if (is_final) {
          // Final segment — add to accumulated list
          const seg = { start, end, text: chunkText, is_final: true }
          transcriptSegmentsRef.current = [...transcriptSegmentsRef.current, seg]
          setSegments([...transcriptSegmentsRef.current])

          accumulatedTextRef.current += (accumulatedTextRef.current ? ' ' : '') + chunkText
          partialTextRef.current = ''
          setText(accumulatedTextRef.current)

          // Notify App.jsx with the final transcript (include speaker)
          callbacksRef.current.onTranscript?.(chunkText, true, start, end, speaker || 'Speaker 1')
        } else {
          // Partial — update the text shown to user in real-time
          partialTextRef.current = chunkText
          const displayText = accumulatedTextRef.current
            ? accumulatedTextRef.current + ' ' + chunkText
            : chunkText
          setText(displayText)

          // Notify App.jsx with the partial transcript (include speaker)
          callbacksRef.current.onTranscript?.(chunkText, false, start, end, speaker || 'Speaker 1')
        }
      },
      onDiarization: (segments, numSpeakers) => {
        console.log('[Whisper] Diarization results:', segments?.length, 'turns,', numSpeakers, 'speakers')
        diarizationRef.current = { segments, numSpeakers }
        callbacksRef.current.onDiarization?.(segments, numSpeakers)
      },
      onError: (err) => {
        console.error('[Whisper] Stream error:', err)
        setError(err)
        setStatus('error')
        callbacksRef.current.onStreamEnd?.()
      },
      onClose: (code, reason) => {
        console.log(`[Whisper] Stream closed: code=${code} reason=${reason}`)
        // If we had accumulated text, mark as done
        if (accumulatedTextRef.current) {
          setStatus('done')
        } else {
          setStatus('idle')
        }
        callbacksRef.current.onStreamEnd?.()
      },
    })

    streamingControllerRef.current = controller
  }, [streaming])

  const stopStreaming = useCallback(() => {
    return new Promise((resolve) => {
      if (streamingControllerRef.current) {
        const controller = streamingControllerRef.current
        controller.finalize()
        // Give the server time to process remaining audio and emit final text/diarization, then close.
        setTimeout(() => {
          if (streamingControllerRef.current === controller) {
            controller.close()
            streamingControllerRef.current = null
          }
          resolve()
        }, 3000)
      } else {
        resolve()
      }
    })
  }, [])

  const sendAudio = useCallback((audioData, sampleRate) => {
    if (streamingControllerRef.current) {
      return streamingControllerRef.current.sendAudio(audioData, sampleRate)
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
    if (streamingControllerRef.current) {
      streamingControllerRef.current.close()
      streamingControllerRef.current = null
    }
    setStatus('idle')
    setText('')
    setSegments([])
    setError(null)
    accumulatedTextRef.current = ''
    partialTextRef.current = ''
    transcriptSegmentsRef.current = []
  }, [])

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

    // Refs
    diarizationRef,
  }
}

export default useWhisperTranscription
