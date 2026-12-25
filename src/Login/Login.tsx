import React, {useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  StatusBar,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
  SafeAreaView,
  BackHandler,
} from 'react-native';

import {Formik} from 'formik';
import * as Yup from 'yup';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useDispatch, useSelector} from 'react-redux';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import {RootState} from '../redux/store';
import {setMenus, setUser} from '../redux/slices/userSlice';
import {axiosRequest} from '../utils/ApiRequest';
import Constant from '../utils/Constant';
import {findCoordinates, getDistanceFromLatLonInMeter} from '../utils/Helper';
import DeviceInfo from 'react-native-device-info';

const LoginSchema = Yup.object().shape({
  User_Email_Id: Yup.string().trim().required('Enter your email, mobile number or user ID'),
  Password: Yup.string().required('Password is required'),
});

// Add your new screen names here when the screens are ready.
const registrationOptions = [
  {id: 'student', title: 'Student admission', subtitle: 'Join a course or enquire',
    icon: 'school-outline', color: '#2858DF', background: '#EFF3FF', route: 'StudentRegistration'},
  {id: 'job', title: 'Job / interview', subtitle: 'Apply for HR, faculty & other roles',
    icon: 'briefcase-outline', color: '#B87932', background: '#FFF3E7', route: null},
  {id: 'vendor', title: 'Vendor / services', subtitle: 'Work with us or offer services',
    icon: 'storefront-outline', color: '#398566', background: '#EAF8F1', route: null},
  {id: 'visitor', title: 'Guest / official visit', subtitle: 'Meeting, parent visit or inspection',
    icon: 'person-outline', color: '#8660B5', background: '#F3EDFC', route: null},
];

