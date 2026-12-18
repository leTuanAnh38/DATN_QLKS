from decimal import Decimal
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Room, RoomCategory, MaintenanceTicket

User = get_user_model()


# Kiểm thử hiển thị hạng phòng công khai và phân quyền cập nhật trạng thái phòng
class RoomManagementTests(APITestCase):
    def setUp(self):
        self.guest = User.objects.create_user(
            username='room_guest',
            email='room_guest@example.com',
            password='Password123!',
            role='guest',
        )
        self.housekeeper = User.objects.create_user(
            username='room_hk',
            email='room_hk@example.com',
            password='Password123!',
            role='housekeeper',
        )
        self.category = RoomCategory.objects.create(
            name='Suite',
            slug='suite',
            size=55.0,
            bed_type='King',
            capacity=2,
            base_price=Decimal('3000000'),
        )
        self.room = Room.objects.create(
            room_number='301',
            category=self.category,
            status='cleaning',
            floor=3,
        )

    # Kiểm tra người dùng công khai xem được danh sách hạng phòng (không cần đăng nhập)
    def test_public_can_list_room_categories(self):
        res = self.client.get('/api/rooms/categories/')
        self.assertEqual(res.status_code, 200)

    # Kiểm tra khách hàng bị chặn đổi trạng thái phòng (403) trong khi nhân viên buồng phòng cập nhật được (200)
    def test_guest_cannot_update_room_status_while_housekeeper_can(self):
        self.client.force_authenticate(user=self.guest)
        res_guest = self.client.patch(
            f'/api/rooms/admin/rooms/{self.room.id}/status/',
            {'status': 'available'},
            format='json',
        )
        self.assertEqual(res_guest.status_code, 403)

        self.client.force_authenticate(user=self.housekeeper)
        res_hk = self.client.patch(
            f'/api/rooms/admin/rooms/{self.room.id}/status/',
            {'status': 'available'},
            format='json',
        )
        self.assertEqual(res_hk.status_code, 200)
        self.room.refresh_from_db()
        self.assertEqual(self.room.status, 'available')

    # Kiểm tra phân công kỹ thuật viên bảo trì, ẩn/chặn nhân viên tự đổi qua PATCH và chặn cướp phiếu qua /claim/
    def test_maintenance_technician_assignment_and_anti_hijack_rbac(self):
        receptionist = User.objects.create_user(
            username='maint_rec',
            email='maint_rec@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )
        tech_1 = User.objects.create_user(
            username='maint_tech_1',
            email='maint_tech_1@example.com',
            password='Password123!',
            first_name='Nguyễn',
            last_name='Kỹ Thuật 1',
            role='technician',
            is_staff=True,
        )
        tech_2 = User.objects.create_user(
            username='maint_tech_2',
            email='maint_tech_2@example.com',
            password='Password123!',
            first_name='Trần',
            last_name='Kỹ Thuật 2',
            role='technician',
            is_staff=True,
        )

        # 1. Kỹ thuật viên không được gọi assignable-technicians (403)
        self.client.force_authenticate(user=tech_1)
        res_forbid = self.client.get('/api/rooms/maintenance-tickets/assignable-technicians/')
        self.assertEqual(res_forbid.status_code, 403)

        # 2. Lễ tân lấy được danh sách kỹ thuật viên khả dụng
        self.client.force_authenticate(user=receptionist)
        res_list = self.client.get('/api/rooms/maintenance-tickets/assignable-technicians/')
        self.assertEqual(res_list.status_code, 200)
        staff_ids = [s['id'] for s in res_list.data['staff']]
        self.assertIn(tech_1.id, staff_ids)
        self.assertIn(tech_2.id, staff_ids)

        # 3. Lễ tân tạo phiếu và phân công cho tech_1
        ticket = MaintenanceTicket.objects.create(
            room=self.room,
            equipment_name='Điều hòa Daikin',
            issue_type='ac',
            status='fixing',
            created_by=receptionist,
        )
        res_assign = self.client.post(
            f'/api/rooms/maintenance-tickets/{ticket.id}/assign/',
            {'staff_id': tech_1.id},
            format='json',
        )
        self.assertEqual(res_assign.status_code, 200)
        self.assertEqual(res_assign.data['ticket']['technician'], tech_1.id)
        self.assertIn('Kỹ Thuật 1', res_assign.data['ticket']['technician_name'])

        # 4. tech_2 không thể cướp phiếu của tech_1 qua /claim/ (400) và không thể tự đổi qua PATCH (403)
        self.client.force_authenticate(user=tech_2)
        res_hijack = self.client.post(
            f'/api/rooms/maintenance-tickets/{ticket.id}/claim/',
            {'force': True},
            format='json',
        )
        self.assertEqual(res_hijack.status_code, 400)

        res_patch = self.client.patch(
            f'/api/rooms/maintenance-tickets/{ticket.id}/',
            {'technician': tech_2.id},
            format='json',
        )
        self.assertEqual(res_patch.status_code, 403)
        ticket.refresh_from_db()
        self.assertEqual(ticket.technician_id, tech_1.id)

        # 5. Lễ tân đổi sang tech_2 qua /assign/ -> thành công (200)
        self.client.force_authenticate(user=receptionist)
        res_reassign = self.client.post(
            f'/api/rooms/maintenance-tickets/{ticket.id}/assign/',
            {'staff_id': tech_2.id},
            format='json',
        )
        self.assertEqual(res_reassign.status_code, 200)
        ticket.refresh_from_db()
        self.assertEqual(ticket.technician_id, tech_2.id)

        # 6. Kỹ thuật viên tự tạo phiếu mới (dù cố truyền technician_id của đồng nghiệp) -> tự gán chính mình phụ trách
        self.client.force_authenticate(user=tech_1)
        res_self_create = self.client.post(
            '/api/rooms/maintenance-tickets/',
            {
                'room_id': self.room.id,
                'equipment_name': 'Đèn ngủ đầu giường',
                'issue_type': 'electric',
                'technician_id': tech_2.id,
            },
            format='json',
        )
        self.assertEqual(res_self_create.status_code, 201)
        self.assertEqual(res_self_create.data['ticket']['technician'], tech_1.id)
        self.assertIn('Kỹ Thuật 1', res_self_create.data['ticket']['technician_name'])
