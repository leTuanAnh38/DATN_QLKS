"""Helper dùng chung gọi Google Gemini REST API (JSON mode) với fallback model an toàn."""
import json
import logging
import os
import re
import requests
from django.conf import settings

logger = logging.getLogger(__name__)

GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash']


def get_gemini_api_key() -> str:
    if hasattr(settings, 'GEMINI_API_KEY'):
        key = (getattr(settings, 'GEMINI_API_KEY', '') or '').strip()
    else:
        key = (os.environ.get('GEMINI_API_KEY') or '').strip()
    if not key or 'your_gemini_api_key' in key.lower() or 'your_api_key' in key.lower():
        return ''
    return key


def _extract_json_object(raw_text: str):
    cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', (raw_text or '').strip(), flags=re.IGNORECASE).strip()
    if not cleaned:
        return None
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        start = cleaned.find('{')
        end = cleaned.rfind('}')
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start:end + 1])
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
    return None


def call_gemini_json(parts, api_key=None, max_tokens=2048, temperature=0.35, timeout=22):
    """
    Gọi Gemini REST API trả về dict JSON.
    Tự động fallback từ gemini-2.5-flash sang gemini-2.0-flash khi gặp lỗi.
    """
    key = (api_key if api_key is not None else get_gemini_api_key()).strip()
    if not key:
        return None, 'missing_api_key'

    payload = {
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {
            'temperature': temperature,
            'maxOutputTokens': max_tokens,
            'responseMimeType': 'application/json',
            'thinkingConfig': {'thinkingBudget': 0},
        },
    }

    last_err = 'unknown_error'
    for model_name in GEMINI_MODELS:
        url = f'https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={key}'
        try:
            resp = requests.post(url, json=payload, headers={'Content-Type': 'application/json'}, timeout=timeout)
            if resp.status_code != 200:
                last_err = f'HTTP {resp.status_code}'
                if resp.status_code == 400 and model_name != GEMINI_MODELS[0]:
                    fallback_payload = {
                        'contents': payload['contents'],
                        'generationConfig': {'temperature': temperature, 'maxOutputTokens': max_tokens},
                    }
                    resp = requests.post(
                        url, json=fallback_payload, headers={'Content-Type': 'application/json'}, timeout=timeout
                    )
                if resp.status_code != 200:
                    continue

            data = resp.json()
            candidates = data.get('candidates') or []
            if not candidates:
                continue
            text = (candidates[0].get('content', {}).get('parts') or [{}])[0].get('text', '').strip()
            parsed = _extract_json_object(text)
            if parsed is not None:
                return parsed, model_name
            last_err = 'invalid_json'
        except Exception as exc:
            last_err = str(exc)
            logger.warning('Gemini JSON call failed (%s): %s', model_name, exc)

    return None, last_err