const Login: React.FC = () => {
  const navigation: any = useNavigation();
  // const dispatch = useDispatch();
  // const { response, userData, loading, loginTime } = useSelector((state: RootState) => state.user);

  const [showPassword, setShowPassword] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);
  const passwordInput = useRef<TextInput>(null);

  useFocusEffect(
    React.useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!showRegistration) return false;
        setShowRegistration(false);
        return true;
      });
      return () => subscription.remove();
    }, [showRegistration]),
  );

  const openRegistration = (option: (typeof registrationOptions)[number]) => {
    if (loading) return;
    if (!option.route) {
      Alert.alert('Coming soon', `${option.title} registration will be available soon.`);
      return;
    }
    navigation.navigate(option.route);
  };
  const [loading, setLoading] = useState(false);
  const [, setIsWithinRadius] = useState<any>(false);
  const [appVersion, setAppVersion] = useState('');
  // console.log(userData,loginTime);

  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state?.user);

  useEffect(() => {
    const version = DeviceInfo.getVersion();
    setAppVersion(version);
    if (user?.userInfo) {
      checkGPSStatus();
    }
  }, [user]);

  const checkGPSStatus = async () => {
    setLoading(true);

    try {
      // const withinRadius = await getGeofence();

      // if (!withinRadius?.length) {
      //   Alert.alert('You are not inside the office location.');
      //   dispatch(clearUser());
      //   return;
      // }

      navigation.navigate('MainDrawer', {
        fromLogin: true,
      });
    } catch (e) {
      console.log(e);
    } finally {
      setLoading(false);
    }
  };


  const handleLogin = async (values: {
    User_Email_Id: string;
    Password: string;
  }) => {
    setLoading(true);

    const payload = {
      userName: values.User_Email_Id.trim(),
      loginId: values.User_Email_Id.trim(),
      password: values.Password,
    };

    try {
      const {data} = await axiosRequest(
        'https://studentapinew.university99.com/api/user/A01User/login',
        Constant.API_REQUEST_METHOD.POST,
        payload,
      );



      if (data?.isSuccess) {
        const userData = {
          ...data.data.user,

          // JWT token
          token: data.data.token,

          // compatibility with old code
          geofence: data.data.user.geofences_id,
          apkversion: data.data.user.apkVersion,
        };

        dispatch(setUser(userData));
        dispatch(setMenus(data?.data?.menus));
      } else {
        setLoading(false);
        Alert.alert(
          'Login Failed',
          data?.message || 'Invalid username or password',
        );
      }
    } catch (error: any) {
      setLoading(false);



      Alert.alert(
        'Error',
        error?.response?.data?.message || 'Something went wrong',
      );
    }
  };


  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}>
          <View style={styles.content}>
            <View style={styles.brandRow}>
              <View style={styles.brandIcon}>
                <Text style={styles.brandMark}>u</Text>
              </View>
              <View>
                <Text style={styles.brand}>University99</Text>
                <Text style={styles.brandCaption}>Welcome to your campus</Text>
              </View>
            </View>

            {showRegistration ? (
              <View style={styles.main}>
                <TouchableOpacity
                  style={styles.back}
                  accessibilityRole="button"
                  accessibilityLabel="Back to login"
                  onPress={() => setShowRegistration(false)}>
                  <Ionicons name="arrow-back-outline" size={18} color="#63728B" />
                  <Text style={styles.backText}>Login</Text>
                </TouchableOpacity>
                <Text accessibilityRole="header" style={styles.heading}>New here?</Text>
                <Text style={styles.description}>Tell us what brings you here.</Text>
                {registrationOptions.map(option => (
                  <TouchableOpacity
                    key={option.id}
                    style={styles.option}
                    accessibilityRole="button"
                    accessibilityLabel={`${option.title}. ${option.subtitle}${!option.route ? '. Coming soon' : ''}`}
                    onPress={() => openRegistration(option)}>
                    <View style={[styles.optionIcon, {backgroundColor: option.background}]}>
                      <Ionicons name={option.icon} size={23} color={option.color} />
                    </View>
                    <View style={styles.optionCopy}>
                      <Text style={styles.optionTitle}>{option.title}</Text>
                      <Text style={styles.optionSubtitle}>{option.subtitle}</Text>
                    </View>
                    <Ionicons name="chevron-forward-outline" size={19} color="#98A5B8" />
                  </TouchableOpacity>
                ))}
                <Text style={styles.note}>Already have an account? Use your existing login.</Text>
              </View>
            ) : (
              <View style={styles.main}>
                <Text accessibilityRole="header" style={styles.heading}>Welcome back</Text>
                <Text style={styles.description}>Login to continue.</Text>
                <Formik
                  initialValues={{User_Email_Id: '', Password: ''}}
                  validationSchema={LoginSchema}
                  onSubmit={handleLogin}>
                  {({handleChange, handleBlur, handleSubmit, values, errors, touched}) => (
                    <View>
                      <Text style={styles.label}>Mobile / Email / User ID</Text>
                      <View style={[
                        styles.inputBox,
                        touched.User_Email_Id && errors.User_Email_Id ? styles.invalid : null,
                      ]}>
                        <TextInput
                          style={styles.input}
                          value={values.User_Email_Id}
                          onChangeText={handleChange('User_Email_Id')}
                          onBlur={handleBlur('User_Email_Id')}
                          placeholder="Enter your login ID"
                          placeholderTextColor="#94A3B8"
                          autoCapitalize="none"
                          autoCorrect={false}
                          editable={!loading}
                          textContentType="username"
                          autoComplete="username"
                          returnKeyType="next"
                          blurOnSubmit={false}
                          onSubmitEditing={() => passwordInput.current?.focus()}
                          accessibilityLabel="Mobile, email or user ID"
                        />
                      </View>
                      {touched.User_Email_Id && errors.User_Email_Id ? (
                        <Text accessibilityRole="alert" style={styles.error}>{errors.User_Email_Id}</Text>
                      ) : null}

                      <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
                      <View style={[
                        styles.inputBox,
                        touched.Password && errors.Password ? styles.invalid : null,
                      ]}>
                        <TextInput
                          ref={passwordInput}
                          style={styles.input}
                          value={values.Password}
                          secureTextEntry={!showPassword}
                          onChangeText={handleChange('Password')}
                          onBlur={handleBlur('Password')}
                          placeholder="Enter password"
                          placeholderTextColor="#94A3B8"
                          autoCapitalize="none"
                          autoCorrect={false}
                          editable={!loading}
                          textContentType="password"
                          autoComplete="current-password"
                          returnKeyType="go"
                          onSubmitEditing={() => {if (!loading) handleSubmit();}}
                          accessibilityLabel="Password"
                        />
                        <TouchableOpacity
                          style={styles.eye}
                          disabled={loading}
                          accessibilityRole="button"
                          accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                          onPress={() => setShowPassword(value => !value)}>
                          <Ionicons
                            name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                            size={21}
                            color="#7C8AA2"
                          />
                        </TouchableOpacity>
                      </View>
                      {touched.Password && errors.Password ? (
                        <Text accessibilityRole="alert" style={styles.error}>{errors.Password}</Text>
                      ) : null}

                      <TouchableOpacity
                        style={styles.forgot}
                        disabled={loading}
                        accessibilityRole="button"
                        onPress={() => navigation.navigate('ForgotPassword')}>
                        <Text style={styles.link}>Forgot password?</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{disabled: loading, busy: loading}}
                        style={[styles.button, loading && styles.disabled]}
                        disabled={loading}
                        onPress={() => handleSubmit()}>
                        {loading ? <ActivityIndicator color="#FFFFFF" /> : (
                          <Text style={styles.buttonText}>Login</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}
                </Formik>

                <View style={styles.newSection}>
                  <Text style={styles.newText}>
                    <Text style={styles.newEmphasis}>New here?</Text> Let’s get you started.
                  </Text>
                  <TouchableOpacity
                    style={[styles.secondaryButton, loading && styles.disabled]}
                    disabled={loading}
                    accessibilityRole="button"
                    onPress={() => setShowRegistration(true)}>
                    <Text style={styles.secondaryText}>Create an account</Text>
                  </TouchableOpacity>
                  <Text style={styles.categories}>Admission · Jobs · Vendors · Visitors</Text>
                </View>
              </View>
            )}
            <Text style={styles.footer}>
              University99{appVersion ? ` · v${appVersion}` : ''}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  flex: {flex: 1},
  screen: {flex: 1, backgroundColor: '#FFFFFF'},
  scroll: {flexGrow: 1, paddingHorizontal: 27, paddingTop: 30, paddingBottom: 25},
  content: {width: '100%', maxWidth: 410, alignSelf: 'center', flexGrow: 1},
  brandRow: {flexDirection: 'row', alignItems: 'center'},
  brandIcon: {width: 38, height: 38, borderRadius: 12, backgroundColor: '#2858DF', alignItems: 'center', justifyContent: 'center', marginRight: 10},
  brandMark: {fontSize: 27, lineHeight: 32, fontWeight: '700', color: '#FFFFFF'},
  brand: {fontSize: 20, letterSpacing: -0.7, fontWeight: '700', color: '#18243B'},
  brandCaption: {fontSize: 10, color: '#718096', marginTop: 2},
  main: {paddingTop: 45},
  heading: {fontSize: 30, fontWeight: '700', letterSpacing: -1, color: '#18243B', marginBottom: 11},
  description: {fontSize: 13, lineHeight: 21, color: '#718096', marginBottom: 29},
  label: {fontSize: 12, fontWeight: '600', color: '#18243B', marginBottom: 8},
  passwordLabel: {marginTop: 20},
  inputBox: {minHeight: 52, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 12, backgroundColor: '#F9FBFD'},
  input: {flex: 1, minWidth: 0, fontSize: 16, color: '#18243B', paddingHorizontal: 14, paddingVertical: 14, minHeight: 52},
  eye: {width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginRight: 4},
  invalid: {borderColor: '#C54C42'},
  error: {fontSize: 12, lineHeight: 18, color: '#A44E43', marginTop: 7},
  forgot: {alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginTop: 6, marginBottom: 14},
  link: {fontSize: 12, color: '#2858DF'},
  button: {minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12, backgroundColor: '#2858DF', alignItems: 'center', justifyContent: 'center'},
  buttonText: {fontSize: 14, fontWeight: '700', color: '#FFFFFF'},
  disabled: {opacity: 0.5},
  newSection: {marginTop: 32, paddingTop: 28, borderTopWidth: 1, borderTopColor: '#E3E9F1'},
  newText: {fontSize: 12, color: '#718096', textAlign: 'center', marginBottom: 13, lineHeight: 20},
  newEmphasis: {fontWeight: '600', color: '#18243B'},
  secondaryButton: {minHeight: 52, padding: 14, borderWidth: 1, borderColor: '#D9E3FF', borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  secondaryText: {fontSize: 14, fontWeight: '600', color: '#2858DF'},
  categories: {fontSize: 10, textAlign: 'center', lineHeight: 18, color: '#8794A8', marginTop: 14},
  footer: {fontSize: 10, lineHeight: 17, color: '#99A3B4', textAlign: 'center', paddingTop: 32, marginTop: 'auto'},
  back: {minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: -20, marginBottom: 18},
  backText: {fontSize: 13, color: '#63728B', marginLeft: 8},
  option: {minHeight: 82, paddingVertical: 17, paddingHorizontal: 15, borderWidth: 1, borderColor: '#E3E9F1', borderRadius: 14, flexDirection: 'row', alignItems: 'center', marginBottom: 11},
  optionIcon: {width: 43, height: 43, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14},
  optionCopy: {flex: 1, paddingRight: 5},
  optionTitle: {fontSize: 14, fontWeight: '600', color: '#18243B'},
  optionSubtitle: {fontSize: 11, lineHeight: 17, color: '#718096', marginTop: 5},
  note: {fontSize: 11, lineHeight: 18, color: '#8D99AA', marginTop: 19},
});

export default Login;
