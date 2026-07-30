"""
FastAPI + faster-whisper backend for voice-analyzer
Provides:
  - /health: Health check
  - /transcribe: Batch transcription with speaker diarization (MFCC + clustering)
  - /transcribe-chunk: Short chunk transcription
  - /diarize: Speaker diarization only
  - /ws/transcribe: WebSocket streaming transcription

Speaker diarization pipeline: VAD → MFCC feature extraction → sklearn clustering
No external model downloads needed — works fully offline.
"""

import os
import tempfile
import logging
import json
import io
import wave
from contextlib import asynccontextmanager
from typing import Optional
from fastapi import FastAPI, UploadFile, File, Form, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pathlib import Path

# ─── Summarization ────────────────────────────────────────────────────────────

from summarizer import summarize_meeting, answer_question as answer_meeting_question

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
SAMPLE_RATE = 16000
CHANNELS = 1
SAMPLE_WIDTH = 2
CHUNK_DURATION = 2.0

whisper_model = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global whisper_model
    try:
        from faster_whisper import WhisperModel
        logger.info(f"Loading Whisper model: {MODEL_SIZE} on {DEVICE} ({COMPUTE_TYPE})")
        whisper_model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
        logger.info("Whisper model loaded successfully")
    except Exception as e:
        logger.error(f"Failed to load Whisper model: {e}")
    yield
    logger.info("Shutting down")

