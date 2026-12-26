import { requestDashboardCallPermissions } from '../utils/DashboardCallPermissions';
import {
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  FlatList,
  Image,
  Alert,
  ActivityIndicator,
  PermissionsAndroid,
  Linking,
  Platform,
  Modal,
  SectionList,
  useWindowDimensions,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { axiosRequest } from '../utils/ApiRequest';
import Url from '../utils/Url';
import Constant from '../utils/Constant';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../redux/store';
import moment from 'moment';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { setTaskMaster, setUser } from '../redux/slices/userSlice';
import { findCoordinates } from '../utils/Helper';
import WelcomeModal from '../components/WelcomeModal';
import CallAnalyticsScreen from './CallAnalyticsScreen';
// Adjust this path if your reusable modal lives in a different folder.
import ExtendTaskDateModal, {
  type DeadlineTask,
  type DeadlineChange,
  submitTaskDeadlineExtension,
  getTaskDeadlineExtensionStatus,
  agreeOverdueTask,
  acceptDeadlineApproval,
} from '../components/ExtendTaskDateModal';
import { showMessage } from 'react-native-flash-message';
import OverdueTaskReviewModal, {
  type OverdueReviewActions, type ReviewTask, type ReviewTerms, loadOverdueReview,
} from '../components/OverdueTaskReviewModal';

// Connect these policy operations once their backend contracts are available.
// loadReviews must return all outstanding requests/approved terms for this user,
// not just tasks whose deadline is still overdue. Never return accepted locally.
export const overdueReviewActions: OverdueReviewActions & {
  loadReviews?: (userId: number) => Promise<Record<string, ReviewTerms & { task: ReviewTask }>>;
} = {
  extendOneDay: change => agreeOverdueTask(change.taskId, change.expectedPenaltyPoints),
  acceptApproval: terms => acceptDeadlineApproval(terms.taskId, terms.extensionId, terms.penaltyPoints),
  loadReviews: async () => {
    const result = await loadOverdueReview();
    return Object.fromEntries(result.tasks.filter(task => result.reviews[String(task.taskId)]).map(task => [String(task.taskId), { ...result.reviews[String(task.taskId)], task }]));
  },
};



type AttendanceRequirementsData = {
  attendance: any;
  tms: any;
  tasks: any[];
  hasOverdueTask: boolean;
  notAgreed: number | null;
};

const requirementNumber = (value: unknown): number | null => {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const getRequirementSummary = (data: AttendanceRequirementsData) => {
  const {attendance, tms, hasOverdueTask, notAgreed} = data;
  const completed = requirementNumber(tms?.CompletedTaskCount);
  const pending = requirementNumber(tms?.PendingTaskCount);
  const total = requirementNumber(tms?.TotalTaskCount) ??
    (completed !== null && pending !== null ? completed + pending : null);
  const earned = requirementNumber(tms?.EarnPoint);
  const rawLoss = requirementNumber(tms?.TotalPenaltyPoints);
  const lost = rawLoss === null ? null : Math.abs(rawLoss);
  const final = earned !== null && lost !== null ? earned - lost : null;
  const taskReady = !hasOverdueTask && tms?.Status === 'success' && tms?.TMSStatus === 'active';
  return {
    total, completed, pending, earned, lost, final, taskReady,
    agreed: requirementNumber(attendance?.TotalAgreedRecords),
    notAgreed,
    paidDays: requirementNumber(attendance?.FinalSalaryPaidDays),
    punchReady: taskReady && notAgreed === 0,
  };
};

const RequirementsMetric = ({label, value, color}: {
  label: string; value: number | string | null; color: string;
}) => (
  <View style={[styles.reqMetric, {backgroundColor: color === '#168049' ? '#EAF6EE' : color === '#B63835' ? '#FFF0EF' : '#EAF1FC'}]}>
    <Text style={[styles.reqMetricValue, {color}]}>{value === null ? '—' : typeof value === 'number' ? value.toLocaleString('en-IN') : value}</Text>
    <Text style={styles.reqMetricLabel}>{label}</Text>
  </View>
);

const RequirementHeading = ({number, title, subtitle, done, locked}: {
  number: number; title: string; subtitle?: string; done: boolean; locked?: boolean;
}) => (
  <View style={styles.reqHeading}>
    <View style={[styles.reqNumber, done && {backgroundColor: '#E4F5E9'}, locked && {backgroundColor: '#EDF1F5'}]}>
      {done ? <Icon name="check" size={22} color="#168049" /> :
        locked ? <Icon name="lock-outline" size={19} color="#8795A7" /> :
        <Text style={styles.reqNumberText}>{number}</Text>}
    </View>
    <View style={{flex: 1}}>
      <Text style={styles.reqTitle}>{title}</Text>
      {!!subtitle && <Text style={styles.reqCaption}>{subtitle}</Text>}
    </View>
    <View style={[styles.reqBadge, done ? {backgroundColor:'#E4F5E9'} : locked ? {backgroundColor:'#EDF1F5'} : {backgroundColor:'#FFF3DF'}]}>
      <Text style={{fontSize:11, fontWeight:'700', color:done?'#168049':locked?'#64748B':'#9D6814'}}>{done ? 'Done' : locked ? 'Locked' : 'Pending'}</Text>
    </View>
  </View>
);

const AttendanceRequirementsModal = ({data, onClose, onContinue}: {
  data: AttendanceRequirementsData | null; onClose: () => void; onContinue: () => void;
}) => {
  if (!data) return null;
  const r = getRequirementSummary(data);
  const nextLabel = !r.taskReady
    ? (data.hasOverdueTask ? 'Review Tasks' : 'Check TMS Status')
    : r.notAgreed === null ? 'Retry Attendance Status'
    : r.notAgreed > 0 ? 'Review Punch Issues' : 'Mark Attendance';

  return (
    <Modal visible transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={styles.reqScreen}>
        <View style={styles.reqAppbar}>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Back to Dashboard" style={styles.reqBack}>
            <Icon name="arrow-back" size={24} color="#143253" />
          </TouchableOpacity>
          <Text style={styles.reqAppbarTitle}>Attendance Requirements</Text>
        </View>
        <ScrollView contentContainerStyle={styles.reqContent} keyboardShouldPersistTaps="handled">
          <View style={styles.reqDateRow}>
            <View style={{flex:1}}>
              <Text style={styles.reqCaption}>{moment().format('dddd, DD MMMM YYYY')}</Text>
              <Text style={styles.reqTitle}>Today's check-in</Text>
            </View>
            <Text style={styles.reqMode}>Morning</Text>
          </View>
          <Text style={styles.reqSectionTitle}>Complete before marking attendance</Text>
          <View style={styles.reqProgress}>
            <View style={[styles.reqProgressSegment, {backgroundColor:r.taskReady?'#168049':'#155FC2'}]} />
            <View style={[styles.reqProgressSegment, {backgroundColor:r.punchReady?'#168049':r.taskReady?'#155FC2':'#DCE5EF'}]} />
            <View style={[styles.reqProgressSegment, {backgroundColor:r.punchReady?'#155FC2':'#DCE5EF'}]} />
          </View>
          <View style={styles.reqCard}>
            <RequirementHeading number={1} title="Review Tasks" done={r.taskReady}
              subtitle={data.hasOverdueTask ? 'Overdue review required' : r.taskReady ? 'Task and TMS checks passed' : 'TMS validation pending'} />
            <View style={styles.reqMetricRow}>
              <RequirementsMetric label="Total Tasks" value={r.total} color="#1559A1" />
              <RequirementsMetric label="Completed" value={r.completed} color="#168049" />
              <RequirementsMetric label="Pending" value={r.pending} color="#B63835" />
            </View>
            <View style={styles.reqMetricRow}>
              <RequirementsMetric label="Points Earned" value={r.earned} color="#168049" />
              <RequirementsMetric label="Points Lost" value={r.lost === null ? null : '−' + r.lost.toLocaleString('en-IN')} color="#B63835" />
              <RequirementsMetric label="Final Points" value={r.final} color="#1559A1" />
            </View>
            <Text style={styles.reqCaption}>As of {moment(data.attendance.Date).format('DD MMM YYYY')} · Last working day</Text>
          </View>
          <View style={styles.reqCard}>
            <RequirementHeading number={2} title="Review Punch Issues" done={r.punchReady}
              locked={!r.taskReady} subtitle={r.notAgreed === null ? 'Count unavailable' : r.notAgreed > 0 ? r.notAgreed + ' day(s) not agreed' : 'No pending punch reviews'} />
            <View style={styles.reqMetricRow}>
              <RequirementsMetric label="Agreed Days" value={r.agreed} color="#168049" />
              <RequirementsMetric label="Not Agreed Days" value={r.notAgreed} color="#B63835" />
              <RequirementsMetric label="Final Salary Paid Days" value={r.paidDays} color="#1559A1" />
            </View>
            {r.paidDays === null && <Text style={styles.reqCaption}>Salary-paid days not supplied by the API.</Text>}
          </View>
          <View style={[styles.reqCard, r.punchReady && {borderColor:'#83B4F0'}]}>
            <RequirementHeading number={3} title="Mark Attendance" subtitle="Photo and location verification" done={false} locked={!r.punchReady} />
          </View>
          {r.punchReady && <View style={styles.reqReady}><Text style={{color:'#168049'}}>All required checks passed. You can mark attendance now.</Text></View>}
        </ScrollView>
        <View style={styles.reqFooter}>
          <TouchableOpacity style={styles.reqPrimary} onPress={onContinue}>
            <Text style={styles.reqPrimaryText}>{nextLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const DashboardSummary = () => {
  const { height: windowHeight } = useWindowDimensions();
  const taskModalHeight = Math.max(260, Math.min(windowHeight * 0.82, windowHeight - 56));
  const user = useSelector((state: RootState) => state?.user);
  const taskMaster = useSelector((state: RootState) => state.user.taskMaster);
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const [showWelcomeModal, setShowWelcomeModal] = React.useState(true);
  const [tmsStatus, setTmsStatus] = useState<any>(null);
  const [taskModalVisible, setTaskModalVisible] = useState(false);
  const [attendanceRequirements, setAttendanceRequirements] =
    useState<AttendanceRequirementsData | null>(null);
  const overdueGateReturnRef = React.useRef<{ opened: boolean; userId: string } | null>(null);

  const [pendingTasks, setPendingTasks] = useState<any[]>([]);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [extensionTask, setExtensionTask] = useState<DeadlineTask | null>(null);
  // Agreement is a UI acknowledgement of existing points, not a new deduction.
  const [agreedOverdueTasks, setAgreedOverdueTasks] = useState<Record<string, boolean>>({});
  const [refreshingOverdue, setRefreshingOverdue] = useState(false);
  const [reviewRecords, setReviewRecords] = useState<Record<string, ReviewTerms>>({});
  const reviewRecordsRef = React.useRef<Record<string, ReviewTerms>>({});
  const reviewSnapshots = React.useRef<Record<string, ReviewTask>>({});
  const [, setReviewVersion] = useState(0);
  useEffect(() => {
    reviewRecordsRef.current = {};
    reviewSnapshots.current = {};
    setReviewRecords({});
    setPolicyTasks([]);
    submittedExtensionIds.current.clear();
    setExtensionStatuses({});
  }, [user?.userInfo?.userId]);

  const saveReviewState = (task: ReviewTask, review: ReviewTerms) => {
    const key = String(task.taskId);
    reviewSnapshots.current[key] = task;
    reviewRecordsRef.current = { ...reviewRecordsRef.current, [key]: review };
    setReviewRecords(reviewRecordsRef.current);
    setReviewVersion(value => value + 1);
  };
  const reloadReviewTerms = async (policy?: Awaited<ReturnType<typeof loadOverdueReview>>) => {
    const result = policy ?? await loadOverdueReview();
    const next = result.reviews;
    reviewSnapshots.current = Object.fromEntries(result.tasks.map(task => [String(task.taskId), task]));
    reviewRecordsRef.current = next;
    setReviewRecords(next);
    setPolicyTasks(result.tasks);
    setReviewVersion(value => value + 1);
    return result;
  };
  const [policyTasks, setPolicyTasks] = useState<ReviewTask[]>([]);

  const overdueRefreshInProgress = React.useRef(false);

  // Tracks confirmed submissions until server history confirms their latest status.
  const submittedExtensionIds = React.useRef<Set<number>>(new Set());
  const [extensionStatuses, setExtensionStatuses] = useState<Record<number, number | null>>({});
  const extensionStatusFor = (task: any): number | null => {
    const taskId = Number(task.taskId);
    if (Object.prototype.hasOwnProperty.call(extensionStatuses, taskId)) {
      return extensionStatuses[taskId];
    }
    const raw = task.ExtensionStatusId ?? task.extensionStatusId;
    return raw == null || raw === '' ? null : Number(raw);
  };

  const syncSubmittedExtensionStatuses = async (tasks: any[]) => {
    const ids = [...new Set(tasks.map(task => Number(task.taskId)))]
      .filter(id => submittedExtensionIds.current.has(id));
    // Recheck only tasks requested from this screen; other tasks use server
    // status fields when supplied by the TMS API. No global per-task polling.
    for (const taskId of ids) {
      try {
        const status = await getTaskDeadlineExtensionStatus(taskId);
        setExtensionStatuses(previous => ({ ...previous, [taskId]: status }));
      } catch {
        // Preserve last confirmed status on a failed history request.
      }
    }
  };
  const taskModalResolver = React.useRef<((value: boolean) => void) | null>(null);
  const today = moment().utcOffset(330).format('YYYY-MM-DD');
  const parseTaskDeadline = (value: any) => moment(String(value ?? '').trim(),
    [moment.ISO_8601, 'MMM D YYYY h:mmA', 'MMM D YYYY h:mm A', 'YYYY-MM-DD HH:mm:ss'], 'en', true);
  const isDueToday = (task: any) => parseTaskDeadline(task.finishDatetime)
    .isSame(moment(today, 'YYYY-MM-DD'), 'day');
  const isOverdue = (task: any) => {
    if ([6, 7].includes(Number(task.taskStageId))) return false;
    const status = String(task.StatusType ?? task.statusType ?? '')
      .replace(/[^a-z]/gi, '').toLowerCase();
    if (['completedtask', 'closedtask', 'completed', 'closed'].includes(status)) return false;
    const due = parseTaskDeadline(task.finishDatetime);
    return status === 'overduetask' || status === 'overdue' ||
      (due.isValid() && due.isBefore(moment(today, 'YYYY-MM-DD'), 'day'));
  };
  const sortedTasks = [...pendingTasks].sort((a, b) => {
    const dateValue = (task: any) => {
      const date = task.finishDatetime ? parseTaskDeadline(task.finishDatetime) : null;
      return date?.isValid() ? date.valueOf() : Number.MAX_SAFE_INTEGER;
    };
    return dateValue(a) - dateValue(b);
  });
  const todayTasks = sortedTasks.filter(isDueToday);
  const minimumTaskPoints = 200;
  const todayActualPoints = todayTasks.reduce((total, task) => {
    const points = Number(task.actualPoint ?? 0);
    return total + (Number.isFinite(points) ? points : 0);
  }, 0);
  const remainingTaskPoints = Math.max(0, minimumTaskPoints - todayActualPoints);
  const taskPointsWarning = `You have taken tasks worth only ${todayActualPoints} points today. Please take tasks worth a minimum of ${minimumTaskPoints} points. Otherwise, you will not be able to mark evening attendance. Additional points required: ${remainingTaskPoints}.
Allowing ${Number(user?.userInfo?.bucketSize ?? 0) + 1}/5`;


  const [bucketUpdating, setBucketUpdating] = useState(false);


  const increaseEmployeeBucketSize = async (): Promise<boolean> => {
    try {
      const employeeMasterId = Number(user?.userInfo?.linkId);
      const currentBucketSize = Number(user?.userInfo?.bucketSize ?? 0);
      const newBucketSize = currentBucketSize + 1;

      if (!Number.isInteger(employeeMasterId) || employeeMasterId <= 0)
        throw new Error('Invalid Employee Master ID');

      const response = await axiosRequest(
        'https://studentapinew.university99.com/api/hrms/HRMS05EmployeeUser/operation',
        Constant.API_REQUEST_METHOD.POST,
        {
          type: 4,
          employeeMasterId,
          employeeJson: JSON.stringify({ bucketSize: newBucketSize }),
        },
      );

      const result = response?.data ?? response;

      if (result?.isSuccess !== true)
        throw new Error(result?.message || 'Bucket update failed');

      dispatch(setUser({
        ...user.userInfo,
        bucketSize: newBucketSize,
      }));

      console.log('Updated bucketSize:', newBucketSize);
      return true;
    } catch (error: any) {
      console.error('Bucket Update Error:', error);
      Alert.alert('Error', 'Unable to increase bucket size.');
      return false;
    }
  };



  const continueTaskModal = () => {
    if (remainingTaskPoints > 0) {
      Alert.alert(
        'Minimum Task Points Required',
        taskPointsWarning,
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => closeTaskModal(false),
          },
          {
            text: 'OK',
            onPress: () => closeTaskModal(true),
          },
        ],
        { cancelable: false },
      );
      return;
    }

    closeTaskModal(true);
  };


  const otherPendingTasks = sortedTasks.filter(task => !isDueToday(task));
  const overdueTasks = sortedTasks.filter(isOverdue);
  const overdueCount = overdueTasks.length;
  // Keep a pending/approved task visible even if it leaves the server overdue list.
  const reviewTasks = policyTasks.map(task => ({
    ...pendingTasks.find(t => String(t.taskId) === String(task.taskId)),
    ...Object.fromEntries(Object.entries(task).filter(([, v]) => v != null)),
  }));

  const openTaskModal = (tasks: any[]): Promise<boolean> => {
    setOverdueOnly(false);
    setPendingTasks(tasks);
    return new Promise(resolve => {
      taskModalResolver.current = resolve;
      setTaskModalVisible(true);
    });
  };
  const closeTaskModal = (proceed: boolean) => {
    if (overdueRefreshInProgress.current) return;
    setTaskModalVisible(false);
    setOverdueOnly(false);
    const resolve = taskModalResolver.current;
    taskModalResolver.current = null;
    resolve?.(proceed);
  };
  useEffect(() => () => {
    taskModalResolver.current?.(false);
    taskModalResolver.current = null;
  }, []);

  const isFocused = useIsFocused();
  const callPermissionsRequested = React.useRef(false);
  useEffect(() => {
    if (!isFocused || !user.userInfo || callPermissionsRequested.current) return;
    callPermissionsRequested.current = true;
    requestDashboardCallPermissions().catch(() => {
      console.warn('[Dashboard] Unable to request call permissions');
    });
  }, [isFocused, user.userInfo]);
  const showCallAnalytics = false;// ['884', '907'].includes(String(userId));
  const [isMarked, setisMarked] = useState<any>({
    In_Time: '00:00:00.0000000',
    Out_Time: '00:00:00.0000000',
    Date: moment().utcOffset(330).format('YYYY-MM-DD[T]00:00:00')
  });
  const [loading, setLoading] = useState<any>(false);


  const tmsUrl = 'https://studentapinew.university99.com/api/hrms/HRMS03GetUserTMSStatus/getstatus';
  const attendanceUrl =
    'https://studentapinew.university99.com/api/hrms/HRMS04GetLatestAttendanceStatus/getlateststatus';

  useEffect(() => {
    // getProjectList();
    getAttendanceList();
    getDistancefromOffice();
  }, []);

  const getAttendanceList = async () => {
    try {
      const currentMonth = moment().month() + 1; // month() is 0-indexed, so add 1
      const currentYear = moment().year();

      const param = {
        UserId: user?.userInfo?.userId,
        Month: currentMonth,
        Year: currentYear,
      };

      await axiosRequest(
        attendanceUrl,
        Constant.API_REQUEST_METHOD.POST,
        param,
      ).then(({ data }) => {
        if (data?.isSuccess && data?.data?.[0]) {
          setisMarked(data.data[0]);
        }
      });
    } catch (error) {
      console.log(error);
    }
  };

  const getDistancefromOffice = async () => {
    const userLocation: any = await findCoordinates().then(
      async (coordinates: any) => {
        const distance = getDistanceFromLatLonInKm(
          coordinates?.coords.latitude,
          coordinates?.coords.longitude,
          28.693722,
          77.171779,
        );
        // console.log(distance); // or setState
        // setCampaign(campaignWithDistance)
        // return campaignWithDistance;
      },
    );
  };

  function getDistanceFromLatLonInKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ) {
    const R = 6371; // Radius of the Earth in km
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function deg2rad(deg: number) {
    return deg * (Math.PI / 180);
  }

  const getTmsStatus = async (attendanceDate = isMarked?.Date) => {
    const userId = Number(user.userInfo?.userId);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    try {
      const response = await axiosRequest(
        tmsUrl,
        Constant.API_REQUEST_METHOD.POST,
        { userId, date: attendanceDate },
        60000,
      );
      console.log(response?.data);

      const body = response?.data;
      const result = body?.data;
      const record = Array.isArray(result) ? result[0] : result;
      if (response?.isSuccess === false || body?.isSuccess === false || !record || Number(record.UserId) !== userId) {
        throw new Error('Invalid TMS status response');
      }
      const status = String(record.TMSStatus ?? '').trim().toLowerCase();
      const checkStatus = String(record.Status ?? '').trim().toLowerCase();
      if (!['active', 'inactive'].includes(status) || !['success', 'error'].includes(checkStatus)) {
        throw new Error('Invalid TMS status or validation result');
      }
      setTmsStatus(status);
      return { ...record, TMSStatus: status, Status: checkStatus, pendingTasks: Array.isArray(body?.pendingTasks) ? body.pendingTasks : [] };
    } catch (error: any) {
      console.error('TMS Status Error:', error?.response?.data ?? error?.message ?? error);
      setTmsStatus(null);
      return null;
    }
  };

  const getLatestAttendanceStatus = async () => {
    const response = await axiosRequest(
      attendanceUrl,
      Constant.API_REQUEST_METHOD.POST,
      { userId: Number(user.userInfo?.userId) },
    );
    const body = response?.data ?? response;
    const result = body?.data ?? body;
    const record = Array.isArray(result) ? result[0] : result;
    if (
      response?.isSuccess === false ||
      body?.isSuccess === false ||
      !record?.AttendanceStatus ||
      !record?.Date ||
      !moment(record.Date).isValid()
    ) {
      throw new Error('Unable to verify latest attendance status');
    }
    setisMarked(record);
    return record;
  };

  // Checkout does not need to repeat the morning call-log permission gate.
  // User 907 retains the existing call-log permission exception only.
  const ensureCallLogPermission = async (): Promise<boolean> => {
    try {
      if (Platform.OS !== 'android' || String(user?.userInfo?.userId) === '907') {
        return true;
      }

      const alreadyGranted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
      );
      if (alreadyGranted) return true;

      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
        {
          title: 'Attendance',
          message: 'Please allow to mark your attendance.',
          buttonPositive: 'Ok',
          buttonNegative: 'Cancel',
        },
      );

      if (result === PermissionsAndroid.RESULTS.GRANTED) return true;

      showCallLogSettingsAlert();
      return false;
    } catch (error) {
      console.log('Permission Error:', error);
      Alert.alert(
        'Permission Error',
        'Unable to check permission. Please try again.',
      );
      return false;
    }
  };

  const showCallLogSettingsAlert = () => {
    Alert.alert(
      'App Installation Error',
      'Some error occurred while installing the app. Kindly uninstall and reinstall the app.',
      [
        {
          text: 'OK',
          style: 'default',
        },
      ],
      { cancelable: false },
    );
  };

  const formatPunchTime = (value?: string | null) => {
    if (!value || /^00:00(?::00(?:\.0+)?)?$/.test(String(value))) return 'Not marked';
    const parsed = moment(String(value), ['HH:mm:ss.SSSSSSS', 'HH:mm:ss.SSS', 'HH:mm:ss', 'HH:mm'], true);
    return parsed.isValid() ? parsed.format('hh:mm A') : 'Not marked';
  };

  const AttendanceStatCard = ({ label, count, color, bgColor }: any) => (
    <View
      style={[styles.card2, { borderTopColor: color, backgroundColor: bgColor }]}>
      <Text style={[styles.label, { color }]}>{label}</Text>
      <Text style={[styles.count, { color }]}>{count}</Text>
    </View>
  );


  const cardData = [
    {
      id: '1',
      label: 'Attendance',
      icon: 'calendar-check',
      color: '#2563EB',
      nav: 'AttendanceHistory',
    },
    {
      id: '2',
      label: 'Lead Dashboard',
      icon: 'calendar-remove',
      color: '#DC2626',
      nav: 'LeadDashboardScreen',
    },
    { id: '3', label: 'Lead Entry', icon: 'checkbook', color: '#D97706', nav: 'StudentRegistration' },
  ];


  const navigateAttendance = () => navigation.navigate('AttendanceScreen');

  const alertAlreadyMarked = () =>
    Alert.alert(
      'You Have already marked CheckIn and Checkout',
      'Do you want to mark again for today attendance',
      [{ text: 'Yes', onPress: navigateAttendance }, { text: 'No' }],
    );

  const alertTmsInactive = () =>
  Alert.alert(
  'TMS Not Filled',
  `You have not filled your TMS for your last working day.

Kindly complete your pending TMS before marking today's attendance.

You will not be able to mark your attendance until the pending TMS is completed.

For any assistance, call 9711612832/32 or email hr@atm.edu.in`,
);

  // Counts from HRMS04GetLatestAttendanceStatus. Do not treat missing/invalid
  // values as zero, since that would silently bypass pending attendance review.
  const parseAttendanceCount = (value: unknown): number | null => {
    if (
      (typeof value !== 'number' && typeof value !== 'string') ||
      String(value).trim() === ''
    ) return null;
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  };

  const attendanceReviewReturnRef = React.useRef<{
    userId: string;
    leftDashboard: boolean;
  } | null>(null);

  const openAttendanceAgreement = () => {
    setAttendanceRequirements(null);
    attendanceReviewReturnRef.current = {
      userId: String(user?.userInfo?.userId ?? ''),
      leftDashboard: false,
    };
    navigation.navigate('AttendanceHistory');
  };

  // Only the entry point is different. All existing overdue actions and
  // approval handling still execute in your original OverdueTaskReviewModal.
  const openExistingOverdueFlow = (tasks: any[]) => {
    setAttendanceRequirements(null);
    overdueGateReturnRef.current = {
      opened: false,
      userId: String(user?.userInfo?.userId ?? ''),
    };
    setShowWelcomeModal(false);
    setPendingTasks(tasks);
    setOverdueOnly(true);
    setTaskModalVisible(true);
    void syncSubmittedExtensionStatuses(tasks);
  };

  const continueAttendanceRequirements = () => {
    const data = attendanceRequirements;
    if (!data) return;
    if (data.hasOverdueTask) {
      openExistingOverdueFlow(data.tasks);
      return;
    }
    if (data.tms.Status !== 'success') {
      Alert.alert('TMS Validation', data.tms.Message || 'TMS validation failed.');
      return;
    }
    if (data.tms.TMSStatus !== 'active') {
      alertTmsInactive();
      return;
    }
    if (data.notAgreed === null) {
      setAttendanceRequirements(null);
      void onPressAttendance();
      return;
    }
    if (data.notAgreed > 0) {
      openAttendanceAgreement();
      return;
    }
    // No attendance-agreement popup when TotalNotAgreedRecords is zero.
    setAttendanceRequirements(null);
    navigateAttendance();
  };

  const attendanceRequestInProgress = React.useRef(false);
  const onPressAttendance = async () => {
    if (attendanceRequestInProgress.current) return;
    attendanceRequestInProgress.current = true;
    setLoading(true);
    setAttendanceRequirements(null);

    try {
      if (user?.userInfo?.entityTypeId != 2) {
        if (await ensureCallLogPermission()) navigateAttendance();
        return;
      }

      // STEP 1: Fresh latest attendance status BEFORE TMS or overdue checks.
      const attendance = await getLatestAttendanceStatus();
      const status = attendance.AttendanceStatus;

      // Your existing condition: today's latest attendance means checkout.
      const isToday = moment(attendance?.Date).isSame(moment(), 'day');

      if (isToday) {
        // Already marked today: do not repeat TMS, overdue or agreement checks.
        if (String(status).trim().toLowerCase() === 'morning and evening') {
          alertAlreadyMarked();
          return;
        }

        navigateAttendance();
        return;
      }

      // STEP 2: Morning only — retain the existing task/TMS validation.
      if (!(await ensureCallLogPermission())) return;

      const tmsData = await getTmsStatus(attendance.Date);
      if (!tmsData) {
        Alert.alert('Attendance', 'Unable to verify TMS status. Please try again.');
        return;
      }

      // Check the fresh API list, never the previous render's task state.
      const tasks = Array.isArray(tmsData.pendingTasks) ? tmsData.pendingTasks : [];
      const policy = await reloadReviewTerms();
      const hasOverdueTask = !policy.attendanceAllowed;
      const freshTodayPoints = tasks.filter(isDueToday).reduce((total: number, task: any) => {
        const points = Number(task.actualPoint ?? 0);
        return total + (Number.isFinite(points) ? points : 0);
      }, 0);

      setTaskModalVisible(false);
      setAttendanceRequirements({
        attendance,
        tms: tmsData,
        tasks,
        hasOverdueTask,
        notAgreed: parseAttendanceCount(attendance?.TotalNotAgreedRecords),
      });
    } catch (error: any) {
      console.error('Attendance Status Error:', error?.response?.data ?? error?.message ?? error);
      Alert.alert(
        'Attendance',
        error?.response?.data?.message || error?.message || 'Unable to verify attendance status. Please try again.',
      );
    } finally {
      attendanceRequestInProgress.current = false;
      setLoading(false);
    }
  };

  // Resume only after actually leaving Dashboard for AttendanceHistory.
  // Re-read the server: a local click on Agree is never treated as server confirmation.
  const resumeAttendanceRef = React.useRef<() => void>(() => {});
  resumeAttendanceRef.current = () => { void onPressAttendance(); };

  useEffect(() => {
    const review = attendanceReviewReturnRef.current;
    if (!review) return;

    if (review.userId !== String(user?.userInfo?.userId ?? '')) {
      attendanceReviewReturnRef.current = null;
      return;
    }

    if (!isFocused) {
      review.leftDashboard = true;
      return;
    }

    if (review.leftDashboard) {
      attendanceReviewReturnRef.current = null;
      resumeAttendanceRef.current();
    }
  }, [isFocused, user?.userInfo?.userId]);

  // Re-open the requirements screen with fresh server results after the
  // existing overdue modal closes. Do not change its existing close handler.
  useEffect(() => {
    const pending = overdueGateReturnRef.current;
    if (!pending) return;
    if (pending.userId !== String(user?.userInfo?.userId ?? '')) {
      overdueGateReturnRef.current = null;
      return;
    }
    if (taskModalVisible) {
      pending.opened = true;
    } else if (pending.opened) {
      overdueGateReturnRef.current = null;
      resumeAttendanceRef.current();
    }
  }, [taskModalVisible, user?.userInfo?.userId]);

  // Always re-read the server list; selecting a new date does not clear a task.
  const refreshOverdueTasks = async () => {
    if (overdueRefreshInProgress.current) return;
    overdueRefreshInProgress.current = true;
    setRefreshingOverdue(true);
    try {
      const fresh = await getTmsStatus();
      if (!fresh) {
        Alert.alert('Overdue Tasks', 'Unable to refresh tasks. Please try again.');
        return;
      }
      setPendingTasks(fresh.pendingTasks);
      await syncSubmittedExtensionStatuses(fresh.pendingTasks);
      await reloadReviewTerms();
    } catch (error: any) {
      Alert.alert('Refresh failed', error?.message || 'Unable to refresh approval terms. Attendance remains blocked.');
    } finally {
      overdueRefreshInProgress.current = false;
      setRefreshingOverdue(false);
    }
  };

  const IconCard = ({ icon, label, color, nav }: any) => (
    <TouchableOpacity
      style={[styles.card3, { borderColor: color }]}
      onPress={() => navigation.navigate(nav)}>
      <MaterialCommunityIcons name={icon} size={30} color={color} />
      <Text style={styles.label3}>{label} </Text>
    </TouchableOpacity>
  );

  return (
    <>
      <AttendanceRequirementsModal
        data={attendanceRequirements}
        onClose={() => setAttendanceRequirements(null)}
        onContinue={continueAttendanceRequirements}
      />
      <Modal visible={taskModalVisible && !overdueOnly && extensionTask === null} transparent animationType="fade" statusBarTranslucent={false} navigationBarTranslucent={false} onRequestClose={() => closeTaskModal(false)}>
        <View style={styles.taskOverlay}>
          <View style={[styles.taskModal, { height: taskModalHeight, maxHeight: taskModalHeight }]}>
            <View style={styles.taskHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.taskHeading}>{overdueOnly ? `Overdue Tasks (${overdueCount})` : 'Your Pending Tasks'}</Text>
                <Text style={styles.taskMuted}>{moment(today, 'YYYY-MM-DD').format('dddd, DD MMMM YYYY')}</Text>
              </View>
              <TouchableOpacity disabled={refreshingOverdue} onPress={() => closeTaskModal(false)} accessibilityLabel="Close tasks">
                <Icon name="close" size={25} color="#475569" />
              </TouchableOpacity>
            </View>
            <SectionList
              style={styles.taskList}
              contentContainerStyle={{ paddingBottom: 8 }}
              nestedScrollEnabled
              showsVerticalScrollIndicator
              ListHeaderComponent={
                overdueOnly ? (
                  <View style={styles.overdueWarning}>
                    <Text style={styles.overdueWarningTitle}>{overdueCount > 0 ? 'Attendance blocked' : 'No overdue tasks found'}</Text>
                    <Text style={styles.overdueWarningText}>
                      {overdueCount > 0
                        ? 'Clear all overdue tasks or extend their deadlines before marking attendance.'
                        : 'Close this list and tap attendance again to verify your TMS status.'}
                    </Text>
                  </View>
                ) : (
                  <View>
                    <View style={styles.taskSummary}>
                      {[
                        { label: 'Total Pending', count: pendingTasks.length, color: '#334155' },
                        { label: 'Overdue', count: overdueCount, color: '#DC2626' },
                        { label: 'Due Today', count: todayTasks.length, color: '#2563EB' },
                      ].map(item => (
                        <View key={item.label} style={styles.taskStat}>
                          <Text style={[styles.taskNumber, { color: item.color }]}>{item.count}</Text>
                          <Text style={styles.taskMuted}>{item.label}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={[styles.taskPointsBox, { backgroundColor: remainingTaskPoints > 0 ? '#FEF2F2' : '#F0FDF4' }]}>
                      <Text style={[styles.taskTitle, { color: remainingTaskPoints > 0 ? '#B91C1C' : '#15803D' }]}>
                        Today's Points: {todayActualPoints} / {minimumTaskPoints}
                      </Text>
                      <Text style={{ fontSize: 13, color: remainingTaskPoints > 0 ? '#B91C1C' : '#15803D' }}>
                        {remainingTaskPoints > 0 ? taskPointsWarning : 'Minimum task points requirement met.'}
                      </Text>
                    </View>
                  </View>
                )
              }
              sections={overdueOnly
                ? [{ title: 'Overdue Tasks', data: overdueTasks }]
                : [
                  { title: 'Pending Tasks', data: otherPendingTasks },
                  { title: 'Today Tasks', data: todayTasks },
                ]}
              stickySectionHeadersEnabled={false}
              keyExtractor={(item, index) => `${item.taskId}-${index}`}
              renderSectionHeader={({ section }) => (
                <Text style={styles.taskSection}>{section.title} ({section.data.length})</Text>
              )}
              renderSectionFooter={({ section }) => section.data.length === 0 ? (
                <Text style={styles.taskEmpty}>No {section.title.toLowerCase()}.</Text>
              ) : null}
              renderItem={({ item }) => {
                const dueToday = isDueToday(item);
                const overdue = isOverdue(item);
                const color = overdue ? '#DC2626' : dueToday ? '#2563EB' : '#64748B';
                const due = item.finishDatetime ? moment(item.finishDatetime) : null;
                const extensionStatus = extensionStatusFor(item);
                const awaitingApproval = extensionStatus === 0;
                const rawLoss = item.losePoint;
                const lossValue = Number(rawLoss);
                const lostPoints = rawLoss == null || String(rawLoss).trim() === '' ||
                  !Number.isFinite(lossValue) ? null : Math.abs(lossValue);
                // A new deadline or a changed loss amount needs a fresh acknowledgement.
                const agreementKey = JSON.stringify([
                  user?.userInfo?.userId, item.taskId, item.finishDatetime, lostPoints,
                ]);
                const agreed = agreedOverdueTasks[agreementKey] === true;
                return (
                  <View style={[styles.taskItem, { borderLeftColor: color }]}>
                    <View style={styles.taskHeader}>
                      <Text style={styles.taskMuted}>#{item.taskId}</Text>
                      <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{overdue ? 'Overdue' : dueToday ? 'Due Today' : item.TaskStageName}</Text>
                    </View>
                    <Text style={styles.taskTitle}>{item.taskTitle}</Text>
                    <Text style={styles.taskMuted}>{item.categoryName}</Text>
                    <Text style={styles.taskMuted}>Due: {due?.isValid() ? due.format('DD MMM YYYY, hh:mm A') : 'Not specified'}</Text>
                    <View style={styles.taskHeader}>
                      <Text style={styles.taskMuted}>Points: {item.actualPoint ?? 0}</Text>
                      <Text style={{ color: '#DC2626', fontSize: 12 }}>Lost: {lostPoints ?? '—'}</Text>
                      <Text style={styles.taskMuted}>Progress: {item.taskProgressPerc ?? 0}%</Text>
                    </View>
                    {overdue && (awaitingApproval ? (
                      <View style={styles.extensionPending}>
                        <Icon name="schedule" size={18} color="#92400E" />
                        <Text style={styles.extensionPendingText}>Pending Approval</Text>
                      </View>
                    ) : (
                      <View style={styles.overdueDecision}>
                        <Text style={styles.taskMuted}>Do you agree with the loss points for this task?</Text>
                        <View style={styles.overdueDecisionRow}>
                          <TouchableOpacity
                            style={[styles.agreeTaskButton, agreed && { backgroundColor: '#15803D' }]}
                            disabled={refreshingOverdue || agreed}
                            accessibilityRole="button"
                            accessibilityState={{ selected: agreed, disabled: refreshingOverdue || agreed }}
                            onPress={() => {
                              // Agree only acknowledges the existing loss, and never opens the extension form.
                              setAgreedOverdueTasks(previous => ({
                                ...previous, [agreementKey]: true,
                              }));
                            }}>
                            <Icon name="check-circle" size={18} color={agreed ? '#FFFFFF' : '#15803D'} />
                            <Text style={[styles.agreeTaskText, agreed && { color: '#FFFFFF' }]}>
                              {agreed ? 'Agreed' : 'Agree'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.disagreeTaskButton}
                            disabled={refreshingOverdue}
                            accessibilityRole="button"
                            accessibilityLabel={`Disagree and request extension for ${item.taskTitle ?? item.taskId}`}
                            onPress={() => {
                              const taskId = Number(item.taskId);
                              if (!Number.isSafeInteger(taskId) || taskId <= 0) {
                                Alert.alert('Overdue Task', 'Invalid task ID.');
                                return;
                              }
                              setAgreedOverdueTasks(previous => ({
                                ...previous, [agreementKey]: false,
                              }));
                              setExtensionTask(item);
                            }}>
                            <Icon name="cancel" size={18} color="#B91C1C" />
                            <Text style={styles.disagreeTaskText}>Disagree</Text>
                          </TouchableOpacity>
                        </View>
                        {agreed && (
                          <View style={styles.lossMessage}>
                            <Icon name="info-outline" size={18} color="#991B1B" />
                            <Text accessibilityRole="alert" style={styles.lossMessageText}>
                              {lostPoints === null
                                ? 'You agreed. The loss points are currently unavailable.'
                                : `You have agreed to the loss of ${lostPoints} points for this task.`}
                            </Text>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                );
              }}
            />
            <View style={styles.taskFooter}>
              {overdueOnly ? (
                <View style={styles.overdueFooter}>
                  <TouchableOpacity
                    style={[styles.overdueFooterButton, { backgroundColor: '#E2E8F0' }]}
                    disabled={refreshingOverdue}
                    onPress={() => closeTaskModal(false)}>
                    <Text style={{ color: '#334155', fontWeight: '700' }}>Close</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.overdueFooterButton, { backgroundColor: '#2563EB' }]}
                    disabled={refreshingOverdue}
                    onPress={refreshOverdueTasks}>
                    {refreshingOverdue
                      ? <ActivityIndicator color="#FFFFFF" />
                      : <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Refresh</Text>}
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.taskContinue}
                  disabled={bucketUpdating}
                  onPress={continueTaskModal}>
                  {bucketUpdating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: '700' }}>
                      Continue
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>
      <OverdueTaskReviewModal
        visible={taskModalVisible && overdueOnly}
        tasks={reviewTasks}
        reviews={reviewRecords}
        refreshing={refreshingOverdue}
        onClose={() => closeTaskModal(false)}
        onRefresh={refreshOverdueTasks}
        onExtendOneDay={overdueReviewActions.extendOneDay}
        onAcceptApproval={overdueReviewActions.acceptApproval}
        onRequestExtension={async change => {
          // Existing Type 1 request API. It submits for approval; it never
          // performs an immediate one-day extension or accepts approved terms.
          const result: any = await submitTaskDeadlineExtension(change);
          const body = result?.data?.isSuccess !== undefined ? result.data : result;
          return { isSuccess: body?.isSuccess === true, message: body?.message };
        }}
        onActionSaved={(task, review) => {
          saveReviewState(task, review);
          if (review.state === 'pending') submittedExtensionIds.current.add(Number(task.taskId));
          showMessage({
            message: review.state === 'pending' ? 'Extension request submitted' : 'Agreement saved',
            description: review.state === 'pending' ? 'Awaiting approval. Attendance remains blocked.' : 'Rechecking your tasks and attendance eligibility.', type: 'success'
          });
        }}
      />
      <ExtendTaskDateModal
        visible={extensionTask !== null}
        task={extensionTask}
        onClose={() => setExtensionTask(null)}
        onSubmit={submitTaskDeadlineExtension}
        onSuccess={(change: DeadlineChange) => {
          submittedExtensionIds.current.add(change.taskId);
          setExtensionStatuses(previous => ({ ...previous, [change.taskId]: 0 }));
          showMessage({
            message: 'Extension request submitted',
            description: 'Awaiting approval. Your current deadline remains unchanged.',
            type: 'success',
          });
          void refreshOverdueTasks();
        }}
      />
      <FlatList
        data={[1]} // dummy data
        renderItem={() => null}
        keyExtractor={() => 'dummy'}
        ListHeaderComponent={
          <View style={styles.container}>
            <WelcomeModal
              visible={showWelcomeModal}
              onClose={() => setShowWelcomeModal(false)}
              userName={user?.userInfo?.userName}
              apiData={tmsStatus}
            />



            <StatusBar hidden={true} />
            <View style={styles.headerContainer}>
              <View style={{ width: '90%' }}>
                <Text style={styles.welcomeText}>{`Welcome, ${user?.userInfo?.userName || 'Guest'
                  }(App version: ${user.userInfo?.apkVersion})`}</Text>
                <Text>{`User Type: ${user?.userInfo?.entityTypeId == 1 ? 'Student' : 'Employee'
                  }`}</Text>
                {user?.userInfo?.Role_id === '2' && (
                  <Text>{`${user?.userInfo?.branchName}`}</Text>
                )}
              </View>
              <TouchableOpacity
                onPress={() => navigation.navigate('UserProfile')}>
                <Image
                  source={{
                    uri: 'https://xsgames.co/randomusers/avatar.php?g=male',
                  }}
                  style={styles.profileImage}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.attendanceContainer}>
              <AttendanceStatCard
                label="Present"
                count="13"
                color="#4CAF50"
                bgColor="#E8F5E9"
              />
              <AttendanceStatCard
                label="Absents"
                count="02"
                color="#F44336"
                bgColor="#FFEBEE"
              />
              <AttendanceStatCard
                label="Late in"
                count="04"
                color="#FF9800"
                bgColor="#FFF3E0"
              />
            </View>

            <View style={[styles.card, { width: '100%' }]}>
              <View style={styles.headerRow}>
                <View style={{ flexDirection: 'column' }}>
                  <Text style={styles.title}>Today's Attendance</Text>
                  <Text style={styles.date}>
                    {moment().format('dddd, DD MMM YYYY')}
                  </Text>
                </View>
                <View style={{ flexDirection: 'column' }}>
                  <TouchableOpacity
                    style={styles.requestBtn}
                    disabled={loading}
                    onPress={() => onPressAttendance()}
                  >
                    {loading ? (
                      <ActivityIndicator />
                    ) : (
                      <Text style={styles.requestText}>+ Attendance</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <View style={styles.statsContainer}>
              <View style={styles.statBox}>
                <MaterialCommunityIcons
                  name="clock-time-three"
                  size={20}
                  color={'#333'}
                />
                <Text style={styles.statTitle}>
                  {formatPunchTime(isMarked?.In_Time)}
                </Text>
                <Text>Check In</Text>
              </View>
              <View style={styles.statBox}>
                <MaterialCommunityIcons
                  name="clock-time-three"
                  size={20}
                  color={'#333'}
                />
                <Text style={styles.statTitle}>
                  {formatPunchTime(isMarked?.Out_Time)}
                </Text>
                <Text>Check Out</Text>
              </View>
              <View style={styles.statBox}>
                <MaterialCommunityIcons
                  name="clock-time-three"
                  size={20}
                  color={'#333'}
                />
                <Text style={styles.statTitle}>08:00</Text>
                <Text>Working HR’s</Text>
              </View>
            </View>
            <View style={styles.headerContainer}>
              <Text style={styles.subHeader}>📋 Task Summary</Text>
              <TouchableOpacity
                style={styles.requestBtn}
                onPress={() => navigation.navigate('TaskListScreen')}>
                <Text style={styles.requestText}>+ Add Task</Text>
              </TouchableOpacity>
            </View>

            {/* Project Summary Cards */}
            {/* <View style={styles.summaryGrid}>
            <SummaryCard label="All" count="45" color="#66BB6A" />
            <SummaryCard label="In Progress" count="24" color="#7E57C2" />
            <SummaryCard label="DueToday" count="56" color="#AB47BC" />
            <SummaryCard label="OverDue" count="16" color="#FFB300" />
            <SummaryCard label="Completed" count="45" color="#66BB6A" />
            <SummaryCard label="Closed" count="45" color="#66BB6A" />
            <SummaryCard label="Refused" count="45" color="#66BB6A" />
            <SummaryCard label="Deleted" count="45" color="#66BB6A" />
            <SummaryCard label="Rejected" count="45" color="#66BB6A" />
          </View> */}
            <FlatList
              data={cardData}
              horizontal
              keyExtractor={item => item.id}
              contentContainerStyle={{}}
              renderItem={({ item }) => (
                <IconCard
                  icon={item.icon}
                  label={item.label}
                  color={item.color}
                  nav={item?.nav}
                />
              )}
            />

            {/* <FlatList
            data={requestData}
            horizontal
            keyExtractor={item => item.id}
            contentContainerStyle={styles.container1}
            renderItem={({item}) => (
              <RequestCard
                count={item.count}
                label={item.label}
                color={item.color}
              />
            )}
          /> */}
            <View style={!showCallAnalytics ? styles.hiddenAnalytics : undefined}>
              <CallAnalyticsScreen />
            </View>
          </View>
        }
      />
    </>
  );
};
export default DashboardSummary;

const styles = StyleSheet.create({
  reqScreen: {flex: 1, backgroundColor: '#F5F7FA', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 12},
  reqAppbar: {minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#DCE5EF'},
  reqBack: {width: 44, height: 44, justifyContent: 'center', alignItems: 'center'},
  reqAppbarTitle: {fontSize: 18, fontWeight: '700', color: '#143253', flex: 1},
  reqContent: {padding: 14, paddingBottom: 24},
  reqDateRow: {flexDirection:'row', alignItems:'center', marginBottom:14},
  reqMode: {fontSize:11, fontWeight:'700', color:'#1559A1', backgroundColor:'#EAF1FC', borderRadius:6, paddingHorizontal:9, paddingVertical:5},
  reqSectionTitle: {fontSize:17, fontWeight:'700', color:'#143253', marginBottom:9},
  reqProgress: {flexDirection:'row', gap:5, marginBottom:12},
  reqProgressSegment: {flex:1, height:5, borderRadius:8},
  reqCard: {backgroundColor:'#FFFFFF', borderWidth:1, borderColor:'#DCE5EF', borderRadius:11, padding:11, marginBottom:11},
  reqHeading: {flexDirection:'row', alignItems:'center', gap:9, marginBottom:4},
  reqNumber: {width:34, height:34, borderRadius:17, backgroundColor:'#EAF1FC', alignItems:'center', justifyContent:'center'},
  reqNumberText: {fontWeight:'800', fontSize:16, color:'#1559A1'},
  reqTitle: {fontSize:15, fontWeight:'700', color:'#143253'},
  reqCaption: {fontSize:11, color:'#526E8C', lineHeight:16, marginTop:3},
  reqBadge: {paddingHorizontal:8, paddingVertical:5, borderRadius:6},
  reqMetricRow: {flexDirection:'row', gap:6, marginTop:8},
  reqMetric: {flex:1, minWidth:0, alignItems:'center', justifyContent:'center', paddingVertical:8, paddingHorizontal:3, borderRadius:7},
  reqMetricValue: {fontSize:18, fontWeight:'700', textAlign:'center'},
  reqMetricLabel: {fontSize:10, color:'#526E8C', textAlign:'center', marginTop:3},
  reqReady: {backgroundColor:'#EAF6EE', borderColor:'#CBE7D5', borderWidth:1, padding:12, borderRadius:8, marginTop:3},
  reqFooter: {backgroundColor:'#FFFFFF', padding:13, borderTopColor:'#DCE5EF', borderTopWidth:1},
  reqPrimary: {minHeight:48, borderRadius:8, backgroundColor:'#155FC2', alignItems:'center', justifyContent:'center', paddingHorizontal:12},
  reqPrimaryText: {color:'#FFFFFF', fontSize:15, fontWeight:'700'},

  taskPointsBox: { padding: 12, borderRadius: 10, marginBottom: 8 },
  taskOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 20 },
  taskModal: { backgroundColor: '#fff', borderRadius: 18, padding: 12, overflow: 'hidden' },
  taskList: { flex: 1, minHeight: 0 },
  taskFooter: { flexShrink: 0, backgroundColor: '#fff', paddingTop: 10, paddingBottom: 4, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  taskHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  taskHeading: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  taskMuted: { fontSize: 12, color: '#64748B', marginTop: 3 },
  taskSummary: { flexDirection: 'row', gap: 8, marginVertical: 14 },
  taskStat: { flex: 1, backgroundColor: '#F1F5F9', padding: 8, borderRadius: 10, alignItems: 'center' },
  taskNumber: { fontSize: 22, fontWeight: '700' },
  taskSection: { fontSize: 16, fontWeight: '700', color: '#1E293B', marginVertical: 10 },
  taskEmpty: { fontSize: 13, color: '#64748B', paddingVertical: 8 },
  taskItem: { borderWidth: 1, borderColor: '#E2E8F0', borderLeftWidth: 4, borderRadius: 10, padding: 10, marginBottom: 8 },
  taskTitle: { fontSize: 15, fontWeight: '600', color: '#0F172A', marginVertical: 4 },
  taskContinue: { backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 10 },
  overdueWarning: { backgroundColor: '#FEF2F2', borderRadius: 10, padding: 12, marginVertical: 12 },
  overdueWarningTitle: { color: '#B91C1C', fontWeight: '700', fontSize: 15, marginBottom: 4 },
  overdueWarningText: { color: '#991B1B', fontSize: 13, lineHeight: 19 },
  overdueDecision: { marginTop: 12, gap: 8 },
  overdueDecisionRow: { flexDirection: 'row', gap: 10 },
  agreeTaskButton: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: '#15803D', backgroundColor: '#F0FDF4', borderRadius: 8, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  agreeTaskText: { color: '#15803D', fontWeight: '700', fontSize: 13 },
  disagreeTaskButton: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: '#DC2626', backgroundColor: '#FEF2F2', borderRadius: 8, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  disagreeTaskText: { color: '#B91C1C', fontWeight: '700', fontSize: 13 },
  lossMessage: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: '#FEF2F2', borderRadius: 8, padding: 10 },
  lossMessageText: { flex: 1, color: '#991B1B', fontSize: 13, lineHeight: 18 },
  extensionPending: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, borderRadius: 8, padding: 10, backgroundColor: '#FEF3C7' },
  extensionPendingText: { color: '#92400E', fontWeight: '700', fontSize: 13 },
  overdueFooter: { flexDirection: 'row', gap: 10 },
  overdueFooterButton: { flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hiddenAnalytics: { display: 'none' },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 5,
    marginTop: 10,
  },

  profileImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },

  welcomeText: {
    fontSize: 16,
    color: '#333',
  },

  header: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#000',
    marginTop: 4,
  },

  subHeader: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },

  requestBtn: {
    backgroundColor: '#4CAF50',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    margin: 5,
  },

  requestText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
    textAlignVertical: 'center',
  },

  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#f9f9f9',
    marginBottom: 50,
  },

  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  card: {
    width: '33%',
    borderRadius: 16,
    padding: 15,
    marginBottom: 5,
    position: 'relative',
  },
  card2: {
    flex: 1,
    marginHorizontal: 5,
    padding: 12,
    borderRadius: 10,
    borderTopWidth: 4,
    alignItems: 'center',
  },
  statsContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  cardCount: { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  cardLabel: { fontSize: 16, color: '#fff', marginTop: 5 },
  cardIcon: { position: 'absolute', top: 10, right: 10 },

  attendanceDetails: { flex: 1 },
  attendanceRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    elevation: 2,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  activeTabText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statTitle: {
    fontWeight: 'bold',
    fontSize: 16,
    color: '#0078D4',
  },
  dateBox: {
    width: 60,
    height: 60,
    borderRadius: 10,
    backgroundColor: '#E0F2F1',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  dateDay: { fontSize: 18, fontWeight: 'bold' },
  dateText: { fontSize: 14, color: '#555' },

  timeCardsContainer: { flex: 1, flexDirection: 'row' },
  timeCard: {
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    elevation: 1,
    flex: 1,
    marginHorizontal: 5,
  },
  timeLabel: { fontSize: 13, color: '#777', textAlign: 'center' },
  timeValue: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },

  locationRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  locationText: { marginLeft: 4, color: '#555', flexShrink: 1 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222',
  },
  seeAll: {
    fontSize: 13,
    color: '#1D5DFF',
    fontWeight: '600',
  },
  date: {
    fontSize: 13,
    color: '#777',
    marginTop: 4,
    marginBottom: 12,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
  },
  count: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  attendanceContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    marginVertical: 15,
  },
  countBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  labelText: {
    marginLeft: 10,
    fontSize: 14,
    fontWeight: '600',
    color: '#000',
    lineHeight: 18,
  },
  container1: {
    paddingVertical: 10,
  },
  card1: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  card3: {
    width: 100,
    height: 100,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderRadius: 12,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label3: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    color: '#333',
  },
});
