import React, {useState} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, ScrollView, Platform,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useNavigation} from '@react-navigation/native';
import {axiosRequest} from '../utils/ApiRequest';
import Constant from '../utils/Constant';

const API_URL = 'https://studentapinew.university99.com/api/user/A01UserCredential/get-login-credential';

const ForgotPassword: React.FC = () => {
  const navigation = useNavigation<any>();
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loginId, setLoginId] = useState('');
  const [notice, setNotice] = useState('');
  const [pwd, setPwd] = useState('');

  const submit = async () => {
    const value = identifier.trim();
    setError('');
    setLoginId('');
    setNotice('');
    if (!value) {
      setError('Please enter your mobile number or email ID.');
      return;
    }
    setLoading(true);
    try {
      const response = await axiosRequest(
        API_URL,
        Constant.API_REQUEST_METHOD.POST,
        {mobileOrEmail: value},
      );
      const result = response?.data;
      
      if (result?.isSuccess && result?.data?.loginId) {
        setLoginId(String(result.data.loginId));
        setPwd(String(result.data.password));
        setNotice(result.data.message || 'Please use Reset Password if you have forgotten your password.');
        // IMPORTANT: Do not read, log, display, or persist result.data.password.
      } else {
        setError(result?.message || 'Unable to retrieve login details. Please contact support.');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to connect. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.brand}>
            <Ionicons name="school-outline" size={28} color="#2563EB" />
            <Text style={styles.brandText}>My<Text style={styles.brandAccent}>Campus</Text></Text>
          </View>
          <Text style={styles.title}>Forgot password?</Text>
          <Text style={styles.subtitle}>Enter your mobile number or email ID to view your login ID.</Text>
          <TextInput
            style={styles.input}
            placeholder="Mobile Number / Email ID"
            placeholderTextColor="#718096"
            value={identifier}
            onChangeText={value => {setIdentifier(value); setError(''); setLoginId(''); setNotice('');}}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
            accessibilityLabel="Mobile number or email ID"
          />
          {!!error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={[styles.button, loading && styles.disabled]} onPress={submit} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Show Login Details</Text>}
          </TouchableOpacity>
          {!!loginId && (
            <View style={styles.result}>
              <Text style={styles.resultLabel}>Your Login ID</Text>
              <Text selectable style={styles.loginId}>{loginId}</Text>
              <Text style={styles.resultLabel}>Your Password</Text>
              <Text selectable style={styles.loginId}>{pwd}</Text>
              <Text style={styles.resultNote}>{notice}</Text>
            </View>
          )}
          <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
            <Text style={styles.backText}>Already have an account? <Text style={styles.link}>Sign in</Text></Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#EDF2F7'},
  scroll: {flexGrow: 1, justifyContent: 'center', padding: 8},
  card: {backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 26, paddingTop: 25, paddingBottom: 30},
  brand: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 42, gap: 10},
  brandText: {fontSize: 18, color: '#162D53', fontWeight: '700', textDecorationLine: 'underline'},
  brandAccent: {color: '#162D53'},
  title: {fontSize: 26, color: '#6938C8', textAlign: 'center', fontWeight: '700', marginBottom: 28},
  subtitle: {fontSize: 16, color: '#59718F', textAlign: 'center', lineHeight: 28, marginBottom: 28},
  input: {height: 68, backgroundColor: '#F7F9FB', borderColor: '#BCC3CC', borderWidth: 1, borderRadius: 9, paddingHorizontal: 15, fontSize: 16, color: '#182334'},
  error: {color: '#B42318', marginTop: 10, fontSize: 13},
  button: {backgroundColor: '#6239B5', height: 48, borderRadius: 5, justifyContent: 'center', alignItems: 'center', marginTop: 26},
  disabled: {opacity: 0.65},
  buttonText: {color: '#FFFFFF', fontSize: 16, fontWeight: '700'},
  result: {backgroundColor: '#F5F2FC', borderRadius: 8, padding: 16, marginTop: 20},
  resultLabel: {color: '#555', fontSize: 13},
  loginId: {color: '#25144D', fontSize: 18, fontWeight: '700', marginVertical: 6},
  resultNote: {fontSize: 13, color: '#5D5669', lineHeight: 20},
  back: {borderTopWidth: 1, borderTopColor: '#DEE2E7', marginTop: 16, paddingTop: 22, alignItems: 'center'},
  backText: {color: '#111827', fontSize: 14, fontWeight: '600'},
  link: {color: '#6239B5'},
});

export default ForgotPassword;