app = FastAPI(title="Voice Analyzer Whisper API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Models ───────────────────────────────────────────────────────────────────

class TranscriptionSegment(BaseModel):
    start: float
    end: float
    text: str
    confidence: Optional[float] = None
    is_final: bool = True
    speaker: Optional[str] = "Speaker 1"

class TranscriptionResponse(BaseModel):
    text: str
    segments: list[TranscriptionSegment]
    language: str
    language_probability: float
    duration: float

class DiarizationSegment(BaseModel):
    start: float
    end: float
    speaker: str

class DiarizationResponse(BaseModel):
    segments: list[DiarizationSegment]
    num_speakers: int

# ─── Summary Models ───────────────────────────────────────────────────────────

class SummaryRequest(BaseModel):
    transcript: str = Field(..., description="Full meeting transcript text")
    meeting_name: str = Field("", description="Name of the meeting")
    duration_ms: int = Field(0, description="Meeting duration in milliseconds")
    num_speakers: int = Field(0, description="Number of speakers (0 for auto)")

class KeyPoint(BaseModel):
    text: str
    speaker: str
    timestamp: str = ""
    score: float = 0.0

class ActionItem(BaseModel):
    text: str
    speaker: str
    timestamp: str = ""
    score: float = 0.0
    confidence: float = 0.0
    match_count: int = 0

class Decision(BaseModel):
    text: str
    speaker: str
    timestamp: str = ""
    score: float = 0.0
    confidence: float = 0.0

class Question(BaseModel):
    text: str
    speaker: str
    timestamp: str = ""

class SpeakerAnalysis(BaseModel):
    speaker: str
    sentence_count: int
    word_count: int
    share_of_voice: float

class SummaryStatistics(BaseModel):
    total_sentences: int
    total_words: int
    duration: str = ""
    num_speakers: int = 0
    avg_words_per_sentence: float = 0.0

class SummaryResponse(BaseModel):
    bluf: str = Field(..., description="Bottom Line Up Front executive summary")
    key_points: list[KeyPoint] = []
    action_items: list[ActionItem] = []
    decisions: list[Decision] = []
    questions: list[Question] = []
    keywords: list[str] = []
    speaker_analysis: list[SpeakerAnalysis] = []
    statistics: SummaryStatistics
    model: str = Field("", description="LLM model used for summarization")
    method: str = Field("extractive", description="Summarization method: 'llm' or 'extractive'")

class AskRequest(BaseModel):
    question: str = Field(..., description="User's question about the meeting")
    transcript: str = Field("", description="Full transcript for context")
    summary: Optional[dict] = Field(None, description="Previously generated summary dict")

class AskResponse(BaseModel):
    answer: str

# ─── Diarization: MFCC + Agglomerative Clustering ────────────────────────────

def run_diarization(audio_path: str, min_speakers: int = 1, max_speakers: int = 8) -> list[dict]:
    """
    Speaker diarization pipeline:
    1. Load audio
    2. Voice Activity Detection (energy-based)
    3. Extract MFCC features per speech segment
    4. Cluster features with agglomerative clustering
    5. Label segments "Speaker 1", "Speaker 2", etc. in arrival order

    No external models needed — uses librosa + sklearn.
    """
    try:
        import librosa
        import numpy as np
        from sklearn.cluster import AgglomerativeClustering

        # Load audio at 16kHz mono
        y, sr = librosa.load(audio_path, sr=16000, mono=True)
        duration = len(y) / sr
        logger.info(f"Diarization: audio loaded, {duration:.1f}s, sr={sr}")

        # ─── Step 1: Voice Activity Detection (energy-based) ──────────────
        frame_length = 2048
        hop_length = 512
        rms = librosa.feature.rms(y=y, frame_length=frame_length, hop_length=hop_length)[0]
        rms_db = librosa.amplitude_to_db(rms, ref=np.max)

        # VAD threshold: frames above -40dB RMS are speech
        vad_threshold = -40
        speech_frames = rms_db > vad_threshold

        # Find speech segments (contiguous runs of speech frames)
        segments = []
        in_speech = False
        seg_start = 0

        for i, is_speech in enumerate(speech_frames):
            t = i * hop_length / sr
            if is_speech and not in_speech:
                seg_start = t
                in_speech = True
            elif not is_speech and in_speech:
                seg_end = t
                if seg_end - seg_start >= 0.3:  # min 300ms segment
                    segments.append((seg_start, seg_end))
                in_speech = False

        # Catch final segment
        if in_speech:
            seg_end = len(y) / sr
            if seg_end - seg_start >= 0.3:
                segments.append((seg_start, seg_end))

        logger.info(f"Diarization VAD: {len(segments)} speech segments")

        if len(segments) == 0:
            return [{"start": 0, "end": duration, "speaker": "Speaker 1"}]

        # ─── Step 2: Extract MFCC features per segment ────────────────────
        mfcc_features = []
        for seg_start, seg_end in segments:
            start_sample = int(seg_start * sr)
            end_sample = int(seg_end * sr)
            seg_audio = y[start_sample:end_sample]

            if len(seg_audio) < sr * 0.1:  # skip very short
                mfcc_features.append(np.zeros(20))
                continue

            # Extract MFCC + delta features
            mfcc = librosa.feature.mfcc(y=seg_audio, sr=sr, n_mfcc=20)
            mfcc_delta = librosa.feature.delta(mfcc)

            # Use mean and std of MFCC as embedding
            feat = np.concatenate([
                mfcc.mean(axis=1),
                mfcc.std(axis=1),
                mfcc_delta.mean(axis=1),
            ])
            mfcc_features.append(feat)

        mfcc_features = np.array(mfcc_features)

        # ─── Step 3: Clustering ───────────────────────────────────────────
        n_speakers = min(max_speakers, max(min_speakers, len(set(map(tuple, mfcc_features)))))

        # Use agglomerative clustering with cosine distance
        from sklearn.metrics.pairwise import cosine_similarity
        from scipy.cluster.hierarchy import linkage, fcluster

        if len(segments) <= 1:
            labels = [0]
        else:
            # Compute distance matrix
            sim_matrix = cosine_similarity(mfcc_features)
            dist_matrix = 1 - sim_matrix
            np.fill_diagonal(dist_matrix, 0)

            # Agglomerative clustering
            condensed = []
            n = len(mfcc_features)
            for i in range(n):
                for j in range(i + 1, n):
                    condensed.append(dist_matrix[i, j])

            from scipy.spatial.distance import squareform
            Z = linkage(squareform(dist_matrix), method='ward')

            # Try different numbers of speakers, pick best by silhouette
            best_labels = None
            best_score = -1
            from sklearn.metrics import silhouette_score

            for k in range(min(2, n), min(max_speakers + 1, n + 1)):
                try:
                    labels_k = fcluster(Z, k, criterion='maxclust')
                    if len(set(labels_k)) > 1:
                        score = silhouette_score(dist_matrix, labels_k, metric='precomputed')
                        if score > best_score:
                            best_score = score
                            best_labels = labels_k
                except Exception:
                    continue

            if best_labels is None:
                best_labels = fcluster(Z, 1, criterion='maxclust')

            labels = best_labels - 1  # 0-indexed

        # ─── Step 4: Map cluster IDs to "Speaker N" in arrival order ──────
        speaker_map = {}
        speaker_counter = 0
        result = []

        for idx, (seg_start, seg_end) in enumerate(segments):
            cluster_id = int(labels[idx])
            if cluster_id not in speaker_map:
                speaker_counter += 1
                speaker_map[cluster_id] = f"Speaker {speaker_counter}"
            result.append({
                "start": round(seg_start, 2),
                "end": round(seg_end, 2),
                "speaker": speaker_map[cluster_id],
            })

        logger.info(f"Diarization complete: {len(result)} turns, {speaker_counter} speakers")
        return result

    except Exception as e:
        logger.error(f"Diarization error: {e}", exc_info=True)
        return []

def assign_speakers_to_transcript(whisper_segments, diarization_segments):
    """Match Whisper transcript segments to diarization speaker turns by time overlap."""
    if not diarization_segments:
        return [
            TranscriptionSegment(
                start=seg.start, end=seg.end, text=seg.text.strip(),
                confidence=getattr(seg, 'avg_logprob', None), speaker="Speaker 1",
            ) for seg in whisper_segments
        ]

    result = []
    for seg in whisper_segments:
        seg_mid = (seg.start + seg.end) / 2
        best_speaker = "Speaker 1"
        best_overlap = 0

        for d_seg in diarization_segments:
            overlap_start = max(seg.start, d_seg["start"])
            overlap_end = min(seg.end, d_seg["end"])
            overlap = max(0, overlap_end - overlap_start)
            if overlap > best_overlap:
                best_overlap = overlap
                best_speaker = d_seg["speaker"]

        if best_overlap == 0:
            min_dist = float('inf')
            for d_seg in diarization_segments:
                d_mid = (d_seg["start"] + d_seg["end"]) / 2
                dist = abs(seg_mid - d_mid)
                if dist < min_dist:
                    min_dist = dist
                    best_speaker = d_seg["speaker"]

        result.append(TranscriptionSegment(
            start=seg.start, end=seg.end, text=seg.text.strip(),
            confidence=getattr(seg, 'avg_logprob', None), speaker=best_speaker,
        ))
    return result

# ─── Health ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {
        "status": "healthy" if whisper_model is not None else "loading",
        "model_loaded": whisper_model is not None,
        "diarization_loaded": True,
        "model": MODEL_SIZE,
        "device": DEVICE,
    }

