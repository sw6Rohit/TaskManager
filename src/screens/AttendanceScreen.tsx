import React, {useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Image,
  ScrollView,
  Alert,
  Linking,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraDevices,
} from 'react-native-vision-camera';
import moment from 'moment';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  findCoordinates,
  getAddressFromLatLng,
  getDistanceFromLatLonInMeter,
} from '../utils/Helper';
import {useNavigation} from '@react-navigation/native';
import {axiosRequest} from '../utils/ApiRequest';
import Url from '../utils/Url';
import Constant from '../utils/Constant';
import {showMessage} from 'react-native-flash-message';
import RNFS from 'react-native-fs';
import {Image as ImageCompresser} from 'react-native-compressor';
import NetInfo from '@react-native-community/netinfo';

import DeviceInfo from 'react-native-device-info';
import {useDispatch, useSelector} from 'react-redux';
import {RootState} from '../redux/store';
import BackButton from '../components/BackButton';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {NativeModules} from 'react-native';
import Share from 'react-native-share';
import CustomSuccessAlert from '../components/CustomSuccessAlert';
import ViewShot from 'react-native-view-shot';
import {navigate} from '../navigation/RootNavigation';
import {clearUser} from '../redux/slices/userSlice';

const {TimestampImage} = NativeModules;

const AttendanceScreen = () => {
  const [currentTime, setCurrentTime] = useState(
    moment().format('hh : mm : ss A'),
  );
  const [hasPermission, setHasPermission] = useState(false);
  const [selectedTab, setSelectedTab] = useState<'Home' | 'Office'>('Home');
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [currentLocation, setcurrentLocation] = useState<string | null>('');
  const [officeLocation, setOfficeAddress] = useState<string | null>('');
  const [officeLatLong, setOfficeLatLong] = useState<any | null>([]);
  const [latLong, setLatLong] = useState<any | null>('');
  const [distance, setDistance] = useState<any | null>('');
  const [shareButton, setShareButton] = useState<any>(false);
  const [cameraPosition, setCameraPosition] = useState<'back' | 'front'>(
    'front',
  );
const frontDevice = useCameraDevice('front');
const backDevice = useCameraDevice('back');

const device = frontDevice ?? (__DEV__ ? backDevice : undefined);
const isCameraReady = hasPermission && !!device;

  const navigation = useNavigation();
  const [loading, setLoading] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const user = useSelector((state: RootState) => state?.user);
  const insets = useSafeAreaInsets();
  const viewShotRef = useRef<any>(null);

  const cameraRef = useRef<Camera>(null);
  const submittingRef = useRef(false);
  const dispatch = useDispatch();

  const [ipAddress, setIpAddress] = useState<string | null>(null);

  useEffect(() => {
    const fetchIPAddress = async () => {
      const state = await NetInfo.fetch();
      setIpAddress(state.details?.ipAddress || null);
    };

    fetchIPAddress();
    getGeofence();
  }, []);

  const [deviceId, setDeviceId] = useState('');

  useEffect(() => {
  const fetchDeviceId = async () => {
    try {
      const id = await DeviceInfo.getUniqueId();
      setDeviceId(id);
    } catch (error) {
      console.log('Device ID Error:', error);
    }
  };

  fetchDeviceId();
  getCurrentLocation();
}, []);

  useEffect(() => {
    const getPermissions = async () => {
      const status = await Camera.requestCameraPermission();
      setHasPermission(status === 'granted');
    };
    getPermissions();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(moment().format('hh : mm : ss A'));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  const handleCancelPhoto = () => {
    setPhotoPath(null); // Discard photo
  };

  useEffect(() => {
  if (
    Array.isArray(officeLatLong) &&
    officeLatLong.length > 0
  ) {
    getOfficeLocationAddress();
  }
}, [officeLatLong]);

  const getCurrentLocation = async () => {
  try {
    console.log('Getting current location...');
    const coordinates: any = await findCoordinates();
    console.log('Coordinates Response:', coordinates);

    const latitude = coordinates?.coords?.latitude;
    const longitude = coordinates?.coords?.longitude;
    if (
      latitude === undefined ||
      latitude === null ||
      longitude === undefined ||
      longitude === null
    ) {
      console.log('Invalid current coordinates:', coordinates);
      return;
    }
    // First save coordinates
    setLatLong(coordinates.coords);

    // Current location address
    try {
      const addressResponse = await getAddressFromLatLng(
        latitude,
        longitude,
      );

      console.log('Current Address:', addressResponse);

      setcurrentLocation(
        addressResponse?.fullAddress || 'Location not available',
      );
    } catch (error) {
      console.log('Current Address Error:', error);
      setcurrentLocation('Location not available');
    }

  } catch (error) {
    console.log('getCurrentLocation Error:', error);
  }
};
  const getGeofence = async () => {
    try {
      const param = {
        ids: user?.userInfo?.geofences_id?.toString() || '',
      };

      const {data} = await axiosRequest(
        'https://studentapinew.university99.com/api/hrms/HRMS01Geofences/getgeofences',
        Constant.API_REQUEST_METHOD.POST,
        param,
      );

      if (data?.isSuccess && data?.data?.length > 0) {
        setOfficeLatLong(data.data);

        // Pass data directly to avoid state timing issue
        getDistancefromOffice(data.data);
      } else {
        console.log('No geofence found');
        setOfficeLatLong([]);
      }
    } catch (error) {
      console.log('Geofence Error:', error);
      setOfficeLatLong([]);
    }
  };
  const getOfficeLocationAddress = async () => {
  try {
    if (
      !Array.isArray(officeLatLong) ||
      officeLatLong.length === 0
    ) {
      console.log('Office location not available');
      return;
    }

    const latitude = Number(officeLatLong[0]?.Latitude);
    const longitude = Number(officeLatLong[0]?.Longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      return;
    }

    const addressResponse = await getAddressFromLatLng(
      latitude,
      longitude,
    );

    setOfficeAddress(
      addressResponse?.fullAddress || 'Office location not available',
    );

  } catch (error) {
    console.log('Office Address Error:', error);
    setOfficeAddress('Office location not available');
  }
};

  const getTmsStatus = async () => {
    const userId = Number(user.userInfo?.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new Error('Invalid UserId.');
    }

    const response = await axiosRequest(
      'https://studentapinew.university99.com/api/hrms/HRMS03GetUserTMSStatus/getstatus',
      Constant.API_REQUEST_METHOD.POST,
      {
        userId,
        date: moment().utcOffset(330).format('YYYY-MM-DD[T]00:00:00'),
      },
      60000,
    );

    const body = response?.data ?? response;
    const result = body?.data ?? body;
    const record = Array.isArray(result) ? result[0] : result;
    if (response?.isSuccess === false || body?.isSuccess === false ||
        !record || Number(record.UserId) !== userId) {
      throw new Error(body?.message || 'Unable to verify TMS status.');
    }

    const status = String(record.Status ?? '').trim().toLowerCase();
    const tmsStatus = String(record.TMSStatus ?? '').trim().toLowerCase();
    if (!['success', 'error'].includes(status) ||
        !['active', 'inactive'].includes(tmsStatus)) {
      throw new Error('Invalid TMS validation response.');
    }

    return {...record, Status: status, TMSStatus: tmsStatus};
  };

  const capturePhoto = async () => {
    if (user?.userInfo?.apkVersion != DeviceInfo.getVersion()) {
      Alert.alert(
        'Update Required',
        'You are using' +
          DeviceInfo.getVersion() +
          'But currently running' +
          user?.userInfo?.apkVersion +
          'Please install the latest version of the app to continue.',
        [
          {
            text: 'OK',
            onPress: () =>
              Linking.openURL(
                'https://drive.google.com/file/d/1hKUsBY5GjNLFlfj48b7GNZgxHilBP3t_/view?usp=sharing',
              ), // Replace with your actual update link
          },
        ],
        {cancelable: true},
      );
      return;
    }
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePhoto({
          flash: 'off',
        });
        // setPhotoPath(photo.path);
        const compressedUri = await ImageCompresser.compress(
          `file://${photo.path}`,
        );
        const base64 = await RNFS.readFile(compressedUri, 'base64');
        TimestampImage.addTimestamp(
          photo?.path ? photo?.path : '',
          latLong?.latitude ? latLong?.latitude : 0,
          latLong?.longitude ? latLong?.longitude : 0,
          currentLocation ? currentLocation : 'NA',
          officeLocation ? officeLocation : 'NA',
        )
          .then(async (newImagePath: any) => {
            setPhotoPath(newImagePath);
            const d = await getDistancefromOffice();
            console.log(d);

            console.log('Saved image at:', newImagePath);
          })
          .catch(error => {
            console.error('Error adding timestamp:', error);
          });
        setCapturedImage(base64);
      } catch (error) {
        console.error('Capture error:', error);
      }
    }
  };
  const addcapturePhoto = async () => {
    if (submittingRef.current || shareButton) return;
    submittingRef.current = true;
    setLoading(true);
    try {
      if (!photoPath || !capturedImage) {
        Alert.alert('Attendance', 'Please capture your photo first.');
        return;
      }

      // if (Number(user?.userInfo?.entityTypeId) === 2) {
      //   const tms = await getTmsStatus();
      //   if (tms.Status !== 'success') {
      //     Alert.alert('TMS Validation', tms.Message || 'TMS validation failed.');
      //     return;
      //   }
      //   if (tms.TMSStatus !== 'active') {
      //     Alert.alert('TMS Inactive', 'Please fill your TMS before marking attendance.');
      //     return;
      //   }
      // }

      if (Number(user?.userInfo?.entityTypeId) !== 1) {
        const offices = await getDistancefromOffice();
        if (!offices.some((office: any) => office.isWithinRadius)) {
          const nearest = offices[0]?.distance;
          Alert.alert(
            'Location Alert',
            Number.isFinite(nearest)
              ? `Please mark your attendance inside the office. You are ${nearest.toFixed(2)} meters away.`
              : 'Unable to verify your office location. Please try again.',
          );
          return;
        }
      }

      const coordinates: any = await findCoordinates();
      const coords = coordinates?.coords;
      if (!Number.isFinite(coords?.latitude) || !Number.isFinite(coords?.longitude)) {
        Alert.alert('Location Alert', 'Unable to verify your current location.');
        return;
      }

      const param = {
        images: capturedImage || '',
        attachmentfile: photoPath || '',

        longitude: coords?.longitude?.toString() || '',
        latitude: coords?.latitude?.toString() || '',

        uid: user?.userInfo?.userId?.toString() || '',

        ip: ipAddress || '',

        logDate: moment().format('YYYY-MM-DDTHH:mm:ss'),

        punch: 'IN',

        incurrentlocationname: currentLocation || '',

        outcurrentlocationname: '',

        inlocationname: officeLocation || '',

        outlocationname: '',

        entityTypeId: user?.userInfo?.entityTypeId || 0,
      };
      const {data} = await axiosRequest(
        'https://studentapinew.university99.com/api/hrms/HRMS05Attendance/insertattendance',
        Constant.API_REQUEST_METHOD.POST,
        param,
      );

      if (data?.isSuccess) {
        setShareButton(true);
        showMessage({
          message: data?.message || 'Attendance marked successfully',
          type: 'success',
        });
      } else {
        showMessage({
          message: data?.message || 'Failed to mark attendance',
          type: 'danger',
        });
      }
    } catch (error: any) {
      console.error('Attendance validation or submission error:', error);
      Alert.alert('Attendance', 'Unable to verify or mark attendance. Please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const getDistancefromOffice = async (geofenceData = officeLatLong) => {
    try {
      const coordinates: any = await findCoordinates();

      const currentLat = Number(coordinates?.coords?.latitude?.toFixed(6));
      const currentLon = Number(coordinates?.coords?.longitude?.toFixed(6));

      const results = geofenceData.map((office: any) => {
        const dist = getDistanceFromLatLonInMeter(
          currentLat,
          currentLon,
          office.Latitude,
          office.Longitude,
        );

        return {
          ...office,
          distance: dist,
          isWithinRadius: dist <= office.Radius,
        };
      });

      const sorted = results.sort((a, b) => a.distance - b.distance);

      setDistance(sorted);

      return sorted;
    } catch (error) {
      console.error('Error getting distance:', error);
      return [];
    }
  };

  const shareOnWhatsApp = async () => {
    if (!viewShotRef.current) {
      Alert.alert('Error', 'Screenshot area not found');
      return;
    }

    try {
      const uri = await viewShotRef.current.capture();

      const shareOptions = {
        url: 'file://' + uri,
        social: Share.Social.WHATSAPP,
        failOnCancel: false,
      };

      await Share.shareSingle(shareOptions);
      setPhotoPath(null); // Clear photo after sharing if desired
    } catch (error) {
      console.error('Error sharing screenshot:', error);
      Alert.alert('Error', 'Could not share screenshot.');
    }
  };

  const getStaticRGBColorFromDate = (date: string): string => {
    let hash = 0;
    for (let i = 0; i < date.length; i++) {
      hash = date.charCodeAt(i) + ((hash << 5) - hash);
    }

    // Extract RGB components
    const r = (hash >> 16) & 0xff;
    const g = (hash >> 8) & 0xff;
    const b = hash & 0xff;

    return `rgb(${Math.abs(r)}, ${Math.abs(g)}, ${Math.abs(b)})`;
  };

  const onPressClose = () => {
    dispatch(clearUser());
    setShareButton(false);
    navigate('Login', {});
  };
  return (
    <SafeAreaView style={[styles.container]}>
      {isCameraReady ? (
        <>
          <View>
            <Text style={styles.welcomeText}>
              Welcome, {user?.userInfo?.userName || 'Guest'}
            </Text>
          </View>
          <BackButton />

          <ScrollView contentContainerStyle={{paddingBottom: 20}}>
            {/* Tabs */}
            {/*  <View style={styles.tabWrapper}>
              <View style={styles.tabBackground}>
                <TouchableOpacity
                  style={[
                    styles.tabButton,
                    { flexDirection: 'row' },
                    selectedTab === 'Home' && styles.activeTabButton,
                  ]}
                  onPress={() => setSelectedTab('Home')}
                >
                  <MaterialCommunityIcons
                    name="home-outline"
                    size={20}
                    color={selectedTab === 'Home' ? '#fff' : '#333'}
                  />
                  <Text
                    style={[
                      styles.tabText,
                      selectedTab === 'Home' && styles.activeTabText,
                    ]}
                  >
                    Home
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.tabButton,
                    { flexDirection: 'row' },
                    selectedTab === 'Office' && styles.activeTabButton,
                  ]}
                  onPress={() => setSelectedTab('Office')}
                >
                  <MaterialCommunityIcons
                    name="office-building-outline"
                    size={20}
                    color={selectedTab === 'Office' ? '#fff' : '#333'}
                  />
                  <Text
                    style={[
                      styles.tabText,
                      selectedTab === 'Office' && styles.activeTabText,
                    ]}
                  >
                    Office
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
 */}
            {/* Camera View */}
            <View style={styles.cameraContainer}>
              {photoPath ? (
                <>
                  <ViewShot
                    ref={viewShotRef}
                    options={{format: 'jpg', quality: 0.9}}
                    style={{
                      flex: 1,
                      borderColor: getStaticRGBColorFromDate(
                        moment().format('DD-MM-YY'),
                      ),
                      borderWidth: 10,
                      height: 450,
                      width: 350,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text style={{backgroundColor: '#fff'}}>
                      {`${
                        user.userInfo?.userName
                      } (${DeviceInfo.getVersion()})`}
                      {moment().format('DD-MM-YYYY hh:mm:SS')}
                    </Text>
                    <Image
                      source={{uri: 'file://' + photoPath}}
                      style={styles.camera}
                    />
                    <Text style={{backgroundColor: '#fff'}}>
                      {currentLocation}
                    </Text>
                  </ViewShot>

                  <View style={styles.cameraControls}>
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={handleCancelPhoto}>
                      <Text style={styles.controlIcon}>✖ Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.okButton}
                      disabled={loading || shareButton}
                       onPress={addcapturePhoto}>
                      <Text style={styles.controlIcon}>{loading ? 'Processing...' : '✔ OK'}</Text>
                    </TouchableOpacity>
                    {/* <TouchableOpacity style={styles.whatsappButton} onPress={shareOnWhatsApp}>
                         <Text style={styles.controlIcon}>📤 WhatsApp</Text>
                       </TouchableOpacity> */}
                  </View>
                </>
              ) : (
                <>
                  <View
                    style={[
                      styles.cameraFrame,
                      {
                        borderColor: getStaticRGBColorFromDate(
                          moment().format('DD-MM-YY'),
                        ),
                      },
                    ]}>
                    <Camera
                      ref={cameraRef}
                      style={StyleSheet.absoluteFill}
                      device={device}
                      isActive={true}
                      photo={true}
                    />
                  </View>

                  <TouchableOpacity
                    style={styles.captureButton}
                    onPress={capturePhoto}>
                    <Text style={styles.controlIcon}>
                      📸 {'Mark Attendance'}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </View>

            {/* Attendance Info Card */}
            <View style={[styles.card, {marginBottom: insets.bottom + 10}]}>
              <View style={styles.header}>
                <View>
                  <Text style={styles.title}>📖 Attendance</Text>
                  <Text style={styles.time}>{currentTime}</Text>
                  <Text style={styles.date}>{moment().format('llll')}</Text>
                </View>
                <Image
                  source={{
                    uri: 'https://img.icons8.com/color/96/000000/mountain.png',
                  }}
                  style={styles.image}
                />
                <CustomSuccessAlert
                  shareImageToWhatsApp={shareOnWhatsApp}
                  visible={shareButton}
                  onClose={() => onPressClose()}
                  photoPath={photoPath}
                />
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.icon}>⏰</Text>
                <Text style={styles.detailText}>
                  Today Shift : 08:00 - 17:00
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={styles.icon}>📍</Text>
                <Text style={styles.detailText}>
                  Your Location :{' '}
                  <Text style={styles.bold}>{currentLocation}</Text>
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.icon}>📍</Text>
                <Text style={styles.detailText}>
                  Office Location :{' '}
                  <Text style={styles.bold}>{officeLocation}</Text>
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.icon}>📍</Text>
                <Text style={styles.detailText}>
                  Distance from Office is :{' '}
                  <Text style={styles.bold}>{distance[0]?.distance} Meter</Text>
                </Text>
              </View>
            </View>
          </ScrollView>
        </>
      ) : (
        <Text style={{padding: 20}}>Loading camera...</Text>
      )}
    </SafeAreaView>
  );
};

export default AttendanceScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: 20,
  },
  cameraFrame: {
    width: 270,
    height: 370,
    borderWidth: 12,
    borderRadius: 16,
    padding: 5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },

  welcomeText: {
    fontSize: 16,
    color: '#333',
  },
  tabWrapper: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 10,
    marginHorizontal: 20,
    marginTop: 20,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5, // for Android
    alignItems: 'center',
  },
  tabBackground: {
    flexDirection: 'row',
    backgroundColor: '#e0e0e0',
    borderRadius: 30,
    padding: 4,
    elevation: 2,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 25,
    borderRadius: 30,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTabButton: {
    backgroundColor: '#0078D4',
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 3,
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

  cameraContainer: {
    alignItems: 'center',
    marginVertical: 10,
  },
  camera: {
    width: 250,
    height: 370,
    borderRadius: 10,
    resizeMode: 'contain',
  },
  cameraControls: {
    flexDirection: 'row',
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureButton: {
    backgroundColor: '#0078D4',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 24,
    marginTop: 15,
    // alignItems: 'center',
  },

  controlIcon: {
    fontSize: 18,
    color: '#fff',
  },
  checkInContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginVertical: 20,
  },
  timeText: {
    fontSize: 22,
    fontWeight: 'bold',
  },
  checkInButton: {
    backgroundColor: '#0078D4',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  checkInText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  statsContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 10,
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
  okButton: {
    backgroundColor: 'green',
    padding: 10,
    borderRadius: 30,
    marginHorizontal: 10,
  },
  whatsappButton: {
    backgroundColor: '#25D366',
    padding: 10,
    borderRadius: 30,
    marginHorizontal: 10,
  },

  cancelButton: {
    backgroundColor: 'red',
    padding: 10,
    borderRadius: 30,
    marginHorizontal: 10,
  },

  card: {
    backgroundColor: '#F8F9FB',
    borderRadius: 16,
    padding: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    width: '90%',
    alignSelf: 'center',
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  time: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1A1A1A',
  },
  date: {
    fontSize: 14,
    color: '#777',
  },
  image: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  icon: {
    fontSize: 16,
    marginRight: 8,
  },
  detailText: {
    fontSize: 14,
    color: '#444',
  },
  bold: {
    fontWeight: 'bold',
    color: '#1A1A1A',
  },
  button: {
    backgroundColor: '#000',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 24,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
