"""
Meeting Summarization Module — LLM-powered + Extractive NLP fallback

Primary: Uses LLM (via OpenAI-compatible API) to generate structured meeting summaries
         with BLUF, key points, action items, decisions, and Q&A.
Fallback: Extractive NLP (TF-IDF + TextRank) when no LLM API is available.

LLM Configuration (via environment variables):
  LLM_API_KEY    — API key for the LLM provider (defaults to HERMES_CUSTOM_ENDPOINT_API_KEY)
  LLM_BASE_URL   — Base URL for OpenAI-compatible API (defaults to NVIDIA inference endpoint)
  LLM_MODEL      — Model name (defaults to nvidia/meta/llama-3.3-70b-instruct)
"""

import os
import re
import json
import logging
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

# ─── LLM Configuration ────────────────────────────────────────────────────────

LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("HERMES_CUSTOM_ENDPOINT_API_KEY") or ""
LLM_BASE_URL = os.getenv("LLM_BASE_URL") or "https://inference-api.nvidia.com/v1"
LLM_MODEL = os.getenv("LLM_MODEL") or "nvidia/meta/llama-3.3-70b-instruct"

def get_llm_client():
    """Get an OpenAI-compatible client if API key is available."""
    if not LLM_API_KEY:
        return None
    try:
        import openai
        return openai.OpenAI(base_url=LLM_BASE_URL, api_key=LLM_API_KEY)
    except Exception as e:
        logger.warning(f"Failed to init LLM client: {e}")
        return None

def llm_available() -> bool:
    """Check if LLM is configured and available."""
    return bool(LLM_API_KEY)

def get_model_name() -> str:
    """Return the model name for display."""
    return LLM_MODEL

# ─── LLM Summarization ────────────────────────────────────────────────────────

SUMMARY_SYSTEM_PROMPT = """You are an expert meeting analyst. Your job is to analyze meeting transcripts and produce structured, actionable summaries.

You must respond with VALID JSON only — no markdown, no code fences, no extra text. The JSON must have exactly this structure:

{
  "bluf": "2-3 sentence executive summary (Bottom Line Up Front). What was this meeting about and what was the outcome?",
  "key_points": [
    {"text": "concise point", "speaker": "Speaker N", "timestamp": "MM:SS or empty string"}
  ],
  "action_items": [
    {"text": "what needs to be done", "speaker": "who is responsible", "timestamp": "MM:SS", "confidence": 1.0}
  ],
  "decisions": [
    {"text": "what was decided", "speaker": "Speaker N", "timestamp": "MM:SS", "confidence": 1.0}
  ],
  "questions": [
    {"text": "the question asked", "speaker": "Speaker N", "timestamp": "MM:SS"}
  ],
  "keywords": ["topic1", "topic2", "topic3"]
}

Rules:
- bluf: 2-3 sentences max. Executive level. What + why + outcome.
- key_points: 5-8 most important discussion points. Keep each concise (1-2 sentences).
- action_items: Things someone committed to doing. Include who is responsible. Set confidence 1.0 if explicit, 0.5 if implied.
- decisions: Things that were decided/agreed upon. Set confidence 1.0 if explicit.
- questions: Notable questions raised that may need follow-up.
- keywords: 5-10 key topics/themes from the meeting.
- If a field has no items, return an empty array [].
- Keep all text concise and actionable. Do not copy long verbatim quotes."""

QA_SYSTEM_PROMPT = """You are an AI assistant answering questions about a meeting. Use the provided transcript and summary context to give accurate, specific answers.

Rules:
- Be concise and direct.
- Quote specific speakers when relevant.
- If the answer isn't in the transcript, say so honestly.
- Use **bold** for speaker names and key terms.
- Format action items and decisions as bullet points."""