# ─── Diarization-only endpoint ────────────────────────────────────────────────

@app.post("/diarize", response_model=DiarizationResponse)
async def diarize_audio(file: UploadFile = File(...)):
    filename = file.filename or "audio.wav"
    suffix = Path(filename).suffix or ".wav"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        logger.info(f"Diarizing: {file.filename} ({len(content)} bytes)")
        diar_segments = run_diarization(tmp_path)
        speakers = sorted(set(s["speaker"] for s in diar_segments))
        return DiarizationResponse(
            segments=[DiarizationSegment(**s) for s in diar_segments],
            num_speakers=len(speakers),
        )
    except Exception as e:
        logger.error(f"Diarization error: {e}")
        raise HTTPException(status_code=500, detail=f"Diarization failed: {str(e)}")
    finally:
        try: os.unlink(tmp_path)
        except: pass

# ─── Meeting Summarization ────────────────────────────────────────────────────

@app.post("/summarize", response_model=SummaryResponse)
async def summarize(request: SummaryRequest):
    """Generate a structured meeting summary with BLUF, key points, action items, and decisions."""
    if not request.transcript or not request.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript is required for summarization")

    try:
        logger.info(f"Summarizing meeting: {request.meeting_name or 'unnamed'}, "
                     f"transcript length: {len(request.transcript)} chars")

        result = summarize_meeting(
            transcript=request.transcript,
            meeting_name=request.meeting_name,
            duration_ms=request.duration_ms,
            num_speakers=request.num_speakers,
        )

        logger.info(f"Summary complete: BLUF={len(result['bluf'])} chars, "
                     f"{len(result['key_points'])} key points, "
                     f"{len(result['action_items'])} action items, "
                     f"{len(result['decisions'])} decisions")

        return SummaryResponse(
            bluf=result['bluf'],
            key_points=[KeyPoint(**kp) for kp in result['key_points']],
            action_items=[ActionItem(**ai) for ai in result['action_items']],
            decisions=[Decision(**d) for d in result['decisions']],
            questions=[Question(**q) for q in result['questions']],
            keywords=result['keywords'],
            speaker_analysis=[SpeakerAnalysis(**sa) for sa in result['speaker_analysis']],
            statistics=SummaryStatistics(**result['statistics']),
        )
    except Exception as e:
        logger.error(f"Summarization error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Summarization failed: {str(e)}")

