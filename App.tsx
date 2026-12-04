import React, {useEffect, useState} from 'react';

import {navigate, navigationRef} from './src/navigation/RootNavigation';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Login from './src/Login/Login';
import DashBoard from './src/Dashboard';
import FlashMessage from 'react-native-flash-message';
import AttendanceScreen from './src/screens/AttendanceScreen';
import TaskSummary from './src/screens/TaskSummary';
import DashboardSummary from './src/screens/DashboardSummary';
import AttendanceHistory from './src/screens/AttendanceHistory';
import StudentList from './src/screens/StudentList';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import UserProfile from './src/screens/UserProfile';
import {useDispatch, useSelector} from 'react-redux';
import {RootState} from './src/redux/store';
import {clearUser} from './src/redux/slices/userSlice';
import TakePicture from './src/screens/TakePicture';
import DeviceInfo from 'react-native-device-info';
import CallAnalyticsScreen from './src/screens/CallAnalyticsScreen';
import DrawerNavigator from './src/navigation/DrawerNavigator';
import WebViewScreen from './src/screens/WebViewScreen';
import StudentRegistration from './src/screens/StudentRegistration';
import StudentFees from './src/screens/StudentFees';
import ForgotPassword from './src/Login/ForgotPassword';

import CallFeedbackModal, {
  DisconnectedCall,
} from './src/components/CallFeedbackModal';
import {
  clearPendingDisconnectedCall,
  subscribeToDisconnectedCalls,
} from './src/utils/CallDisconnectListener';

import {configureNativeCallSync} from './src/utils/CallSyncService';


const Stack = createNativeStackNavigator();
const App = () => {
  const [disconnectedCall, setDisconnectedCall] =
    useState<DisconnectedCall | null>(null);
  const checkIfEmulatorAndDebugging = async () => {
    const isEmulator = await DeviceInfo.isEmulator();
    // console.log('Emulator:', DeviceInfo);
    const isADBEnabled = await DeviceInfo.isAdbEnabled(); // Android only

    console.log('ADB Enabled:', isADBEnabled);
  };

  const dispatch = useDispatch();
  const SESSION_TIMEOUT_MS = 43200000;
  const {userInfo, taskMaster} = useSelector((state: RootState) => state?.user);
  const loginTime = useSelector((state: RootState) => state.user.loginTime);



  const syncUserId = userInfo?.linkId || userInfo?.AgentId || 0;
  useEffect(() => {
    configureNativeCallSync(syncUserId).catch(() => {
      console.warn('[CallSync] Unable to save native sync session');
    });
  }, [syncUserId]);



  useEffect(() => {
    const currentRoute = navigationRef.getCurrentRoute()?.name;

    if (
      loginTime === -2208988800000 &&
      !userInfo &&
      currentRoute !== 'SplashScreen'
    ) {
      const timer = setTimeout(() => {
        const routeAfterDelay = navigationRef.getCurrentRoute()?.name;
        if (routeAfterDelay !== 'Login') {
          // navigate('Login', {});
        }
      }, 5000);

      return () => clearTimeout(timer);
    }
    checkIfEmulatorAndDebugging();
  }, [userInfo, loginTime]);

  const restoreSession = async () => {
    if (loginTime && userInfo) {
      const now = new Date().getTime();
      const timeDiff = now - parseInt(loginTime);

      if (timeDiff < SESSION_TIMEOUT_MS) {
      } else {
        //  dispatch(clearUser());
      }
    }
  };

  useEffect(() => {
    if (loginTime) {
      const interval = setInterval(() => {
        restoreSession();
      }, 6000); // check every minute

      return () => clearInterval(interval);
    }
  }, [userInfo]);

  useEffect(
    () => subscribeToDisconnectedCalls(setDisconnectedCall),
    [],
  );

  const closeCallFeedback = async () => {
    setDisconnectedCall(null);
    await clearPendingDisconnectedCall();
  };

  return (
    <SafeAreaProvider>
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator
          initialRouteName="MainDrawer"
          screenOptions={{headerShown: false, animation: 'fade_from_bottom'}}>
          <Stack.Screen name="MainDrawer" component={DrawerNavigator} />
          <Stack.Screen name="DashBoardC" component={DashBoard} />
          <Stack.Screen name="Login" component={Login} />
          <Stack.Screen name="UserProfile" component={UserProfile} />
          <Stack.Screen name="TaskSummary" component={TaskSummary} />
          <Stack.Screen name="AttendanceScreen" component={AttendanceScreen} />
          <Stack.Screen name="WebViewScreen" component={WebViewScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPassword} />
          <Stack.Screen
            name="StudentRegistration"
            component={StudentRegistration}
          />
          <Stack.Screen
            name="AttendanceHistory"
            component={AttendanceHistory}
          />
          <Stack.Screen name="StudentList" component={StudentList} />
          <Stack.Screen name="StudentFees" component={StudentFees} />
          <Stack.Screen name="TakePicture" component={TakePicture} />
          <Stack.Screen
            name="CallAnalyticsScreen"
            component={CallAnalyticsScreen}
          />
        </Stack.Navigator>
        <FlashMessage position="top" />
        <CallFeedbackModal
          call={disconnectedCall}
          onClose={closeCallFeedback}
        />
      </NavigationContainer>
    </SafeAreaProvider>
  );
};
export default App;
