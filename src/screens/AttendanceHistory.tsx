import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import moment from 'moment';
import {axiosRequest} from '../utils/ApiRequest';
import Constant from '../utils/Constant';
import {useSelector} from 'react-redux';
import {RootState} from '../redux/store';
import {getAddressFromLatLng} from '../utils/Helper';
import DropdownModal from '../components/DropdownModal';
import BackButton from '../components/BackButton';

type AttendanceRecord = {
  LogDateOnly: string;
  IsAgree?: boolean | number | string | null;
  Status?: string;
  InTime?: string;
  OutTime?: string;
  WH?: string;
  inlocation?: string | null;
  outlocation?: string | null;
};

import sampleAttendance from '../mock/attendanceHistory.json';

const USE_MOCK_DATA = false;

const attendanceDate = (item: AttendanceRecord) =>
  moment(item.LogDateOnly, 'DD-MM-YYYY', true);

const isAgreed = (item: AttendanceRecord) =>
  ['true', '1'].includes(String(item.IsAgree).trim().toLowerCase());

async function splitCoordinates(coordString: any) {
  if (
    typeof coordString !== 'string' ||
    coordString.trim() === '' ||
    coordString.indexOf('-') === -1
  ) {
    return null;
  }

  const splitIndex = coordString.indexOf('-', 1); // Skip the first char to handle negative latitude
  if (splitIndex === -1) {
    return null;
  }

  const lon = parseFloat(coordString.slice(0, splitIndex));
  const lat = parseFloat(coordString.slice(splitIndex + 1));
  // console.log(coordString,lat,lon);

  if (isNaN(lon) || isNaN(lat)) {
    return null;
  }
  try {
    const {fullAddress} = await getAddressFromLatLng(lat, lon);
    return fullAddress;
  } catch (e) {
    console.warn('Address fetch failed:', e);
    return null;
  }
}