# ─── Meeting Q&A (AI Chat backend) ────────────────────────────────────────────

@app.post("/ask", response_model=AskResponse)
async def ask(request: AskRequest):
    """Answer a question about a meeting using transcript context + summary."""
    if not request.question or not request.question.strip():
        raise HTTPException(status_code=400, detail="Question is required")

    try:
        answer = answer_meeting_question(
            question=request.question,
            transcript=request.transcript,
            summary=request.summary,
        )
        return AskResponse(answer=answer)
    except Exception as e:
        logger.error(f"Q&A error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to answer question: {str(e)}")

# ─── Batch transcription with diarization ─────────────────────────────────────

@app.post("/transcribe", response_model=TranscriptionResponse)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    task: str = Form("transcribe"),
    vad_filter: bool = Form(True),
    word_timestamps: bool = Form(False),
    diarize: bool = Form(True),
):
    if whisper_model is None:
        raise HTTPException(status_code=503, detail="Model not loaded")

    # Be lenient with content type — some clients don't send proper audio/ types
    filename = file.filename or "audio.wav"
    suffix = Path(filename).suffix or ".wav"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        logger.info(f"Transcribing: {file.filename} ({len(content)} bytes)")
        segments, info = whisper_model.transcribe(
            tmp_path, language=language, task=task,
            vad_filter=vad_filter, word_timestamps=word_timestamps, beam_size=5,
        )
        whisper_segs = list(segments)

        diarization_segments = []
        if diarize:
            diarization_segments = run_diarization(tmp_path)

        segment_list = assign_speakers_to_transcript(whisper_segs, diarization_segments)
        full_text = " ".join(s.text for s in segment_list if s.text)

        return TranscriptionResponse(
            text=full_text, segments=segment_list,
            language=info.language, language_probability=info.language_probability,
            duration=info.duration,
        )
    except Exception as e:
        logger.error(f"Transcription error: {e}")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
    finally:
        try: os.unlink(tmp_path)
        except: pass

# ─── Chunk transcription ──────────────────────────────────────────────────────

@app.post("/transcribe-chunk", response_model=TranscriptionResponse)
async def transcribe_chunk(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    task: str = Form("transcribe"),
):
    return await transcribe_audio(file, language, task, vad_filter=False, word_timestamps=False, diarize=False)

# ─── WebSocket streaming ──────────────────────────────────────────────────────

def _pcm_to_wav_bytes(pcm_data, sample_rate=SAMPLE_RATE, channels=CHANNELS, sample_width=SAMPLE_WIDTH):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(sample_width)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm_data)
    return buf.getvalue()

