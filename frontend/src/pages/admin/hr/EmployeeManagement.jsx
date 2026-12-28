import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getLocalDateString } from '../../../utils/formatters';
import {
    Users,
    UserCheck,
    Crown,
    Briefcase,
    ShieldCheck,
    Search,
    RotateCcw,
    Pencil,
    Lock,
    Unlock,
    Trash2,
    X,
    AlertTriangle,
    CheckCircle2,
    Loader2,
    Mail,
    Phone,
    Eye,
    EyeOff
} from 'lucide-react';
import adminUserService from '../../../services/adminUserService';
import RoleMatrixModal from '../../../components/admin/modals/shared/RoleMatrixModal';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';
import { DEFAULT_ROLE_MATRIX } from '../../../data/roleMatrixData';
import UserAvatar from '../../../components/common/UserAvatar';
import {
    EmployeeCreateModal,
    EmployeeEditModal,
    EmployeeRoleModal,
    EmployeeDeleteModal,
    EmployeeToggleStatusModal,
    EmployeeDetailModal,
    HOTEL_DEPARTMENTS,
    HOTEL_SHIFTS,
    getPositionsByDepartment,
    generateEmployeeCode
} from '../../../components/admin/employees';
import Pagination from '../../../components/common/Pagination';
import { useAuth } from '../../../store/authStore';
import { useHasPermission } from '../../../utils/permission';

// =========================================================================
// DANH MỤC PHÒNG BAN, CHỨC DANH & CA LÀM VIỆC CHUẨN KHÁCH SẠN 5 SAO
// =========================================================================
// HOTEL_DEPARTMENTS & HOTEL_SHIFTS imported from ../../components/admin/employees

