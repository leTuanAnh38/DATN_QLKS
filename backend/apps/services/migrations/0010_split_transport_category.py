# Data migration: tách các dịch vụ Xe đưa đón / Vận chuyển ra khỏi "Tiện ích & Giặt ủi"
# sang nhóm riêng "Đưa đón & Vận chuyển" (idempotent, giữ nguyên toàn bộ ServiceItem.id & lịch sử đơn).

from django.db import migrations


TRANSPORT_CATEGORY_KEYWORDS = (
    'vận chuyển',
    'đưa đón',
    'transport',
    'sân bay',
)

TRANSPORT_ITEM_KEYWORDS = (
    'sân bay',
    'đưa đón',
    'transfer',
    'airport',
    'shuttle',
    'taxi',
    'đón tiễn',
    'thuê xe',
    'xe 4 chỗ',
    'xe 7 chỗ',
    'xe 16 chỗ',
    'limousine',
)


def _is_transport_cat_name(name):
    low = (name or '').strip().lower()
    return any(k in low for k in TRANSPORT_CATEGORY_KEYWORDS)


def _is_transport_item_name(name):
    low = (name or '').strip().lower()
    return any(k in low for k in TRANSPORT_ITEM_KEYWORDS)


def split_transport_category(apps, schema_editor):
    ServiceCategory = apps.get_model('services', 'ServiceCategory')
    ServiceItem = apps.get_model('services', 'ServiceItem')

    # Tìm các dịch vụ xe đưa đón đang nằm sai ở danh mục khác (VD: Tiện ích & Giặt ủi)
    items_to_move = []
    for item in ServiceItem.objects.select_related('category').all():
        cat_name = item.category.name if item.category else ''
        if _is_transport_item_name(item.name) and not _is_transport_cat_name(cat_name):
            items_to_move.append(item)

    if not items_to_move:
        return

    # Tái sử dụng danh mục vận chuyển nếu DB đã có sẵn; nếu chưa thì tạo mới
    transport_cat = None
    for cat in ServiceCategory.objects.all():
        if _is_transport_cat_name(cat.name):
            transport_cat = cat
            break

    if transport_cat is None:
        transport_cat = ServiceCategory.objects.create(
            name='Đưa đón & Vận chuyển',
            icon='car',
            description='Dịch vụ xe đưa đón sân bay, ga tàu và di chuyển riêng theo yêu cầu.',
        )

    for item in items_to_move:
        item.category = transport_cat
        item.save(update_fields=['category'])


def noop_reverse(apps, schema_editor):
    # Không tự gộp ngược lại vì không rõ danh mục cũ của từng dịch vụ sau khi quản trị chỉnh sửa
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('services', '0009_populate_service_details'),
    ]

    operations = [
        migrations.RunPython(split_transport_category, reverse_code=noop_reverse),
    ]

