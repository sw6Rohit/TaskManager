import { WebView } from 'react-native-webview';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View, Text, StyleSheet, FlatList, TouchableOpacity, SafeAreaView, Modal, TextInput, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator, Image } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import moment from 'moment';
import { axiosRequest } from '../utils/ApiRequest';
import Constant from '../utils/Constant';
import { useSelector } from 'react-redux';
import { RootState } from '../redux/store';
import { getAddressFromLatLng } from '../utils/Helper';
import DropdownModal from '../components/DropdownModal';
import sampleAttendance from '../mock/attendanceHistory.json';
const REPORT_URL = 'https://studentapinew.university99.com/api/hrms/HRMS02AttendanceReport/getreport';
const REVIEW_URL =
    'https://studentapinew.university99.com/api/hrms/HRMS02AttendancePunchReview/operation';
const LEAVE_TYPE_URL = 'https://studentapinew.university99.com/api/hrms/HRMS08LeaveType/getlist';
const USE_MOCK_DATA = false;

const IMAGE_PICKER_HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><style>body{margin:0;font-family:Arial,sans-serif}label{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 12px;border:1px solid #cbd8e9;border-radius:8px;color:#1559a1;font-size:14px;background:#f3f7fc;cursor:pointer}input{position:absolute;opacity:0;width:100%;height:48px;top:0;left:0}</style></head><body><label for="photo">Choose image / screenshot <span>＋</span></label><input id="photo" type="file" accept="image/jpeg,image/png"><script>
const input=document.getElementById('photo');
const send=(data)=>window.ReactNativeWebView.postMessage(JSON.stringify(data));
input.onchange=()=>{const f=input.files[0];if(!f)return;input.disabled=true;send({kind:'reading'});const fail=(message)=>{input.disabled=false;input.value='';send({kind:'error',message});};if(!/\\.(jpe?g|png)$/i.test(f.name)|| (f.type && !['image/jpeg','image/png'].includes(f.type))){fail('Select a JPG or PNG image.');return;}if(!f.size||f.size>5*1024*1024||f.name.length>200){fail('Image must be at most 5 MB with a valid filename.');return;}const reader=new FileReader();reader.onerror=()=>fail('Unable to read image.');reader.onabort=()=>fail('Image reading cancelled.');reader.onload=()=>{const base64=String(reader.result).split(',')[1];if(!base64){fail('Invalid image.');return;}send({kind:'image',name:f.name,size:f.size,base64});input.disabled=false;input.value='';};reader.readAsDataURL(f);};
</script></body></html>`;



const CORRECTION_REASONS = [
    'Incorrect punch time',
    'Missed punch',
    'Application issue',
    'Network issue',
    'Official outdoor duty',
    'Other',
] as const;


type AdminRequest = {
    RowId: number;
    UserId: number;
    RegularizeRowId: number;
    AttendanceDate: string;
    Punch: 'IN' | 'OUT' | 'LEAVE';
    ActualTime: string | null;
    RequestedTime: string;
    Reason: string | null;
    Status_Team_Lead: string;
    Status_HR: string;
    Status_Final: string;
    Key: string;
};
type ReviewStatus = 'PENDING' | 'AGREED' | 'REQUESTED' | 'APPROVED' | 'REJECTED';
type DayType = 'WORKING' | 'ABSENT' | 'FULL_LEAVE' | 'HALF_LEAVE' | 'LEAVE_PENDING' | 'HOLIDAY' | 'WEEKLY_OFF' | 'UNKNOWN';
type Target = 'IN' | 'OUT' | 'DAY';
type Action = 'AGREE' | 'CORRECTION' | 'APPLY_LEAVE' | 'REQUEST_BOTH';
type Tab = 'ALL' | 'PENDING' | 'AGREED' | 'PRESENT' | 'ABSENT' | 'REQUESTS';
type AttendanceRecord = {
    LogDateOnly: string;
    UserId?: number | string;
    LoginUserId?: number | string;
    EmployeeName?: string;
    Day?: string;
    IsSunday?: boolean | number | string;
    HasAttendanceRecord?: boolean | number | string;
    IsReviewRequired?: boolean | number | string;
    RowId?: number | string;
    _listKey?: string;
    InReviewStatusId?: number | string | null;
    OutReviewStatusId?: number | string | null;
    Remark?: string;
    Hr_Remarks?: string;
    isagree?: boolean | number | string | null;
    IsAgree?: boolean | number | string | null;
    Status?: string;
    InTime?: string | null;
    OutTime?: string | null;
    WH?: string;
    inlocation?: string | null;
    outlocation?: string | null;
    DayType?: DayType;
    InReviewStatus?: ReviewStatus | number | string | null;
    OutReviewStatus?: ReviewStatus | number | string | null;
    DayReviewStatus?: ReviewStatus;
    OriginalInTime?: string | null;
    OriginalOutTime?: string | null;
    RequestedInTime?: string | null;
    RequestedOutTime?: string | null;
    InAdminRemarks?: string;
    OutAdminRemarks?: string;
    DayAdminRemarks?: string;
    LeaveDecision?: 'PENDING' | 'APPROVED' | 'REJECTED';
    LeaveType?: string;
    LeaveApplicationId?: number;
    LeaveTypeName?: string;
    LeaveDuration?: number;
    LeaveIsAgree?: boolean | number | string;
    LeaveReason?: string;
    LeaveAdminRemarks?: string;
    ReviewVersion?: number;
};
type Proof = { name: string; base64: string; size: number };

type PunchApiPayload = {
    proofBase64?: string;
    proofFileName?: string;
    type: number;
    rowId: number;
    userId: number;
    requestInTime?: string;
    requestOutTime?: string;
    remark?: string;
};

type ReviewPayload = {
    Proof?: Proof;
    UserId: number | string;
    AttendanceDate: string;
    Target: Target | 'BOTH';
    Action: Action;
    RequestedInTime?: string;
    RequestedOutTime?: string;
    RequestedLeaveType?: 'FULL_DAY' | 'HALF_DAY';
    Reason?: string;
    Remarks?: string;
    ReviewVersion?: number;
};
type Dialog = {
    item: AttendanceRecord;
    target: Target | 'BOTH';
    action: Action;
};
const dateOf = (r: AttendanceRecord) => moment(r.LogDateOnly, 'DD-MM-YYYY', true);
const truth = (v: unknown) => ['1', 'true'].includes(String(v).trim().toLowerCase());
const timeValue = (v?: string | null) => {
    if (!v)
        return null;
    const x = moment(v, ['HH:mm:ss.SSSSSSS', 'HH:mm:ss.SSS', 'HH:mm:ss', 'HH:mm', 'H:mm', 'h:mm A', 'hh:mm A', 'h:mm:ss A', moment.ISO_8601], true);
    return x.isValid() ? x : null;
};
const displayTime = (v?: string | null) => timeValue(v)?.format('hh:mm A') || 'Not marked';
const hasTime = (v?: string | null) => !!timeValue(v);
const mins = (v?: string | null) => { const t = timeValue(v); return t ? t.hours() * 60 + t.minutes() : null; };
const workingHours = (r: AttendanceRecord) => {
    const a = mins(r.InTime), b = mins(r.OutTime);
    if (a === null || b === null || b < a)
        return '—';
    return `${String(Math.floor((b - a) / 60)).padStart(2, '0')}h ${String((b - a) % 60).padStart(2, '0')}m`;
};
const isSunday = (r: AttendanceRecord) =>
    truth(r.IsSunday) || (dateOf(r).isValid() && dateOf(r).day() === 0);

const isNotDue = (r: AttendanceRecord) =>
    !dateOf(r).isBefore(moment().startOf('day')) || /^not due$/i.test(r.Status || '');

const hasStoredRow = (r: AttendanceRecord) => Number(r.RowId) > 0 &&
    (r.HasAttendanceRecord == null || truth(r.HasAttendanceRecord));

const typeOf = (r: AttendanceRecord): DayType => {
    // A submitted or decided correction takes precedence over a weekly off.
    if (['IN', 'OUT'].some(t => {
        const v = t === 'IN' ? r.InReviewStatusId ?? r.InReviewStatus : r.OutReviewStatusId ?? r.OutReviewStatus;
        return ['REQUESTED', 'APPROVED', 'REJECTED'].includes(parseReviewStatus(v) || '');
    }) && (isSunday(r) || /^absent$/i.test(r.Status || ''))) return 'WORKING';
    // Explicit Sunday/weekly off from the report. Worked Sundays still need review.
    const label = (r.Status || '').trim().toLowerCase();
    if (label === 'sunday' || (!r.DayType && isSunday(r) &&
        !hasTime(r.InTime) && !hasTime(r.OutTime) &&
        ['', 'not marked', 'not due'].includes(label))) return 'WEEKLY_OFF';
    if (r.DayType === 'ABSENT' || (!r.DayType && /^absent$/i.test(r.Status || ''))) {
        const states = [
            parseReviewStatus(r.InReviewStatusId ?? r.InReviewStatus),
            parseReviewStatus(r.OutReviewStatusId ?? r.OutReviewStatus),
        ];
        if (states.some(v => v && v !== 'PENDING')) return 'WORKING';
    }
    if (r.DayType)
        return r.DayType;
    const s = (r.Status || '').trim().toLowerCase();
    if (/leave.*reject/.test(s))
        return 'ABSENT';
    if (/leave.*pending|pending.*leave/.test(s))
        return 'LEAVE_PENDING';
    if (/half.*leave/.test(s))
        return 'HALF_LEAVE';
    if (/leave.*approved|approved.*leave|full.day leave/.test(s))
        return 'FULL_LEAVE';
    if (/weekly off|week off/.test(s))
        return 'WEEKLY_OFF';
    if (s === 'holiday')
        return 'HOLIDAY';
    if (s === 'absent')
        return 'ABSENT';
    if (hasTime(r.InTime) || hasTime(r.OutTime) || s === 'present' || s === 'not marked')
        return 'WORKING';
    return 'UNKNOWN';
};
const parseReviewStatus = (value: unknown): ReviewStatus | undefined => {
    const values: Record<string, ReviewStatus> = {
        '0': 'PENDING',
        '1': 'AGREED',
        '2': 'REQUESTED',
        '3': 'APPROVED',
        '4': 'REJECTED',
        PENDING: 'PENDING',
        AGREED: 'AGREED',
        REQUESTED: 'REQUESTED',
        APPROVED: 'APPROVED',
        REJECTED: 'REJECTED',
    };

    return values[String(value ?? '').trim().toUpperCase()];
};

const statusOf = (r: AttendanceRecord, target: Target): ReviewStatus => {
    const explicit = target === 'IN'
        ? r.InReviewStatusId ?? r.InReviewStatus
        : target === 'OUT'
            ? r.OutReviewStatusId ?? r.OutReviewStatus
            : r.DayReviewStatus;

    const status = parseReviewStatus(explicit);
    if (status) return status;

    if (target === 'DAY' && typeOf(r) === 'LEAVE_PENDING') return 'REQUESTED';
    if (target === 'DAY' && r.LeaveDecision === 'APPROVED') return 'APPROVED';
    if (target === 'DAY' && r.LeaveDecision === 'REJECTED') return 'REJECTED';

    return truth(r.IsAgree ?? r.isagree) ? 'AGREED' : 'PENDING';
};

const sourceKey = (r: AttendanceRecord) =>
    `${r.UserId ?? 'self'}:${r.LogDateOnly}:${r.RowId ?? 0}`;

const recordKey = (r: AttendanceRecord) => r._listKey || sourceKey(r);

// Do not use requested times as accepted times unless the server has approved them.
const normalizeRecord = (raw: AttendanceRecord & Record<string, any>): AttendanceRecord => {
    const inStatus = parseReviewStatus(raw.InReviewStatusId ?? raw.InReviewStatus);
    const outStatus = parseReviewStatus(raw.OutReviewStatusId ?? raw.OutReviewStatus);
    const requestedIn = raw.RequestedInTime ?? raw.request_in_time ?? null;
    const requestedOut = raw.RequestedOutTime ?? raw.request_out_time ?? null;

    return {
        ...raw,
        RowId: raw.RowId ?? raw.rowId,
        IsAgree: raw.IsAgree ?? raw.isagree,
        InReviewStatus: inStatus,
        OutReviewStatus: outStatus,
        InTime: raw.ApprovedInTime ?? raw.InTime ?? raw.In_Time,
        OutTime: raw.ApprovedOutTime ?? raw.OutTime ?? raw.Out_Time,
        OriginalInTime: raw.OriginalInTime ?? raw.In_Time ?? raw.InTime,
        OriginalOutTime: raw.OriginalOutTime ?? raw.Out_Time ?? raw.OutTime,
        RequestedInTime: requestedIn,
        RequestedOutTime: requestedOut,
        InAdminRemarks: raw.InAdminRemarks ?? (['APPROVED', 'REJECTED'].includes(inStatus || '') ? raw.Hr_Remarks : undefined),
        OutAdminRemarks: raw.OutAdminRemarks ?? (['APPROVED', 'REJECTED'].includes(outStatus || '') ? raw.Hr_Remarks : undefined),
    };
};

const toPunchApiPayload = (payload: ReviewPayload, record: AttendanceRecord): PunchApiPayload => {
    let type: number;

    if (payload.Action === 'REQUEST_BOTH' && payload.Target === 'BOTH') {
        type = 5;
    } else if (payload.Action === 'AGREE' && payload.Target === 'IN') {
        type = 1;
    } else if (payload.Action === 'AGREE' && payload.Target === 'OUT') {
        type = 2;
    } else if (payload.Action === 'CORRECTION' && payload.Target === 'IN') {
        type = 3;
    } else if (payload.Action === 'CORRECTION' && payload.Target === 'OUT') {
        type = 4;
    } else {
        throw new Error('Leave and day-level verification require a separate API.');
    }

    const rowId = Number(record.RowId ?? 0);
    const userId = Number(payload.UserId);
    if (!Number.isSafeInteger(rowId) || rowId < 0 || (rowId === 0 && type !== 5)) {
        throw new Error('RowId is missing or invalid. Return RowId in the attendance report API.');
    }
    if (!Number.isSafeInteger(userId) || userId <= 0) {
        throw new Error('Invalid logged-in UserId.');
    }

    const request: PunchApiPayload = {type, rowId, userId};
    if (type === 3 || type === 5) {
        request.requestInTime = `${payload.AttendanceDate}T${payload.RequestedInTime}:00`;
    }
    if (type === 4 || type === 5) {
        request.requestOutTime = `${payload.AttendanceDate}T${payload.RequestedOutTime}:00`;
    }
    if ([3, 4, 5].includes(type)) {

    if (payload.Proof) {
        request.proofBase64 = payload.Proof.base64;
        request.proofFileName = payload.Proof.name;
    }

    request.remark = [
        payload.Reason,
        payload.Remarks
    ].filter(Boolean).join(' - ');

    if (request.remark.length > 500) {
        throw new Error(
            'Combined reason and remarks cannot exceed 500 characters.'
        );
    }
}
    return request;
};

const required = (r: AttendanceRecord): Target[] => {
    const k = typeOf(r);
    if (isNotDue(r)) return [];
    if ((k === 'HOLIDAY' || k === 'WEEKLY_OFF') && !hasTime(r.InTime) && !hasTime(r.OutTime) && !['APPROVED', 'REJECTED', 'REQUESTED'].includes(statusOf(r, 'DAY')))
        return [];
    if (k === 'HALF_LEAVE')
        return ['IN', 'OUT', 'DAY'];
    if (k === 'WORKING' || ((k === 'HOLIDAY' || k === 'WEEKLY_OFF') && (hasTime(r.InTime) || hasTime(r.OutTime))))
        return ['IN', 'OUT', ...(['APPROVED', 'REJECTED', 'REQUESTED'].includes(statusOf(r, 'DAY')) ? ['DAY' as const] : [])];
    return ['DAY'];
};
const agreed = (r: AttendanceRecord) => r.LeaveDecision === 'APPROVED' ? truth(r.LeaveIsAgree) : r.LeaveDecision === 'PENDING' ? false : required(r).every(t => statusOf(r, t) === 'AGREED');
const pending = (r: AttendanceRecord) => r.LeaveDecision === 'PENDING' ? false : r.LeaveDecision === 'APPROVED' ? !truth(r.LeaveIsAgree) : (r.LeaveDecision === 'REJECTED' && !truth(r.LeaveIsAgree)) || required(r).some(t => !['AGREED', 'REQUESTED'].includes(statusOf(r, t)));
const requested = (r: AttendanceRecord) => r.LeaveDecision === 'PENDING' || required(r).some(t => statusOf(r, t) === 'REQUESTED');
const statusLabel = (r: AttendanceRecord) => r.LeaveDecision === 'PENDING' ? 'Leave pending' : r.LeaveDecision === 'APPROVED' ? (truth(r.LeaveIsAgree) ? 'Leave agreed' : 'Leave approved') : r.LeaveDecision === 'REJECTED' && !truth(r.LeaveIsAgree) ? 'Leave rejected' : agreed(r) ? required(r).length ? 'Agreed' : 'Auto Verified' : pending(r) ? 'Pending' : 'Awaiting Admin';
async function address(v?: string | null) {
    if (!v)
        return null;
    const m = v.match(/^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/);
    if (!m)
        return v;
    try {
        return (await getAddressFromLatLng(Number(m[2]), Number(m[1]))).fullAddress || v;
    }
    catch {
        return v;
    }
}
export default function AttendanceHistory() {
    const navigation = useNavigation();
    const user = useSelector((s: RootState) => s?.user);
    const userId = user?.userInfo?.userId;
    const isAdmin = Number(user?.userInfo?.role_id) === 1;
    const [adminRequests, setAdminRequests] = useState<AdminRequest[]>([]);
    const [adminLoading, setAdminLoading] = useState(false);
    const [adminError, setAdminError] = useState('');
    const [adminSearch, setAdminSearch] = useState('');
    const [adminFilter, setAdminFilter] = useState('All');
    const [adminRows, setAdminRows] = useState<AttendanceRecord[]>([]);
    const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
    const [adminDialog, setAdminDialog] = useState<{item: AdminRequest; approve: boolean} | null>(null);
    const [adminRemark, setAdminRemark] = useState('');
    const adminBusy = useRef(false);
    const adminSequence = useRef(0);
    const [records, setRecords] = useState<AttendanceRecord[]>([]);
    const [tab, setTab] = useState<Tab>('ALL');
    const [expanded, setExpanded] = useState<string>();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [globalPending, setGlobalPending] = useState<number | null>(null);
    const [month, setMonth] = useState({value: moment().month() + 1});
    const [year, setYear] = useState({value: moment().year()});
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [inTime, setInTime] = useState('');
    const [outTime, setOutTime] = useState('');
    const [remarks, setRemarks] = useState('');
    const [proof, setProof] = useState<Proof | null>(null);
    const [pickingProof, setPickingProof] = useState(false);
    const proofBusy = useRef(false);
    const onProofMessage = (message: string) => {
        if (!dialog || saving) return;
        try {
            const data = JSON.parse(message);
            if (data.kind === 'reading') {
                proofBusy.current = true;
                setPickingProof(true);
                return;
            }
            if (data.kind === 'error') throw new Error(data.message);
            if (data.kind !== 'image') throw new Error('Invalid image response.');
            const {name, size, base64} = data;
            if (typeof name !== 'string' || name.length > 200 ||
                !/\.(jpg|jpeg|png)$/i.test(name) ||
                !Number.isInteger(size) || size <= 0 || size > 5 * 1024 * 1024 ||
                typeof base64 !== 'string' || base64.length !== 4 * Math.ceil(size / 3) ||
                (/\.png$/i.test(name) ? !base64.startsWith('iVBORw0KGgo') : !base64.startsWith('/9j/'))) {
                throw new Error('Select a valid JPG or PNG image up to 5 MB.');
            }
            setProof({name, size, base64});
        } catch (e) {
            Alert.alert('Unable to attach proof', e instanceof Error ? e.message : 'Please try again.');
        }
        proofBusy.current = false;
        setPickingProof(false);
    };
    const [reason, setReason] = useState<string>(CORRECTION_REASONS[0]);
    const [reasonOpen, setReasonOpen] = useState(false);
    const [timeTarget, setTimeTarget] = useState<'IN' | 'OUT' | null>(null);
    const [pickerHour, setPickerHour] = useState(10);
    const [pickerMinute, setPickerMinute] = useState(0);
    const [pickerPeriod, setPickerPeriod] = useState<'AM' | 'PM'>('AM');
    const [leaveMasters, setLeaveMasters] = useState<{leave_type_id: number; leave_type_name: string}[]>([]);
    const [loadingLeaveMasters, setLoadingLeaveMasters] = useState(false);
    const leaveMasterBusy = useRef(false);
    const [leaveMasterError, setLeaveMasterError] = useState('');
    const [selectedLeaveId, setSelectedLeaveId] = useState<number>(0);
    const [leaveType, setLeaveType] = useState<'FULL_DAY' | 'HALF_DAY'>('FULL_DAY');
    const seq = useRef(0);
    const busy = useRef(false);
    const mockCache = useRef<Record<string, AttendanceRecord>>({});
    // Fallback for legacy report responses that omit independent review statuses.
    // The report remains authoritative whenever it supplies those fields.
    const confirmedReviews = useRef<Record<string, AttendanceRecord>>({});
    const fetchRecords = useCallback(async () => {
        const request = ++seq.current;
        setLoading(true);
        setError('');
        setGlobalPending(null);
        try {
            if (!userId && !USE_MOCK_DATA)
                throw new Error('User unavailable');
            let data: AttendanceRecord[], count: number | null = null;
            if (USE_MOCK_DATA) {
                const all = (sampleAttendance.data as AttendanceRecord[]).map(r => mockCache.current[r.LogDateOnly] || r);
                data = all.filter(r => dateOf(r).month() + 1 === month.value && dateOf(r).year() === year.value);
                count = all.filter(r => dateOf(r).isBefore(moment().startOf('day')) && pending(r)).length;
            }
            else {
                const res = await axiosRequest(REPORT_URL, Constant.API_REQUEST_METHOD.POST, {
                    UserId: userId,
                    Month: month.value,
                    Year: year.value
                });
                if (!Array.isArray(res?.data?.data))
                    throw new Error('Invalid attendance response');

                // Do not log attendance image contents.
                
                data = res.data.data.map((raw: AttendanceRecord) => {
                    const row = normalizeRecord(raw);
                    const confirmed = hasStoredRow(row) ? confirmedReviews.current[`${userId}:${row.RowId}`] : undefined;

                    if (!confirmed || truth(row.IsAgree)) return row;

                    if (row.InReviewStatus && row.OutReviewStatus) {
                        delete confirmedReviews.current[`${userId}:${row.RowId}`];
                        return row;
                    }

                    return normalizeRecord({
                        ...row,
                        InReviewStatus: parseReviewStatus(row.InReviewStatusId ?? row.InReviewStatus)
                            ?? confirmed.InReviewStatus,
                        OutReviewStatus: parseReviewStatus(row.OutReviewStatusId ?? row.OutReviewStatus)
                            ?? confirmed.OutReviewStatus,
                        RequestedInTime: row.RequestedInTime ?? confirmed.RequestedInTime,
                        RequestedOutTime: row.RequestedOutTime ?? confirmed.RequestedOutTime,
                    });
                });
                
                const n = res?.data?.ActionRequiredDaysAllPeriods;
                if (typeof n === 'number' && Number.isInteger(n) && n >= 0)
                    count = n;
            }
            if (request !== seq.current)
                return;
            // Preserve separate source records; never discard conflicting punches.
            const occurrences = new Map<string, number>();
            const keyed = data.map(record => {
                const key = sourceKey(record);
                const occurrence = occurrences.get(key) || 0;
                occurrences.set(key, occurrence + 1);
                return {...record, _listKey: `${key}-${occurrence}`};
            });
            setRecords(keyed);
            setGlobalPending(count);
            setLoading(false);
        }
        catch (e) {
            if (request === seq.current) {
                setError(e instanceof Error ? e.message : 'Unable to load attendance');
                setLoading(false);
            }
        }
    }, [userId, month.value, year.value]);
    useFocusEffect(useCallback(() => {
        if (!isAdmin) fetchRecords();
        return () => { seq.current++; };
    }, [isAdmin, fetchRecords]));
    const reviewDays = records.filter(r => dateOf(r).isValid() && (!isNotDue(r) || !!r.LeaveDecision)).sort((a, b) => dateOf(b).diff(dateOf(a)));
    const groupedDays = new Map<string, AttendanceRecord[]>();
    reviewDays.forEach(record => {
        const key = dateOf(record).format('YYYY-MM-DD');
        groupedDays.set(key, [...(groupedDays.get(key) || []), record]);
    });
    const dayGroups = Array.from(groupedDays.values());
    const pendingCount = dayGroups.filter(group => group.some(pending)).length;
    const agreedCount = dayGroups.filter(group => group.every(agreed)).length;
    // Attendance counts are independent of employee review states.
    const isPresentDay = (group: AttendanceRecord[]) => group.some(r =>
        /^present$/i.test((r.Status || '').trim()) || hasTime(r.InTime) || hasTime(r.OutTime));
    const isAbsentDay = (group: AttendanceRecord[]) => !isPresentDay(group) && !group.some(r => r.LeaveDecision === 'APPROVED' || r.LeaveDecision === 'PENDING') && group.some(r =>
        /^absent$/i.test((r.Status || '').trim()) || typeOf(r) === 'ABSENT');
    const attendanceGroups = new Map(groupedDays);
    records.filter(r => dateOf(r).isValid() && dateOf(r).isSame(moment(), 'day')).forEach(r => {
        const key = dateOf(r).format('YYYY-MM-DD');
        attendanceGroups.set(key, [...(attendanceGroups.get(key) || []), r]);
    });
    const presentCount = Array.from(attendanceGroups.values()).filter(isPresentDay).length;
    const absentCount = Array.from(attendanceGroups.values()).filter(isAbsentDay).length;
    const requestCount = dayGroups.filter(group => group.some(requested)).length;
 
    const selectPeriod = (set: (v: {
        value: number;
    }) => void, v: any) => {
        if (busy.current)
            return;
        if ((set === setMonth && Number(v.value) === month.value) || (set === setYear && Number(v.value) === year.value))
            return;
        setRecords([]);
        setGlobalPending(null);
        setLoading(true);
        setExpanded(undefined);
        set({ value: Number(v.value) });
    };
    const canLeave = (r: AttendanceRecord) => !hasTime(r.InTime) && !hasTime(r.OutTime) && !isSunday(r) && !['HOLIDAY','WEEKLY_OFF'].includes(typeOf(r)) && !['PENDING','APPROVED'].includes(r.LeaveDecision || '') && !(['IN','OUT'] as const).some(t => ['REQUESTED','APPROVED'].includes(statusOf(r,t)));
    const loadLeaveMasters = async () => {
        if (leaveMasterBusy.current) return;
        leaveMasterBusy.current = true;
        setLoadingLeaveMasters(true);
        setLeaveMasterError('');
        setLeaveMasters([]);
        setSelectedLeaveId(0);
        try {
            const res = await axiosRequest(
                LEAVE_TYPE_URL,
                Constant.API_REQUEST_METHOD.GET,
                {},
            );
            const result = res?.data?.isSuccess !== undefined ? res.data : res;
            if (!['true', '1'].includes(String(result?.isSuccess)) || !Array.isArray(result?.data)) {
                throw new Error(result?.message || 'Unable to load leave types.');
            }
            const uniqueMasters = new Map<number, {leave_type_id: number; leave_type_name: string}>();
            for (const m of result.data) {
                const id = Number(m?.leave_type_id);
                const name = m?.leave_type_name;
                if (Number.isSafeInteger(id) && id > 0 && typeof name === 'string' && name.trim() && !uniqueMasters.has(id)) {
                    uniqueMasters.set(id, {leave_type_id: id, leave_type_name: name.trim()});
                }
            }
            const masters = Array.from(uniqueMasters.values());
            setLeaveMasters(masters);
            if (!masters.length) setLeaveMasterError('No active leave types found.');
        } catch (e) {
            const apiError = e as {response?: {data?: {message?: string}}};
            setLeaveMasterError(apiError.response?.data?.message || (e instanceof Error ? e.message : 'Unable to load leave types.'));
        } finally {
            leaveMasterBusy.current = false;
            setLoadingLeaveMasters(false);
        }
    };
    const open = (r: AttendanceRecord, target: Dialog['target'], action: Action) => {
        if (busy.current || loading || (isNotDue(r) && action !== 'APPLY_LEAVE'))
            return;
        if (!USE_MOCK_DATA && !hasStoredRow(r) && action !== 'REQUEST_BOTH' && action !== 'APPLY_LEAVE') {
            Alert.alert('Attendance record required', 'Select Request IN & OUT to submit missing punches.');
            return;
        }
        if (action === 'APPLY_LEAVE' && !canLeave(r)) return;
        if (!USE_MOCK_DATA && target === 'DAY' && action !== 'APPLY_LEAVE') {
            Alert.alert('Leave API required', 'This punch review API does not support leave or day-level corrections.');
            return;
        }
        setInTime(timeValue(r.InTime)?.format('HH:mm') || '');
        setOutTime(timeValue(r.OutTime)?.format('HH:mm') || '');
        setRemarks('');
        setProof(null);
        setReason(
            (target === 'IN' && !hasTime(r.InTime)) ||
            (target === 'OUT' && !hasTime(r.OutTime)) ||
            (target === 'BOTH' && (!hasTime(r.InTime) || !hasTime(r.OutTime)))
                ? 'Missed punch'
                : CORRECTION_REASONS[0],
        );
        if (action === 'APPLY_LEAVE') setReason('Leave');
        setSelectedLeaveId(0);
        if (action === 'APPLY_LEAVE') loadLeaveMasters();
        setReasonOpen(false);
        setTimeTarget(null);
        setLeaveType('FULL_DAY');
        setDialog({
            item: r,
            target,
            action
        });
    };
    const closeCorrection = () => {
        if (saving || proofBusy.current) return;
        setProof(null);
        setReasonOpen(false);
        setTimeTarget(null);
        setDialog(null);
    };

    const renderCorrectionTime = (target: 'IN' | 'OUT', value: string) => {
        const active = timeTarget === target;
        const options = (values: number[], selected: number, update: (v: number) => void) => (
            <ScrollView nestedScrollEnabled style={s.timeColumn}>
                {values.map(v => (
                    <TouchableOpacity key={v} onPress={() => update(v)} style={[s.timeOption, selected === v && s.reasonSelected]}>
                        <Text style={[s.fieldValue, selected === v && s.selectedOptionText]}>{String(v).padStart(2, '0')}</Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>
        );
        return (
            <View>
                <Text style={s.label}>
                    {dialog?.target === 'BOTH' ? `Correct ${target} punch time *` : 'Correct punch time *'}
                </Text>
                <TouchableOpacity
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${target} punch time`}
                    onPress={() => {
                        if (active) { setTimeTarget(null); return; }
                        const t = timeValue(value) || moment(target === 'IN' ? '09:30' : '18:30', 'HH:mm');
                        setPickerHour(t.hours() % 12 || 12);
                        setPickerMinute(t.minutes());
                        setPickerPeriod(t.hours() >= 12 ? 'PM' : 'AM');
                        setReasonOpen(false);
                        setTimeTarget(target);
                    }}
                    style={s.correctionField}
                >
                    <Text style={s.fieldValue}>{value ? displayTime(value) : 'Select time'}</Text>
                    <Icon name="access-time" size={19} color="#143253" />
                </TouchableOpacity>
                {active && (
                    <View style={s.timePanel}>
                        <Text style={s.originalValue}>{String(pickerHour).padStart(2, '0')}:{String(pickerMinute).padStart(2, '0')} {pickerPeriod}</Text>
                        <View style={s.timeColumns}>
                            <View style={s.flex}>
                                <Text style={s.small}>Hour</Text>
                                {options(Array.from({length: 12}, (_, i) => i + 1), pickerHour, setPickerHour)}
                            </View>
                            <View style={s.flex}>
                                <Text style={s.small}>Minute</Text>
                                {options(Array.from({length: 60}, (_, i) => i), pickerMinute, setPickerMinute)}
                            </View>
                            <View style={s.flex}>
                                <Text style={s.small}>AM / PM</Text>
                                {(['AM', 'PM'] as const).map(period => (
                                    <TouchableOpacity key={period} onPress={() => setPickerPeriod(period)} style={[s.timeOption, pickerPeriod === period && s.reasonSelected]}>
                                        <Text style={[s.fieldValue, pickerPeriod === period && s.selectedOptionText]}>{period}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                        <TouchableOpacity style={s.primary} onPress={() => {
                            const h = pickerHour % 12 + (pickerPeriod === 'PM' ? 12 : 0);
                            const result = `${String(h).padStart(2, '0')}:${String(pickerMinute).padStart(2, '0')}`;
                            if (target === 'IN') setInTime(result); else setOutTime(result);
                            setTimeTarget(null);
                        }}>
                            <Text style={s.primaryText}>Set Time</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        );
    };

    const save = async (payload: ReviewPayload, r: AttendanceRecord) => {
        if (busy.current || isNotDue(r))
            return;

        if (!USE_MOCK_DATA && !hasStoredRow(r) && payload.Action !== 'REQUEST_BOTH') {
            Alert.alert('Attendance record required', 'Select Request IN & OUT to submit missing punches.');
            return;
        }

        if (!USE_MOCK_DATA && hasStoredRow(r) && records.filter(item => String(item.RowId) === String(r.RowId)).length > 1) {
            Alert.alert('Duplicate attendance record', 'The report returned the same RowId more than once. Please correct the report before reviewing this record.');
            return;
        }
        busy.current = true;
        setSaving(true);
        try {
            if (USE_MOCK_DATA) {
                const next = { ...r };
                if (payload.Action === 'REQUEST_BOTH') {
                    next.DayType = 'WORKING';
                    next.DayReviewStatus = 'AGREED';
                    next.InReviewStatus = 'REQUESTED';
                    next.OutReviewStatus = 'REQUESTED';
                    next.RequestedInTime = payload.RequestedInTime;
                    next.RequestedOutTime = payload.RequestedOutTime;
                }
                else {
                    const v: ReviewStatus = payload.Action === 'AGREE' ? 'AGREED' : 'REQUESTED';
                    if (payload.Target === 'IN') {
                        next.InReviewStatus = v;
                        next.RequestedInTime = payload.RequestedInTime;
                    }
                    else if (payload.Target === 'OUT') {
                        next.OutReviewStatus = v;
                        next.RequestedOutTime = payload.RequestedOutTime;
                    }
                    else {
                        next.DayReviewStatus = v;
                        if (payload.Action === 'APPLY_LEAVE')
                            next.LeaveDecision = 'PENDING';
                    }
                }
                mockCache.current[r.LogDateOnly] = next;
            }
            else {
                const request = toPunchApiPayload(payload, r);
                const res = await axiosRequest(
                    REVIEW_URL,
                    Constant.API_REQUEST_METHOD.POST,
                    request,
                );
                if (res?.data?.isSuccess !== true) {
                    throw new Error(res?.data?.message || 'Review could not be saved');
                }

                // Use the successful stored procedure response, not optimistic flags.
                const result = res.data.data?.[0];
                if (result && hasStoredRow(r) && String(result.RowId ?? result.rowId) === String(r.RowId)) {
                    const next = normalizeRecord({
                        ...r,
                        ...result,
                        IsAgree: result.IsAgree ?? result.isagree ?? r.IsAgree,
                        InReviewStatusId: result.InReviewStatusId ?? result.InReviewStatus,
                        OutReviewStatusId: result.OutReviewStatusId ?? result.OutReviewStatus,
                        InReviewStatus: result.InReviewStatus ?? r.InReviewStatus,
                        OutReviewStatus: result.OutReviewStatus ?? r.OutReviewStatus,
                        RequestedInTime: result.request_in_time ?? result.RequestedInTime ?? r.RequestedInTime,
                        RequestedOutTime: result.request_out_time ?? result.RequestedOutTime ?? r.RequestedOutTime,
                    });

                    confirmedReviews.current[`${userId}:${r.RowId}`] = next;
                    setRecords(previous => previous.map(item =>
                        String(item.RowId) === String(r.RowId) ? next : item,
                    ));
                }
            }
            setDialog(null);
            setProof(null);
            await fetchRecords();
        }
        catch (e) {
            const apiError = e as {response?: {data?: {message?: string}}};
            Alert.alert(
                'Unable to save',
                apiError.response?.data?.message || (e instanceof Error ? e.message : 'Please try again.'),
            );
        }
        finally {
            busy.current = false;
            setSaving(false);
        }
    };
    const base = (r: AttendanceRecord, target: ReviewPayload['Target'], action: Action): ReviewPayload => ({
        UserId: userId || 0,
        AttendanceDate: dateOf(r).format('YYYY-MM-DD'),
        Target: target,
        Action: action,
        ReviewVersion: r.ReviewVersion
    });
    const agree = (r: AttendanceRecord, t: Target) => save(base(r, t, 'AGREE'), r);
    const sendLeave = async (r: AttendanceRecord, acknowledge = false) => {
        if (busy.current) return;
        if (!acknowledge &&
    (!canLeave(r) ||
     !selectedLeaveId || !remarks.trim())) {

    Alert.alert(
        'Required',
        'Select leave type and enter remarks.'
    );

    return;
}
        busy.current = true; setSaving(true);
        try {
            const data = acknowledge ? {type:24,rowId:0,userId:Number(userId),regularizeRowId:r.LeaveApplicationId} : {
                type:21,rowId:0,userId:Number(userId),leaveDate:dateOf(r).format('YYYY-MM-DD'),leaveTypeId:selectedLeaveId,
                leaveDuration:leaveType === 'FULL_DAY' ? 1 : 0.5,remark:remarks.trim(),proofBase64:proof?.base64,proofFileName:proof?.name
            };
            const res = await axiosRequest(REVIEW_URL, Constant.API_REQUEST_METHOD.POST, data);
            if (res?.data?.isSuccess !== true) throw new Error(res?.data?.message || 'Leave operation failed');
            setDialog(null); setProof(null); await fetchRecords();
        } catch(e) {
            const apiError = e as {response?: {data?: {message?: string}}};
            Alert.alert('Unable to save', apiError.response?.data?.message || (e instanceof Error ? e.message : 'Please try again'));
        }
        finally { busy.current=false; setSaving(false); }
    };
    const submit = () => {
        if (!dialog || proofBusy.current)
            return;
        const { item, target, action } = dialog;
        if (reason === 'Leave' || action === 'APPLY_LEAVE') { sendLeave(item); return; }
        const p = base(item, target, action);
        if (!remarks.trim() || !reason.trim()) {
            Alert.alert('Required', 'Enter reason and remarks.');
            return;
        }
        p.Reason = reason.trim();
        p.Remarks = remarks.trim();
        if (proof) p.Proof = proof;
        if (action === 'APPLY_LEAVE')
            p.RequestedLeaveType = leaveType;
        else if (target === 'IN' || target === 'OUT' || target === 'BOTH') {
            const valid = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
            if ((target !== 'OUT' && !valid(inTime)) || (target !== 'IN' && !valid(outTime))) {
                Alert.alert('Invalid time', 'Enter required times in HH:mm format.');
                return;
            }
            const a = target === 'OUT' ? mins(item.InTime) : mins(inTime), b = target === 'IN' ? mins(item.OutTime) : mins(outTime);
            if (a !== null && b !== null && a > b) {
                Alert.alert('Invalid time', 'IN must not be after OUT for a same-day shift.');
                return;
            }
            if (target !== 'OUT')
                p.RequestedInTime = inTime;
            if (target !== 'IN')
                p.RequestedOutTime = outTime;
        }
        save(p, item);
    };
    const [locations, setLocations] = useState<Record<string, string>>({});
    const toggle = async (r: AttendanceRecord) => {
        if (expanded === recordKey(r)) {
            setExpanded(undefined);
            return;
        }
        setExpanded(recordKey(r));
        const key = recordKey(r);
        const [a, b] = await Promise.all([address(r.inlocation), address(r.outlocation)]);
        setLocations(old => ({
            ...old,
            [key + 'IN']: a || 'No location',
            [key + 'OUT']: b || 'No location'
        }));
    };
    const button = (label: string, onPress: () => void, kind: 'agree' | 'disagree' | 'neutral' = 'neutral', disabled = false) => <TouchableOpacity accessibilityRole="button" disabled={disabled || saving || (isAdmin ? adminLoading : loading)} onPress={onPress} style={[s.btn, kind === 'agree' ? s.agreeBtn : kind === 'disagree' ? s.disagreeBtn : s.neutralBtn, (disabled || saving || (isAdmin ? adminLoading : loading)) && s.disabled]}>
  <Text style={[s.btnText, kind === 'agree' ? s.green : kind === 'disagree' ? s.red : s.blue]}>
    {label}
  </Text>
    </TouchableOpacity>;
    const punch = (r: AttendanceRecord, t: 'IN' | 'OUT') => {
        const v = t === 'IN' ? r.InTime : r.OutTime, original = t === 'IN' ? r.OriginalInTime : r.OriginalOutTime,
         req = t === 'IN' ? r.RequestedInTime : r.RequestedOutTime, info = t === 'IN' ? r.InAdminRemarks : r.OutAdminRemarks, 
         st = statusOf(r, t);
        return <View key={t} style={s.punchBlock}>
  <View style={s.punchRow}>
    <Text style={s.punchLabel}>
      {t}
    </Text>
    <View style={s.flex}>
      <Text style={[s.time, st === 'AGREED' && s.green]}>
        {displayTime(v)}
      </Text>
      {original && original !== v ? <Text style={s.oldTime}>
        {displayTime(original)}
      </Text> : null}
      {st === 'APPROVED' || st === 'REJECTED' ? <Text style={[s.small, st === 'APPROVED' ? s.green : s.red]}>
        {st === 'APPROVED' ? 'Correction approved' : 'Correction rejected'}
      </Text> : null}
    </View>
    {st === 'AGREED' ? <Text style={s.green}>✓ Agreed</Text> : st === 'REQUESTED' ? <View style={s.right}>
      <Text style={s.amber}>Pending approval</Text>
      <Text style={s.small}>
        {displayTime(req)}
      </Text>
    </View> : <View style={s.actions}>
      {hasTime(v) && button('Agree', () => agree(r, t), 'agree')}
      {button(hasTime(v) ? 'Disagree' : 'Request', () => open(r, t, 'CORRECTION'), 'disagree')}
    </View>}
  </View>
  {info ? <Text style={s.info}>Admin: {info}</Text> : null}
        </View>;
    };
    const dayRow = (r: AttendanceRecord) => {
        const k = typeOf(r), st = statusOf(r, 'DAY'), label = r.LeaveDecision === 'REJECTED' ? 'Leave Rejected' : r.LeaveDecision === 'APPROVED' || k === 'FULL_LEAVE' || k === 'HALF_LEAVE' ? 'Leave Approved' : k === 'LEAVE_PENDING' || r.LeaveDecision === 'PENDING' ? 'Leave Requested' : k === 'ABSENT' ? 'Absent' : k === 'HOLIDAY' ? 'Holiday' : k === 'WEEKLY_OFF' ? 'Weekly Off' : k === 'WORKING' ? 'Working Day' : 'Attendance status unclear';
        return <View style={s.punchBlock}>
  <View style={s.punchRow}>
    <View style={s.flex}>
      <Text style={[s.time, r.LeaveDecision === 'REJECTED' ? s.red : label === 'Leave Approved' ? s.green : null]}>
        {label}
      </Text>
      <Text style={s.small}>
        {r.LeaveDecision === 'REJECTED' ? 'Attendance: Absent' : r.LeaveType || (k === 'HALF_LEAVE' ? 'Half Day Leave' : k === 'FULL_LEAVE' ? 'Full Day Leave' : '')}
      </Text>
    </View>
    {st === 'AGREED' ? <Text style={s.green}>✓ Agreed</Text> : st === 'REQUESTED' ? <Text style={s.amber}>Pending approval</Text> : <View style={s.actions}>
      {button('Agree', () => agree(r, 'DAY'), 'agree', k === 'UNKNOWN')}
      {button('Disagree', () => open(r, k === 'ABSENT' || k === 'UNKNOWN' ? 'BOTH' : 'DAY', k === 'ABSENT' || k === 'UNKNOWN' ? 'REQUEST_BOTH' : 'CORRECTION'), 'disagree')}
    </View>}
  </View>
  {r.DayAdminRemarks ? <Text style={s.info}>Admin information: {r.DayAdminRemarks}</Text> : null}
  {(k === 'ABSENT' || k === 'UNKNOWN') && !['AGREED', 'REQUESTED'].includes(st) ? <View style={s.extraActions}>
    {button('Apply Leave', () => open(r, 'DAY', 'APPLY_LEAVE'))}
    {button('Request Punches', () => open(r, 'BOTH', 'REQUEST_BOTH'))}
  </View> : null}
        </View>;
    };
    const fetchAdminRequests = useCallback(async () => {
        if (!isAdmin) return;
        const id = ++adminSequence.current;
        setAdminLoading(true);
        setAdminError('');
        setAdminRequests([]);
        setAdminRows([]);
        try {
            if (!userId) throw new Error('User unavailable.');
            const res = await axiosRequest(REPORT_URL, Constant.API_REQUEST_METHOD.POST, {
                UserId: Number(userId),
                Month: month.value,
                Year: year.value,
            });
            if (res?.data?.isSuccess !== true || !Array.isArray(res.data.data)) {
                throw new Error(res?.data?.message || 'Unable to load requests.');
            }
            const requests: AdminRequest[] = [];
            const seen = new Set<string>();

            for (const raw of res.data.data) {
                const row = normalizeRecord(raw);
                const targetUserId = Number(raw.LoginUserId ?? 0);
                const date = dateOf(row);

                if (!date.isValid()) continue;
                if (raw.LeaveDecision === 'PENDING' && Number(raw.LeaveApplicationId)>0) requests.push({Key:`leave:${raw.LeaveApplicationId}`,RowId:Number(row.RowId)||0,UserId:targetUserId,RegularizeRowId:Number(raw.LeaveApplicationId),AttendanceDate:date.format('YYYY-MM-DD'),Punch:'LEAVE',ActualTime:null,RequestedTime:'',Reason: `${raw.LeaveTypeName || 'Leave'} · ${raw.LeaveReason || ''}`,Status_Team_Lead:'',Status_HR:'',Status_Final:'0'});
                if (!date.isBefore(moment().startOf('day'))) continue;

                for (const punch of ['IN', 'OUT'] as const) {
                    if (statusOf(row, punch) !== 'REQUESTED') continue;

                    const prefix = punch === 'IN' ? 'In' : 'Out';
                    const requestId = Number(raw[`${prefix}RegularizeRowId`] ?? 0);
                    const key = `${targetUserId}:${row.RowId}:${punch}:${requestId}`;
                    if (seen.has(key)) continue;
                    seen.add(key);

                    requests.push({
                        Key: key,
                        RowId: Number(row.RowId),
                        UserId: targetUserId,
                        RegularizeRowId: requestId,
                        AttendanceDate: date.format('YYYY-MM-DD'),
                        Punch: punch,
                        ActualTime: (punch === 'IN' ? row.OriginalInTime : row.OriginalOutTime) ?? null,
                        RequestedTime: (punch === 'IN' ? row.RequestedInTime : row.RequestedOutTime) ?? '',
                        Reason: raw[`${prefix}RequestRemark`] ?? raw[`${prefix}Reason`] ?? raw.Remark ?? null,
                        Status_Team_Lead: String(raw[`${prefix}TeamLeadStatus`] ?? '').trim(),
                        Status_HR: String(raw[`${prefix}HRStatus`] ?? '').trim(),
                        Status_Final: String(raw[`${prefix}FinalStatus`] ?? '').trim(),
                    });
                }
            }

            if (id === adminSequence.current) {
                setAdminRequests(requests);
                setAdminRows(res.data.data.map(normalizeRecord));
            }
        } catch (e) {
            if (id === adminSequence.current) {
                setAdminError(e instanceof Error ? e.message : 'Unable to load requests.');
            }
        } finally {
            if (id === adminSequence.current) setAdminLoading(false);
        }
    }, [isAdmin, userId, month.value, year.value]);

    useEffect(() => {
        setAdminRequests([]);
        setAdminDialog(null);
        setAdminSearch('');
        setAdminRows([]);
        setSelectedEmployee(null);
        setDialog(null);
    }, [isAdmin, userId]);

    useFocusEffect(useCallback(() => {
        if (isAdmin) fetchAdminRequests();
        return () => { adminSequence.current++; };
    }, [isAdmin, fetchAdminRequests]));

    const approvalType = (r: AdminRequest, approve: boolean) => {
        if (r.Punch === 'LEAVE') return r.UserId > 0 && r.RegularizeRowId > 0 && r.Status_Final === '0' ? (approve ? 22 : 23) : null;
        if (!Number.isInteger(r.RowId) || r.RowId <= 0 ||
            !Number.isInteger(r.UserId) || r.UserId <= 0 ||
            !Number.isInteger(r.RegularizeRowId) || r.RegularizeRowId <= 0 ||
            r.Status_Final !== '0' || !hasTime(r.RequestedTime)) return null;
        return r.Punch === 'IN' ? (approve ? 6 : 8) : (approve ? 7 : 9);
    };

    const submitAdminDecision = async () => {
        if (!isAdmin || !adminDialog || adminBusy.current) return;
        const {item, approve} = adminDialog;
        const type = approvalType(item, approve);
        if (type === null || Number(item.UserId) === Number(userId)) return;
        if (!approve && !adminRemark.trim()) {
            Alert.alert('Required', 'Enter rejection remarks.');
            return;
        }
        adminBusy.current = true;
        setSaving(true);
        try {
            const res = await axiosRequest(REVIEW_URL, Constant.API_REQUEST_METHOD.POST, {
                type,
                rowId: item.RowId,
                userId: item.UserId,
                regularizeRowId: item.RegularizeRowId,
                hr_Remarks: adminRemark.trim(),
            });
            if (res?.data?.isSuccess !== true) throw new Error(res?.data?.message || 'Decision failed.');
            setAdminDialog(null);
            setAdminRequests(old => old.filter(r => r.Key !== item.Key));
            await fetchAdminRequests();
        } catch (e) {
            Alert.alert('Unable to save', e instanceof Error ? e.message : 'Please try again.');
        } finally {
            adminBusy.current = false;
            setSaving(false);
        }
    };

    const stageLabel = (r: AdminRequest) => {
        const type = approvalType(r, true);
        return type === 6 || type === 7 || type === 22 ? 'Pending approval' : 'Unavailable';
    };
    const employeeKey = (r: AttendanceRecord) => String(r.UserId ?? r.LoginUserId ?? 'Unknown');
    const employees = new Map<string, AttendanceRecord[]>();
    adminRows.forEach(r => {
        if (!dateOf(r).isValid()) return;
        const key = employeeKey(r);
        if (!employees.has(key)) employees.set(key, []);
        employees.get(key)!.push(r);
    });
    const requestsFor = (r: AttendanceRecord) => adminRequests.filter(q =>
        q.UserId === Number(r.LoginUserId === null ? 0 : r.LoginUserId ?? r.UserId) &&
        q.RowId === Number(r.RowId) && q.AttendanceDate === dateOf(r).format('YYYY-MM-DD'));
    const matchesAdmin = (r: AttendanceRecord, filter: string) => {
        if (filter === 'All') return true;
        if (filter === 'Requests') return requestsFor(r).length > 0;
        if (filter === 'Agreed') return !isNotDue(r) && agreed(r);
        if (filter === 'Pending') return !isNotDue(r) && pending(r);
        if (dateOf(r).isAfter(moment(), 'day')) return false;
        if (filter === 'Present') return isPresentDay([r]);
        if (filter === 'Absent') return isAbsentDay([r]);
        return false;
    };
    const employeeList = Array.from(employees.entries()).map(([id, rows]) => ({
        id, rows, name: rows[0].EmployeeName || `Employee ${id}`,
    })).filter(e => `${e.name} ${e.id}`.toLowerCase().includes(adminSearch.trim().toLowerCase()) &&
        e.rows.some(r => matchesAdmin(r, adminFilter)))
        .sort((a,b) => b.rows.filter(r => matchesAdmin(r,'Requests')).length - a.rows.filter(r => matchesAdmin(r,'Requests')).length || a.name.localeCompare(b.name));
    const employeeDays = (selectedEmployee ? employees.get(selectedEmployee) || [] : [])
        .filter(r => matchesAdmin(r, adminFilter)).sort((a,b) => dateOf(b).diff(dateOf(a)));
    const adminCount = (rows: AttendanceRecord[], filter: string) => new Set(rows.filter(r => matchesAdmin(r, filter)).map(r => `${employeeKey(r)}:${r.LogDateOnly}`)).size;
    const requestCountFor = (rows: AttendanceRecord[]) => {
        const keys = new Set(rows.map(r => `${Number(r.LoginUserId === null ? 0 : r.LoginUserId ?? r.UserId)}:${Number(r.RowId)}:${dateOf(r).format('YYYY-MM-DD')}`));
        return adminRequests.filter(q => keys.has(`${q.UserId}:${q.RowId}:${q.AttendanceDate}`)).length;
    };
    const renderAdminRequest = (item: AdminRequest) => (
        <View key={item.Key} style={s.punchBlock}>
            <View style={s.punchRow}>
                <Text style={s.punchLabel}>{item.Punch}</Text>
                <View style={s.flex}><Text style={s.small}>Original</Text><Text style={s.time}>{displayTime(item.ActualTime)}</Text></View>
                <View style={s.flex}><Text style={s.small}>Requested</Text><Text style={[s.time,s.green]}>{displayTime(item.RequestedTime)}</Text></View>
                <Text style={s.amber}>{stageLabel(item)}</Text>
            </View>
            <Text style={s.info}>Reason: {item.Reason || '—'}</Text>
            {approvalType(item,true) === null && <Text style={s.info}>Approval details missing in report. Update SQL report.</Text>}
            <View style={s.extraActions}>
                {button('Approve', () => {setAdminRemark(''); setAdminDialog({item,approve:true});}, 'agree', approvalType(item,true) === null || item.UserId === Number(userId))}
                {button('Reject', () => {setAdminRemark(''); setAdminDialog({item,approve:false});}, 'disagree', approvalType(item,false) === null || item.UserId === Number(userId))}
            </View>
        </View>
    );

    if (isAdmin) {
        return (
            <SafeAreaView style={s.container}>
                <View style={s.header}>
                    <TouchableOpacity onPress={() => selectedEmployee ? setSelectedEmployee(null) : navigation.goBack()} disabled={saving}>
                        <Icon name="arrow-back" size={24} color="#173655" />
                    </TouchableOpacity>
                    <Text style={[s.title, s.flex]}>Employee Attendance</Text>
                    <TouchableOpacity onPress={fetchAdminRequests} disabled={saving}>
                        <Icon name="refresh" size={24} color="#1559a1" />
                    </TouchableOpacity>
                </View>
                <View style={s.filters}>
                    <View style={s.flex}>
                        <DropdownModal
                            data={Array.from({length: 12}, (_, i) => ({label: moment().month(i).format('MMMM'), value: i + 1}))}
                            value={month}
                            onSelect={(v: any) => {if (!saving && Number(v.value) !== month.value) {setAdminRequests([]); setAdminRows([]); setSelectedEmployee(null); setMonth({value: Number(v.value)});}}}
                            placeholder={moment().month(month.value - 1).format('MMMM')}
                        />
                    </View>
                    <View style={s.flex}>
                        <DropdownModal
                            data={Array.from({length: 10}, (_, i) => ({label: String(moment().year() - i), value: moment().year() - i}))}
                            value={year}
                            onSelect={(v: any) => {if (!saving && Number(v.value) !== year.value) {setAdminRequests([]); setAdminRows([]); setSelectedEmployee(null); setYear({value: Number(v.value)});}}}
                            placeholder={String(year.value)}
                        />
                    </View>
                </View>
                <View style={s.counterGrid}>
                    {['All','Requests','Agreed','Pending','Present','Absent'].map(filter => {
                        const scope = selectedEmployee ? employees.get(selectedEmployee) || [] : adminRows;
                        const count = filter === 'All' ? (selectedEmployee ? adminCount(scope,'All') : employees.size)
                            : filter === 'Requests' ? requestCountFor(scope) : adminCount(scope,filter);
                        return <TouchableOpacity key={filter} onPress={() => setAdminFilter(filter)}
                            style={[s.counter, filter === 'Agreed' || filter === 'Present' ? s.counterGreen : filter === 'Absent' ? s.counterRed : filter === 'Pending' || filter === 'Requests' ? s.counterAmber : null, adminFilter === filter && s.counterSelected]}>
                            <Text style={s.count}>{adminLoading ? '—' : count}</Text>
                            <Text style={s.small}>{filter === 'All' ? (selectedEmployee ? 'Total Days' : 'Employees') : filter}</Text>
                        </TouchableOpacity>;
                    })}
                </View>
                {selectedEmployee ? <TouchableOpacity style={s.details} onPress={() => setSelectedEmployee(null)}>
                    <Text style={s.blue}>‹ All employees · {employees.get(selectedEmployee)?.[0]?.EmployeeName || `Employee ${selectedEmployee}`}</Text>
                </TouchableOpacity> : <TextInput style={s.input} value={adminSearch} onChangeText={setAdminSearch}
                    placeholder="Search employee name / UserId" />}
                {adminError ? <Text style={s.red}>{adminError}</Text> : null}
                {selectedEmployee ? <FlatList key="employee-days" data={employeeDays}
                    keyExtractor={(r,i) => `${sourceKey(r)}:${i}`} refreshing={adminLoading} onRefresh={fetchAdminRequests}
                    ListEmptyComponent={!adminLoading ? <Text style={s.empty}>No dates in this filter.</Text> : null}
                    renderItem={({item:r}) => <View style={[s.card,isSunday(r) && s.sundayCard]}>
                        <View style={s.cardHead}><Text style={s.date}>{dateOf(r).format('ddd, DD MMM')}</Text>
                            <Text style={isAbsentDay([r]) ? s.red : s.blue}>{r.Status || '—'}</Text>
                            <Text style={s.small}>{isNotDue(r) && !r.LeaveDecision ? 'Not due' : statusLabel(r)}</Text></View>
                        {(['IN','OUT'] as const).map(t => <View key={t} style={s.punchRow}>
                            <Text style={s.punchLabel}>{t}</Text><Text style={[s.time,s.flex]}>{displayTime(t === 'IN' ? r.InTime : r.OutTime)}</Text>
                            <Text style={s.small}>{isNotDue(r) ? '—' : required(r).length === 0 ? 'Auto Verified' : statusOf(r,t)}</Text>
                        </View>)}
                        {requestsFor(r).map(renderAdminRequest)}
                        {r.Hr_Remarks ? <Text style={s.info}>Admin: {r.Hr_Remarks}</Text> : null}
                    </View>}/>
                : <FlatList key="employees" data={employeeList} keyExtractor={e => e.id}
                    refreshing={adminLoading} onRefresh={fetchAdminRequests}
                    ListEmptyComponent={!adminLoading ? <Text style={s.empty}>No matching employees.</Text> : null}
                    renderItem={({item:e}) => <TouchableOpacity style={s.card} onPress={() => setSelectedEmployee(e.id)}>
                        <View style={s.cardHead}><Icon name="person" size={22} color="#1559a1"/><View style={s.flex}><Text style={s.date}>{e.name}</Text><Text style={s.small}>UserId: {e.id}</Text></View><Icon name="chevron-right" size={22} color="#1559a1"/></View>
                        <View style={[s.counterGrid,{padding:8}]}>{['Present','Absent','Agreed','Pending','Requests'].map(f => <View key={f} style={[s.counter,{width:'19%'},f === 'Absent' ? s.counterRed : f === 'Requests' || f === 'Pending' ? s.counterAmber : s.counterGreen]}><Text style={s.count}>{f === 'Requests' ? requestCountFor(e.rows) : adminCount(e.rows,f)}</Text><Text style={s.small}>{f}</Text></View>)}</View>
                    </TouchableOpacity>}/>} 
                <Modal visible={!!adminDialog} transparent animationType="slide" onRequestClose={() => {if (!saving) setAdminDialog(null);}}>
                    <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                        <View style={s.sheet}>
                            <Text style={s.title}>{adminDialog?.approve ? 'Approve' : 'Reject'} {adminDialog?.item.Punch} request</Text>
                            <Text style={s.small}>{adminDialog ? stageLabel(adminDialog.item) : ''} decision</Text>
                            <TextInput style={[s.input, s.textarea]} multiline maxLength={500} editable={!saving}
                                value={adminRemark} onChangeText={setAdminRemark} placeholder="Admin remarks (required for rejection)" />
                            <TouchableOpacity style={[s.primary, saving && s.disabled]} disabled={saving} onPress={submitAdminDecision}>
                                <Text style={s.primaryText}>{saving ? 'Saving…' : 'Confirm decision'}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity disabled={saving} onPress={() => setAdminDialog(null)} style={s.btn}>
                                <Text style={s.blue}>Cancel</Text>
                            </TouchableOpacity>
                        </View>
                    </KeyboardAvoidingView>
                </Modal>
            </SafeAreaView>
        );
    }

    const canRequestMissing = (r: AttendanceRecord) =>
        !isNotDue(r) && !hasTime(r.InTime) && !hasTime(r.OutTime) &&
        ['ABSENT', 'WEEKLY_OFF'].includes(typeOf(r)) &&
        !(['IN', 'OUT'] as const).some(t => ['REQUESTED', 'APPROVED', 'REJECTED'].includes(statusOf(r, t)));

    const visible = (['ALL', 'PRESENT', 'ABSENT'].includes(tab) ? records.filter(r => dateOf(r).isValid()).sort((a, b) => dateOf(b).diff(dateOf(a))) : reviewDays).filter(r => {
        const group = attendanceGroups.get(dateOf(r).format('YYYY-MM-DD')) || [r];
        if ((tab === 'PRESENT' || tab === 'ABSENT') && dateOf(r).isAfter(moment(), 'day')) return false;
        return tab === 'ALL' || (tab === 'PENDING' ? group.some(pending)
            : tab === 'AGREED' ? group.every(agreed)
            : tab === 'PRESENT' ? isPresentDay(group)
            : tab === 'ABSENT' ? isAbsentDay(group)
            : group.some(requested));
    });
    const counters: {
        label: string;
        value: number;
        tab: Tab;
    }[] = [{
            label: 'Total Days',
            value: new Set(records.filter(r => dateOf(r).isValid()).map(r => r.LogDateOnly)).size,
            tab: 'ALL'
        }, {
            label: 'Agreed',
            value: agreedCount,
            tab: 'AGREED'
        }, {
            label: 'Pending',
            value: pendingCount,
            tab: 'PENDING'
        }, {
            label: 'Present Days',
            value: presentCount,
            tab: 'PRESENT'
        }, {
            label: 'Requests',
            value: requestCount,
            tab: 'REQUESTS'
        }, {
            label: 'Absent Days',
            value: absentCount,
            tab: 'ABSENT'
        }];
    return <SafeAreaView style={s.container}>
  <View style={s.header}>
    <TouchableOpacity accessibilityRole="button" onPress={()=>navigation.goBack()} style={s.back}>
      <Icon name="arrow-back" size={23} color="#173655"/>
    </TouchableOpacity>
    <View style={s.flex}>
      <Text style={s.title}>Attendance Review</Text>
      <Text numberOfLines={1} style={s.small}>
        {user?.userInfo?.AgentName}
      </Text>
    </View>
    <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={fetchRecords}>
      <Icon name="refresh" size={24} color="#1559a1"/>
    </TouchableOpacity>
  </View>
  <View style={s.filters}>
    <View style={s.flex}>
      <DropdownModal data={Array.from({ length: 12 }, (_, i) => ({ label: moment().month(i).format('MMMM'), value: i + 1 }))} value={month} onSelect={(v: any) => selectPeriod(setMonth, v)} placeholder={moment().month(month.value - 1).format('MMMM')}/>
    </View>
    <View style={s.flex}>
      <DropdownModal data={Array.from({ length: 10 }, (_, i) => ({ label: String(moment().year() - i), value: moment().year() - i }))} value={year} onSelect={(v: any) => selectPeriod(setYear, v)} placeholder={String(year.value)}/>
    </View>
  </View>
  <View style={s.counterGrid}>
    {counters.map(c => <TouchableOpacity key={c.label} onPress={() => { setTab(c.tab); setExpanded(undefined); }} style={[s.counter, c.tab === 'AGREED' || c.tab === 'PRESENT' ? s.counterGreen : c.tab === 'ABSENT' ? s.counterRed : c.tab === 'PENDING' ? s.counterAmber : null, tab === c.tab && s.counterSelected]}>
      <Text style={s.count}>
        {loading ? '—' : c.value}
      </Text>
      <Text style={s.small}>
        {c.label}
      </Text>
    </TouchableOpacity>)}
  </View>
  <Text style={s.hint}>Total Days shows the full month. Present and Absent exclude future dates. Review counts exclude today.</Text>
  {error ? <Text style={[s.info, s.red]}>{error} · Pull to refresh.</Text> : null}
  <FlatList data={visible} extraData={records} keyExtractor={recordKey} refreshing={loading} onRefresh={fetchRecords} contentContainerStyle={s.list} ListEmptyComponent={!loading ? <Text style={s.empty}>No records in this view.</Text> : null} renderItem={({ item: r }) => <View style={[s.card, isSunday(r) && s.sundayCard]}>
    <TouchableOpacity accessibilityRole="button" onPress={() => toggle(r)} style={s.cardHead}>
      <Text style={s.date}>
        {dateOf(r).format('ddd, DD MMM')}
      </Text>
      <Text style={[s.small, isSunday(r) ? s.sundayText : typeOf(r) === 'ABSENT' ? s.red : s.blue]}>{isNotDue(r) && /^not due$/i.test(r.Status || '') ? (isSunday(r) ? 'Sunday · Not Due' : 'Not Due') : isSunday(r) ? 'Sunday' : r.Status || ''}</Text>
      <Text style={s.small}>
        {workingHours(r)}
      </Text>
      <Text style={[s.small, agreed(r) ? s.green : s.amber]}>
        {isNotDue(r) && !r.LeaveDecision ? 'Not due' : statusLabel(r)}
      </Text>
      <Icon name={expanded === recordKey(r) ? 'expand-less' : 'expand-more'} size={17} color="#526e8c"/>
    </TouchableOpacity>
    {r.LeaveDecision && (r.LeaveDecision !== 'REJECTED' || !truth(r.LeaveIsAgree)) ? <View style={s.details}>
        <Text style={r.LeaveDecision === 'APPROVED' ? s.green : r.LeaveDecision === 'REJECTED' ? s.red : s.amber}>Leave {r.LeaveDecision.toLowerCase()} · {r.LeaveTypeName} · {Number(r.LeaveDuration) === 0.5 ? 'Half Day' : 'Full Day'}</Text>
        <Text style={s.small}>{r.LeaveReason}</Text>{r.LeaveAdminRemarks ? <Text style={s.info}>Admin: {r.LeaveAdminRemarks}</Text> : null}
        {r.LeaveDecision !== 'PENDING' && !truth(r.LeaveIsAgree) ? button('Agree', () => sendLeave(r,true), 'agree') : null}
      </View> : isNotDue(r) && canLeave(r) ? <View style={s.details}>{button('Apply Leave', () => open(r,'DAY','APPLY_LEAVE'))}</View>
      : isNotDue(r) ? <Text style={s.auto}>IN: {displayTime(r.InTime)} · OUT: {displayTime(r.OutTime)} · Review not required yet</Text>
      : canRequestMissing(r) ? <View style={s.details}>
        <View style={s.punchRow}>
          <View style={s.flex}>
            <Text style={isSunday(r) ? s.sundayText : s.red}>{isSunday(r) ? 'Sunday · Weekly Off' : 'Absent'}</Text>
            <Text style={s.small}>IN / OUT not marked</Text>
            {typeOf(r) === 'WEEKLY_OFF' && <Text style={s.green}>✓ Auto Verified</Text>}
          </View>
          {button(canLeave(r) ? 'Request / Leave' : 'Request IN & OUT', () => open(r, 'BOTH', 'REQUEST_BOTH'), 'neutral')}
        </View>
      </View>
      : required(r).length === 0 ? <View style={s.offRow}><Icon name="event-available" size={18} color="#1559a1"/><Text style={s.sundayText}>{typeOf(r) === 'HOLIDAY' ? 'Holiday' : isSunday(r) ? 'Sunday · Weekly Off' : 'Weekly Off'}</Text><Text style={[s.green, {marginLeft: 'auto'}]}>✓ Auto Verified</Text></View>
      : !USE_MOCK_DATA && !hasStoredRow(r) ? <View style={s.details}><Text style={s.red}>Absent · No attendance record</Text><Text style={s.small}>Review unavailable until the API supports creating missing records.</Text></View>
      : required(r).map(t => t === 'DAY' ? <View key="DAY">
      {dayRow(r)}
    </View> : punch(r, t))}
    {expanded === recordKey(r) ? <View style={s.details}>
      <Text style={s.small}>IN: {locations[recordKey(r) + 'IN'] || 'Loading location…'}</Text>
      <Text style={s.small}>OUT: {locations[recordKey(r) + 'OUT'] || 'Loading location…'}</Text>
    </View> : null}
  </View>}/>
  <View style={s.footer}>
    <Text style={[s.small]}>
      {globalPending === null ? 'All-period review count unavailable.' : globalPending > 0 ? `${globalPending} day(s) require staff action across all periods.` : pendingCount > 0 ? `${pendingCount} day(s) require action.` : 'All required responses submitted.'}
    </Text>
    <TouchableOpacity accessibilityRole="button" onPress={()=>navigation.goBack()} style={[s.primary]}>
      <Text style={s.primaryText}>
        {'Complete Attendance Review'}
      </Text>
    </TouchableOpacity>
  </View>
            <Modal
                visible={!!dialog}
                transparent
                animationType="slide"
                onRequestClose={closeCorrection}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    style={s.overlay}
                >
                    <View style={s.correctionSheet}>
                        <View style={s.sheetHandle} />
                        <ScrollView keyboardShouldPersistTaps="handled">
                            <View style={s.correctionHeader}>
                                <Text style={s.correctionTitle}>
                                    {dialog?.action === 'APPLY_LEAVE'
                                        ? 'Apply Leave'
                                        : dialog?.target === 'BOTH'
                                          ? 'Request IN & OUT'
                                          : 'Request Correction'}
                                </Text>
                                <TouchableOpacity
                                    accessibilityLabel="Close correction form"
                                    disabled={saving}
                                    onPress={closeCorrection}
                                    style={s.closeIcon}
                                >
                                    <Icon name="close" size={20} color="#174d8b" />
                                </TouchableOpacity>
                            </View>
                            <Text style={s.correctionDate}>
                                {dialog && dateOf(dialog.item).format('DD MMMM YYYY')}
                                {dialog?.target === 'DAY' ? ' · Attendance' : ` · ${dialog?.target === 'BOTH' ? 'IN & OUT' : dialog?.target} Punch`}
                            </Text>
                            {dialog && ['IN', 'OUT', 'BOTH'].includes(dialog.target) && (
                                <View style={s.originalPunch}>
                                    {dialog.target !== 'OUT' && (
                                        <View style={s.flex}>
                                            <Text style={s.originalLabel}>
                                                {dialog.target === 'BOTH' ? 'Original IN time' : 'Original punch time'}
                                            </Text>
                                            <Text style={s.originalValue}>
                                                {displayTime(dialog.item.OriginalInTime ?? dialog.item.InTime)}
                                            </Text>
                                        </View>
                                    )}
                                    {dialog.target !== 'IN' && (
                                        <View style={s.flex}>
                                            <Text style={s.originalLabel}>
                                                {dialog.target === 'BOTH' ? 'Original OUT time' : 'Original punch time'}
                                            </Text>
                                            <Text style={s.originalValue}>
                                                {displayTime(dialog.item.OriginalOutTime ?? dialog.item.OutTime)}
                                            </Text>
                                        </View>
                                    )}
                                </View>
                            )}
                            {reason === 'Leave' && (
                                <View style={s.actions}>
                                    {button('Full Day', () => setLeaveType('FULL_DAY'), leaveType === 'FULL_DAY' ? 'agree' : 'neutral')}
                                    {button('Half Day', () => setLeaveType('HALF_DAY'), leaveType === 'HALF_DAY' ? 'agree' : 'neutral')}
                                </View>
                            )}
                            {reason !== 'Leave' && dialog && ['IN', 'BOTH'].includes(dialog.target) && renderCorrectionTime('IN', inTime)}
                            {reason !== 'Leave' && dialog && ['OUT', 'BOTH'].includes(dialog.target) && renderCorrectionTime('OUT', outTime)}
                            <Text style={s.label}>Reason *</Text>
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityState={{expanded: reasonOpen}}
                                disabled={saving}
                                onPress={() => {
                                    setTimeTarget(null);
                                    setReasonOpen(!reasonOpen);
                                }}
                                style={s.correctionField}
                            >
                                <Text style={s.fieldValue}>{reason}</Text>
                                <Icon name={reasonOpen ? 'expand-less' : 'expand-more'} size={20} color="#143253" />
                            </TouchableOpacity>
                            {reasonOpen && (
                                <View style={s.reasonMenu}>
                                    {(dialog?.action === 'APPLY_LEAVE' ? ['Leave'] : dialog?.target === 'BOTH' && canLeave(dialog.item) ? [...CORRECTION_REASONS,'Leave'] : [...CORRECTION_REASONS]).map(option => (
                                        <TouchableOpacity
                                            key={option}
                                            accessibilityRole="button"
                                            accessibilityState={{selected: reason === option}}
                                            disabled={saving}
                                            onPress={() => {
                                                setReason(option);
                                                setReasonOpen(false);
                                                if (option === 'Leave' && !leaveMasters.length) loadLeaveMasters();
                                            }}
                                            style={[s.reasonOption, reason === option && s.reasonSelected]}
                                        >
                                            <Text style={[s.fieldValue, reason === option && s.selectedOptionText]}>
                                                {option}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            )}
                            {reason === 'Leave' && <View>
                                <Text style={s.label}>Leave Type *</Text>
                                {leaveMasters.map(m => (
                                    <TouchableOpacity
                                        key={String(m.leave_type_id)}
                                        accessibilityRole="button"
                                        accessibilityState={{selected: selectedLeaveId === m.leave_type_id}}
                                        disabled={saving || loadingLeaveMasters}
                                        onPress={() => setSelectedLeaveId(m.leave_type_id)}
                                        style={[s.reasonOption, selectedLeaveId === m.leave_type_id && s.reasonSelected]}
                                    >
                                        <Text style={[s.fieldValue, selectedLeaveId === m.leave_type_id && s.selectedOptionText]}>
                                            {m.leave_type_name}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                                {loadingLeaveMasters && <View style={{padding: 10}}><ActivityIndicator color="#1559a1" /><Text style={s.small}>Loading leave types…</Text></View>}
                                {!!leaveMasterError && <Text style={s.red}>{leaveMasterError}</Text>}
                                {!loadingLeaveMasters && !leaveMasters.length && <TouchableOpacity disabled={saving} onPress={loadLeaveMasters}><Text style={s.blue}>Reload leave types</Text></TouchableOpacity>}
                            </View>}
                            <Text style={s.label}>Remarks *</Text>
                            <TextInput
                                multiline
                                style={[s.input, s.textarea, s.correctionRemarks]}
                                value={remarks}
                                onChangeText={setRemarks}
                                placeholder="Explain why correction is required"
                                placeholderTextColor="#8091a4"
                                maxLength={Math.max(0, 500 - reason.length - 3)}
                                editable={!saving}
                            />
                            <Text style={s.label}>Attach proof</Text>
                            {proof ? (
                                <View style={s.correctionField}>
                                    <Icon name="attach-file" size={20} color="#1559a1" />
                                    <View style={s.flex}>
                                        <Text numberOfLines={1} style={s.fieldValue}>{proof.name}</Text>
                                        <Text style={s.small}>{Math.ceil(proof.size / 1024)} KB</Text>
                                    </View>
                                    <TouchableOpacity accessibilityLabel="Remove proof" disabled={saving || pickingProof} onPress={() => setProof(null)}>
                                        <Icon name="close" size={20} color="#b54138" />
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <View style={{height: 50}} pointerEvents={saving || pickingProof ? 'none' : 'auto'}>
                                    <WebView
                                        source={{html: IMAGE_PICKER_HTML}}
                                        originWhitelist={['*']}
                                        onShouldStartLoadWithRequest={request => request.url === 'about:blank'}
                                        onMessage={event => onProofMessage(event.nativeEvent.data)}
                                        javaScriptEnabled
                                        scrollEnabled={false}
                                        allowFileAccess={false}
                                        allowUniversalAccessFromFileURLs={false}
                                        mixedContentMode="never"
                                        style={{backgroundColor: 'transparent'}}
                                    />
                                </View>
                            )}
                            {pickingProof && <Text style={s.small}>Reading image…</Text>}
                            {proof && <Image
                                source={{uri: `data:${/\.png$/i.test(proof.name) ? 'image/png' : 'image/jpeg'};base64,${proof.base64}`}}
                                style={{height: 110, width: '100%', marginTop: 6, borderRadius: 8}}
                                resizeMode="contain"
                            />}
                            <Text style={s.small}>JPG, JPEG or PNG · Maximum 5 MB</Text>
                            <Text style={s.correctionHint}>
                                Pending requests cannot be edited until reviewed by admin.
                            </Text>
                            <TouchableOpacity
                                disabled={saving || pickingProof || !!timeTarget || reasonOpen || (reason === 'Leave' && (loadingLeaveMasters || !selectedLeaveId))}
                                onPress={submit}
                                style={[s.primary, (saving || pickingProof || !!timeTarget || reasonOpen || (reason === 'Leave' && (loadingLeaveMasters || !selectedLeaveId))) && s.disabled]}
                            >
                                {saving ? <ActivityIndicator color="white" /> : (
                                    <Text style={s.primaryText}>
                                        {reason === 'Leave' ? 'Submit Leave Request' : 'Submit Correction Request'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                            <TouchableOpacity disabled={saving} onPress={closeCorrection} style={s.correctionClose}>
                                <Text style={s.correctionCloseText}>Close</Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
    </SafeAreaView>;
}
const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f5f7fa',
        paddingHorizontal: 10
    },
    flex: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        paddingVertical: 10
    },
    back: { padding: 5 },
    title: {
        fontSize: 19,
        fontWeight: '700',
        color: '#143253'
    },
    small: { fontSize: 11, color: '#526e8c' },
    filters: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 7
    },
    counterGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 5
    },
    counter: {
        width: '32%',
        alignItems: 'center',
        paddingVertical: 6,
        backgroundColor: '#edf3fb',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'transparent'
    },
    counterGreen: { backgroundColor: '#e8f4eb' },
    counterRed: { backgroundColor: '#fff0ef' },
    counterAmber: { backgroundColor: '#fff1df' },
    counterSelected: { borderColor: '#3984e8' },
    count: {
        fontSize: 19,
        fontWeight: '700',
        color: '#143253'
    },
    hint: {
        fontSize: 11,
        color: '#526e8c',
        marginVertical: 7
    },
    list: { paddingBottom: 8 },
    card: {
        backgroundColor: '#fff',
        borderWidth: 1,
        borderColor: '#d3e1f2',
        borderRadius: 9,
        marginBottom: 7,
        overflow: 'hidden'
    },
    cardHead: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 9,
        paddingVertical: 7,
        backgroundColor: '#f0f4f9'
    },
    date: {
        flex: 1,
        fontWeight: '700',
        fontSize: 13,
        color: '#143253'
    },
    sundayCard: {backgroundColor: '#f0f5fc', borderColor: '#cbdcf0'},
    sundayText: {fontSize: 12, fontWeight: '600', color: '#1559a1'},
    offRow: {flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10},
    punchBlock: { borderTopWidth: 1, borderTopColor: '#edf1f5' },
    punchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        minHeight: 45
    },
    punchLabel: {
        width: 27,
        fontSize: 11,
        color: '#526e8c'
    },
    time: {
        fontSize: 13,
        fontWeight: '700',
        color: '#143253'
    },
    oldTime: {
        fontSize: 10,
        color: '#758498',
        textDecorationLine: 'line-through'
    },
    actions: {
        flexDirection: 'row',
        gap: 4,
        alignItems: 'center'
    },
    btn: {
        minHeight: 40,
        justifyContent: 'center',
        paddingHorizontal: 7,
        borderRadius: 8,
        borderWidth: 1
    },
    agreeBtn: { backgroundColor: '#e8f4eb', borderColor: '#e8f4eb' },
    disagreeBtn: { backgroundColor: '#fff', borderColor: '#da9b96' },
    neutralBtn: { backgroundColor: '#f3f7fc', borderColor: '#cbdcf0' },
    btnText: { fontWeight: '600', fontSize: 12 },
    green: { color: '#167343', fontSize: 12 },
    red: { color: '#b54138' },
    blue: { color: '#1559a1' },
    amber: { color: '#995b12', fontSize: 11 },
    right: { alignItems: 'flex-end' },
    info: {
        fontSize: 11,
        color: '#526e8c',
        paddingHorizontal: 9,
        paddingBottom: 6
    },
    extraActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: 8,
        paddingBottom: 5
    },
    details: {
        padding: 8,
        backgroundColor: '#f8fafc',
        gap: 4
    },
    auto: {
        padding: 10,
        color: '#526e8c',
        fontSize: 12
    },
    footer: {
        backgroundColor: '#fff',
        paddingVertical: 8,
        gap: 5
    },
    primary: {
        backgroundColor: '#155fc2',
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 8,
        padding: 10
    },
    primaryText: {
        color: '#fff',
        fontWeight: '700',
        fontSize: 14
    },
    disabled: { opacity: .45 },
    empty: {
        textAlign: 'center',
        padding: 24,
        color: '#526e8c'
    },
    overlay: {
        flex: 1,
        backgroundColor: '#0006',
        justifyContent: 'flex-end'
    },
    sheet: {
        backgroundColor: '#fff',
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        padding: 16,
        maxHeight: '90%'
    },
    label: {
        fontSize: 12,
        fontWeight: '600',
        color: '#143253',
        marginTop: 12,
        marginBottom: 5
    },
    input: {
        borderWidth: 1,
        borderColor: '#ced8e4',
        borderRadius: 8,
        padding: 10,
        color: '#143253'
    },
    correctionSheet: {
        backgroundColor: '#ffffff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 20,
        maxHeight: '94%',
    },
    sheetHandle: {
        width: 36,
        height: 4,
        borderRadius: 4,
        backgroundColor: '#cbd4df',
        alignSelf: 'center',
        marginBottom: 14,
    },
    correctionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    correctionTitle: {fontSize: 18, fontWeight: '700', color: '#143253'},
    closeIcon: {padding: 8},
    correctionDate: {fontSize: 12, color: '#526e8c', marginBottom: 12},
    originalPunch: {backgroundColor: '#eef3f8', borderRadius: 9, padding: 12, flexDirection: 'row', gap: 10},
    originalLabel: {fontSize: 13, color: '#143253', marginBottom: 4},
    originalValue: {fontSize: 20, fontWeight: '700', color: '#143253'},
    correctionField: {borderWidth: 1, borderColor: '#cbd8e9', borderRadius: 8, minHeight: 45, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff'},
    fieldValue: {fontSize: 14, color: '#143253'},
    reasonMenu: {borderWidth: 1, borderColor: '#cbd8e9', borderRadius: 6, overflow: 'hidden', marginTop: 2},
    reasonOption: {paddingHorizontal: 13, paddingVertical: 9, backgroundColor: '#fff'},
    reasonSelected: {backgroundColor: '#1765c7'},
    selectedOptionText: {color: '#fff'},
    correctionRemarks: {fontSize: 14, minHeight: 78},
    correctionHint: {fontSize: 12, color: '#526e8c', marginVertical: 12},
    correctionClose: {borderWidth: 1, borderColor: '#cbd8e9', borderRadius: 8, minHeight: 42, alignItems: 'center', justifyContent: 'center', marginTop: 10},
    correctionCloseText: {fontSize: 14, fontWeight: '600', color: '#1559a1'},
    timePanel: {backgroundColor: '#f3f7fc', borderRadius: 8, padding: 10, marginTop: 5},
    timeColumns: {flexDirection: 'row', gap: 8, marginVertical: 8},
    timeColumn: {height: 130, backgroundColor: '#fff', borderRadius: 6},
    timeOption: {padding: 8, alignItems: 'center', borderRadius: 5},
    textarea: { minHeight: 75, textAlignVertical: 'top' }
});
