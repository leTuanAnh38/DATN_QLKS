"""API AI phân tích file Excel / CSV / Ảnh / PDF / Văn bản danh sách khách đoàn."""
import base64
import csv
import datetime as dt
import io
import json
import logging
import os
import re
import zipfile
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

import requests
from django.conf import settings
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.views import APIView

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8MB
MAX_XML_UNCOMPRESSED_BYTES = 12 * 1024 * 1024  # Chống zip bomb
MAX_TABULAR_ROWS = 300
AI_TABULAR_CHUNK_SIZE = 80
GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash']

ALLOWED_IMAGE_EXTS = {'.jpg', '.jpeg', '.png', '.webp'}
ALLOWED_IMAGE_MIMES = {'image/jpeg', 'image/jpg', 'image/png', 'image/webp'}
ALLOWED_TEXT_EXTS = {'.csv', '.tsv', '.txt'}

EXCEL_BUILTIN_DATE_FMT_IDS = {14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47}

HEADER_STOP_WORDS = {
    'stt', 'no', 'no.', '#', 'họ tên', 'họ và tên', 'ho ten', 'ho va ten',
    'tên khách', 'full name', 'fullname', 'name', 'guest name', 'khách hàng',
    'tổng cộng', 'tong cong', 'total', 'danh sách', 'danh sach', 'ghi chú',
}


class GroupGuestAiAnonThrottle(AnonRateThrottle):
    scope = 'group_ai_anon'


class GroupGuestAiUserThrottle(UserRateThrottle):
    scope = 'group_ai_user'


def _get_gemini_api_key():
    if hasattr(settings, 'GEMINI_API_KEY'):
        key = (getattr(settings, 'GEMINI_API_KEY', '') or '').strip()
    else:
        key = (os.environ.get('GEMINI_API_KEY') or '').strip()
    if not key or 'your_gemini_api_key' in key.lower() or 'your_api_key' in key.lower():
        return ''
    return key


def _col_letters_to_index(letters: str) -> int:
    idx = 0
    for ch in letters.upper():
        if 'A' <= ch <= 'Z':
            idx = idx * 26 + (ord(ch) - ord('A') + 1)
    return max(0, idx - 1)


def _excel_serial_to_dmy(serial_val: float) -> str:
    """Chuyển Excel date serial (hệ 1900) sang chuỗi DD/MM/YYYY."""
    try:
        days = int(round(serial_val))
        if days < 1 or days > 80000:
            return ''
        base = dt.date(1899, 12, 30)
        d = base + dt.timedelta(days=days)
        if 1900 <= d.year <= 2100:
            return d.strftime('%d/%m/%Y')
    except Exception:
        pass
    return ''


def _is_excel_date_format_code(fmt_code: str) -> bool:
    if not fmt_code:
        return False
    # Bỏ chuỗi trong ngoặc vuông (màu/locale) và chuỗi trong ngoặc kép
    cleaned = re.sub(r'\[[^\]]*\]', '', fmt_code)
    cleaned = re.sub(r'"[^"]*"', '', cleaned).lower()
    if any(sym in cleaned for sym in ('%', '#')):
        return False
    return bool(re.search(r'(yyyy|yy|dd|mm)', cleaned))


def _read_zip_member_limited(zf: zipfile.ZipFile, name: str) -> bytes:
    info = zf.getinfo(name)
    if info.file_size > MAX_XML_UNCOMPRESSED_BYTES:
        raise ValueError('Tệp Excel quá lớn hoặc có cấu trúc bất thường.')
    with zf.open(info, 'r') as fp:
        data = fp.read(MAX_XML_UNCOMPRESSED_BYTES + 1)
    if len(data) > MAX_XML_UNCOMPRESSED_BYTES:
        raise ValueError('Tệp Excel quá lớn hoặc có cấu trúc bất thường.')
    return data