export default function AttendanceHistory() {
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'To Review' | 'Agreed'>(
    'To Review',
  );
  const [expandedDate, setExpandedDate] = useState<string>();
  const latestRequest = useRef(0);
  const [loading, setLoading] = useState<boolean>(false);
  const user = useSelector((state: RootState) => state?.user);
 
  const currentYear = moment().year();
  const yearOptions = Array.from({length: 10}, (_, i) => ({
    label: (currentYear - i).toString(),
    value: currentYear - i,
  }));

  const [selectedMonth, setSelectedMonth] = useState({
  value: moment().month() + 1,
});

const [selectedYear, setSelectedYear] = useState({
  value: moment().year(),
});

  const monthOptions = Array.from({length: 12}, (_, i) => ({
    label: moment().month(i).format('MMMM'),
    value: i + 1,
  }));

  const userId = user?.userInfo?.userId;
  const getAttendanceList = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      setLoading(true);
      if (USE_MOCK_DATA) {
  const records = sampleAttendance.data.filter(item => {
    const date = moment(item.LogDateOnly, 'DD-MM-YYYY', true);
    return date.isValid() &&
      date.month() + 1 === selectedMonth.value &&
      date.year() === selectedYear.value;
  });

  setAttendanceList(
    records.map(item => ({
      ...item,
      inlocation: item.inlocation
        ? 'Sample Office Location, Ghaziabad'
        : null,
      outlocation: item.outlocation
        ? 'Sample Office Location, Ghaziabad'
        : null,
    }))
  );
  return;
}

      const param = {
        UserId: userId,
        Month: selectedMonth.value,
        Year: selectedYear.value,
      };
      const response = await axiosRequest(
        'https://studentapinew.university99.com/api/hrms/HRMS02AttendanceReport/getreport',
        Constant.API_REQUEST_METHOD.POST,
        param,
      );

      const records = response?.data?.data;
      if (Array.isArray(records)) {
        const structuredData = await Promise.all(
          records.map(async (item: AttendanceRecord) => {
            const inlocationAddress = await splitCoordinates(item?.inlocation);
            const outAddress = await splitCoordinates(item?.outlocation);
            return {
              ...item,
              inlocation: inlocationAddress,
              outlocation: outAddress,
            };
          }),
        );
        if (request === latestRequest.current) {
          setAttendanceList(structuredData);
        }
      }
    } catch (error) {
      console.log(error);
    } finally {
      if (request === latestRequest.current) {
        setLoading(false);
      }
    }
  }, [selectedMonth.value, selectedYear.value, userId]);

  useEffect(() => {
    setAttendanceList([]);
    setExpandedDate(undefined);
    getAttendanceList();
    return () => {
      latestRequest.current += 1;
    };
  }, [getAttendanceList]);

  const today = moment().startOf('day');
  const reviewDays = attendanceList
    .filter(item => attendanceDate(item).isBefore(today))
    .sort((a, b) => attendanceDate(b).diff(attendanceDate(a)));
  const otherDays = attendanceList.filter(
    item => !attendanceDate(item).isBefore(today),
  );
  const agreedCount = reviewDays.filter(isAgreed).length;
  const visibleDays = reviewDays.filter(
    item => isAgreed(item) === (activeTab === 'Agreed'),
  );

  const renderAttendanceRow = ({item}: {item: AttendanceRecord}) => {
    const dateObj = moment(item.LogDateOnly, 'DD-MM-YYYY');
    const date = dateObj.format('DD');
    const day = dateObj.format('ddd');

    return (
      <View style={styles.attendanceRow}>
        <View style={styles.dateBox}>
          <Text style={styles.dateDay}>{date}</Text>
          <Text style={styles.dateText}>{day}</Text>
        </View>

        <View style={{flex: 1}}>
          <View style={styles.timeCardsContainer}>
            <View style={styles.timeCard}>
              <Text style={styles.timeLabel}>Check In</Text>
              <Text style={styles.timeValue}>{item.InTime || '--'}</Text>
            </View>
            <View style={styles.timeCard}>
              <Text style={styles.timeLabel}>Check Out</Text>
              <Text style={styles.timeValue}>{item.OutTime || '--'}</Text>
            </View>
            <View style={styles.timeCard}>
              <Text style={styles.timeLabel}>Total</Text>
              <Text style={styles.timeValue}>{item.WH || '--'}</Text>
            </View>
          </View>
          <View style={styles.locationRow}>
            <Icon name="location-on" size={16} color="#4caf50" />
            <Text style={styles.locationText}>
              {item.inlocation || 'No Location'}
            </Text>
          </View>
          <View style={styles.locationRow}>
            <Icon name="location-on" size={16} color="red" />
            <Text style={styles.locationText}>
              {item.outlocation || 'No Location'}
            </Text>
          </View>
          {item.Status ? (
            <View style={styles.statusRow}>
              <Text style={styles.statusText}>{item.Status}</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderReviewRow = ({item}: {item: AttendanceRecord}) => {
    const expanded = expandedDate === item.LogDateOnly;
    const status = item.Status?.trim() || 'Not Marked';
    const pending = /^(?:pending|correction pending|pending correction)$/i.test(
      status,
    );

    return (
      <View style={styles.reviewCard}>
        <View style={styles.reviewRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityHint="Shows attendance details"
            accessibilityState={{expanded}}
            style={styles.reviewDetails}
            onPress={() =>
              setExpandedDate(expanded ? undefined : item.LogDateOnly)
            }>
            <Text style={styles.reviewTitle}>
              {attendanceDate(item).format('ddd, D MMM')}
            </Text>
            <Text style={styles.reviewDescription}>
              {status} · IN {item.InTime || '—'} / OUT {item.OutTime || '—'}
            </Text>
          </TouchableOpacity>
          {isAgreed(item) || pending ? (
            <Text style={styles.lockedBadge}>
              {isAgreed(item) ? 'Agreed · Locked' : 'Pending · Locked'}
            </Text>
          ) : (
            <View style={styles.reviewActions}>
              {(['Agree', 'Disagree'] as const).map(action => (
                <TouchableOpacity
                  key={action}
                  accessibilityRole="button"
                  style={[
                    styles.action,
                    action === 'Disagree' && styles.outlineAction,
                  ]}
                  onPress={() =>
                    Alert.alert(
                      action,
                      'Submitting attendance reviews is currently unavailable.',
                    )
                  }>
                  <Text style={styles.actionText}>{action}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
        {expanded && renderAttendanceRow({item})}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <BackButton />
        <Text style={styles.header}>
          Attendance Of {user?.userInfo?.AgentName}
        </Text>
      </View>
      <View
        style={{flexDirection: 'row', alignItems: 'center', marginBottom: 12}}>
        <Text style={{fontSize: 18, marginRight: 8}}>Month:</Text>
        <DropdownModal
          data={monthOptions}
          value={selectedMonth}
          onSelect={(item: any) => setSelectedMonth({value: item.value})}
          placeholder={moment()
  .month(selectedMonth.value - 1)
  .format('MMMM')}
        />

        <Text style={{fontSize: 18, marginLeft: 16, marginRight: 8}}>
          Year:
        </Text>
        <DropdownModal
          data={yearOptions}
          value={selectedYear}
          onSelect={(item: any) => setSelectedYear({value: item.value})}
        />
      </View>

      <FlatList
        refreshing={loading}
        onRefresh={() => getAttendanceList()}
        data={visibleDays}
        keyExtractor={item => item.LogDateOnly}
        renderItem={renderReviewRow}
        ListHeaderComponent={
          <View>
            <View style={styles.reviewHeading}>
              <Text style={[styles.reviewTitle, styles.reviewDetails]}>
                Review attendance through yesterday
              </Text>
              <Text style={styles.countBadge}>
                {agreedCount} agreed / {reviewDays.length} days
              </Text>
            </View>
            <Text style={styles.reviewDescription}>
              Agree to lock a day or Disagree to request a correction. Pending
              requests cannot be edited.
            </Text>
            <View accessibilityRole="tablist" style={styles.tabs}>
              {(['To Review', 'Agreed'] as const).map(tab => (
                <TouchableOpacity
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{selected: activeTab === tab}}
                  style={[styles.tab, activeTab === tab && styles.activeTab]}
                  onPress={() => {
                    setActiveTab(tab);
                    setExpandedDate(undefined);
                  }}>
                  <Text style={styles.actionText}>{tab}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.reviewDescription}>
              {activeTab === 'Agreed'
                ? 'No agreed days.'
                : 'No days to review.'}
            </Text>
          )
        }
        ListFooterComponent={
          otherDays.length ? (
            <View style={styles.otherDays}>
              <Text style={styles.reviewTitle}>Other attendance records</Text>
              {otherDays.map((item, index) => (
                <View key={`${item.LogDateOnly}-${index}`}>
                  {renderAttendanceRow({item})}
                </View>
              ))}
            </View>
          ) : null
        }
        contentContainerStyle={{paddingBottom: 20}}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  reviewHeading: {flexDirection: 'row', alignItems: 'center', marginBottom: 6},
  reviewTitle: {fontSize: 15, fontWeight: '700', color: '#102b48'},
  reviewDescription: {fontSize: 12, color: '#506b87', marginTop: 3},
  countBadge: {
    backgroundColor: '#e5effc',
    color: '#124b7d',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '700',
  },
  tabs: {flexDirection: 'row', gap: 8, marginVertical: 12},
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#d2e2f5',
    backgroundColor: '#fff',
    borderRadius: 9,
  },
  activeTab: {backgroundColor: '#e8f2ff', borderColor: '#559eff'},
  reviewCard: {
    borderWidth: 1,
    borderColor: '#d2e2f5',
    borderRadius: 12,
    backgroundColor: '#fff',
    marginBottom: 8,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    minHeight: 60,
  },
  reviewDetails: {flex: 1, marginRight: 8},
  reviewActions: {flexDirection: 'row', gap: 6},
  action: {
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: '#e7f0fb',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  outlineAction: {backgroundColor: '#fff', borderColor: '#1066b7'},
  actionText: {color: '#0b5a9e', fontSize: 13, fontWeight: '600'},
  lockedBadge: {
    backgroundColor: '#edf1f5',
    color: '#385471',
    fontWeight: '600',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 14,
  },
  otherDays: {marginTop: 16, gap: 8},
  container: {flex: 1, padding: 16, backgroundColor: '#f9f9f9', marginTop: 10},
  header: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 12,
    marginLeft:10,
    color: '#333',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },

  attendanceRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    elevation: 2,
    alignItems: 'center',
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
  dateDay: {fontSize: 18, fontWeight: 'bold'},
  dateText: {fontSize: 14, color: '#555'},

  timeCardsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  timeCard: {
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    padding: 8,
    flex: 1,
    marginHorizontal: 3,
    alignItems: 'center',
  },
  timeLabel: {fontSize: 13, color: '#777'},
  timeValue: {fontSize: 15, fontWeight: '600'},

  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  locationText: {
    marginLeft: 4,
    color: '#555',
    flexShrink: 1,
  },
  statusRow: {
    marginTop: 6,
    padding: 6,
    backgroundColor: '#e8eaf6',
    borderRadius: 6,
  },
  statusText: {
    fontSize: 12,
    color: '#3f51b5',
  },
});