@app.websocket("/ws/transcribe")
async def ws_transcribe(websocket: WebSocket):
    language = websocket.query_params.get("language")
    await websocket.accept()
    logger.info(f"WebSocket connected, language={language}")

    if whisper_model is None:
        await websocket.send_json({"type": "error", "message": "Model not loaded"})
        await websocket.close()
        return

    audio_buffer = bytearray()
    chunk_bytes = int(SAMPLE_RATE * CHUNK_DURATION * CHANNELS * SAMPLE_WIDTH)
    segment_start_time = 0.0
    all_audio_chunks = []

    try:
        while True:
            message = await websocket.receive()

            if "bytes" in message and message["bytes"]:
                audio_buffer.extend(message["bytes"])
                all_audio_chunks.append(bytes(message["bytes"]))

                while len(audio_buffer) >= chunk_bytes:
                    chunk_data = bytes(audio_buffer[:chunk_bytes])
                    del audio_buffer[:chunk_bytes]
                    wav_bytes = _pcm_to_wav_bytes(chunk_data)
                    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
                        tmp.write(wav_bytes)
                        tmp_path = tmp.name
                    try:
                        segments, info = whisper_model.transcribe(
                            tmp_path, language=language, task="transcribe",
                            vad_filter=False, word_timestamps=False, beam_size=3,
                        )
                        for seg in segments:
                            text = seg.text.strip()
                            if text:
                                await websocket.send_json({
                                    "type": "transcription", "text": text,
                                    "is_final": False,
                                    "start": round(segment_start_time + seg.start, 2),
                                    "end": round(segment_start_time + seg.end, 2),
                                    "language": info.language, "speaker": "Speaker 1",
                                })
                        segment_start_time += CHUNK_DURATION
                    except Exception as e:
                        logger.error(f"Chunk transcription error: {e}")
                    finally:
                        try: os.unlink(tmp_path)
                        except: pass

            elif "text" in message and message["text"]:
                try:
                    data = json.loads(message["text"])
                    if data.get("type") == "config":
                        language = data.get("language")
                    elif data.get("type") == "finalize":
                        # Flush remaining buffer
                        if audio_buffer:
                            wav_bytes = _pcm_to_wav_bytes(bytes(audio_buffer))
                            audio_buffer.clear()
                            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
                                tmp.write(wav_bytes)
                                tmp_path = tmp.name
                            try:
                                segments, info = whisper_model.transcribe(
                                    tmp_path, language=language, task="transcribe",
                                    vad_filter=True, word_timestamps=False, beam_size=5,
                                )
                                for seg in segments:
                                    text = seg.text.strip()
                                    if text:
                                        await websocket.send_json({
                                            "type": "transcription", "text": text,
                                            "is_final": True,
                                            "start": round(segment_start_time + seg.start, 2),
                                            "end": round(segment_start_time + seg.end, 2),
                                            "language": info.language, "speaker": "Speaker 1",
                                        })
                            except Exception as e:
                                logger.error(f"Finalize transcription error: {e}")
                            finally:
                                try: os.unlink(tmp_path)
                                except: pass

                        # Run full diarization on complete recording
                        if all_audio_chunks:
                            logger.info(f"Running full diarization on {len(all_audio_chunks)} chunks...")
                            full_pcm = b"".join(all_audio_chunks)
                            full_wav = _pcm_to_wav_bytes(full_pcm)
                            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
                                tmp.write(full_wav)
                                diar_path = tmp.name
                            try:
                                diar_segments = run_diarization(diar_path)
                                if diar_segments:
                                    await websocket.send_json({
                                        "type": "diarization",
                                        "segments": diar_segments,
                                        "num_speakers": len(set(s["speaker"] for s in diar_segments)),
                                    })
                                    logger.info(f"Sent diarization: {len(diar_segments)} turns")
                            except Exception as e:
                                logger.error(f"Full diarization error: {e}")
                            finally:
                                try: os.unlink(diar_path)
                                except: pass

                        await websocket.send_json({"type": "done"})
                        break
                except json.JSONDecodeError:
                    pass

    except WebSocketDisconnect:
        logger.info("WebSocket disconnected by client")
    except Exception as e:
        logger.error(f"WebSocket streaming error: {e}", exc_info=True)
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except: pass
    finally:
        try: await websocket.close()
        except: pass

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")