def _extract_xlsx_rows(raw_bytes: bytes):
    """Đọc bảng dữ liệu từ file .xlsx thuần Python (không cần thư viện ngoài)."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except zipfile.BadZipFile as exc:
        raise ValueError('Tệp .xlsx bị lỗi hoặc không đúng định dạng Excel.') from exc

    with zf:
        names = set(zf.namelist())

        # 1. Đọc sharedStrings.xml (nếu có)
        shared_strings = []
        if 'xl/sharedStrings.xml' in names:
            ss_xml = _read_zip_member_limited(zf, 'xl/sharedStrings.xml')
            ss_root = ET.fromstring(ss_xml)
            for si in ss_root.iter():
                if si.tag.endswith('}si') or si.tag == 'si':
                    text_parts = [
                        (t.text or '')
                        for t in si.iter()
                        if t.tag.endswith('}t') or t.tag == 't'
                    ]
                    shared_strings.append(''.join(text_parts))

        # 2. Đọc styles.xml để nhận diện cột ngày sinh dạng Excel serial
        date_style_indices = set()
        if 'xl/styles.xml' in names:
            try:
                styles_xml = _read_zip_member_limited(zf, 'xl/styles.xml')
                styles_root = ET.fromstring(styles_xml)
                custom_date_fmt_ids = set()
                for elem in styles_root.iter():
                    if elem.tag.endswith('}numFmt') or elem.tag == 'numFmt':
                        fmt_id = elem.attrib.get('numFmtId')
                        fmt_code = elem.attrib.get('formatCode', '')
                        if fmt_id and fmt_id.isdigit() and _is_excel_date_format_code(fmt_code):
                            custom_date_fmt_ids.add(int(fmt_id))

                all_date_fmt_ids = EXCEL_BUILTIN_DATE_FMT_IDS | custom_date_fmt_ids
                for elem in styles_root.iter():
                    if elem.tag.endswith('}cellXfs') or elem.tag == 'cellXfs':
                        xf_idx = 0
                        for child in elem:
                            if child.tag.endswith('}xf') or child.tag == 'xf':
                                nf = child.attrib.get('numFmtId', '')
                                if nf.isdigit() and int(nf) in all_date_fmt_ids:
                                    date_style_indices.add(xf_idx)
                                xf_idx += 1
            except Exception as exc:
                logger.debug('Không đọc được styles.xml khi parse xlsx: %s', exc)

        # 3. Tìm tất cả sheet theo thứ tự sheet1, sheet2...
        sheet_names = [
            n for n in names
            if re.match(r'^xl/worksheets/sheet\d+\.xml$', n, re.IGNORECASE)
        ]
        sheet_names.sort(key=lambda s: int(re.search(r'(\d+)\.xml$', s).group(1)))
        if not sheet_names:
            raise ValueError('Không tìm thấy trang tính (worksheet) nào trong tệp Excel.')

        rows = []
        for sheet_name in sheet_names:
            sheet_xml = _read_zip_member_limited(zf, sheet_name)
            sheet_root = ET.fromstring(sheet_xml)
            sheet_rows = []
            for row_elem in sheet_root.iter():
                if not (row_elem.tag.endswith('}row') or row_elem.tag == 'row'):
                    continue
                row_cells = {}
                max_col = -1
                auto_col = 0
                for c_elem in row_elem:
                    if not (c_elem.tag.endswith('}c') or c_elem.tag == 'c'):
                        continue
                    ref = c_elem.attrib.get('r', '')
                    m_col = re.match(r'^([A-Za-z]+)', ref)
                    col_idx = _col_letters_to_index(m_col.group(1)) if m_col else auto_col
                    auto_col = col_idx + 1

                    c_type = c_elem.attrib.get('t', '')
                    c_style = c_elem.attrib.get('s', '')

                    val_str = ''
                    if c_type == 'inlineStr':
                        val_str = ''.join(
                            (t.text or '')
                            for t in c_elem.iter()
                            if t.tag.endswith('}t') or t.tag == 't'
                        )
                    else:
                        v_elem = None
                        for child in c_elem:
                            if child.tag.endswith('}v') or child.tag == 'v':
                                v_elem = child
                                break
                        raw_v = (v_elem.text or '').strip() if v_elem is not None else ''
                        if c_type == 's' and raw_v.isdigit():
                            s_idx = int(raw_v)
                            val_str = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else ''
                        elif c_type in ('str', 'b', 'e'):
                            val_str = raw_v
                        elif raw_v:
                            # Ô kiểu số hoặc ngày serial
                            try:
                                fval = float(raw_v)
                                if c_style.isdigit() and int(c_style) in date_style_indices:
                                    val_str = _excel_serial_to_dmy(fval) or raw_v
                                elif abs(fval - round(fval)) < 1e-6 and abs(fval) < 1e16:
                                    val_str = str(int(round(fval)))
                                else:
                                    val_str = raw_v
                            except ValueError:
                                val_str = raw_v

                    cleaned_val = ' '.join(str(val_str).split()).strip()
                    if cleaned_val:
                        row_cells[col_idx] = cleaned_val
                        if col_idx > max_col:
                            max_col = col_idx

                if max_col >= 0:
                    row_list = [row_cells.get(i, '') for i in range(min(max_col + 1, 30))]
                    if any(cell for cell in row_list):
                        sheet_rows.append(row_list)
                        if len(sheet_rows) >= MAX_TABULAR_ROWS:
                            break

            if sheet_rows:
                rows = sheet_rows
                break

        return rows


class _SimpleHtmlTableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self._in_cell = False
        self._current_row = []
        self._current_cell = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == 'tr':
            self._current_row = []
        elif t in ('td', 'th'):
            self._in_cell = True
            self._current_cell = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in ('td', 'th') and self._in_cell:
            self._in_cell = False
            cell_text = ' '.join(''.join(self._current_cell).split()).strip()
            self._current_row.append(cell_text)
        elif t == 'tr':
            if any(c for c in self._current_row):
                self.rows.append(self._current_row[:30])
            self._current_row = []

    def handle_data(self, data):
        if self._in_cell:
            self._current_cell.append(data)


def _decode_bytes_text(raw_bytes: bytes) -> str:
    for enc in ('utf-8-sig', 'utf-16', 'cp1258', 'latin-1'):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode('utf-8', errors='replace')


def _extract_text_rows(raw_text: str):
    """Tách văn bản CSV / TSV / HTML table / danh sách copy-paste thành mảng dòng."""
    text = (raw_text or '').strip()
    if not text:
        return []

    if '<table' in text.lower() and '<tr' in text.lower():
        parser = _SimpleHtmlTableParser()
        parser.feed(text)
        return parser.rows[:MAX_TABULAR_ROWS]

    lines = [ln for ln in text.splitlines() if ln.strip()][:MAX_TABULAR_ROWS]
    if not lines:
        return []

    sample = '\n'.join(lines[:15])
    delimiter = None
    for cand in ('\t', ';', '|', ','):
        if sum(1 for ln in lines[:10] if cand in ln) >= max(1, len(lines[:10]) // 2):
            delimiter = cand
            break

    rows = []
    if delimiter in ('\t', ',', ';', '|'):
        reader = csv.reader(io.StringIO('\n'.join(lines)), delimiter=delimiter)
        for row in reader:
            cleaned = [' '.join(c.split()).strip() for c in row[:30]]
            if any(cleaned):
                rows.append(cleaned)
    else:
        for ln in lines:
            parts = [p.strip() for p in re.split(r'\s{2,}|\s+-\s+', ln.strip()) if p.strip()]
            if parts:
                rows.append(parts[:30])

    return rows[:MAX_TABULAR_ROWS]


def _normalize_gender(raw_val: str) -> str:
    g = (raw_val or '').strip().lower()
    if not g:
        return 'Nam'
    if any(k in g for k in ('nữ', 'nu', 'female', 'woman', 'bà', 'cô', 'chị', 'ms', 'mrs', 'miss')) or g == 'f':
        return 'Nữ'
    if any(k in g for k in ('khác', 'khac', 'other')):
        return 'Khác'
    return 'Nam'


def _normalize_dob_iso(raw_val) -> str:
    """Chuẩn hóa ngày sinh về YYYY-MM-DD (hỗ trợ dd/mm/yyyy, yyyy-mm-dd, Excel serial)."""
    if raw_val is None:
        return ''
    s = str(raw_val).strip()
    if not s:
        return ''

    # Dạng YYYY-MM-DD hoặc YYYY/MM/DD
    m_iso = re.match(r'^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$', s)
    if m_iso:
        y, m, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        try:
            return dt.date(y, m, d).strftime('%Y-%m-%d')
        except ValueError:
            return ''

    # Dạng DD/MM/YYYY hoặc DD-MM-YYYY hoặc DD.MM.YYYY
    m_dmy = re.match(r'^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$', s)
    if m_dmy:
        d, m, y = int(m_dmy.group(1)), int(m_dmy.group(2)), int(m_dmy.group(3))
        if m > 12 and d <= 12:
            d, m = m, d
        try:
            return dt.date(y, m, d).strftime('%Y-%m-%d')
        except ValueError:
            return ''

    # Dạng Excel serial (nếu AI/file trả về số thuần 5 chữ số)
    if re.match(r'^\d{4,5}(?:\.0+)?$', s):
        dmy = _excel_serial_to_dmy(float(s))
        if dmy:
            return _normalize_dob_iso(dmy)

    return ''


def _iso_to_dmy(iso_str: str) -> str:
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})$', (iso_str or '').strip())
    if not m:
        return (iso_str or '').strip()
    return f'{m.group(3)}/{m.group(2)}/{m.group(1)}'


def _clean_id_number(raw_val) -> str:
    if raw_val is None:
        return ''
    s = str(raw_val).strip()
    if re.match(r'^\d+\.0+$', s):
        s = s.split('.')[0]
    s = re.sub(r'[\s\-]+', '', s)
    if len(s) < 6 or len(s) > 25:
        return ''
    # Bỏ qua nếu là ngày sinh nhầm sang ô CCCD
    if re.match(r'^\d{1,2}/\d{1,2}/\d{4}$', s) or re.match(r'^\d{4}/\d{1,2}/\d{1,2}$', s):
        return ''
    return s.upper()


def _normalize_guest_item(item: dict):
    if not isinstance(item, dict):
        return None

    raw_name = ' '.join(str(item.get('full_name') or item.get('name') or '').split()).strip()
    # Bỏ prefix STT kiểu "1. Nguyễn Văn A" hoặc "01 - Nguyễn Văn A"
    raw_name = re.sub(r'^\d{1,3}\s*[.)\-:]\s*', '', raw_name).strip()
    if not raw_name or len(raw_name) < 2:
        return None
    if raw_name.isdigit() or raw_name.lower() in HEADER_STOP_WORDS:
        return None
    # Bỏ các dòng tiêu đề báo cáo phổ biến
    low_name = raw_name.lower()
    if any(low_name.startswith(prefix) for prefix in ('danh sách', 'bảng kê', 'cộng hòa', 'tổng cộng', 'rooming list')):
        return None

    id_number = _clean_id_number(item.get('id_number') or item.get('id_card') or item.get('cccd') or '')
    raw_id_type = str(item.get('id_type') or '').strip().upper()
    if raw_id_type == 'PASSPORT' or (id_number and re.search(r'[A-Z]', id_number)):
        id_type = 'PASSPORT'
    else:
        id_type = 'CCCD'

    gender = _normalize_gender(str(item.get('gender') or ''))
    dob_iso = _normalize_dob_iso(item.get('date_of_birth') or item.get('dob') or '')
    nationality = ' '.join(str(item.get('nationality') or 'Việt Nam').split()).strip() or 'Việt Nam'

    return {
        'full_name': raw_name[:120],
        'id_type': id_type,
        'id_number': id_number,
        'gender': gender,
        'date_of_birth': dob_iso,
        'nationality': nationality[:60],
    }


def _detect_header_mapping(rows):
    """Dò dòng tiêu đề cột tiếng Việt / tiếng Anh để ánh xạ chính xác vị trí các cột."""
    name_keys = ('họ và tên', 'họ tên', 'ho va ten', 'ho ten', 'full name', 'fullname', 'tên khách', 'guest name', 'họ & tên')
    id_keys = ('cccd', 'cmnd', 'căn cước', 'can cuoc', 'hộ chiếu', 'ho chieu', 'passport', 'giấy tờ', 'số giấy tờ', 'id number', 'id card', 'số id')
    gender_keys = ('giới tính', 'gioi tinh', 'gender', 'sex', 'phái', 'mr/ms')
    dob_keys = ('ngày sinh', 'ngay sinh', 'năm sinh', 'nam sinh', 'dob', 'birth', 'date of birth', 'sinh ngày')
    nat_keys = ('quốc tịch', 'quoc tich', 'nationality', 'country')

    for r_idx, row in enumerate(rows[:12]):
        mapping = {}
        for c_idx, cell in enumerate(row):
            c_low = (cell or '').strip().lower()
            if not c_low:
                continue
            if 'full_name' not in mapping and (any(k in c_low for k in name_keys) or c_low in ('tên', 'ten', 'name')):
                mapping['full_name'] = c_idx
            elif 'id_number' not in mapping and any(k in c_low for k in id_keys):
                mapping['id_number'] = c_idx
            elif 'gender' not in mapping and any(k in c_low for k in gender_keys):
                mapping['gender'] = c_idx
            elif 'date_of_birth' not in mapping and any(k in c_low for k in dob_keys):
                mapping['date_of_birth'] = c_idx
            elif 'nationality' not in mapping and any(k in c_low for k in nat_keys):
                mapping['nationality'] = c_idx

        if 'full_name' in mapping and (len(mapping) >= 2 or len(row) <= 2):
            return r_idx, mapping

    return -1, {}


def _is_probable_id(val: str) -> bool:
    s = re.sub(r'[\s\-]+', '', (val or '').strip())
    if re.match(r'^\d{9,12}$', s):
        return True
    if re.match(r'^[A-Za-z]{1,2}\d{6,9}$', s):
        return True
    return False


def _is_probable_gender(val: str) -> bool:
    s = (val or '').strip().lower()
    return s in ('nam', 'nữ', 'nu', 'male', 'female', 'm', 'f', 'khác', 'khac', 'other', 'mr', 'ms', 'mrs')


def _is_probable_dob(val: str) -> bool:
    return bool(_normalize_dob_iso(val))


def _parse_tabular_heuristic(rows):
    """Bộ phân tích bảng dự phòng thông minh khi không dùng Gemini (hỗ trợ cả file có header lẫn không header)."""
    if not rows:
        return []

    header_idx, mapping = _detect_header_mapping(rows)
    guests = []

    if header_idx >= 0 and 'full_name' in mapping:
        for row in rows[header_idx + 1:]:
            def _cell(key):
                idx = mapping.get(key)
                return row[idx] if idx is not None and idx < len(row) else ''

            item = _normalize_guest_item({
                'full_name': _cell('full_name'),
                'id_number': _cell('id_number'),
                'gender': _cell('gender'),
                'date_of_birth': _cell('date_of_birth'),
                'nationality': _cell('nationality') or 'Việt Nam',
            })
            if item:
                guests.append(item)
        return guests

    # Không tìm thấy dòng tiêu đề rõ ràng -> tự dò vai trò từng ô trên mỗi dòng
    for row in rows:
        cells = [c.strip() for c in row if c and c.strip()]
        if not cells:
            continue
        # Bỏ cột STT đầu dòng (ví dụ "1", "02", "3.")
        if len(cells) >= 2 and re.match(r'^\d{1,3}\.?$', cells[0]):
            cells = cells[1:]

        full_name = ''
        id_number = ''
        gender = ''
        dob = ''
        nationality = 'Việt Nam'

        for cell in cells:
            if not dob and _is_probable_dob(cell):
                dob = cell
            elif not gender and _is_probable_gender(cell):
                gender = cell
            elif not id_number and _is_probable_id(cell):
                # Bỏ số điện thoại VN 10 số bắt đầu 03/05/07/08/09 nếu đã có số 12 chữ số sau đó
                id_number = cell
            elif not full_name and not cell.isdigit() and '@' not in cell and len(cell) >= 2:
                full_name = cell

        # Nếu dòng có cả SĐT 10 số lẫn CCCD 12 số, ưu tiên số 12 chữ số cho CCCD
        if id_number and len(re.sub(r'\D', '', id_number)) == 10:
            for cell in cells:
                cleaned = re.sub(r'[\s\-]+', '', cell)
                if re.match(r'^\d{12}$', cleaned):
                    id_number = cleaned
                    break

        item = _normalize_guest_item({
            'full_name': full_name,
            'id_number': id_number,
            'gender': gender,
            'date_of_birth': dob,
            'nationality': nationality,
        })
        if item:
            guests.append(item)

    return guests


def _call_gemini_guest_json(parts, api_key: str, max_tokens: int = 8192, timeout: int = 25):
    payload = {
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {
            'temperature': 0.1,
            'maxOutputTokens': max_tokens,
            'responseMimeType': 'application/json',
            'thinkingConfig': {'thinkingBudget': 0},
        },
    }
    last_err = None
    for model_name in GEMINI_MODELS:
        url = f'https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}'
        try:
            resp = requests.post(url, json=payload, headers={'Content-Type': 'application/json'}, timeout=timeout)
            if resp.status_code != 200:
                last_err = f'HTTP {resp.status_code}'
                if resp.status_code == 400 and model_name != GEMINI_MODELS[0]:
                    fallback_payload = {
                        'contents': payload['contents'],
                        'generationConfig': {'temperature': 0.1, 'maxOutputTokens': max_tokens},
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
            if not text:
                continue
            cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict) and isinstance(parsed.get('guests'), list):
                return parsed, model_name
        except Exception as exc:
            last_err = str(exc)
            logger.warning('Group Guest AI Gemini call failed (%s): %s', model_name, exc)
    return None, last_err


GUEST_LIST_AI_PROMPT = (
    'Bạn là hệ thống trích xuất danh sách khách lưu trú đoàn (Rooming List) cho khách sạn tại Việt Nam.\n'
    'Hãy đọc dữ liệu đầu vào (có thể là bảng Excel, CSV, tin nhắn Zalo, ảnh chụp danh sách hoặc file PDF) và trích xuất TẤT CẢ các hành khách/khách lưu trú có trong danh sách.\n'
    'Quy tắc bắt buộc:\n'
    '1. Bỏ qua hoàn toàn dòng tiêu đề công ty, dòng tên cột (STT, Họ tên, Phòng ban...), dòng ghi chú, dòng tổng cộng và các cột thừa như STT, SĐT, Email, Chức vụ, Phòng ban.\n'
    '2. Tự động nhận diện đúng cột dù thứ tự cột bị đảo lộn hoặc viết gộp.\n'
    '3. Giữ nguyên số 0 ở đầu số CCCD/CMND (ví dụ 048095001234). Nếu là số Hộ chiếu có chữ cái (ví dụ B1234567) thì đặt id_type là "PASSPORT", ngược lại là "CCCD". Không bịa đặt số CCCD nếu danh sách không có (để chuỗi rỗng "").\n'
    '4. Không nhầm Số điện thoại (thường bắt đầu 03/05/07/08/09 dài 10 số, hoặc nằm ở cột SĐT/Phone) thành số CCCD (thường 12 số hoặc 9 số CMND).\n'
    '5. Chuẩn hóa gender thành đúng 1 trong 3 giá trị: "Nam", "Nữ", "Khác" (nhận diện cả M/F, Male/Female, Ông/Bà, Mr/Ms).\n'
    '6. Chuẩn hóa date_of_birth sang định dạng "YYYY-MM-DD" (nếu không có để "").\n'
    '7. Trả về DUY NHẤT JSON hợp lệ theo schema:\n'
    '{"guests": [{"full_name": "Nguyễn Văn A", "id_type": "CCCD", "id_number": "048095001234", "gender": "Nam", "date_of_birth": "1995-05-20", "nationality": "Việt Nam"}]}'
)


def _parse_tabular_with_gemini(rows, api_key: str):
    """Phân tích dữ liệu bảng theo từng khối 80 dòng bằng Gemini AI để không bao giờ bị cắt JSON."""
    if not rows or not api_key:
        return None, None

    # Giữ dòng đầu tiên (header) cho mỗi chunk để AI luôn biết ngữ cảnh tên cột
    header_idx, _ = _detect_header_mapping(rows)
    header_line = '\t'.join(rows[header_idx]) if header_idx >= 0 else ''
    data_rows = rows[header_idx + 1:] if header_idx >= 0 else rows

    all_guests = []
    used_model = None
    chunks = [
        data_rows[i:i + AI_TABULAR_CHUNK_SIZE]
        for i in range(0, min(len(data_rows), MAX_TABULAR_ROWS), AI_TABULAR_CHUNK_SIZE)
    ]

    for chunk in chunks:
        lines = []
        if header_line:
            lines.append(header_line)
        for r in chunk:
            lines.append('\t'.join(r))
        table_text = '\n'.join(lines)

        parts = [
            {'text': GUEST_LIST_AI_PROMPT},
            {'text': f'Dữ liệu bảng đầu vào:\n{table_text}'},
        ]
        parsed, model_or_err = _call_gemini_guest_json(parts, api_key=api_key, max_tokens=8192, timeout=25)
        if not parsed:
            return None, model_or_err
        used_model = model_or_err
        for item in parsed.get('guests', []):
            norm = _normalize_guest_item(item)
            if norm:
                all_guests.append(norm)

    return all_guests, used_model


def _build_guest_summary(guests):
    male_count = sum(1 for g in guests if g['gender'] == 'Nam')
    female_count = sum(1 for g in guests if g['gender'] == 'Nữ')
    other_count = len(guests) - male_count - female_count
    with_id_count = sum(1 for g in guests if g['id_number'])
    missing_id_count = len(guests) - with_id_count

    seen_ids = set()
    dup_ids = []
    for g in guests:
        num = g['id_number']
        if not num:
            continue
        if num in seen_ids and num not in dup_ids:
            dup_ids.append(num)
        seen_ids.add(num)

    formatted_lines = [
        f"{g['full_name']}\t{g['id_number']}\t{g['gender']}\t{_iso_to_dmy(g['date_of_birth'])}"
        for g in guests
    ]

    warnings = []
    if dup_ids:
        warnings.append(f"Phát hiện {len(dup_ids)} số CCCD/Hộ chiếu bị trùng lặp: {', '.join(dup_ids[:5])}.")
    if missing_id_count > 0:
        warnings.append(f"Có {missing_id_count} khách chưa có số CCCD/Hộ chiếu — bạn có thể bổ sung sau khi nạp.")

    return {
        'total_guests': len(guests),
        'male_count': male_count,
        'female_count': female_count,
        'other_count': other_count,
        'with_id_count': with_id_count,
        'missing_id_count': missing_id_count,
        'duplicate_id_numbers': dup_ids,
    }, '\n'.join(formatted_lines), warnings


class GroupGuestListAiParseView(APIView):
    """
    POST /api/bookings/groups/ai-parse-guest-list/
    Nhận:
      - `file`: tệp Excel (.xlsx, .csv, .tsv, .txt, HTML-.xls), PDF (.pdf) hoặc ảnh chụp danh sách (.jpg, .png, .webp)
      - hoặc `raw_text`: văn bản dán tự do (từ Zalo, Excel, Word...) cần AI chuẩn hóa
    Trả về danh sách khách chuẩn hóa + formatted_text đổ vào ô dán + thống kê tổng số người.
    """
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_classes = [GroupGuestAiAnonThrottle, GroupGuestAiUserThrottle]

    def post(self, request):
        uploaded = request.FILES.get('file')
        raw_text = (request.data.get('raw_text') or '').strip()

        if not uploaded and not raw_text:
            return Response(
                {'success': False, 'message': 'Vui lòng chọn tệp danh sách (Excel, CSV, Ảnh, PDF) hoặc nhập văn bản cần AI phân tích.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        api_key = _get_gemini_api_key()
        guests = []
        engine = 'heuristic'
        model_used = ''
        source_type = 'text'
        filename = ''

        if uploaded:
            filename = (getattr(uploaded, 'name', '') or '').strip()
            ext = os.path.splitext(filename.lower())[1]
            mime = (getattr(uploaded, 'content_type', '') or '').lower().split(';')[0].strip()

            raw_bytes = uploaded.read()
            if not raw_bytes:
                return Response(
                    {'success': False, 'message': 'Tệp tải lên bị rỗng. Vui lòng kiểm tra lại.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if len(raw_bytes) > MAX_UPLOAD_BYTES:
                return Response(
                    {'success': False, 'message': 'Tệp vượt quá dung lượng tối đa 8MB. Vui lòng chọn tệp nhẹ hơn.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # 1. File Excel .xlsx
            if ext == '.xlsx' or mime == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
                source_type = 'xlsx'
                try:
                    rows = _extract_xlsx_rows(raw_bytes)
                except ValueError as exc:
                    return Response({'success': False, 'message': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
                except Exception as exc:
                    logger.warning('Lỗi đọc file xlsx %s: %s', filename, exc)
                    return Response(
                        {'success': False, 'message': 'Không thể đọc cấu trúc tệp .xlsx. Vui lòng lưu lại bằng Excel và thử lại.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if not rows:
                    return Response(
                        {'success': False, 'message': 'Tệp Excel không có dữ liệu khách nào.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if api_key:
                    ai_guests, model_or_err = _parse_tabular_with_gemini(rows, api_key)
                    if ai_guests:
                        guests = ai_guests
                        engine = 'gemini'
                        model_used = model_or_err or ''

                if not guests:
                    guests = _parse_tabular_heuristic(rows)
                    engine = 'heuristic'

            # 2. File .xls cũ (kiểm tra HTML table hay binary OLE2)
            elif ext == '.xls' or mime == 'application/vnd.ms-excel':
                if raw_bytes[:4] == b'\xd0\xcf\x11\xe0':
                    return Response(
                        {
                            'success': False,
                            'message': 'Định dạng Excel cũ (.xls 97-2003) chưa hỗ trợ đọc trực tiếp. Vui lòng mở file bằng Excel và chọn "Save As" sang .xlsx hoặc .csv rồi tải lên lại.',
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                source_type = 'xls_html'
                decoded = _decode_bytes_text(raw_bytes)
                rows = _extract_text_rows(decoded)
                if api_key and rows:
                    ai_guests, model_or_err = _parse_tabular_with_gemini(rows, api_key)
                    if ai_guests:
                        guests = ai_guests
                        engine = 'gemini'
                        model_used = model_or_err or ''
                if not guests:
                    guests = _parse_tabular_heuristic(rows)
                    engine = 'heuristic'

            # 3. File CSV / TSV / TXT
            elif ext in ALLOWED_TEXT_EXTS or mime in ('text/csv', 'text/plain', 'text/tab-separated-values'):
                source_type = 'csv' if ext == '.csv' else 'text'
                decoded = _decode_bytes_text(raw_bytes)
                rows = _extract_text_rows(decoded)
                if api_key and rows:
                    ai_guests, model_or_err = _parse_tabular_with_gemini(rows, api_key)
                    if ai_guests:
                        guests = ai_guests
                        engine = 'gemini'
                        model_used = model_or_err or ''
                if not guests:
                    guests = _parse_tabular_heuristic(rows)
                    engine = 'heuristic'

            # 4. File Ảnh chụp hoặc PDF -> Gemini Multimodal
            elif ext in ALLOWED_IMAGE_EXTS or mime in ALLOWED_IMAGE_MIMES or ext == '.pdf' or mime == 'application/pdf':
                is_pdf = (ext == '.pdf' or mime == 'application/pdf')
                source_type = 'pdf' if is_pdf else 'image'
                if not api_key:
                    return Response(
                        {
                            'success': False,
                            'message': 'Máy chủ chưa cấu hình GEMINI_API_KEY nên chưa thể đọc file ảnh/PDF. Bạn vui lòng tải file Excel (.xlsx/.csv) thay thế.',
                        },
                        status=status.HTTP_503_SERVICE_UNAVAILABLE,
                    )

                final_mime = 'application/pdf' if is_pdf else (
                    'image/png' if ext == '.png' or mime == 'image/png'
                    else 'image/webp' if ext == '.webp' or mime == 'image/webp'
                    else 'image/jpeg'
                )
                parts = [
                    {'text': GUEST_LIST_AI_PROMPT},
                    {
                        'inlineData': {
                            'mimeType': final_mime,
                            'data': base64.b64encode(raw_bytes).decode('ascii'),
                        }
                    },
                ]
                parsed, model_or_err = _call_gemini_guest_json(parts, api_key=api_key, max_tokens=8192, timeout=30)
                if not parsed:
                    return Response(
                        {
                            'success': False,
                            'message': 'AI chưa thể đọc rõ danh sách từ tệp ảnh/PDF này. Vui lòng chụp rõ nét hơn hoặc tải file Excel (.xlsx/.csv).',
                        },
                        status=status.HTTP_502_BAD_GATEWAY,
                    )
                for item in parsed.get('guests', []):
                    norm = _normalize_guest_item(item)
                    if norm:
                        guests.append(norm)
                engine = 'gemini'
                model_used = model_or_err or ''

            else:
                return Response(
                    {
                        'success': False,
                        'message': 'Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp Excel (.xlsx, .csv), văn bản (.txt), PDF hoặc ảnh chụp danh sách (.jpg, .png).',
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        else:
            # Chế độ AI chuẩn hóa văn bản dán tự do (từ Zalo, Word, Excel lộn xộn cột)
            source_type = 'text'
            rows = _extract_text_rows(raw_text)
            if api_key:
                parts = [
                    {'text': GUEST_LIST_AI_PROMPT},
                    {'text': f'Nội dung danh sách khách cần trích xuất:\n{raw_text[:25000]}'},
                ]
                parsed, model_or_err = _call_gemini_guest_json(parts, api_key=api_key, max_tokens=8192, timeout=25)
                if parsed:
                    for item in parsed.get('guests', []):
                        norm = _normalize_guest_item(item)
                        if norm:
                            guests.append(norm)
                    if guests:
                        engine = 'gemini'
                        model_used = model_or_err or ''
            if not guests:
                guests = _parse_tabular_heuristic(rows)
                engine = 'heuristic'

        if not guests:
            return Response(
                {
                    'success': False,
                    'message': 'Không tìm thấy thông tin khách lưu trú hợp lệ nào trong dữ liệu đã gửi. Vui lòng kiểm tra lại tệp hoặc định dạng danh sách.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        summary, formatted_text, warnings = _build_guest_summary(guests)
        return Response(
            {
                'success': True,
                'engine': engine,
                'model': model_used,
                'source_type': source_type,
                'filename': filename,
                'guests': guests,
                'formatted_text': formatted_text,
                'summary': summary,
                'warnings': warnings,
            },
            status=status.HTTP_200_OK,
        )
