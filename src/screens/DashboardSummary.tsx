import { requestDashboardCallPermissions } from '../utils/DashboardCallPermissions';
import {
  useFocusEffect,
  useIsFocused,
  useNavigation,
  useRoute,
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
import { showMessage } from 'react-native-flash-message';
import { requestCallLogPermission } from '../components/CallLogService';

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
  const [pendingTasks, setPendingTasks] = useState<any[]>([]);
  const taskModalResolver = React.useRef<((value: boolean) => void) | null>(null);
  const today = moment().utcOffset(330).format('YYYY-MM-DD');
  const isDueToday = (task: any) =>
    typeof task.finishDatetime === 'string' &&
    moment(task.finishDatetime.slice(0, 10), 'YYYY-MM-DD', true).isSame(moment(today, 'YYYY-MM-DD'), 'day');
  const isOverdue = (task: any) =>
    !!task.finishDatetime && moment(task.finishDatetime.slice(0, 10), 'YYYY-MM-DD', true).isBefore(moment(today, 'YYYY-MM-DD'), 'day');
  const sortedTasks = [...pendingTasks].sort((a, b) => {
    const dateValue = (task: any) => {
      const date = task.finishDatetime ? moment(task.finishDatetime) : null;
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
  const overdueCount = pendingTasks.filter(isOverdue).length;
  const openTaskModal = (tasks: any[]): Promise<boolean> => {
    setPendingTasks(tasks);
    return new Promise(resolve => {
      taskModalResolver.current = resolve;
      setTaskModalVisible(true);
    });
  };
  const closeTaskModal = (proceed: boolean) => {
    setTaskModalVisible(false);
    const resolve = taskModalResolver.current;
    taskModalResolver.current = null;
    resolve?.(proceed);
  };
  useEffect(() => () => {
    taskModalResolver.current?.(false);
    taskModalResolver.current = null;
  }, []);

  const isFocused = useIsFocused();
  const route = useRoute();
  const callPermissionsRequested = React.useRef(false);
  useEffect(() => {
    if (!isFocused || !user.userInfo || callPermissionsRequested.current) return;
    callPermissionsRequested.current = true;
    requestDashboardCallPermissions().catch(() => {
      console.warn('[Dashboard] Unable to request call permissions');
    });
  }, [isFocused, user.userInfo]);
  const showCallAnalytics = false;// ['884', '907'].includes(String(userId));
  const [attendanceAgreementShown, setAttendanceAgreementShown] =
    useState(false);
  const [isMarked, setisMarked] = useState<any>({
    In_Time: '00:00:00.0000000',
    Out_Time: '00:00:00.0000000',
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

  useEffect(() => {
    if (
      route.params?.fromLogin &&
      user?.userInfo?.userId &&
      !attendanceAgreementShown
    ) {
      setAttendanceAgreementShown(true);
      showCurrentMonthAttendanceAlert();
    }
  }, [route.params, user?.userInfo?.userId, attendanceAgreementShown]);
  const getProjectList = async () => {
    try {
      const param = {
        UserId: user?.userInfo?.AgentId,
        TaskId: -1,
      };
      await axiosRequest(
        Url.GET_PROJECTLIST,
        Constant.API_REQUEST_METHOD.POST,
        param,
      ).then(({ data }) => {
        dispatch(setTaskMaster(data));
        // console.log(data);
      });
    } catch (error) {
      console.log(error);
    }
  };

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
        'https://studentapinew.university99.com/api/hrms/HRMS04GetLatestAttendanceStatus/getlateststatus',
        Constant.API_REQUEST_METHOD.POST,
        param,
      ).then(({ data }) => {
        if (data?.isSuccess)
          setisMarked(data?.data[0])
      });
    } catch (error) {
      console.log(error);
    }
  };

  const formatAttendanceReport = (data: any[] = []) => {
    if (!Array.isArray(data) || data.length === 0) {
      return 'No attendance records found for this month.';
    }

    return data
      .map(item => {
        const attendanceDate = item?.LogDateOnly || item?.Date || '--';
        const inTime = item?.InTime || item?.In_Time || '--';
        const outTime = item?.OutTime || item?.Out_Time || '--';

        return `${attendanceDate}  IN: ${inTime}  OUT: ${outTime}`;
      })
      .join('\n');
  };

  const showCurrentMonthAttendanceAlert = async () => {
    try {
      const currentMonth = moment().month() + 1;
      const currentYear = moment().year();
      const monthName = moment().format('MMMM YYYY');
      const param = {
        UserId: user?.userInfo?.userId,
        Month: currentMonth,
        Year: currentYear,
      };

      const { data } = await axiosRequest(
        'http://61.246.33.108:8069/api/attendance/getreport',
        Constant.API_REQUEST_METHOD.POST,
        param,
      );

      Alert.alert(
        `${monthName} Attendance`,
        formatAttendanceReport(data),
        [
          { text: 'Disagree', style: 'cancel' },
          { text: 'Agree', style: 'default' },
        ],
        { cancelable: false },
      );
    } catch (error) {
      console.log(error);
      Alert.alert(
        'Attendance',
        'Unable to load current month attendance. Please try again later.',
      );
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

  const getTmsStatus = async () => {
    const userId = Number(user.userInfo?.userId);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    try {
      const response = await axiosRequest(
        tmsUrl,
        Constant.API_REQUEST_METHOD.POST,
        { userId, date: moment().utcOffset(330).format('YYYY-MM-DD[T]00:00:00') },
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
    if (response?.isSuccess === false || body?.isSuccess === false || !record?.AttendanceStatus) {
      throw new Error('Unable to verify latest attendance status');
    }
    setisMarked(record);
    return record;
  };

  const checkCallLogPermissionAndNavigate = async () => {
    try {
      // Non-Android
      if (Platform.OS !== 'android') {
        onPressAttendance();
        return;
      }

      // Check whether already granted
      const alreadyGranted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
      );

      if (alreadyGranted || user?.userInfo?.userId == "907") {
        onPressAttendance();
        return;
      }

      // Show Android native Allow / Deny permission dialog
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
        {
          title: 'Attendance',
          message: 'Please allow to mark your attendance.',
          buttonPositive: 'Ok',
          buttonNegative: 'Cancel',
        },
      );


      // ALLOW
      if (result === PermissionsAndroid.RESULTS.GRANTED) {
        onPressAttendance();
        return;
      }

      // DENY - user can try again
      if (result === PermissionsAndroid.RESULTS.DENIED) {
        showCallLogSettingsAlert();

        return;
      }

      // DON'T ASK AGAIN / permanently denied
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        showCallLogSettingsAlert();
        return;
      }
    } catch (error) {
      console.log('Permission Error:', error);

      Alert.alert(
        'Permission Error',
        'Unable to check permission. Please try again.',
      );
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

  const AttendanceRow = ({ date, day, inTime, outTime, total, location }: any) => (
    <View style={styles.attendanceRow}>
      {/* Date Box */}
      <View style={styles.dateBox}>
        <Text style={styles.dateDay}>{date}</Text>
        <Text style={styles.dateText}>{day}</Text>
      </View>

      {/* Row-wise Cards */}
      <View style={{ flex: 1 }}>
        <View style={styles.timeCardsContainer}>
          <TouchableOpacity
            onPress={() => navigation.navigate('AttendanceScreen')}
            style={styles.timeCard}>
            <Text style={styles.timeLabel}>Check In</Text>
            <Text style={styles.timeValue}>{inTime}</Text>
          </TouchableOpacity>
          <View style={styles.timeCard}>
            <Text style={styles.timeLabel}>Check Out</Text>
            <Text style={styles.timeValue}>{outTime}</Text>
          </View>
          <View style={styles.timeCard}>
            <Text style={styles.timeLabel}>Total</Text>
            <Text style={styles.timeValue}>{total}</Text>
          </View>
        </View>
        <View style={styles.locationRow}>
          <Icon name="location-on" size={16} color="#4caf50" />
          <Text style={styles.locationText}>{location}</Text>
        </View>
      </View>
    </View>
  );
  const AttendanceStatCard = ({ label, count, color, bgColor }: any) => (
    <View
      style={[styles.card2, { borderTopColor: color, backgroundColor: bgColor }]}>
      <Text style={[styles.label, { color }]}>{label}</Text>
      <Text style={[styles.count, { color }]}>{count}</Text>
    </View>
  );

  const SummaryCard = ({ label, count, color }: any) => (
    <TouchableOpacity
      onPress={() => navigation.navigate('TaskSummary')}
      style={[styles.card, { backgroundColor: color }]}>
      <Text style={styles.cardCount}>{count}</Text>
      <Text style={styles.cardLabel}>{label}</Text>
      <Icon name="more-horiz" size={20} color="#fff" style={styles.cardIcon} />
    </TouchableOpacity>
  );
  const requestData = [
    { id: '1', count: '04', label: 'Leave\nRequest', color: '#3478F6' },
    { id: '2', count: '12', label: 'Claim\nRequest', color: '#22C55E' },
    { id: '3', count: '01', label: 'Other\nRequest', color: '#FB923C' },
  ];

  const RequestCard = ({ count, label, color }: any) => (
    <View style={styles.card1}>
      <View style={[styles.countBox, { backgroundColor: color }]}>
        <Text style={styles.countText}>{count}</Text>
      </View>
      <Text style={styles.labelText}>{label}</Text>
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
      'Alert',
      `You can not mark Attendance without TMS
Kindly fill TMS and then Mark Attendance again
Any Issue Call 9711612832/32 or email hr@atm.edu.in`,
    );

  const alertUnknownStatus = date =>
    Alert.alert(
      `Got Unknown status of attendance Date ${moment(date).format(
        'DD-MM-YYYY',
      )}`,
      `Allowing for Attendance but you cannot mark Attendance without TMS in the evening.
Any Issue Call 9711612832/32 or email hr@atm.edu.in`,
      [{ text: 'OK', onPress: navigateAttendance }],
    );

  const attendanceRequestInProgress = React.useRef(false);
  const onPressAttendance = async () => {
    if (user?.userInfo?.entityTypeId != 2) {
      navigateAttendance();
      return;
    }
    if (attendanceRequestInProgress.current) return;
    attendanceRequestInProgress.current = true;
    setLoading(true);
    try {
      const tmsData = await getTmsStatus();
      if (!tmsData) {
        Alert.alert('Attendance', 'Unable to verify TMS status. Please try again.');
        return;
      }
      if (!(await openTaskModal(tmsData.pendingTasks))) return;
      if (tmsData.Status !== 'success') {
        Alert.alert('TMS Validation', tmsData.Message || 'TMS validation failed.');
        return;
      }
      const attendance = await getLatestAttendanceStatus();
      const status = attendance.AttendanceStatus;

      const isToday = moment(attendance?.Date).isSame(moment(), 'day');
      


      if (!isToday) {
        if (remainingTaskPoints > 0) {
          if(Number(user?.userInfo?.bucketSize ?? 0)>4)
          {
            Alert.alert("Error","You have excceded maximum limit of allowing attendance")
            return;
          }
          const success = await increaseEmployeeBucketSize();
          if (!success) return;
        }

        navigateAttendance();
        return;
      }

      else {
        if (tmsData.TMSStatus !== 'active') {
          alertTmsInactive();
          return;
        }
        if (status === 'Morning and Evening' && isToday) {
          alertAlreadyMarked();
          return;
        }
        if (status === 'Unknown') {
          alertUnknownStatus(attendance?.Date);
          return;
        }
        navigateAttendance();
      }
    } catch (error: any) {
      console.error('Attendance Status Error:', error?.response?.data ?? error?.message ?? error);
      Alert.alert('Attendance', 'Unable to verify attendance status. Please try again.');
    } finally {
      attendanceRequestInProgress.current = false;
      setLoading(false);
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
      <Modal visible={taskModalVisible} transparent animationType="fade" statusBarTranslucent={false} navigationBarTranslucent={false} onRequestClose={() => closeTaskModal(false)}>
        <View style={styles.taskOverlay}>
          <View style={[styles.taskModal, { height: taskModalHeight, maxHeight: taskModalHeight }]}>
            <View style={styles.taskHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.taskHeading}>Your Pending Tasks</Text>
                <Text style={styles.taskMuted}>{moment(today, 'YYYY-MM-DD').format('dddd, DD MMMM YYYY')}</Text>
              </View>
              <TouchableOpacity onPress={() => closeTaskModal(false)} accessibilityLabel="Close tasks">
                <Icon name="close" size={25} color="#475569" />
              </TouchableOpacity>
            </View>
            <SectionList
              style={styles.taskList}
              contentContainerStyle={{ paddingBottom: 8 }}
              nestedScrollEnabled
              showsVerticalScrollIndicator
              ListHeaderComponent={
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
              }
              sections={[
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
                const color = dueToday ? '#2563EB' : overdue ? '#DC2626' : '#64748B';
                const due = item.finishDatetime ? moment(item.finishDatetime) : null;
                return (
                  <View style={[styles.taskItem, { borderLeftColor: color }]}>
                    <View style={styles.taskHeader}>
                      <Text style={styles.taskMuted}>#{item.taskId}</Text>
                      <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{dueToday ? 'Due Today' : overdue ? 'Overdue' : item.TaskStageName}</Text>
                    </View>
                    <Text style={styles.taskTitle}>{item.taskTitle}</Text>
                    <Text style={styles.taskMuted}>{item.categoryName}</Text>
                    <Text style={styles.taskMuted}>Due: {due?.isValid() ? due.format('DD MMM YYYY, hh:mm A') : 'Not specified'}</Text>
                    <View style={styles.taskHeader}>
                      <Text style={styles.taskMuted}>Points: {item.actualPoint ?? 0}</Text>
                      <Text style={{ color: '#DC2626', fontSize: 12 }}>Lost: {Math.abs(Number(item.losePoint ?? 0))}</Text>
                      <Text style={styles.taskMuted}>Progress: {item.taskProgressPerc ?? 0}%</Text>
                    </View>
                  </View>
                );
              }}
            />
            <View style={styles.taskFooter}>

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

            </View>
          </View>
        </View>
      </Modal>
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
                <Text style={styles.header}>Dashboard</Text>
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
                    onPress={() => checkCallLogPermissionAndNavigate()}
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
                  {moment(isMarked?.In_Time, 'HH:mm:ss.SSSSSSS').format(
                    'hh:mm A',
                  )}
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
                  {moment(isMarked?.Out_Time, 'HH:mm:ss.SSSSSSS').format(
                    'hh:mm A',
                  )}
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
                onPress={() => navigation.navigate('DashBoardC')}>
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