def llm_summarize(transcript: str, meeting_name: str, duration_ms: int) -> Optional[dict]:
    """Generate a structured summary using the LLM. Returns None on failure."""
    client = get_llm_client()
    if not client:
        return None

    # Build the user prompt with transcript
    duration_str = ""
    if duration_ms > 0:
        mins = int(duration_ms // 60000)
        secs = int((duration_ms % 60000) // 1000)
        duration_str = f"\nMeeting duration: {mins} minutes {secs} seconds"

    user_prompt = f"""Analyze this meeting transcript and produce a structured summary as JSON.

Meeting name: {meeting_name or 'Unnamed Meeting'}{duration_str}

TRANSCRIPT:
{transcript[:12000]}

Respond with valid JSON only."""

    try:
        logger.info(f"LLM summarizing transcript ({len(transcript)} chars) with model {LLM_MODEL}")
        resp = client.chat.completions.create(
            model=LLM_MODEL,
            messages=[
                {"role": "system", "content": SUMMARY_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.3,
            max_tokens=2000,
        )
        content = resp.choices[0].message.content.strip()
        logger.info(f"LLM response: {len(content)} chars")

        # Strip markdown code fences if present
        if content.startswith("```"):
            content = re.sub(r'^```(?:json)?\s*\n?', '', content)
            content = re.sub(r'\s*```\s*$', '', content)

        result = json.loads(content)

        # Validate structure
        required = ["bluf", "key_points", "action_items", "decisions"]
        for key in required:
            if key not in result:
                result[key] = [] if key != "bluf" else ""

        # Ensure lists
        for key in ["key_points", "action_items", "decisions", "questions", "keywords"]:
            if not isinstance(result.get(key), list):
                result[key] = []

        # Ensure speaker fields exist in list items
        for key in ["key_points", "action_items", "decisions", "questions"]:
            for item in result[key]:
                if not isinstance(item, dict):
                    continue
                item.setdefault("speaker", "Unknown")
                item.setdefault("timestamp", "")
                if key in ("action_items", "decisions"):
                    item.setdefault("confidence", 0.8)
                item.setdefault("score", 0.0)
                if key == "action_items":
                    item.setdefault("match_count", 0)

        # Build speaker analysis from the transcript
        result["speaker_analysis"] = _extract_speaker_stats(transcript)
        result["statistics"] = _extract_statistics(transcript, duration_ms)
        result["model"] = LLM_MODEL  # tag with model name

        return result

    except json.JSONDecodeError as e:
        logger.error(f"LLM returned invalid JSON: {e}\nContent: {content[:500]}")
        return None
    except Exception as e:
        logger.error(f"LLM summarization failed: {e}", exc_info=True)
        return None


def llm_answer(question: str, transcript: str, summary: Optional[dict] = None) -> Optional[str]:
    """Answer a meeting question using the LLM. Returns None on failure."""
    client = get_llm_client()
    if not client:
        return None

    # Build context
    context_parts = []
    if summary:
        context_parts.append(f"SUMMARY:\nBLUF: {summary.get('bluf', '')}")
        if summary.get("key_points"):
            pts = "\n".join(f"- {p.get('text', '')}" for p in summary["key_points"][:5])
            context_parts.append(f"Key points:\n{pts}")
        if summary.get("action_items"):
            items = "\n".join(f"- {a.get('speaker','')}: {a.get('text','')}" for a in summary["action_items"][:5])
            context_parts.append(f"Action items:\n{items}")
        if summary.get("decisions"):
            decs = "\n".join(f"- {d.get('speaker','')}: {d.get('text','')}" for d in summary["decisions"][:5])
            context_parts.append(f"Decisions:\n{decs}")

    context = "\n\n".join(context_parts) if context_parts else "No summary available."

    user_prompt = f"""Answer this question about the meeting.

Question: {question}

{context}

TRANSCRIPT (excerpt):
{transcript[:8000]}

Answer the question based on the meeting context above. Be specific and cite speakers when relevant."""

    try:
        resp = client.chat.completions.create(
            model=LLM_MODEL,
            messages=[
                {"role": "system", "content": QA_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.3,
            max_tokens=800,
        )
        return resp.choices[0].message.content.strip()
    except Exception as e:
        logger.error(f"LLM Q&A failed: {e}")
        return None


# ─── Speaker Statistics (shared) ──────────────────────────────────────────────

def _extract_speaker_stats(transcript: str) -> list[dict]:
    """Extract per-speaker contribution stats from transcript."""
    from collections import defaultdict
    speaker_stats = defaultdict(lambda: {"sentences": 0, "words": 0})

    line_pattern = re.compile(r'^\[([^\]]+)\]\s*([^:]+):\s*(.*)$', re.MULTILINE)
    for match in line_pattern.finditer(transcript):
        speaker = match.group(2).strip()
        content = match.group(3).strip()
        if content:
            speaker_stats[speaker]["sentences"] += 1
            speaker_stats[speaker]["words"] += len(content.split())

    total_words = sum(s["words"] for s in speaker_stats.values()) or 1
    result = []
    for speaker, stats in sorted(speaker_stats.items(), key=lambda x: x[1]["words"], reverse=True):
        result.append({
            "speaker": speaker,
            "sentence_count": stats["sentences"],
            "word_count": stats["words"],
            "share_of_voice": round(stats["words"] / total_words * 100, 1),
        })
    return result


def _extract_statistics(transcript: str, duration_ms: int) -> dict:
    """Extract basic statistics from transcript."""
    lines = [l for l in transcript.split("\n") if l.strip()]
    total_words = len(transcript.split())
    duration_str = ""
    if duration_ms > 0:
        mins = int(duration_ms // 60000)
        secs = int((duration_ms % 60000) // 1000)
        duration_str = f"{mins} min {secs} sec" if secs > 0 else f"{mins} minutes"
    speakers = _extract_speaker_stats(transcript)
    return {
        "total_sentences": len(lines),
        "total_words": total_words,
        "duration": duration_str,
        "num_speakers": len(speakers),
        "avg_words_per_sentence": round(total_words / max(len(lines), 1), 1),
    }


# ─── Extractive NLP Fallback (TF-IDF + TextRank) ──────────────────────────────
# Used when LLM is unavailable

def split_into_sentences(text: str) -> list[dict]:
    """Split transcript text into sentence objects with speaker + timestamp metadata."""
    if not text or not text.strip():
        return []
    sentences = []
    line_pattern = re.compile(r'^\[([^\]]+)\]\s*([^:]+):\s*(.*)$', re.MULTILINE)
    for match in line_pattern.finditer(text):
        timestamp = match.group(1).strip()
        speaker = match.group(2).strip()
        content = match.group(3).strip()
        if not content:
            continue
        for sent_text in _split_sentences_simple(content):
            sent_text = sent_text.strip()
            if not sent_text or len(sent_text) < 5:
                continue
            sentences.append({"text": sent_text, "speaker": speaker, "timestamp": timestamp, "index": len(sentences)})
    if not sentences:
        for sent_text in _split_sentences_simple(text):
            sent_text = sent_text.strip()
            if not sent_text or len(sent_text) < 5:
                continue
            sentences.append({"text": sent_text, "speaker": "Unknown", "timestamp": "", "index": len(sentences)})
    return sentences

def _split_sentences_simple(text: str) -> list[str]:
    text = re.sub(r'\b(Mr|Mrs|Ms|Dr|Prof|vs|etc|Inc|Ltd|Corp|approx|e\.g|i\.e)\.', r'\1<DOT>', text, flags=re.IGNORECASE)
    parts = re.split(r'(?<=[.!?])\s+', text)
    return [p.replace('<DOT>', '.') for p in parts]

def build_tfidf_matrix(sentences: list[dict]):
    from sklearn.feature_extraction.text import TfidfVectorizer
    texts = [s["text"] for s in sentences]
    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_df=0.85, min_df=1, sublinear_tf=True)
    try:
        tfidf_matrix = vectorizer.fit_transform(texts)
    except ValueError:
        vectorizer = TfidfVectorizer(stop_words=None, ngram_range=(1, 1))
        tfidf_matrix = vectorizer.fit_transform(texts)
    return tfidf_matrix, vectorizer

def textrank_scores(similarity_matrix: np.ndarray, d: float = 0.85, max_iter: int = 100, tol: float = 1e-4) -> np.ndarray:
    n = similarity_matrix.shape[0]
    if n == 0: return np.array([])
    if n == 1: return np.array([1.0])
    row_sums = similarity_matrix.sum(axis=1, keepdims=True)
    row_sums[row_sums == 0] = 1.0
    transition = similarity_matrix / row_sums
    scores = np.ones(n) / n
    for _ in range(max_iter):
        new_scores = (1 - d) / n + d * (transition.T @ scores)
        if np.linalg.norm(new_scores - scores) < tol:
            scores = new_scores
            break
        scores = new_scores
    return scores

ACTION_PATTERNS = [
    r'\b(?:I|we|they)\s+(?:will|shall|need to|have to|must)\b',
    r'\b(?:I\'ll|we\'ll|they\'ll)\b',
    r'\b(?:going to|gonna)\b(?=.*(?:do|send|review|prepare|schedule|complete|finish|create|build|update|fix|call|email|share|assign))',
    r'\b(?:action item|todo|to-?do|follow[ -]?up|task|deliverable)\b',
    r'\b(?:need to|require[sd]? to|has to|ought to)\b',
    r'\b(?:responsible for|in charge of|owns? the)\b',
    r'\b(?:by (?:next|end of|tomorrow|monday|tuesday|wednesday|thursday|friday|this week|end of week))\b',
    r'\b(?:send|review|prepare|schedule|complete|finish|create|build|update|fix|call|email|share|assign|draft|submit|approve|implement|deploy|test|investigate|research|analyze|document)\b',
]
DECISION_PATTERNS = [
    r'\b(?:decided|agreed|concluded|resolved|determined|settled on)\b',
    r'\b(?:we (?:will|are going to|have decided to|agreed to|chose to|opted to))\b',
    r'\blet\'s go with\b', r'\b(?:final decision|finalized|locked in|approved|accepted)\b',
    r'\b(?:going forward|from now on|going ahead with)\b',
    r'\b(?:won\'t be|no longer|not doing|deprecate|remove|eliminate)\b',
    r'\b(?:standardize on|adopt|switch to|migrate to)\b',
]

def extractive_summarize(transcript: str, meeting_name: str, duration_ms: int) -> dict:
    """Extractive NLP fallback summarization (TF-IDF + TextRank)."""
    from sklearn.metrics.pairwise import cosine_similarity

    sentences = split_into_sentences(transcript)
    if not sentences:
        return {
            "bluf": "No transcript content available.",
            "key_points": [], "action_items": [], "decisions": [], "questions": [],
            "keywords": [], "speaker_analysis": [], "statistics": {"total_sentences": 0, "total_words": 0, "duration": "", "num_speakers": 0, "avg_words_per_sentence": 0.0},
        }

    tfidf_matrix, vectorizer = build_tfidf_matrix(sentences)
    sim_matrix = cosine_similarity(tfidf_matrix)
    np.fill_diagonal(sim_matrix, 0)
    sim_matrix[sim_matrix < 0.15] = 0
    scores = textrank_scores(sim_matrix)

    # Keywords
    centroid = tfidf_matrix.mean(axis=0)
    feature_names = vectorizer.get_feature_names_out()
    centroid_array = np.asarray(centroid).flatten()
    top_indices = centroid_array.argsort()[-10:][::-1]
    keywords = [feature_names[i] for i in top_indices if centroid_array[i] > 0]

    # Speaker analysis
    speaker_analysis = _extract_speaker_stats(transcript)

    # Duration string
    duration_str = ""
    if duration_ms > 0:
        mins = int(duration_ms // 60000)
        secs = int((duration_ms % 60000) // 1000)
        duration_str = f"{mins} min {secs} sec" if secs > 0 else f"{mins} minutes"

    # BLUF
    scored_indices = np.argsort(scores)[::-1]
    top_sentences = []
    for idx in scored_indices[:5]:
        sent = sentences[int(idx)]
        wc = len(sent["text"].split())
        if 8 <= wc <= 40:
            top_sentences.append(sent)
        if len(top_sentences) >= 2:
            break
    if not top_sentences:
        top_sentences = [sentences[int(scored_indices[0])]]
    n_speakers = len(speaker_analysis)
    bluf = f"In this {duration_str or 'meeting'} with {n_speakers} participant{'s' if n_speakers != 1 else ''}"
    if keywords:
        bluf += f", discussion centered on {', '.join(keywords[:4])}. "
    bluf += f"{top_sentences[0]['text']}"
    if len(top_sentences) > 1 and top_sentences[1]["text"].lower() != top_sentences[0]["text"].lower():
        bluf += f" {top_sentences[1]['text']}"

    # Action items
    action_items = []
    for i, sent in enumerate(sentences):
        text_lower = sent["text"].lower()
        match_count = sum(1 for p in ACTION_PATTERNS if re.search(p, text_lower, re.IGNORECASE))
        if match_count > 0:
            action_items.append({
                "text": sent["text"], "speaker": sent["speaker"], "timestamp": sent["timestamp"],
                "score": float(scores[i]) if i < len(scores) else 0,
                "confidence": min(1.0, match_count / 3.0), "match_count": match_count,
            })
    action_items.sort(key=lambda x: (x["confidence"], x["score"]), reverse=True)
    action_items = action_items[:15]

    # Decisions
    decisions = []
    for i, sent in enumerate(sentences):
        text_lower = sent["text"].lower()
        match_count = sum(1 for p in DECISION_PATTERNS if re.search(p, text_lower, re.IGNORECASE))
        if match_count > 0:
            decisions.append({
                "text": sent["text"], "speaker": sent["speaker"], "timestamp": sent["timestamp"],
                "score": float(scores[i]) if i < len(scores) else 0,
                "confidence": min(1.0, match_count / 2.0),
            })
    decisions.sort(key=lambda x: (x["confidence"], x["score"]), reverse=True)
    decisions = decisions[:10]

    # Questions
    questions = []
    for sent in sentences:
        if re.search(r'\b(?:what|how|why|when|where|who|should we|can we|do we|are we|is there)\b.*\?', sent["text"], re.IGNORECASE):
            questions.append({"text": sent["text"], "speaker": sent["speaker"], "timestamp": sent["timestamp"]})
    questions = questions[:10]

    # Key points (exclude used indices)
    used_indices = set()
    for ai in action_items:
        for i, s in enumerate(sentences):
            if s["text"] == ai["text"]:
                used_indices.add(i)
                break
    for dec in decisions:
        for i, s in enumerate(sentences):
            if s["text"] == dec["text"]:
                used_indices.add(i)
                break
    used_indices.update(set(np.argsort(scores)[::-1][:2]))

    key_points = []
    for idx in np.argsort(scores)[::-1]:
        if len(key_points) >= 8:
            break
        i = int(idx)
        if i in used_indices:
            continue
        sent = sentences[i]
        if len(sent["text"].split()) < 5:
            continue
        key_points.append({"text": sent["text"], "speaker": sent["speaker"], "timestamp": sent["timestamp"], "score": float(scores[i])})

    return {
        "bluf": bluf,
        "key_points": key_points,
        "action_items": action_items,
        "decisions": decisions,
        "questions": questions,
        "keywords": keywords,
        "speaker_analysis": speaker_analysis,
        "statistics": _extract_statistics(transcript, duration_ms),
    }


# ─── Main Entry Points ────────────────────────────────────────────────────────

def summarize_meeting(transcript: str, meeting_name: str = "", duration_ms: int = 0, num_speakers: int = 0) -> dict:
    """Generate a structured meeting summary. Uses LLM if available, falls back to extractive NLP."""
    logger.info(f"Summarizing meeting: {meeting_name or 'unnamed'}")

    # Try LLM first
    if llm_available():
        result = llm_summarize(transcript, meeting_name, duration_ms)
        if result:
            logger.info("Summary generated via LLM")
            result["method"] = "llm"
            return result
        logger.warning("LLM summarization failed, falling back to extractive NLP")

    # Fallback to extractive NLP
    result = extractive_summarize(transcript, meeting_name, duration_ms)
    result["method"] = "extractive"
    result["model"] = "extractive-nlp"
    return result


def answer_question(question: str, transcript: str, summary: Optional[dict] = None) -> str:
    """Answer a question about a meeting. Uses LLM if available, falls back to extractive retrieval."""
    # Try LLM first
    if llm_available():
        answer = llm_answer(question, transcript, summary)
        if answer:
            return answer
        logger.warning("LLM Q&A failed, falling back to extractive retrieval")

    # Fallback: extractive retrieval
    if not transcript or not transcript.strip():
        return "No transcript available to answer questions from."

    question_lower = question.lower().strip()

    # Intent-based responses using summary if available
    if any(w in question_lower for w in ['summary', 'summarize', 'tldr', 'overview', 'bluf']):
        if summary and summary.get('bluf'):
            points = '\n'.join(f"• {kp.get('text','')}" for kp in summary.get('key_points', [])[:3])
            return f"**BLUF:** {summary['bluf']}\n\n**Key points:**\n{points}"
        return "No summary has been generated yet."

    if any(w in question_lower for w in ['action', 'todo', 'task', 'follow up', 'follow-up', 'next steps']):
        if summary and summary.get('action_items'):
            items = '\n'.join(f"• **{ai.get('speaker','')}:** {ai.get('text','')}" for ai in summary['action_items'][:5])
            return f"**Action items identified:**\n{items}"
        return "No action items have been extracted yet."

    if any(w in question_lower for w in ['decision', 'decided', 'agreed', 'conclusion', 'resolved']):
        if summary and summary.get('decisions'):
            items = '\n'.join(f"• **{d.get('speaker','')}:** {d.get('text','')}" for d in summary['decisions'][:5])
            return f"**Decisions made:**\n{items}"
        return "No specific decisions were detected."

    if any(w in question_lower for w in ['who spoke', 'speakers', 'participants', 'who said']):
        if summary and summary.get('speaker_analysis'):
            lines = [f"• **{s['speaker']}**: {s['sentence_count']} statements, {s['word_count']} words ({s['share_of_voice']}%)" for s in summary['speaker_analysis']]
            return f"**Speaker contributions:**\n" + '\n'.join(lines)
        return "Speaker information not available."

    if any(w in question_lower for w in ['duration', 'how long', 'length', 'time']):
        if summary and summary.get('statistics', {}).get('duration'):
            return f"The meeting lasted approximately {summary['statistics']['duration']}."
        return "Meeting duration information not available."

    if any(w in question_lower for w in ['topic', 'topics', 'keywords', 'themes', 'discussed', 'subject']):
        if summary and summary.get('keywords'):
            return f"**Key topics discussed:** {', '.join(summary['keywords'])}"
        return "Topic information not available."

    # General retrieval: find most relevant sentences
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity as cos_sim

    sentences = split_into_sentences(transcript)
    if not sentences:
        return "I couldn't find relevant content in the transcript."

    all_texts = [question] + [s["text"] for s in sentences]
    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
    try:
        tfidf = vectorizer.fit_transform(all_texts)
    except ValueError:
        vectorizer = TfidfVectorizer(stop_words=None)
        tfidf = vectorizer.fit_transform(all_texts)

    q_vec = tfidf[0:1]
    s_vecs = tfidf[1:]
    sims = cos_sim(q_vec, s_vecs).flatten()
    top_indices = sims.argsort()[::-1][:3]
    relevant = []
    for idx in top_indices:
        if sims[idx] > 0.05:
            sent = sentences[int(idx)]
            relevant.append(f"**{sent['speaker']}** ({sent['timestamp']}): {sent['text']}")

    if relevant:
        return f"Based on the transcript, here's what I found:\n\n" + '\n\n'.join(relevant)
    return f"I couldn't find specific information about \"{question}\" in this transcript."
