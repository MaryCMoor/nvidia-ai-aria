// Whisper Transcription Service
// Calls the FastAPI backend for speech-to-text (REST + WebSocket streaming)

// Use relative URLs — Vite dev server proxies /health, /transcribe, /ws to the backend.
// This avoids mixed-content (HTTPS page → HTTP API) and CORS issues.
// In production, set VITE_WHISPER_API_URL / VITE_WHISPER_WS_URL to the backend URL.
const API_BASE = import.meta.env.VITE_WHISPER_API_URL || ''
const WS_BASE = import.meta.env.VITE_WHISPER_WS_URL || ''

/**
 * Transcribe audio file via REST API (batch)
 * @param {Blob} audioBlob
 * @param {Object} options
 * @returns {Promise<TranscriptionResponse>}
 */
export async function transcribeAudio(audioBlob, options = {}) {
  const formData = new FormData()
  const fileName = audioBlob?.type?.includes('webm') ? 'audio.webm'
    : audioBlob?.type?.includes('mpeg') ? 'audio.mp3'
    : audioBlob?.type?.includes('mp4') ? 'audio.mp4'
    : 'audio.wav'
  formData.append('file', audioBlob, fileName)
  formData.append('language', options.language || 'en')
  formData.append('task', options.task || 'transcribe')
  formData.append('vad_filter', String(options.vad_filter ?? true))
  formData.append('word_timestamps', String(options.word_timestamps ?? false))

  const response = await fetch(`${API_BASE}/transcribe`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Transcription failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  return response.json()
}

/**
 * Transcribe short audio chunk via REST API
 */
export async function transcribeChunk(audioBlob, options = {}) {
  const formData = new FormData()
  formData.append('file', audioBlob, 'chunk.wav')
  formData.append('language', options.language || 'en')
  formData.append('task', options.task || 'transcribe')

  const response = await fetch(`${API_BASE}/transcribe-chunk`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Transcription failed' }))
    throw new Error(error.detail || `HTTP ${response.status}`)
  }

  return response.json()
}

/**
 * Create WebSocket connection for real-time streaming transcription
 * @param {Object} options
 * @param {function(Object): void} options.onTranscription - Callback for each transcription chunk {text, is_final, start, end, language}
 * @param {function(string): void} [options.onError] - Error callback
 * @param {function(): void} [options.onOpen] - Connection open callback
 * @param {function(number, string): void} [options.onClose] - Close callback (code, reason)
 * @param {string} [options.language] - Language code
 * @returns {Object} WebSocket controller
 */
export function createStreamingTranscription(options) {
  const {
    onTranscription,
    onError,
    onOpen,
    onClose,
    onDiarization,
    language = 'en',
  } = options

  let ws = null
  let isConnected = false
  let intentionallyClosed = false

  function connect() {
    intentionallyClosed = false
    const langParam = language && language !== 'null' ? `?language=${language}` : ''
    // When WS_BASE is empty, use same host as page with ws:// or wss:// to match page protocol
    let wsUrl
    if (WS_BASE) {
      wsUrl = `${WS_BASE}/ws/transcribe${langParam}`
    } else {
      // Use page hostname with matching protocol (wss for HTTPS, ws for HTTP)
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      wsUrl = `${proto}//${window.location.host}/ws/transcribe${langParam}`
    }
    console.log(`[Whisper] Connecting to WebSocket: ${wsUrl}`)

    ws = new WebSocket(wsUrl)
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      isConnected = true
      console.log('[Whisper] WebSocket connected')
      onOpen?.()
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        console.log('[Whisper] WS message:', data.type, data.text || data.num_speakers || '')

        if (data.type === 'transcription') {
          onTranscription({
            text: data.text,
            is_final: data.is_final,
            start: data.start,
            end: data.end,
            language: data.language,
            speaker: data.speaker || 'Speaker 1',
          })
        } else if (data.type === 'diarization') {
          // Full diarization results from the server
          console.log('[Whisper] Diarization received:', data.segments?.length, 'turns,', data.num_speakers, 'speakers')
          onDiarization?.(data.segments, data.num_speakers)
        } else if (data.type === 'done') {
          console.log('[Whisper] Stream done')
        } else if (data.type === 'error') {
          console.error('[Whisper] Server error:', data.message)
          onError?.(data.message)
        }
      } catch (e) {
        console.error('[Whisper] Failed to parse WS message:', e, event.data)
      }
    }

    ws.onerror = (event) => {
      console.error('[Whisper] WebSocket error event:', event)
      onError?.('WebSocket connection error')
    }

    ws.onclose = (event) => {
      isConnected = false
      console.log(`[Whisper] WebSocket closed: code=${event.code}, reason="${event.reason}", wasClean=${event.wasClean}`)
      onClose?.(event.code, event.reason)

      // Only auto-reconnect if it wasn't an intentional close
      if (!intentionallyClosed && event.code !== 1000) {
        console.log('[Whisper] Unexpected close, will not auto-reconnect (set intentionallyClosed to prevent this)')
      }
    }
  }

  connect()

  return {
    /**
     * Send raw PCM audio data, resampling from inputSampleRate to 16kHz
     * @param {ArrayBuffer|Float32Array|Int16Array} audioData
     * @param {number} [inputSampleRate=48000] - Sample rate of input audio
     */
    sendAudio(audioData, inputSampleRate = 48000) {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false

      // Convert to Float32Array
      let float32Data
      if (audioData instanceof Float32Array) {
        float32Data = audioData
      } else if (audioData instanceof Int16Array) {
        float32Data = new Float32Array(audioData.length)
        for (let i = 0; i < audioData.length; i++) {
          float32Data[i] = audioData[i] / 32768
        }
      } else if (audioData instanceof ArrayBuffer) {
        const int16 = new Int16Array(audioData)
        float32Data = new Float32Array(int16.length)
        for (let i = 0; i < int16.length; i++) {
          float32Data[i] = int16[i] / 32768
        }
      } else {
        console.warn('[Whisper] Unsupported audio data type:', typeof audioData)
        return false
      }

      // Resample from inputSampleRate to 16000 Hz
      let processedData = float32Data
      if (inputSampleRate !== 16000) {
        const ratio = 16000 / inputSampleRate
        const outputLength = Math.round(float32Data.length * ratio)
        processedData = new Float32Array(outputLength)
        for (let i = 0; i < outputLength; i++) {
          const srcIndex = i / ratio
          const srcIndexFloor = Math.floor(srcIndex)
          const srcIndexCeil = Math.min(srcIndexFloor + 1, float32Data.length - 1)
          const frac = srcIndex - srcIndexFloor
          processedData[i] = float32Data[srcIndexFloor] * (1 - frac) + float32Data[srcIndexCeil] * frac
        }
      }

      // Convert float32 [-1, 1] to int16 PCM
      const buffer = new Int16Array(processedData.length)
      for (let i = 0; i < processedData.length; i++) {
        const s = Math.max(-1, Math.min(1, processedData[i]))
        buffer[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
      }
      ws.send(buffer.buffer)
      return true
    },

    /**
     * Send configuration update
     */
    sendConfig(config) {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false
      ws.send(JSON.stringify({ type: 'config', ...config }))
      return true
    },

    /**
     * Signal end of stream, process remaining buffer
     */
    finalize() {
      if (!isConnected || ws?.readyState !== WebSocket.OPEN) return false
      ws.send(JSON.stringify({ type: 'finalize' }))
      return true
    },

    /**
     * Close the connection (intentional — no auto-reconnect)
     */
    close() {
      intentionallyClosed = true
      if (ws) {
        ws.close(1000, 'Client closed')
        ws = null
      }
      isConnected = false
    },

    get isConnected() {
      return isConnected
    },
  }
}

/**
 * Health check
 */
export async function checkHealth() {
  const response = await fetch(`${API_BASE}/health`)
  return response.json()
}

export default {
  transcribeAudio,
  transcribeChunk,
  createStreamingTranscription,
  checkHealth,
}