export default function EmployeeManagement() {
    const { user: currentUser } = useAuth();
    const currentUserRole = currentUser?.role || '';
    const isManager = !currentUser?.is_superuser && currentUserRole === 'manager';
    const isOwner = !currentUser?.is_superuser && currentUserRole === 'owner';
    const canCreateEmployee = useHasPermission('employees', 'create');
    const canUpdateEmployee = useHasPermission('employees', 'update');
    const canDeleteEmployee = useHasPermission('employees', 'delete');
    // Chỉ Admin và Chủ khách sạn (Owner) mới được phép cấu hình Ma Trận Phân Quyền (RBAC)
    const canManageRoleMatrix = Boolean(
        currentUser?.is_superuser || ['admin', 'owner'].includes(currentUserRole)
    );

    const [employees, setEmployees] = useState([]);
    const [roles, setRoles] = useState(DEFAULT_ROLE_MATRIX);
    const [isLoading, setIsLoading] = useState(true);
    const [stats, setStats] = useState(null);

    // Danh sách vai trò có thể thao tác:
    // - Manager không được gán Admin/Owner/Manager
    // - Owner không được gán Admin Hệ thống
    const availableRoles = useMemo(() => {
        if (isManager) {
            return roles.filter((r) => !['admin', 'owner', 'manager'].includes(r.code || r.role));
        }
        if (isOwner) {
            return roles.filter((r) => (r.code || r.role) !== 'admin');
        }
        return roles;
    }, [roles, isManager, isOwner]);

    // Phân trang (Pagination)
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const currentPageRef = useRef(currentPage);
    useEffect(() => {
        currentPageRef.current = currentPage;
    }, [currentPage]);

    // Bộ lọc
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [departmentFilter, setDepartmentFilter] = useState('all');
    const [shiftFilter, setShiftFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [sortBy, setSortBy] = useState('hierarchy'); // 'hierarchy' | 'newest' | 'name' | 'salary_desc'
    const [showSalary, setShowSalary] = useState(true);
    const hasMountedSearchRef = useRef(false);

    // Modals
    const [isRoleMatrixOpen, setIsRoleMatrixOpen] = useState(false);
    const [isAssignRoleModalOpen, setIsAssignRoleModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isToggleStatusModalOpen, setIsToggleStatusModalOpen] = useState(false);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

    const [selectedEmployee, setSelectedEmployee] = useState(null);

    // Form phân quyền vai trò (Role Assignment)
    const [assignRoleData, setAssignRoleData] = useState({
        role: '',
        department: '',
        position: '',
        shift: '',
        autoSync: true,
    });

    // Form Chỉnh sửa nhân viên
    const [editFormData, setEditFormData] = useState({
        full_name: '',
        email: '',
        phone_number: '',
        address: '',
        password: '',
        showPassword: false,
        employee_code: '',
        department: '',
        position: '',
        shift: '',
        salary_base: '',
        hire_date: '',
        is_active: true,
        customPosition: false,
    });

    // Form Tạo mới nhân viên
    const [createFormData, setCreateFormData] = useState({
        fullName: '',
        email: '',
        phone: '',
        password: 'Password123',
        role: 'receptionist',
        employee_code: '',
        department: 'Lễ Tân & Tiền Sảnh',
        position: 'Nhân Viên Lễ Tân (Receptionist)',
        shift: 'Ca Sáng (06:00 - 14:00)',
        salary_base: '11000000',
        hire_date: getLocalDateString(),
        customPosition: false,
    });

    const [alertMessage, setAlertMessage] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // getPositionsByDepartment & generateEmployeeCode imported from ../../components/admin/employees

    // Lấy dữ liệu nhân sự từ backend
    const fetchEmployees = async (page = null, silent = false) => {
        if (!silent) setIsLoading(true);
        const targetPage = page !== null ? page : currentPageRef.current;
        const params = { page: targetPage, sort: sortBy };
        if (searchTerm) params.q = searchTerm;
        if (roleFilter !== 'all') params.role = roleFilter;
        if (departmentFilter !== 'all') params.department = departmentFilter;
        if (shiftFilter !== 'all') params.shift = shiftFilter;
        if (statusFilter !== 'all') params.is_active = statusFilter;

        const res = await adminUserService.getEmployees(params);
        if (res.success) {
            const list = res.results || res.employees || [];
            setEmployees(list);
            setTotalCount(res.count !== undefined ? res.count : list.length);
            setTotalPages(res.total_pages || Math.ceil((res.count || list.length) / 10) || 1);
            if (res.roles) setRoles(res.roles);
            if (res.stats) setStats(res.stats);
        }
        if (!silent) setIsLoading(false);
    };

    // Load khi bộ lọc hoặc thứ tự sắp xếp thay đổi -> reset về trang 1
    useEffect(() => {
        setCurrentPage(1);
        fetchEmployees(1);
    }, [roleFilter, departmentFilter, shiftFilter, statusFilter, sortBy]);

    // Tự động tìm kiếm sau 300ms khi gõ (tránh gọi trùng khi mới mount)
    useEffect(() => {
        if (!hasMountedSearchRef.current) {
            hasMountedSearchRef.current = true;
            return;
        }
        const timer = setTimeout(() => {
            setCurrentPage(1);
            fetchEmployees(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    // Xử lý chuyển trang
    const handlePageChange = (newPage) => {
        setCurrentPage(newPage);
        fetchEmployees(newPage);
    };

    // Nạp thêm chi tiết bảng ma trận phân quyền vai trò từ API
    useEffect(() => {
        const loadRoles = async () => {
            const roleRes = await adminUserService.getRoles();
            if (roleRes.success && roleRes.roles && roleRes.roles.length > 0) {
                setRoles(roleRes.roles);
            }
        };
        loadRoles();
    }, []);

    // Tìm kiếm
    const handleSearchSubmit = (e) => {
        e.preventDefault();
        setCurrentPage(1);
        fetchEmployees(1);
    };

    // =========================================================================
    // 1. CHỨC NĂNG THÊM MỚI NHÂN VIÊN
    // =========================================================================
    const handleOpenCreate = () => {
        const defaultDept = 'Lễ Tân & Tiền Sảnh';
        const positions = getPositionsByDepartment(defaultDept);
        setCreateFormData({
            fullName: '',
            email: '',
            phone: '',
            password: 'Password123',
            role: 'receptionist',
            employee_code: generateEmployeeCode(defaultDept),
            department: defaultDept,
            position: positions[0] || 'Nhân Viên Lễ Tân (Receptionist)',
            shift: 'Ca Sáng (06:00 - 14:00)',
            salary_base: '11000000',
            hire_date: getLocalDateString(),
            customPosition: false,
        });
        setIsCreateModalOpen(true);
    };

    // Khi đổi vai trò trong form thêm mới: tự động gợi ý phòng ban & chức danh
    const handleCreateRoleChange = (newRole) => {
        let suggestedDept = 'Lễ Tân & Tiền Sảnh';
        let suggestedShift = 'Ca Sáng (06:00 - 14:00)';
        let suggestedSalary = '10000000';

        switch (newRole) {
            case 'admin':
                suggestedDept = 'Ban Quản Lý & Điều Hành';
                suggestedShift = 'Ca Hành Chính (08:00 - 17:00)';
                suggestedSalary = '30000000';
                break;
            case 'owner':
                suggestedDept = 'Ban Quản Lý & Điều Hành';
                suggestedShift = 'Ca Hành Chính (08:00 - 17:00)';
                suggestedSalary = '45000000';
                break;
            case 'manager':
                suggestedDept = 'Ban Quản Lý & Điều Hành';
                suggestedShift = 'Ca Hành Chính (08:00 - 17:00)';
                suggestedSalary = '25000000';
                break;
            case 'receptionist':
                suggestedDept = 'Lễ Tân & Tiền Sảnh';
                suggestedShift = 'Ca Sáng (06:00 - 14:00)';
                suggestedSalary = '11000000';
                break;
            case 'cashier':
                suggestedDept = 'Kế Toán & Thu Ngân';
                suggestedShift = 'Ca Xoay (Linh hoạt 3 ca theo tuần)';
                suggestedSalary = '12000000';
                break;
            case 'housekeeper':
                suggestedDept = 'Buồng Phòng & Vệ Sinh';
                suggestedShift = 'Ca Sáng (06:00 - 14:00)';
                suggestedSalary = '9500000';
                break;
            case 'service_staff':
                suggestedDept = 'Ẩm Thực & Nhà Hàng (F&B)';
                suggestedShift = 'Ca Chiều (14:00 - 22:00)';
                suggestedSalary = '10000000';
                break;
            case 'technician':
                suggestedDept = 'Kỹ Thuật & Bảo Trì Cơ Điện';
                suggestedShift = 'Ca Xoay (Linh hoạt 3 ca theo tuần)';
                suggestedSalary = '13000000';
                break;
            default:
                break;
        }

        const positions = getPositionsByDepartment(suggestedDept);
        setCreateFormData((prev) => ({
            ...prev,
            role: newRole,
            department: suggestedDept,
            position: positions[0] || 'Nhân viên',
            shift: suggestedShift,
            salary_base: suggestedSalary,
            employee_code: generateEmployeeCode(suggestedDept),
        }));
    };

    // Khi đổi phòng ban trong form thêm mới: cập nhật danh sách chức danh & mã NV
    const handleCreateDepartmentChange = (newDept) => {
        const positions = getPositionsByDepartment(newDept);
        setCreateFormData((prev) => ({
            ...prev,
            department: newDept,
            position: positions[0] || 'Nhân viên',
            employee_code: generateEmployeeCode(newDept),
        }));
    };

    // Submit tạo nhân viên
    const handleCreateEmployee = async (formDataOrEvent) => {
        if (formDataOrEvent?.preventDefault) formDataOrEvent.preventDefault();
        const srcData = (formDataOrEvent?.fullName !== undefined) ? formDataOrEvent : createFormData;

        // Bảo mật: Quản lý không được phép tạo tài khoản có vai trò Quản lý, Chủ khách sạn hoặc Admin
        if (isManager && ['admin', 'owner', 'manager'].includes(srcData.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý (Manager) chỉ có quyền tạo tài khoản cho nhân viên cấp dưới (Lễ tân, Thu ngân, Buồng phòng...).',
            });
            return;
        }

        setIsSubmitting(true);

        const parts = (srcData.fullName || '').trim().split(/\s+/);
        const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || '');
        const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
        const derivedUsername = (srcData.email || '').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || 
                               (srcData.employee_code || '').toLowerCase().replace(/[^a-zA-Z0-9_]/g, '');

        const payload = {
            username: derivedUsername,
            full_name: srcData.fullName,
            fullName: srcData.fullName,
            first_name: firstName,
            last_name: lastName,
            email: srcData.email,
            phone: srcData.phone,
            phone_number: srcData.phone,
            password: srcData.password,
            role: createFormData.role,
            employee_code: createFormData.employee_code,
            department: createFormData.department,
            position: createFormData.position,
            shift: createFormData.shift,
            base_salary: createFormData.salary_base,
            hire_date: createFormData.hire_date,
        };

        const res = await adminUserService.createEmployee(payload);
        setIsSubmitting(false);

        if (res.success) {
            setIsCreateModalOpen(false);
            setAlertMessage({
                type: 'success',
                text: `Đã tạo mới nhân viên "${res.employee?.full_name || createFormData.fullName}" thành công! Mật khẩu khởi tạo: ${createFormData.password}`,
            });
            fetchEmployees(null, true);
        } else {
            let errorText = res.message || 'Không thể tạo nhân viên mới. Vui lòng kiểm tra lại.';
            if (res.errors && typeof res.errors === 'object') {
                const detailedErrors = Object.entries(res.errors)
                    .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
                    .join(' | ');
                if (detailedErrors) {
                    errorText = `${res.message || 'Lỗi dữ liệu'}: ${detailedErrors}`;
                }
            }
            setAlertMessage({
                type: 'error',
                text: errorText,
            });
        }
    };

    // =========================================================================
    // 2. CHỨC NĂNG CHỈNH SỬA THÔNG TIN NHÂN VIÊN
    // =========================================================================
    const handleOpenEdit = (emp) => {
        // Quản lý không được can thiệp vào Admin/Owner/Manager; Chủ KS không được can thiệp vào Admin Hệ thống
        if (isManager && ['admin', 'owner', 'manager'].includes(emp.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý không có quyền chỉnh sửa hồ sơ của Chủ khách sạn, Admin hoặc Quản lý khác.',
            });
            return;
        }
        if (isOwner && emp.role === 'admin') {
            setAlertMessage({
                type: 'error',
                text: 'Chủ khách sạn không có quyền chỉnh sửa hồ sơ của Quản trị viên Hệ thống (Admin).',
            });
            return;
        }

        setSelectedEmployee(emp);
        const dept = emp.employee_profile?.department || HOTEL_DEPARTMENTS[0].name;
        const currentPos = emp.employee_profile?.position || 'Nhân viên';
        const deptPositions = getPositionsByDepartment(dept);
        const isCustom = !deptPositions.includes(currentPos);

        setEditFormData({
            full_name: emp.full_name || '',
            email: emp.email || '',
            phone_number: emp.phone_number || '',
            address: emp.address || '',
            password: '',
            showPassword: false,
            employee_code: emp.employee_profile?.employee_code || '',
            department: dept,
            position: currentPos,
            shift: emp.employee_profile?.shift || HOTEL_SHIFTS[0],
            salary_base: emp.employee_profile?.base_salary || emp.employee_profile?.salary_base || '',
            hire_date: emp.employee_profile?.hire_date || '',
            is_active: emp.is_active,
            customPosition: isCustom,
        });
        setIsEditModalOpen(true);
    };

    // Khi đổi phòng ban trong form sửa: gợi ý lại chức danh
    const handleEditDepartmentChange = (newDept) => {
        const positions = getPositionsByDepartment(newDept);
        setEditFormData((prev) => ({
            ...prev,
            department: newDept,
            position: positions[0] || 'Nhân viên',
            customPosition: false,
        }));
    };

    // Submit lưu chỉnh sửa
    const handleSaveEdit = async (formDataOrEvent) => {
        if (formDataOrEvent?.preventDefault) formDataOrEvent.preventDefault();
        const srcData = (formDataOrEvent?.full_name !== undefined) ? formDataOrEvent : editFormData;

        // Kiểm tra độ dài mật khẩu nếu có nhập
        if (srcData.password && srcData.password.trim().length < 6) {
            setAlertMessage({
                type: 'error',
                text: 'Mật khẩu mới phải có tối thiểu 6 ký tự.',
            });
            return;
        }

        setIsSubmitting(true);

        const payload = {
            full_name: srcData.full_name,
            email: srcData.email,
            phone_number: srcData.phone_number,
            address: srcData.address,
            employee_code: srcData.employee_code,
            department: srcData.department,
            position: srcData.position,
            shift: srcData.shift,
            base_salary: srcData.salary_base,
            hire_date: srcData.hire_date || null,
            is_active: srcData.is_active,
        };

        // Chỉ gửi password khi admin có nhập mật khẩu mới
        if (srcData.password && srcData.password.trim()) {
            payload.password = srcData.password.trim();
        }

        const res = await adminUserService.updateEmployee(selectedEmployee.id, payload);
        setIsSubmitting(false);

        if (res.success) {
            setIsEditModalOpen(false);
            if (res.employee) {
                setEmployees((prev) => prev.map((e) => (e.id === selectedEmployee.id ? res.employee : e)));
            }
            const passNote = editFormData.password ? ' (Đã cập nhật mật khẩu mới)' : '';
            setAlertMessage({
                type: 'success',
                text: `Cập nhật hồ sơ nhân viên ${res.employee?.full_name || editFormData.full_name} thành công!${passNote}`,
            });
            fetchEmployees(null, true);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Có lỗi xảy ra khi lưu thông tin.',
            });
        }
    };

    // =========================================================================
    // 3. CHỨC NĂNG PHÂN QUYỀN VAI TRÒ (RBAC ROLE ASSIGNMENT)
    // =========================================================================
    const handleOpenAssignRole = (emp) => {
        if (currentUser && emp.id === currentUser.id) {
            setAlertMessage({
                type: 'error',
                text: 'Không thể tự thay đổi vai trò của tài khoản đang đăng nhập hiện tại.',
            });
            return;
        }
        // Quản lý không được phép phân quyền cho Chủ khách sạn, Admin hoặc Quản lý khác
        if (isManager && ['admin', 'owner', 'manager'].includes(emp.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý không có quyền phân quyền hoặc thay đổi vai trò của Chủ khách sạn, Admin hoặc Quản lý khác.',
            });
            return;
        }
        if (isOwner && emp.role === 'admin') {
            setAlertMessage({
                type: 'error',
                text: 'Chủ khách sạn không có quyền phân quyền hoặc thay đổi vai trò của Quản trị viên Hệ thống (Admin).',
            });
            return;
        }

        setSelectedEmployee(emp);
        const currentDept = emp.employee_profile?.department || 'Lễ Tân & Tiền Sảnh';
        const currentPos = emp.employee_profile?.position || 'Nhân viên';
        const currentShift = emp.employee_profile?.shift || 'Ca Sáng (06:00 - 14:00)';

        setAssignRoleData({
            role: emp.role,
            department: currentDept,
            position: currentPos,
            shift: currentShift,
            autoSync: true,
        });
        setIsAssignRoleModalOpen(true);
    };

    // Khi chọn vai trò mới trong modal phân quyền
    const handleAssignRoleChange = (newRole) => {
        let suggestedDept = assignRoleData.department;
        let suggestedPos = assignRoleData.position;

        if (assignRoleData.autoSync) {
            switch (newRole) {
                case 'admin':
                    suggestedDept = 'Ban Quản Lý & Điều Hành';
                    suggestedPos = 'Quản Trị Viên Hệ Thống (System Admin)';
                    break;
                case 'owner':
                    suggestedDept = 'Ban Quản Lý & Điều Hành';
                    suggestedPos = 'Chủ Sở Hữu / Hội Đồng Quản Trị';
                    break;
                case 'manager':
                    suggestedDept = 'Ban Quản Lý & Điều Hành';
                    suggestedPos = 'Tổng Giám Đốc (General Manager)';
                    break;
                case 'receptionist':
                    suggestedDept = 'Lễ Tân & Tiền Sảnh';
                    suggestedPos = 'Nhân Viên Lễ Tân (Receptionist)';
                    break;
                case 'cashier':
                    suggestedDept = 'Kế Toán & Thu Ngân';
                    suggestedPos = 'Nhân Viên Thu Ngân Khách Sạn (Cashier)';
                    break;
                case 'housekeeper':
                    suggestedDept = 'Buồng Phòng & Vệ Sinh';
                    suggestedPos = 'Nhân Viên Dọn Phòng (Housekeeper)';
                    break;
                case 'service_staff':
                    suggestedDept = 'Ẩm Thực & Nhà Hàng (F&B)';
                    suggestedPos = 'Nhân Viên Phục Vụ Bàn (Waitstaff)';
                    break;
                case 'technician':
                    suggestedDept = 'Kỹ Thuật & Bảo Trì Cơ Điện';
                    suggestedPos = 'Kỹ Thuật Viên Điện Lạnh & Điều Hòa';
                    break;
                default:
                    break;
            }
        }

        setAssignRoleData((prev) => ({
            ...prev,
            role: newRole,
            department: suggestedDept,
            position: suggestedPos,
        }));
    };

    // Submit lưu phân quyền
    const handleSaveRole = async (dataOrEvent) => {
        if (dataOrEvent?.preventDefault) dataOrEvent.preventDefault();
        const srcData = (dataOrEvent?.role !== undefined) ? dataOrEvent : assignRoleData;
        if (!selectedEmployee || !srcData.role) return;

        // Quản lý không được phép gán vai trò Admin, Owner, Manager
        if (isManager && ['admin', 'owner', 'manager'].includes(srcData.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý chỉ có quyền phân quyền cho nhân viên các vai trò cấp dưới.',
            });
            return;
        }

        setIsSubmitting(true);

        const payload = {
            role: srcData.role,
            department: srcData.department,
            position: srcData.position,
            shift: srcData.shift,
        };

        const res = await adminUserService.updateEmployee(selectedEmployee.id, payload);
        setIsSubmitting(false);

        if (res.success) {
            setIsAssignRoleModalOpen(false);
            if (res.employee) {
                setEmployees((prev) => prev.map((e) => (e.id === selectedEmployee.id ? res.employee : e)));
            }
            setAlertMessage({
                type: 'success',
                text: `Đã phân quyền thành công vai trò "${res.employee?.role_display || assignRoleData.role}" cho nhân viên ${selectedEmployee.full_name || selectedEmployee.username}!`,
            });
            fetchEmployees(null, true);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Không thể cập nhật phân quyền. Vui lòng thử lại.',
            });
        }
    };

    // =========================================================================
    // 4. CHỨC NĂNG XÓA NHÂN VIÊN VỚI MODAL XÁC NHẬN AN TOÀN
    // =========================================================================
    const handleOpenDelete = (emp) => {
        if (currentUser && emp.id === currentUser.id) {
            setAlertMessage({
                type: 'error',
                text: 'Không thể tự xóa tài khoản đang đăng nhập hiện tại.',
            });
            return;
        }
        if (isManager && ['admin', 'owner', 'manager'].includes(emp.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý không có quyền xóa tài khoản của Chủ khách sạn, Admin hoặc Quản lý khác.',
            });
            return;
        }
        if (isOwner && emp.role === 'admin') {
            setAlertMessage({
                type: 'error',
                text: 'Chủ khách sạn không có quyền xóa tài khoản Quản trị viên Hệ thống (Admin).',
            });
            return;
        }
        setSelectedEmployee(emp);
        setIsDeleteModalOpen(true);
    };

    const handleConfirmDelete = async () => {
        if (!selectedEmployee) return;
        setIsSubmitting(true);

        const res = await adminUserService.deleteEmployee(selectedEmployee.id);
        setIsSubmitting(false);
        setIsDeleteModalOpen(false);

        if (res.success) {
            const delId = selectedEmployee.id;
            setEmployees((prev) => prev.filter((e) => e.id !== delId));
            setAlertMessage({
                type: 'success',
                text: `Đã xóa vĩnh viễn tài khoản nhân viên "${selectedEmployee.full_name || selectedEmployee.username}" khỏi hệ thống!`,
            });
            fetchEmployees(null, true);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Không thể xóa tài khoản này.',
            });
        }
    };

    // =========================================================================
    // 5. CHỨC NĂNG XEM CHI TIẾT HỒ SƠ NHÂN SỰ
    // =========================================================================
    const handleOpenDetail = (emp) => {
        setSelectedEmployee(emp);
        setIsDetailModalOpen(true);
    };

    // =========================================================================
    // 6. KHÓA / MỞ KHÓA TÀI KHOẢN VỚI MODAL XÁC NHẬN
    // =========================================================================
    const handleToggleStatus = (emp) => {
        if (currentUser && emp.id === currentUser.id) {
            setAlertMessage({
                type: 'error',
                text: 'Không thể tự khóa tài khoản đang đăng nhập hiện tại.',
            });
            return;
        }
        if (isManager && ['admin', 'owner', 'manager'].includes(emp.role)) {
            setAlertMessage({
                type: 'error',
                text: 'Quản lý không có quyền khóa tài khoản của Chủ khách sạn, Admin hoặc Quản lý khác.',
            });
            return;
        }
        if (isOwner && emp.role === 'admin') {
            setAlertMessage({
                type: 'error',
                text: 'Chủ khách sạn không có quyền khóa tài khoản Quản trị viên Hệ thống (Admin).',
            });
            return;
        }
        setSelectedEmployee(emp);
        setIsToggleStatusModalOpen(true);
    };

    const handleConfirmToggleStatus = async () => {
        if (!selectedEmployee) return;
        setIsSubmitting(true);

        const targetStatus = !selectedEmployee.is_active;
        const actionText = selectedEmployee.is_active ? 'tạm khóa' : 'mở khóa';
        const res = await adminUserService.toggleEmployeeStatus(selectedEmployee.id, targetStatus);

        setIsSubmitting(false);
        setIsToggleStatusModalOpen(false);

        if (res.success) {
            const targetId = selectedEmployee.id;
            setEmployees((prev) =>
                prev.map((e) => (e.id === targetId ? { ...e, is_active: targetStatus } : e))
            );
            setAlertMessage({
                type: 'success',
                text: `Đã ${actionText} tài khoản của nhân viên "${selectedEmployee.full_name || selectedEmployee.username}" thành công!`,
            });
            fetchEmployees(null, true);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Thao tác không thành công.',
            });
        }
    };

    // Helper format tiền tệ thống nhất đơn vị "đ"
    const formatCurrency = (amount) => {
        if (!amount && amount !== 0) return '—';
        return Number(amount).toLocaleString('vi-VN') + ' đ';
    };

    // Lược bỏ phần chú thích tiếng Anh thừa trong ngoặc đơn ở cuối (vd: "(System Admin)", "(Owner)")
    const stripEnglishParenthetical = (text) => {
        if (!text) return '';
        return text.replace(/\s*\([A-Za-z0-9\s/&.-]+\)\s*$/, '').trim() || text;
    };

    // Helper badge vai trò (thuần Việt gọn gàng, kèm tooltip tên đầy đủ)
    const getRoleBadge = (roleCode) => {
        const roleObj = roles.find((r) => r.code === roleCode || r.role === roleCode);
        const fullName = roleObj ? (roleObj.name || roleObj.title || roleCode) : roleCode;
        const shortName = stripEnglishParenthetical(fullName);
        const color = roleObj ? (roleObj.color || roleObj.badge_color || 'slate') : 'slate';

        const styleMap = {
            purple: 'bg-purple-100 text-purple-800 border-purple-200',
            amber: 'bg-amber-100 text-amber-800 border-amber-200',
            blue: 'bg-blue-100 text-blue-800 border-blue-200',
            emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
            cyan: 'bg-cyan-100 text-cyan-800 border-cyan-200',
            orange: 'bg-orange-100 text-orange-800 border-orange-200',
            rose: 'bg-rose-100 text-rose-800 border-rose-200',
            slate: 'bg-slate-100 text-slate-800 border-slate-200',
        };

        return (
            <span
                title={fullName}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${styleMap[color] || styleMap.slate}`}
            >
                <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0"></span>
                <span>{shortName}</span>
            </span>
        );
    };

    const isSelfRow = (emp) => Boolean(currentUser && emp.id === currentUser.id);
    const isRestrictedForManager = (emp) =>
        (isManager && ['admin', 'owner', 'manager'].includes(emp.role)) ||
        (isOwner && emp.role === 'admin');
    const isSalaryHidden = (emp) =>
        Boolean(
            emp.employee_profile?.salary_hidden ||
                (isManager && !isSelfRow(emp) && ['owner', 'manager'].includes(emp.role))
        );

    // Thống kê nhanh: Sử dụng số liệu tổng thể từ Backend thay vì chỉ đếm trên trang 1
    const totalDisplay = stats?.total !== undefined ? stats.total : totalCount;
    const activeCount = stats?.active !== undefined ? stats.active : employees.filter((e) => e.is_active).length;
    const managementCount = stats?.management !== undefined ? stats.management : employees.filter((e) => ['admin', 'owner', 'manager'].includes(e.role)).length;
    const operationsCount = stats?.operations !== undefined ? stats.operations : employees.filter((e) => !['admin', 'owner', 'manager'].includes(e.role)).length;

    return (
        <div className="space-y-4">
            {/* Header Banner */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản Lý Nhân Sự &amp; Phân Quyền Vai Trò
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Quản lý hồ sơ nhân sự, cơ cấu phòng ban, lịch ca làm việc và phân quyền truy cập hệ thống.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <AdminRefreshButton
                        onClick={() => fetchEmployees(null, false)}
                        isLoading={isLoading}
                        title="Làm mới danh sách nhân sự"
                    />
                    {canManageRoleMatrix && (
                        <button
                            type="button"
                            onClick={() => setIsRoleMatrixOpen(true)}
                            className="h-9 px-3.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/90 text-xs font-bold rounded-xl shadow-2xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                        >
                            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                            <span>Ma Trận Phân Quyền</span>
                        </button>
                    )}
                    {canCreateEmployee && (
                        <AdminPrimaryButton onClick={handleOpenCreate}>
                            Thêm Nhân Viên Mới
                        </AdminPrimaryButton>
                    )}
                </div>
            </div>

            {/* Alert Message Toast - Luôn hiển thị trên cùng (z-[99999]) */}
            {alertMessage && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md p-4 rounded-2xl flex items-center justify-between text-xs font-semibold border shadow-2xl transition animate-fadeIn ${
                        alertMessage.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                >
                    <div className="flex items-center gap-2.5">
                        {alertMessage.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{alertMessage.text}</span>
                    </div>
                    <button
                        onClick={() => setAlertMessage(null)}
                        className="text-slate-400 hover:text-slate-600 text-xs p-1 rounded-md cursor-pointer ml-3"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* 4 Thẻ Thống Kê Nhanh */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition group">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            TỔNG NHÂN SỰ
                        </span>
                        <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner group-hover:scale-105 transition">
                            <Users className="w-5 h-5" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-slate-900 tracking-tight">{totalDisplay}</div>
                    <span className="text-[11px] text-slate-400 font-medium">Toàn bộ nhân sự các khối</span>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition group">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            ĐANG HOẠT ĐỘNG
                        </span>
                        <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shadow-inner group-hover:scale-105 transition">
                            <UserCheck className="w-5 h-5" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-emerald-600 tracking-tight">{activeCount}</div>
                    <span className="text-[11px] text-emerald-700/80 font-medium">Tài khoản làm việc</span>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition group">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            BAN QUẢN LÝ
                        </span>
                        <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center shadow-inner group-hover:scale-105 transition">
                            <Crown className="w-5 h-5" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-purple-600 tracking-tight">{managementCount}</div>
                    <span className="text-[11px] text-purple-700/80 font-medium">Admin • Owner • Manager</span>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition group">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            ĐỘI NGŨ VẬN HÀNH
                        </span>
                        <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shadow-inner group-hover:scale-105 transition">
                            <Briefcase className="w-5 h-5" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-amber-600 tracking-tight">{operationsCount}</div>
                    <span className="text-[11px] text-amber-700/80 font-medium">Lễ tân • Thu ngân • Buồng phòng...</span>
                </div>
            </div>

            {/* Bộ Lọc & Tìm Kiếm Đa Tiêu Chí (1 hàng gọn gàng, tự động lọc tức thì) */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
                <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                    {/* Search Input */}
                    <div className="relative flex-1 min-w-[240px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Tìm kiếm theo Tên, Mã NV, Email..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full h-9 pl-8 pr-8 bg-slate-50/70 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:bg-white transition"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                                title="Xóa từ khóa tìm kiếm"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Lọc theo Vai trò */}
                    <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="h-9 w-full sm:w-auto lg:w-[155px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                        <option value="all">Tất cả vai trò ({roles.length})</option>
                        {roles.map((r) => {
                            const roleCode = r.code || r.role;
                            const roleName = stripEnglishParenthetical(r.name || r.title || roleCode);
                            return (
                                <option key={roleCode} value={roleCode}>
                                    {roleName}
                                </option>
                            );
                        })}
                    </select>

                    {/* Lọc theo Phòng ban */}
                    <select
                        value={departmentFilter}
                        onChange={(e) => setDepartmentFilter(e.target.value)}
                        className="h-9 w-full sm:w-auto lg:w-[175px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                        <option value="all">Tất cả phòng ban ({HOTEL_DEPARTMENTS.length})</option>
                        {HOTEL_DEPARTMENTS.map((dept) => (
                            <option key={dept.name} value={dept.name}>
                                {dept.name}
                            </option>
                        ))}
                    </select>

                    {/* Lọc theo Ca làm việc */}
                    <select
                        value={shiftFilter}
                        onChange={(e) => setShiftFilter(e.target.value)}
                        className="h-9 w-full sm:w-auto lg:w-[140px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                        <option value="all">Mọi ca làm việc</option>
                        {HOTEL_SHIFTS.map((s) => (
                            <option key={s} value={s}>
                                {s.split('(')[0].trim()}
                            </option>
                        ))}
                    </select>

                    {/* Lọc theo Trạng thái */}
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="h-9 w-full sm:w-auto lg:w-[130px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                        <option value="all">Mọi trạng thái</option>
                        <option value="true">Đang hoạt động</option>
                        <option value="false">Tạm khóa</option>
                    </select>

                    {/* Đặt lại bộ lọc */}
                    <button
                        type="button"
                        onClick={() => {
                            setSearchTerm('');
                            setRoleFilter('all');
                            setDepartmentFilter('all');
                            setShiftFilter('all');
                            setStatusFilter('all');
                            setCurrentPage(1);
                        }}
                        className="h-9 w-9 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg transition shrink-0 cursor-pointer inline-flex items-center justify-center"
                        title="Đặt lại bộ lọc"
                        aria-label="Đặt lại bộ lọc"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                </form>
            </div>

            {/* Bảng Danh Sách Nhân Viên */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm text-slate-900">
                            Danh Sách Nhân Viên Khách Sạn
                        </h3>
                        <span className="bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-200">
                            {totalCount} Nhân sự
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <label htmlFor="emp-sort-select" className="text-[11px] font-semibold text-slate-500 hidden sm:inline">
                            Sắp xếp:
                        </label>
                        <select
                            id="emp-sort-select"
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-600 transition cursor-pointer"
                        >
                            <option value="hierarchy">Theo cấp bậc & Mã NV</option>
                            <option value="newest">Mới thêm gần đây</option>
                            <option value="name">Theo tên (A - Z)</option>
                            {!isManager && <option value="salary_desc">Lương cao đến thấp</option>}
                        </select>
                    </div>
                </div>

                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                <th className="py-2.5 px-3">NHÂN VIÊN &amp; MÃ NV</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">VAI TRÒ (RBAC)</th>
                                <th className="py-2.5 px-3 min-w-[205px]">PHÒNG BAN &amp; CHỨC DANH</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                        <span>CA LÀM VIỆC &amp; LƯƠNG</span>
                                        <button
                                            type="button"
                                            onClick={() => setShowSalary((prev) => !prev)}
                                            className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                            title={showSalary ? 'Ẩn mức lương' : 'Hiện mức lương'}
                                            aria-label="Ẩn / Hiện mức lương"
                                        >
                                            {showSalary ? (
                                                <Eye className="w-3.5 h-3.5" />
                                            ) : (
                                                <EyeOff className="w-3.5 h-3.5" />
                                            )}
                                        </button>
                                    </div>
                                </th>
                                <th className="py-2.5 px-3 whitespace-nowrap">TRẠNG THÁI</th>
                                <th className="py-2.5 px-3 text-right whitespace-nowrap">THAO TÁC</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        <div className="flex flex-col items-center justify-center gap-2">
                                            <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                                            <div>Đang tải dữ liệu nhân sự...</div>
                                        </div>
                                    </td>
                                </tr>
                            ) : employees.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        Không tìm thấy nhân viên nào phù hợp với bộ lọc.
                                    </td>
                                </tr>
                            ) : (
                                employees.map((emp) => (
                                    <tr key={emp.id} className="hover:bg-blue-50/30 transition group">
                                        {/* Avatar, Name & Employee Code */}
                                        <td className="py-2 px-3 max-w-[260px]">
                                            <button
                                                type="button"
                                                onClick={() => handleOpenDetail(emp)}
                                                className="flex items-center gap-2.5 min-w-0 w-full text-left group/emp cursor-pointer"
                                                title={`Bấm để xem hồ sơ chi tiết của ${emp.full_name || emp.username}`}
                                            >
                                                <UserAvatar
                                                    avatar={emp.avatar}
                                                    name={emp.full_name || emp.username}
                                                    role={emp.role}
                                                    size="sm"
                                                    border={false}
                                                />
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <strong className="font-bold text-[13px] text-blue-600 group-hover/emp:underline transition truncate">
                                                            {emp.full_name || emp.username}
                                                        </strong>
                                                        <span className="font-mono text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-100 shrink-0">
                                                            {emp.employee_profile?.employee_code || `NV-${emp.id}`}
                                                        </span>
                                                    </div>
                                                    <div className="text-[11px] text-slate-400 group-hover/emp:text-slate-600 truncate">
                                                        {emp.email}{emp.phone_number ? ` • ${emp.phone_number}` : ''}
                                                    </div>
                                                </div>
                                            </button>
                                        </td>

                                        {/* Role Badge */}
                                        <td className="py-2 px-3 whitespace-nowrap">
                                            {getRoleBadge(emp.role)}
                                        </td>

                                        {/* Department & Position */}
                                        <td className="py-2.5 px-3 min-w-[205px] max-w-[250px]">
                                            <div
                                                className="font-semibold text-slate-800 truncate"
                                                title={emp.employee_profile?.position || 'Nhân viên'}
                                            >
                                                {stripEnglishParenthetical(emp.employee_profile?.position || 'Nhân viên')}
                                            </div>
                                            <div
                                                className="text-[11px] text-slate-500 truncate mt-0.5"
                                                title={emp.employee_profile?.department || 'Chưa xếp phòng ban'}
                                            >
                                                {emp.employee_profile?.department || 'Chưa xếp phòng ban'}
                                            </div>
                                        </td>

                                        {/* Shift & Salary */}
                                        <td className="py-2.5 px-3 whitespace-nowrap">
                                            <div className="text-slate-700 font-medium text-[11.5px]">
                                                {(emp.employee_profile?.shift || 'Chưa xếp ca').split('(')[0].trim()}
                                            </div>
                                            {isSalaryHidden(emp) ? (
                                                <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold border border-slate-200">
                                                    <Lock className="w-2.5 h-2.5 shrink-0" />
                                                    <span>Bảo mật</span>
                                                </span>
                                            ) : showSalary ? (
                                                <div className="text-[11.5px] font-semibold text-slate-900 tabular-nums mt-0.5">
                                                    {formatCurrency(emp.employee_profile?.base_salary || emp.employee_profile?.salary_base)}
                                                </div>
                                            ) : (
                                                <div className="text-[11.5px] font-semibold text-slate-400 tracking-wider tabular-nums select-none mt-0.5">
                                                    •••••••• đ
                                                </div>
                                            )}
                                        </td>

                                        {/* Status */}
                                        <td className="py-2.5 px-3 whitespace-nowrap">
                                            {emp.is_active ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                                                    Hoạt động
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
                                                    Đã khóa
                                                </span>
                                            )}
                                        </td>

                                        {/* Actions Compact (Neutral Gray + Semantic Hover) */}
                                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                            <div className="flex items-center justify-end gap-1">
                                                {isSelfRow(emp) ? (
                                                    <>
                                                        <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200 inline-flex items-center gap-1">
                                                            <ShieldCheck className="w-3 h-3" />
                                                            <span>Của bạn</span>
                                                        </span>
                                                        {canUpdateEmployee && !isRestrictedForManager(emp) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenEdit(emp)}
                                                                className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer"
                                                                title="Chỉnh sửa hồ sơ cá nhân"
                                                                aria-label="Chỉnh sửa hồ sơ cá nhân"
                                                            >
                                                                <Pencil className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}
                                                    </>
                                                ) : isRestrictedForManager(emp) ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenDetail(emp)}
                                                            className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer"
                                                            title="Xem chi tiết hồ sơ"
                                                            aria-label="Xem chi tiết hồ sơ"
                                                        >
                                                            <Eye className="w-3.5 h-3.5" />
                                                        </button>
                                                        {emp.role === 'admin' ? (
                                                            <span className="px-2 py-1 rounded-lg bg-purple-50 text-purple-800 text-[10px] font-bold border border-purple-200 inline-flex items-center gap-1">
                                                                <ShieldCheck className="w-3 h-3" />
                                                                <span>Admin</span>
                                                            </span>
                                                        ) : (
                                                            <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 text-[10px] font-bold border border-amber-200 inline-flex items-center gap-1">
                                                                <Lock className="w-3 h-3" />
                                                                <span>Chỉ xem</span>
                                                            </span>
                                                        )}
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenDetail(emp)}
                                                            className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer"
                                                            title="Xem chi tiết"
                                                            aria-label="Xem chi tiết hồ sơ"
                                                        >
                                                            <Eye className="w-3.5 h-3.5" />
                                                        </button>
                                                        {canUpdateEmployee && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenAssignRole(emp)}
                                                                    className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 flex items-center justify-center transition cursor-pointer"
                                                                    title="Phân quyền vai trò (RBAC)"
                                                                    aria-label="Phân quyền vai trò"
                                                                >
                                                                    <ShieldCheck className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenEdit(emp)}
                                                                    className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer"
                                                                    title="Chỉnh sửa"
                                                                    aria-label="Chỉnh sửa hồ sơ"
                                                                >
                                                                    <Pencil className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleToggleStatus(emp)}
                                                                    className={`w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 flex items-center justify-center transition cursor-pointer ${
                                                                        emp.is_active
                                                                            ? 'hover:text-amber-600 hover:bg-amber-50 hover:border-amber-200'
                                                                            : 'hover:text-emerald-600 hover:bg-emerald-50 hover:border-emerald-200'
                                                                    }`}
                                                                    title={emp.is_active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                                                    aria-label={emp.is_active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                                                >
                                                                    {emp.is_active ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                                                </button>
                                                            </>
                                                        )}
                                                        {canDeleteEmployee && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenDelete(emp)}
                                                                className="w-7 h-7 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 flex items-center justify-center transition cursor-pointer"
                                                                title="Xóa tài khoản"
                                                                aria-label="Xóa tài khoản nhân viên"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* GIAO DIỆN MOBILE CARDS (Hiển thị mượt mà trên điện thoại, ẩn trên tablet/desktop) */}
                <div className="block md:hidden divide-y divide-slate-100">
                    {isLoading ? (
                        <div className="py-12 text-center text-slate-400">
                            <div className="flex flex-col items-center justify-center gap-2">
                                <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                                <div className="text-xs">Đang tải dữ liệu nhân sự...</div>
                            </div>
                        </div>
                    ) : employees.length === 0 ? (
                        <div className="py-12 text-center text-slate-400 text-xs">
                            Không tìm thấy nhân viên nào phù hợp với bộ lọc.
                        </div>
                    ) : (
                        employees.map((emp) => (
                            <div key={emp.id} className="p-4 space-y-3 hover:bg-slate-50/60 transition">
                                {/* Hàng 1: Avatar + Tên + Trạng thái */}
                                <div className="flex items-start justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleOpenDetail(emp)}
                                        className="flex items-center gap-2.5 min-w-0 text-left group/emp cursor-pointer"
                                        title={`Bấm để xem hồ sơ chi tiết của ${emp.full_name || emp.username}`}
                                    >
                                        <UserAvatar
                                            avatar={emp.avatar}
                                            name={emp.full_name || emp.username}
                                            role={emp.role}
                                            size="md"
                                            border={false}
                                        />
                                        <div className="min-w-0">
                                            <strong className="font-bold text-blue-600 group-hover/emp:underline text-sm truncate block">
                                                {emp.full_name || emp.username}
                                            </strong>
                                            <span className="font-mono text-[11px] font-bold text-slate-500 block">
                                                {emp.employee_profile?.employee_code || `NV-${emp.id}`}
                                            </span>
                                        </div>
                                    </button>

                                    <div className="shrink-0 flex flex-col items-end gap-1">
                                        {emp.is_active ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                                Hoạt động
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                                                Đã khóa
                                            </span>
                                        )}
                                        {getRoleBadge(emp.role)}
                                    </div>
                                </div>

                                {/* Hàng 2: Phòng ban, Chức danh, Ca làm việc & Lương */}
                                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                                    <div>
                                        <span className="text-slate-400 text-[10px] block uppercase font-semibold">Chức danh / Khối</span>
                                        <strong className="text-slate-800 text-xs block truncate" title={emp.employee_profile?.position || 'Nhân viên'}>
                                            {stripEnglishParenthetical(emp.employee_profile?.position || 'Nhân viên')}
                                        </strong>
                                        <span className="text-slate-500 text-[11px] block truncate">
                                            {emp.employee_profile?.department || 'Chưa xếp phòng'}
                                        </span>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between gap-1">
                                            <span className="text-slate-400 text-[10px] uppercase font-semibold">Ca trực &amp; Lương</span>
                                            <button
                                                type="button"
                                                onClick={() => setShowSalary((prev) => !prev)}
                                                className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer"
                                                title={showSalary ? 'Ẩn mức lương' : 'Hiện mức lương'}
                                            >
                                                {showSalary ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                            </button>
                                        </div>
                                        <span className="text-slate-800 font-medium text-xs block truncate">
                                            {emp.employee_profile?.shift || 'Chưa xếp ca'}
                                        </span>
                                        {isSalaryHidden(emp) ? (
                                            <span className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-md bg-white text-slate-500 text-[10.5px] font-semibold border border-slate-200">
                                                <Lock className="w-2.5 h-2.5 shrink-0" />
                                                <span>Bảo mật</span>
                                            </span>
                                        ) : showSalary ? (
                                            <span className="font-semibold text-slate-900 text-[11.5px] block tabular-nums">
                                                {formatCurrency(emp.employee_profile?.base_salary || emp.employee_profile?.salary_base)}
                                            </span>
                                        ) : (
                                            <span className="font-semibold text-slate-400 text-[11.5px] tracking-wider block select-none">
                                                •••••••• đ
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Hàng 3: Email & SĐT */}
                                <div className="flex items-center justify-between text-xs text-slate-500 gap-2">
                                    <span className="truncate flex items-center gap-1">
                                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        {emp.email}
                                    </span>
                                    {emp.phone_number ? (
                                        <a href={`tel:${emp.phone_number}`} className="shrink-0 text-blue-600 font-semibold hover:underline flex items-center gap-1">
                                            <Phone className="w-3.5 h-3.5 shrink-0" />
                                            {emp.phone_number}
                                        </a>
                                    ) : (
                                        <span className="text-slate-400 italic shrink-0">Chưa có SĐT</span>
                                    )}
                                </div>

                                {/* Hàng 4: Nút thao tác ngón tay */}
                                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-1.5 flex-wrap">
                                    {isSelfRow(emp) ? (
                                        <>
                                            <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200 flex items-center gap-1">
                                                <ShieldCheck className="w-3 h-3" />
                                                <span>Tài khoản của bạn</span>
                                            </span>
                                            {canUpdateEmployee && !isRestrictedForManager(emp) && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenEdit(emp)}
                                                    className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-semibold text-xs transition flex items-center gap-1 cursor-pointer"
                                                >
                                                    <Pencil className="w-3.5 h-3.5" />
                                                    <span>Sửa</span>
                                                </button>
                                            )}
                                        </>
                                    ) : isRestrictedForManager(emp) ? (
                                        emp.role === 'admin' ? (
                                            <span className="px-2 py-1 rounded-lg bg-purple-50 text-purple-800 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                                                <ShieldCheck className="w-3 h-3" />
                                                <span>Quản trị hệ thống</span>
                                            </span>
                                        ) : (
                                            <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 text-[10px] font-bold border border-amber-200 flex items-center gap-1">
                                                <Lock className="w-3 h-3" />
                                                <span>{emp.role === 'manager' ? 'Đồng cấp' : 'Cấp trên'}</span>
                                            </span>
                                        )
                                    ) : (
                                        <>
                                            {canUpdateEmployee && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenAssignRole(emp)}
                                                        className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold text-xs transition flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <ShieldCheck className="w-3.5 h-3.5" />
                                                        <span>Quyền</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEdit(emp)}
                                                        className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-semibold text-xs transition flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" />
                                                        <span>Sửa</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleStatus(emp)}
                                                        className={`px-2.5 py-1.5 rounded-xl border font-semibold text-xs transition flex items-center gap-1 cursor-pointer ${
                                                            emp.is_active
                                                                ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                        }`}
                                                    >
                                                        {emp.is_active ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                                        <span>{emp.is_active ? 'Khóa' : 'Mở'}</span>
                                                    </button>
                                                </>
                                            )}
                                            {canDeleteEmployee && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenDelete(emp)}
                                                    className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition cursor-pointer"
                                                    title="Xóa nhân viên"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {/* Phân trang (Pagination) */}
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalCount={totalCount}
                    pageSize={10}
                    onPageChange={handlePageChange}
                />
            </div>

            {/* ========================================================================= */}
            {/* CÁC MODAL THAO TÁC QUẢN TRỊ NHÂN SỰ                                      */}
            {/* ========================================================================= */}
            <EmployeeCreateModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                availableRoles={availableRoles}
                onSubmit={handleCreateEmployee}
                isSubmitting={isSubmitting}
            />

            <EmployeeEditModal
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                employee={selectedEmployee}
                isSelf={Boolean(selectedEmployee && isSelfRow(selectedEmployee))}
                onSubmit={handleSaveEdit}
                isSubmitting={isSubmitting}
            />

            <EmployeeRoleModal
                isOpen={isAssignRoleModalOpen}
                onClose={() => setIsAssignRoleModalOpen(false)}
                employee={selectedEmployee}
                availableRoles={availableRoles}
                onSubmit={handleSaveRole}
                isSubmitting={isSubmitting}
                onOpenRoleMatrix={() => setIsRoleMatrixOpen(true)}
            />

            <EmployeeDeleteModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                employee={selectedEmployee}
                onConfirm={handleConfirmDelete}
                isSubmitting={isSubmitting}
                getRoleBadge={getRoleBadge}
            />

            <EmployeeToggleStatusModal
                isOpen={isToggleStatusModalOpen}
                onClose={() => setIsToggleStatusModalOpen(false)}
                employee={selectedEmployee}
                onConfirm={handleConfirmToggleStatus}
                isSubmitting={isSubmitting}
                getRoleBadge={getRoleBadge}
            />

            <EmployeeDetailModal
                isOpen={isDetailModalOpen}
                onClose={() => setIsDetailModalOpen(false)}
                employee={selectedEmployee}
                currentUserId={currentUser?.id}
                isManager={isManager}
                isOwner={isOwner}
                onOpenAssignRole={handleOpenAssignRole}
                onOpenEdit={handleOpenEdit}
                getRoleBadge={getRoleBadge}
            />


            {/* Modal Ma Trận Phân Quyền (Chỉ dành cho Admin & Chủ khách sạn) */}
            {canManageRoleMatrix && (
                <RoleMatrixModal
                    isOpen={isRoleMatrixOpen}
                    onClose={() => setIsRoleMatrixOpen(false)}
                    roles={roles}
                />
            )}
        </div>
    );
}
