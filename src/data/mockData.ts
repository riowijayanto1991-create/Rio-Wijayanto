import { 
  PatrolReport, 
  OccurrenceReport, 
  WildlifeStrikeReport, 
  ManagementRecipient, 
  NotificationLog,
  VehicleCheckReport,
  MonthlyReportDocument 
} from '../types';

// Baseline collections initialized empty as requested (sample reports removed)
export const INITIAL_PATROL_REPORTS: PatrolReport[] = [];

export const INITIAL_OCCURRENCE_REPORTS: OccurrenceReport[] = [];

export const INITIAL_STRIKE_REPORTS: WildlifeStrikeReport[] = [];

export const INITIAL_VEHICLE_REPORTS: VehicleCheckReport[] = [];

export const INITIAL_RECIPIENTS: ManagementRecipient[] = [
  {
    id: 'rec-dept-head',
    name: 'RACHMADITYA',
    role: 'Wildlife Hazard Department Head',
    phone: '+628119887766',
    email: 'rachmaditya@angkasapura.id',
    department: 'Wildlife Hazard Management Unit',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: true
  },
  {
    id: 'rec-1',
    name: 'Executive General Manager Bandara',
    role: 'Executive General Manager Bandara',
    phone: '+6281234567890',
    email: 'egm.cgk@angkasapura2.co.id',
    department: 'Executive Management Branch Office Bandara',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: false
  },
  {
    id: 'rec-2',
    name: 'Senior Manager Airport Safety, Security & Quality',
    role: 'Senior Manager Airport Safety, Security & Quality',
    phone: '+6281298765432',
    email: 'safety.cgk@angkasapura2.co.id',
    department: 'Safety, Security & Quality Directorate',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: true
  },
  {
    id: 'rec-3',
    name: 'Manager Airport Operation Center (AOCC / OCC)',
    role: 'Manager Airport Operation Center (AOCC / OCC)',
    phone: '+6281311223344',
    email: 'aocc.cgk@angkasapura2.co.id',
    department: 'Airport Operation Command Center',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: true
  },
  {
    id: 'rec-4',
    name: 'ARFF Division & Runway Safety Section Head',
    role: 'ARFF Division & Runway Safety Section Head',
    phone: '+6285211223344',
    email: 'amc.dept@angkasapura2.co.id',
    department: 'ARFF Division',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: true
  },
  {
    id: 'rec-5',
    name: 'Duty Air Traffic Controller (ATC / AirNav Indonesia)',
    role: 'Duty Air Traffic Controller (ATC / AirNav Indonesia)',
    phone: '+628177654321',
    email: 'tower.duty.jatsc@airnavindonesia.co.id',
    department: 'AirNav Indonesia Branch JATSC',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: false
  },
  {
    id: 'rec-6',
    name: 'Wildlife Hazard Supervisor & Officer',
    role: 'Wildlife Hazard Supervisor & Officer',
    phone: '+6281809988776',
    email: 'whu.supervisor@angkasapura2.co.id',
    department: 'Wildlife Hazard Operational Field Team',
    notifyOnStrike: true,
    notifyOnOccurrence: true,
    notifyOnPatrol: true
  }
];

export const INITIAL_NOTIFICATIONS: NotificationLog[] = [];

export const INITIAL_MONTHLY_DOCUMENTS: MonthlyReportDocument[] = [];

// Export aliases
export const initialPatrolReports = INITIAL_PATROL_REPORTS;
export const initialOccurrenceReports = INITIAL_OCCURRENCE_REPORTS;
export const initialStrikeReports = INITIAL_STRIKE_REPORTS;
export const initialVehicleReports = INITIAL_VEHICLE_REPORTS;
export const initialManagementRecipients = INITIAL_RECIPIENTS;
export const initialNotificationLogs = INITIAL_NOTIFICATIONS;
export const initialMonthlyDocuments = INITIAL_MONTHLY_DOCUMENTS;
