import type {
  EmploymentStatus,
  FeedbackType,
  GoalStatus,
  HiringStage,
  PayrollRunStatus,
  ReviewStatus,
} from "../../generated/prisma/client.js";

export interface AttendanceTotals {
  records: number;
  scheduledRecords: number;
  present: number;
  late: number;
  absent: number;
  halfDay: number;
  onLeave: number;
  holiday: number;
  workedMinutes: number;
  lateMinutes: number;
  attendanceRate: number;
  absenceRate: number;
  punctualityRate: number;
}

export interface AttendanceDepartmentBreakdown extends AttendanceTotals {
  departmentId: string | null;
  departmentName: string;
}

export interface AttendanceDayPoint extends AttendanceTotals {
  date: string;
}

export interface AttendanceAnalytics {
  from: string;
  to: string;
  totals: AttendanceTotals;
  byDepartment: AttendanceDepartmentBreakdown[];
  byDay: AttendanceDayPoint[];
}

export interface HeadcountSnapshot {
  totalEmployees: number;
  activeOnDate: number;
  byStatus: Record<EmploymentStatus, number>;
  newHiresThisMonth: number;
  exitsThisMonth: number;
}

export interface PayrollMonthSnapshot {
  id: string;
  year: number;
  month: number;
  status: PayrollRunStatus;
  currency: string;
  grossCents: number;
  deductionsCents: number;
  netCents: number;
  employeeCount: number;
}

export interface PerformanceDashboardSnapshot {
  pendingReviews: number;
  activeGoals: number;
}

export interface DashboardMetrics {
  asOf: string;
  timezone: string;
  headcount: HeadcountSnapshot;
  attendanceToday: AttendanceTotals;
  pendingLeaveRequests: number;
  openJobOpenings: number | null;
  totalApplicants: number | null;
  payrollCurrentMonth: PayrollMonthSnapshot | null;
  performance: PerformanceDashboardSnapshot | null;
}

export interface HeadcountGrowthPoint {
  period: string;
  startDate: string;
  endDate: string;
  hires: number;
  exits: number;
  headcount: number;
}

export interface HeadcountGrowthAnalytics {
  from: string;
  to: string;
  openingHeadcount: number;
  closingHeadcount: number;
  totalHires: number;
  totalExits: number;
  series: HeadcountGrowthPoint[];
}

export interface LeaveTypeUtilization {
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  allocatedDays: number;
  usedDays: number;
  remainingDays: number;
  utilizationRate: number;
  approvedDays: number;
  requests: number;
}

export interface LeaveDepartmentBreakdown {
  departmentId: string | null;
  departmentName: string;
  requests: number;
  approvedDays: number;
}

export interface LeaveAnalytics {
  from: string;
  to: string;
  year: number;
  requests: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    cancelled: number;
    totalDays: number;
  };
  utilization: LeaveTypeUtilization[];
  byDepartment: LeaveDepartmentBreakdown[];
}

export interface PayrollCostPoint {
  year: number;
  month: number;
  period: string;
  status: PayrollRunStatus | null;
  currency: string | null;
  grossCents: number;
  deductionsCents: number;
  netCents: number;
  employeeCount: number;
}

export interface PayrollAnalytics {
  from: string;
  to: string;
  totals: {
    grossCents: number;
    deductionsCents: number;
    netCents: number;
    employeeCount: number;
    runs: number;
  };
  byStatus: Record<PayrollRunStatus, number>;
  series: PayrollCostPoint[];
}

export interface RecruitmentOpeningFunnel {
  jobOpeningId: string;
  title: string;
  status: string;
  vacancies: number;
  totalApplicants: number;
  hiredCount: number;
  openVacancies: number;
  stages: Record<HiringStage, number>;
}

export interface RecruitmentAnalytics {
  from: string;
  to: string;
  openings: {
    total: number;
    open: number;
    closed: number;
    onHold: number;
  };
  applicants: {
    total: number;
    stages: Record<HiringStage, number>;
  };
  hires: number;
  hireRate: number;
  averageTimeToHireDays: number | null;
  byOpening: RecruitmentOpeningFunnel[];
}

export interface PerformanceAnalytics {
  from: string;
  to: string;
  reviews: {
    total: number;
    byStatus: Record<ReviewStatus, number>;
    completionRate: number;
    averageRating: number | null;
  };
  goals: {
    total: number;
    byStatus: Record<GoalStatus, number>;
    averageProgress: number | null;
  };
  feedback: {
    total: number;
    byType: Record<FeedbackType, number>;
  };
}
