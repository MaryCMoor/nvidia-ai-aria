"""
FastAPI + WhisperX backend for voice-analyzer
Provides speech-to-text transcription endpoint with WebSocket streaming and speaker diarization
"""

import os
import tempfile
import logging
import asyncio
import json
import base64
import wave
import io
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional, List, AsyncGenerator

from fastapi import FastAPI, File, UploadFile, Form, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global model instances
whisper_model = None
align_model = None
align_metadata = None
diarize_model = None

# Audio buffer for streaming
CHUNK_DURATION = 2.0  # seconds per chunk
SAMPLE_RATE = 16000
CHANNELS = 1
SAMPLE_WIDTH = 2  # 16-bit

class TranscriptionSegment(BaseModel):
    start: float
    end: float
    text: str
    confidence: Optional[float] = None
    is_final: bool = True
    speaker: Optional[str] = "Unknown"

class TranscriptionResponse(BaseModel):
    text: str
    segments: List[TranscriptionSegment]
    language: str
    language_probability: float
    duration: float

class StreamingTranscriptionChunk(BaseModel):
    """Real-time transcription chunk sent over WebSocket"""
    text: str
    is_final: bool
    start: float
    end: float
    language: Optional[str] = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load models on startup"""
    global whisper_model, align_model, align_metadata, diarize_model
    try:
        import whisperx
        
        # Model options: tiny, base, small, medium, large-v3
        # For CPU: use 'int8' compute_type for speed
        # For GPU: use 'float16' compute_type
        model_size = os.getenv("WHISPER_MODEL", "base")
        device = os.getenv("WHISPER_DEVICE", "cpu")
        compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
        
        logger.info(f"Loading Whisper model: {model_size} on {device} with {compute_type}")
        whisper_model = whisperx.load_model(model_size, device, compute_type=compute_type)
        logger.info("Whisper model loaded successfully")
        
        # Load alignment model (for word-level timestamps)
        logger.info("Loading alignment model...")
        align_model, align_metadata = whisperx.load_align_model(language_code="en", device=device)
        logger.info("Alignment model loaded successfully")
        
        # Load diarization model
        logger.info("Loading diarization model...")
        diarize_model = whisperx.DiarizationPipeline(device=device)
        logger.info("Diarization model loaded successfully")
        
    except Exception as e:
        logger.error(f"Failed to load WhisperX models: {e}")
        raise
    
    yield
    
    # Cleanup on shutdown
    logger.info("Shutting down")

app = FastAPI(
    title="Voice Analyzer - Whisper Transcription API",
    description="Speech-to-text transcription using faster-whisper with WebSocket streaming",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "model_loaded": whisper_model is not None,
    }


@app.post("/transcribe", response_model=TranscriptionResponse)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),  # None = auto-detect
    task: str = Form("transcribe"),  # "transcribe" or "translate"
    vad_filter: bool = Form(True),
    word_timestamps: bool = Form(False),
    diarize: bool = Form(True),  # Enable speaker diarization
):
    """
    Transcribe audio file to text with timestamps and speaker diarization.
    
    Args:
        file: Audio file (wav, mp3, m4a, webm, etc.)
        language: Language code (e.g., 'en', 'es', 'fr') or None for auto-detect
        task: 'transcribe' (same language) or 'translate' (to English)
        vad_filter: Enable voice activity detection to filter silence
        word_timestamps: Return word-level timestamps (requires alignment)
        diarize: Enable speaker diarization
    
    Returns:
        TranscriptionResponse with full text, segments, language info, and duration
    """
    if whisper_model is None:
        raise HTTPException(status_code=503, detail="Model not loaded")
    
    if not file.content_type or not file.content_type.startswith("audio/"):
        raise HTTPException(status_code=400, detail="File must be an audio file")
    
    # Save uploaded file to temp location
    suffix = Path(file.filename).suffix or ".wav"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name
    
    try:
        logger.info(f"Transcribing: {file.filename} ({len(content)} bytes)")
        
        # Load audio
        import whisperx
        audio = whisperx.load_audio(tmp_path)
        
        # Run transcription
        result = whisper_model.transcribe(
            audio,
            language=language,
            task=task,
            vad_filter=vad_filter,
            word_timestamps=word_timestamps,
        )
        
        # Align for word-level timestamps
        if word_timestamps and align_model is not None:
            result = whisperx.align(result["segments"], align_model, align_metadata, audio, device=os.getenv("WHISPER_DEVICE", "cpu"))
        
        # Diarize for speaker labels
        if diarize and diarize_model is not None:
            diarize_segments = diarize_model(audio)
            result = whisperx.assign_word_speakers(diarize_segments, result)
        
        # Convert segments to response format
        segment_list = []
        full_text_parts = []
        
        for seg in result["segments"]:
            speaker = seg.get("speaker", "Unknown")
            segment_list.append(TranscriptionSegment(
                start=seg["start"],
                end=seg["end"],
                text=seg["text"].strip(),
                confidence=seg.get("avg_logprob"),
                speaker=speaker,
            ))
            full_text_parts.append(seg["text"].strip())
        
        full_text = " ".join(full_text_parts)
        
        return TranscriptionResponse(
            text=full_text,
            segments=segment_list,
            language=result.get("language", "en"),
            language_probability=1.0,
            duration=result.get("duration", 0),
        )
    
    except Exception as e:
        logger.error(f"Transcription error: {e}")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
    
    finally:
        # Clean up temp file
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


@app.post("/transcribe-chunk", response_model=TranscriptionResponse)
async def transcribe_chunk(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    task: str = Form("transcribe"),
):
    """
    Transcribe a short audio chunk (for real-time/streaming use).
    Same as /transcribe but optimized for short segments.
    """
    return await transcribe_audio(file, language, task, vad_filter=False, word_timestamps=False)


def _pcm_to_wav_bytes(pcm_data: bytes, sample_rate: int = SAMPLE_RATE, channels: int = CHANNELS, sample_width: int = SAMPLE_WIDTH) -> bytes:
    """Convert raw PCM bytes to WAV format in memory"""
    wav_buffer = io.BytesIO()
    with wave.open(wav_buffer, 'wb') as wav_file:
        wav_file.setnchannels(channels)
        wav_file.setsampwidth(sample_width)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm_data)
    return wav_buffer.getvalue()


async def _transcribe_stream(websocket: WebSocket, language: Optional[str] = None):
    """Handle streaming transcription via WebSocket"""
    if whisper_model is None:
        await websocket.send_json({"error": "Model not loaded"})
        return
    
    # Buffer for accumulating audio
    audio_buffer = bytearray()
    chunk_size = int(SAMPLE_RATE * CHUNK_DURATION * CHANNELS * SAMPLE_WIDTH)  # bytes per chunk
    segment_start_time = 0.0
    
    try:
        while True:
            # Receive message (can be binary audio or text config)
            message = await websocket.receive()
            
            if "bytes" in message:
                # Binary audio chunk - accumulate
                audio_buffer.extend(message["bytes"])
                
                # Process when we have enough audio
                if len(audio_buffer) >= chunk_size:
                    # Extract chunk
                    chunk_data = bytes(audio_buffer[:chunk_size])
                    audio_buffer = audio_buffer[chunk_size:]
                    
                    # Convert to WAV in memory
                    wav_bytes = _pcm_to_wav_bytes(chunk_data)
                    
                    # Save to temp file for faster-whisper
                    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
                        tmp.write(wav_bytes)
                        tmp_path = tmp.name
                    
                    try:
                        # Run transcription on chunk
                        # Use vad_filter=False for streaming, no word timestamps for speed
                        segments, info = whisper_model.transcribe(
                            tmp_path,
                            language=language,
                            task="transcribe",
                            vad_filter=False,
                            word_timestamps=False,
                            beam_size=3,  # Faster for streaming
                        )
                        
                        chunk_text_parts = []
                        for seg in segments:
                            text = seg.text.strip()
                            if text:
                                chunk_text_parts.append(text)
                                
                                # Send partial result
                                await websocket.send_json({
                                    "type": "transcription",
                                    "text": text,
                                    "is_final": False,  # Could be updated by next chunk
                                    "start": segment_start_time + seg.start,
                                    "end": segment_start_time + seg.end,
                                    "language": info.language,
                                })
                        
                        segment_start_time += CHUNK_DURATION
                        
                    finally:
                        try:
                            os.unlink(tmp_path)
                        except Exception:
                            pass
            
            elif "text" in message:
                # Text message - could be config
                try:
                    data = json.loads(message["text"])
                    if data.get("type") == "config":
                        language = data.get("language")
                    elif data.get("type") == "finalize":
                        # Process remaining buffer
                        if audio_buffer:
                            wav_bytes = _pcm_to_wav_bytes(bytes(audio_buffer))
                            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
                                tmp.write(wav_bytes)
                                tmp_path = tmp.name
                            try:
                                segments, info = whisper_model.transcribe(
                                    tmp_path,
                                    language=language,
                                    task="transcribe",
                                    vad_filter=True,
                                    word_timestamps=False,
                                    beam_size=5,
                                )
                                for seg in segments:
                                    text = seg.text.strip()
                                    if text:
                                        await websocket.send_json({
                                            "type": "transcription",
                                            "text": text,
                                            "is_final": True,
                                            "start": segment_start_time + seg.start,
                                            "end": segment_start_time + seg.end,
                                            "language": info.language,
                                        })
                            finally:
                                try:
                                    os.unlink(tmp_path)
                                except Exception:
                                    pass
                        await websocket.send_json({"type": "done"})
                        break  # Exit the loop after finalize
                        
                except json.JSONDecodeError:
                    pass
                   
    except WebSocketDisconnect:
        logger.info("WebSocket disconnected")
    except Exception as e:
        logger.error(f"Streaming transcription error: {e}")
        try:
            await websocket.send_json({"error": str(e)})
        except Exception:
            pass


@app.websocket("/ws/transcribe")
async def websocket_transcribe(websocket: WebSocket):
    """
    WebSocket endpoint for real-time streaming transcription.
    
    Client sends:
    - Binary audio chunks (raw PCM 16kHz mono 16-bit)
    - Text messages: {"type": "config", "language": "en"} or {"type": "finalize"}
    
    Server sends:
    - {"type": "transcription", "text": "...", "is_final": bool, "start": float, "end": float, "language": "en"}
    - {"type": "done"} when finalize received
    - {"error": "..."} on error
    """
    await websocket.accept()
    logger.info("WebSocket connection accepted for streaming transcription")
    
    # Get language from query params
    language = websocket.query_params.get("language")
    
    await _transcribe_stream(websocket, language)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)